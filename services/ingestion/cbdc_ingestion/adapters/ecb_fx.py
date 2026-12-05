"""Phase 3.3-L S3: the scheduled ECB euro foreign exchange reference-rate adapter.

Authorized by the owner's grant of 5 December 2026 (**G-5**), on the Gate 3
approval of `ecb.fx.reference` (EUR/USD, `fx_rate`, `scheduled`, `real`), inside
the private development environment, behind `ECB_FX_ADAPTER`, which is off by
default.

**This module opens no connection, and it cannot.** Like the A-4 adapter it is
driven through the **transport seam**: the caller supplies an object with a
`fetch()` and a declared `kind`, and `transport.assert_admissible` refuses any
kind this scope does not admit. The production package imports **no** socket,
TLS or HTTP client module — `tests/test_boundary.py` asserts that over every
module in the package, and 3.3-L does not relax it. The real HTTPS transport
lives **outside every build context**, in `infra/ecb_fetch/`, and is injected
for the one authorized fetch; its network-level egress confinement is A-7's, in
`infra/compose.ecb-egress.yaml`.

**What the adapter owns** (AD-5 §3.1 leaves the rest to the service):

| Owned here | Why |
|---|---|
| **When a fetch is due** | One per publication, after 16:00 Frankfurt on a publication day, skipping TARGET closing days (A-2) |
| **The self-imposed ceiling** | ≤ 1 fetch per publication, ≤ 3 retries, ≤ 6 requests per day, enforced in code against counters (D-G3-7) |
| **`source_timestamp`** | The published date at 16:00 Frankfurt, in UTC, basis `published`. **The `retrieved_at` fallback is forbidden**: a date it cannot derive is a validation failure, never a local clock reading (A-3, D-G3-10) |
| **Integrity of the figure** | The published decimal string, carried through unrounded, unscaled, uninverted and never crossed (A-4, L-C3) |
| **Expected absence** | A closing day is `expected`, not an outage, and age keeps running across it (A-5, D-G3-8) |
| **Suspension** | A throttle or a refusal suspends the source: the adapter stops and records why (W-A, L-C5) |

It does **not** construct the envelope, compute the hash, validate the envelope,
read the clock for anything but gating, or write to the sink. That is the
service's, unchanged.

**The hard boundary** (A-8, AD-6): the value is an observation. Nothing here
writes a bridge-liquidity, congestion or capacity field, and no observation is a
routing or PPO input. `usage: display_only` is the envelope's, set by the
service as for every other source.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Optional, Sequence

from .base import Adapter, AdapterDescription, NormalizedObservation
from .context import AdapterContext
from .faults import AdapterFault, FaultClass
from .response import classify_status
from .retry import BackoffPolicy, CircuitBreaker
from .simulation import SIMULATION_TIMING, SimulatedTimingProfile
from .transport import assert_admissible

ADAPTER_ID = "ecb_fx_reference"
SOURCE_ID = "ecb.fx.reference"
SUBJECT = ("EUR", "USD", "mid")
SUBJECTS = (SUBJECT,)

CALENDAR_PATH = Path(__file__).resolve().parent.parent / "registry" / "target_closing_days.json"

# D-G3-7, in code and not merely recorded. The provider's limit is unknown
# (W-A), so the ceiling stands on its own and is deliberately tiny.
MAX_RETRIES_PER_PUBLICATION = 3
MAX_REQUESTS_PER_DAY = 6

# V-3: determined about 14:10 and published about 16:00 Frankfurt time, each
# working day. 16:00 is the publication hour this adapter waits for and the hour
# the timestamp carries; the two must stay the same number or a refetch would
# produce a different `source_timestamp` for one publication.
PUBLICATION_HOUR_LOCAL = 16

# The response the transport must deliver. CSV, because the published figure
# then arrives as a **decimal string in a column** and is carried through
# verbatim; a JSON number would invite a float round-trip, which AD-5 §4 forbids.
EXPECTED_CONTENT_TYPE = "text/csv"
MAX_BODY_BYTES = 1 << 20

# The series this adapter will ever ask for. One pair, one frequency: not a
# template, so no second series can be requested by configuration (X-1).
SERIES_PATH = "/service/data/EXR/D.USD.EUR.SP00.A"
SERIES_KEY = "EXR.D.USD.EUR.SP00.A"

REQUIRED_REGISTRY_FIELDS = (
    "source_id", "transport", "provenance_class", "subjects", "event_types",
    "freshness_profile", "plausibility", "timestamp_basis", "dedup", "schedule",
    "endpoint", "egress_allowlist", "rate_limits", "gate3_decision_ref",
)

# Why a cycle made no request. Counted, never silent (AD-5 §7.5).
DEFERRED_NOT_DUE = "deferred_not_due"
DEFERRED_ALREADY_FETCHED = "deferred_already_fetched"
DEFERRED_CLOSING_DAY = "deferred_expected_absence"
DEFERRED_BACKOFF = "deferred_backoff"
DEFERRED_BREAKER_OPEN = "deferred_breaker_open"
DEFERRED_DAILY_CEILING = "deferred_daily_ceiling"
DEFERRED_RETRY_CEILING = "deferred_retry_ceiling"
DEFERRED_SUSPENDED = "deferred_suspended"

# How a transport client's failure reason maps to AD-5 §7.1's classes. A
# redirect off the allowlisted host and a host that is not on the allowlist are
# **contract violations**, which are permanent: retrying does not make a
# forbidden destination allowed, and a client that followed the redirect would
# have left the approved provider (T-4, T-5). A handshake, a name lookup and a
# reset mid-response are transient.
CLIENT_FAULT_CLASSES = {
    "tls_handshake_failed": FaultClass.TRANSIENT_NETWORK,
    "dns_resolution_failed": FaultClass.TRANSIENT_NETWORK,
    "connection_reset_mid_response": FaultClass.TRANSIENT_NETWORK,
    "connect_timeout": FaultClass.TRANSIENT_NETWORK,
    "read_timeout": FaultClass.TRANSIENT_NETWORK,
    "redirect_refused": FaultClass.CONTRACT_VIOLATION,
    "egress_host_not_allowed": FaultClass.CONTRACT_VIOLATION,
    "certificate_verification_failed": FaultClass.CONTRACT_VIOLATION,
}


def classify_client_failure(reason: str) -> FaultClass:
    """The class for one client failure reason.

    An **unknown** reason is `transient_network` rather than permanent: a client
    that grew a new failure mode must not silently retire the source, and the
    breaker still stops a run of them.
    """
    return CLIENT_FAULT_CLASSES.get(str(reason), FaultClass.TRANSIENT_NETWORK)


# AD-9 has no state for "the source published nothing because it was closed"
# (A-6). 3.3-L adds one here, as the adapter's own reportable state, and the
# exit record states that the display does not yet render it.
ABSENCE_EXPECTED = "expected_absence"
ABSENCE_NONE = "none"


class LedgerNotWritable(RuntimeError):
    """The ceiling ledger cannot be written, so the ceiling cannot be held.

    A refusal at construction, never a warning: counters kept only in memory
    are the restart bypass, and a real request made against them would spend a
    provider call this adapter could not account for afterwards.
    """


class CalendarUnknown(RuntimeError):
    """The calendar does not cover a date. A refusal, never an assumption.

    A year the configuration does not list is not "no closing days": it is
    unknown, and guessing would silently fetch on a day the ECB was closed and
    then treat a missing publication as a fault.
    """


@dataclass(frozen=True)
class TargetCalendar:
    """TARGET closing days, loaded from configuration (D-G3-8)."""

    closing_days: frozenset
    years: frozenset

    @staticmethod
    def load(path: Path = CALENDAR_PATH) -> "TargetCalendar":
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        years = raw.get("years")
        if not isinstance(years, dict) or not years:
            raise ValueError("the TARGET calendar must carry a non-empty 'years' object")
        days = set()
        for year, entries in years.items():
            if not str(year).isdigit() or len(str(year)) != 4:
                raise ValueError(f"{year!r} is not a four-digit year")
            if not isinstance(entries, list) or not entries:
                raise ValueError(f"the calendar for {year} is empty")
            for entry in entries:
                if not isinstance(entry, dict) or not isinstance(entry.get("date"), str):
                    raise ValueError(f"a {year} calendar entry has no date string")
                parsed = date.fromisoformat(entry["date"])
                if parsed.year != int(year):
                    raise ValueError(f"{entry['date']} is filed under {year}")
                days.add(parsed)
        return TargetCalendar(frozenset(days), frozenset(int(y) for y in years))

    def covers(self, day: date) -> bool:
        return day.year in self.years

    def is_closing_day(self, day: date) -> bool:
        """Whether the ECB publishes no rate on `day`. Refuses an uncovered year."""
        if not self.covers(day):
            raise CalendarUnknown(
                f"the TARGET calendar does not cover {day.isoformat()}: extend "
                "registry/target_closing_days.json from the ECB's published calendar rather "
                "than assuming the day was open (D-G3-8)")
        return day.weekday() >= 5 or day in self.closing_days


def _last_sunday(year: int, month: int) -> date:
    """The last Sunday of a month: the EU's summer-time switch rule."""
    day = date(year, month, 31) if month == 10 else date(year, month, 31)
    while day.month != month:
        day -= timedelta(days=1)
    while day.weekday() != 6:
        day -= timedelta(days=1)
    return day


def frankfurt_offset_hours(moment: datetime) -> int:
    """+2 in European summer time, +1 otherwise.

    Computed from the EU rule — summer time runs from the last Sunday in March
    to the last Sunday in October, switching at 01:00 UTC — rather than from
    `zoneinfo`, which needs a tz database that is not present on every machine
    this runs on. The rule is legislated and fixed, and the tests pin both
    switch days.
    """
    utc = moment.astimezone(timezone.utc)
    start = datetime.combine(_last_sunday(utc.year, 3), datetime.min.time(), timezone.utc) \
        + timedelta(hours=1)
    end = datetime.combine(_last_sunday(utc.year, 10), datetime.min.time(), timezone.utc) \
        + timedelta(hours=1)
    return 2 if start <= utc < end else 1


def publication_instant(day: date) -> datetime:
    """`day`'s 16:00 Frankfurt publication time, as an aware UTC datetime.

    The same input always gives the same output, so a refetch, a restart or a
    replay reproduces the timestamp, the age and therefore the event identity
    (A-3). Nothing here reads a clock.
    """
    naive = datetime(day.year, day.month, day.day, PUBLICATION_HOUR_LOCAL, tzinfo=timezone.utc)
    # The offset is evaluated at the publication instant itself, so a day inside
    # the switch week is not pushed into the wrong side of it.
    offset = frankfurt_offset_hours(naive)
    return naive - timedelta(hours=offset)


def due_publication(now_utc: datetime, calendar: TargetCalendar) -> Optional[date]:
    """The newest publication whose 16:00 Frankfurt moment has passed, or None.

    Looks back at most ten days, which covers any run of closing days the
    published calendar contains, and **refuses** rather than guessing if the
    calendar does not cover the window.
    """
    day = now_utc.astimezone(timezone.utc).date()
    for _ in range(11):
        if not calendar.is_closing_day(day) and now_utc >= publication_instant(day):
            return day
        day -= timedelta(days=1)
    return None


@dataclass(frozen=True)
class EcbObservation:
    """One parsed row: the published date and the published decimal string."""

    day: date
    rate: str


def parse_csv(body: bytes, *, source_id: str = SOURCE_ID) -> EcbObservation:
    """The ECB's SDMX CSV, parsed strictly, or a whole-response rejection.

    **Whole-response, never best effort** (AD-5 §7.3): one unreadable field
    rejects the response, because a partially parsed publication is a value
    nobody authorized. The rate is taken as the **characters of the column**,
    never through a float, so the producer's digits — a trailing zero included —
    survive to the hash (AD-5 §4, L-C3).
    """
    def fault(reason: str) -> AdapterFault:
        return AdapterFault(FaultClass.CONTRACT_VIOLATION, reason, source_id=source_id)

    if not isinstance(body, (bytes, bytearray)):
        raise fault("body_not_bytes")
    if len(body) == 0:
        raise fault("empty_body")
    if len(body) > MAX_BODY_BYTES:
        raise fault("body_too_large")
    try:
        text = bytes(body).decode("utf-8")
    except UnicodeDecodeError:
        raise fault("body_not_utf8") from None
    lines = [line for line in text.replace("\r\n", "\n").split("\n") if line.strip() != ""]
    if len(lines) < 2:
        raise fault("no_data_row")
    header = [column.strip().strip('"') for column in lines[0].split(",")]
    for required in ("KEY", "TIME_PERIOD", "OBS_VALUE"):
        if required not in header:
            raise fault(f"missing_column_{required.lower()}")
    # Exactly one observation is expected: one pair, one publication. More than
    # one row means the request was not the one this adapter makes.
    if len(lines) > 2:
        raise fault("more_than_one_observation")
    values = [cell.strip().strip('"') for cell in lines[1].split(",")]
    if len(values) != len(header):
        raise fault("row_width_mismatch")
    row = dict(zip(header, values))
    if row["KEY"] != SERIES_KEY:
        raise fault("wrong_series_key")
    try:
        day = date.fromisoformat(row["TIME_PERIOD"])
    except ValueError:
        raise fault("unparsable_time_period") from None
    rate = row["OBS_VALUE"]
    # A decimal string: digits, one optional point, no sign, no exponent, no
    # thousands separator. Anything else is refused rather than normalized.
    if not rate or rate.count(".") > 1 or not rate.replace(".", "", 1).isdigit():
        raise fault("obs_value_not_a_decimal_string")
    return EcbObservation(day=day, rate=rate)


class EcbFxAdapter(Adapter):
    """`ecb.fx.reference`, pulled through an injected transport.

    One source, one pair, one daily figure. The state machine, the fault
    classification and the terminal path are the base class's, so this adapter
    reaches `failed_permanent` on exactly the classes every other adapter does.
    """

    def __init__(self, source_id: str = SOURCE_ID, *,
                 transport=None,
                 calendar: Optional[TargetCalendar] = None,
                 plausibility: Optional[dict] = None,
                 profile: SimulatedTimingProfile = SIMULATION_TIMING,
                 ledger=None,
                 jitter=None, jitter_seed: int = 0) -> None:
        super().__init__(source_id)
        self.calendar = calendar or TargetCalendar.load()
        # The approved bounds (D-G3-11). Decimal strings, compared as decimals;
        # a float would be the very round-trip AD-5 §4 forbids.
        bounds = plausibility or {"min": "0.50", "max": "2.00"}
        self.min_rate = str(bounds["min"])
        self.max_rate = str(bounds["max"])
        self.profile = profile
        self.backoff = BackoffPolicy(profile, jitter=jitter, seed=jitter_seed)
        self.breaker = CircuitBreaker(source_id, profile)
        self._transport = None
        if transport is not None:
            self.attach(transport)
        self.next_attempt_ms: Optional[int] = None
        self.last_decision = None
        # Ceiling state (D-G3-7). Counters, so a test asserts the ceiling rather
        # than trusting it.
        #
        # `ledger` is a **seam**, like the transport, and for the same reason:
        # this package writes no file (`tests/test_boundary.py`), and the one
        # exemption is a narrow owner amendment that is not ours to widen. An
        # injected ledger — `infra/ecb_fetch/ceiling_ledger.py`, outside every
        # build context — makes the counters durable, so a restart or a crash
        # loop cannot hand back a spent request, a spent retry or a spent
        # publication. With none they are process state, which is what every
        # synthetic path and every test uses.
        self.ledger = ledger
        stored = {} if self.ledger is None else self.ledger.load()
        self.requests_today = stored.get("requests_today", 0)
        self.request_day: Optional[date] = stored.get("request_day")
        self.retries_this_publication = stored.get("retries_this_publication", 0)
        self.fetched_publications: set = set(stored.get("fetched", ()))
        # A ledger that cannot be WRITTEN is as bad as one that cannot be read:
        # the counters would advance in memory and vanish on the next start,
        # which is the bypass again. Proved here, by writing back the state just
        # loaded, so a read-only mount or an unwritable directory fails **now**,
        # before any request exists, rather than after one has been spent.
        if self.ledger is not None:
            try:
                self._persist()
            except OSError as exc:
                raise LedgerNotWritable(
                    f"the ECB ceiling ledger is not writable ({exc.__class__.__name__}): "
                    "refusing to start, because a counter that cannot be stored cannot hold a "
                    "ceiling across a restart (D-G3-7)") from None
        self.transport_calls = 0
        self.suspended_reason: Optional[str] = None
        self.absence = ABSENCE_NONE
        self.deferrals: dict = {name: 0 for name in (
            DEFERRED_NOT_DUE, DEFERRED_ALREADY_FETCHED, DEFERRED_CLOSING_DAY,
            DEFERRED_BACKOFF, DEFERRED_BREAKER_OPEN, DEFERRED_DAILY_CEILING,
            DEFERRED_RETRY_CEILING, DEFERRED_SUSPENDED)}

    # ------------------------------------------------------------------ describe
    def describe(self) -> AdapterDescription:
        return AdapterDescription(
            adapter_id=ADAPTER_ID,
            transports=("scheduled",),
            event_types=("fx_rate",),
            subjects=SUBJECTS,
            required_registry_fields=REQUIRED_REGISTRY_FIELDS,
            emits_timestamp_basis="published",
            production_mode="poll",
        )

    # ----------------------------------------------------------------- transport
    def attach(self, transport) -> str:
        kind = assert_admissible(transport)
        self._transport = transport
        return kind

    @property
    def transport(self):
        return self._transport

    def _start(self, context: AdapterContext) -> None:
        if self._transport is None:
            raise AdapterFault(FaultClass.CONTRACT_VIOLATION, "no_transport_attached",
                               source_id=self.source_id)

    def _stop(self, *, deadline_ms: int = 2000) -> None:
        self._transport = None

    # ----------------------------------------------------------------- suspension
    def suspend(self, reason: str) -> None:
        """Stops the source and records why (W-A, L-C5).

        A throttle, a refusal or licensing evidence to the contrary suspends the
        source; stored history keeps its provenance and its gate reference, which
        is the store's business, not this adapter's.
        """
        self.suspended_reason = str(reason)

    def _persist(self) -> None:
        """Writes the ceiling counters, when a ledger is configured."""
        if self.ledger is None:
            return
        self.ledger.save(fetched=self.fetched_publications,
                         request_day=self.request_day,
                         requests_today=self.requests_today,
                         retries_this_publication=self.retries_this_publication)

    def _persist_or_suspend(self) -> None:
        """Persists after a request has already been made.

        The request is spent either way, so this cannot refuse it retroactively
        and must not discard a value that was validly fetched. It **suspends**
        instead: the source stops, so no further request is made against
        counters that are no longer durable, and the provider's own fault — if
        there was one — still reaches the caller unmasked.

        shortcut: the suspension itself is process state, so a disk that fills
        mid-run and a restart together can still refetch one publication. The
        construction-time writability probe makes that a narrow window — a disk
        that fills between two runs refuses at startup instead. Closing it
        needs the suspension stored, which is a store concern, not this
        adapter's.
        """
        try:
            self._persist()
        except OSError as exc:
            self.suspend(f"ceiling_ledger_unwritable_{exc.__class__.__name__}")

    def _count(self, name: str) -> None:
        self.deferrals[name] = self.deferrals.get(name, 0) + 1
        context = self._context
        if context is not None:
            context.metrics.increment("adapter_deferrals_total", source_id=self.source_id,
                                      reason=name)

    # ------------------------------------------------------------------- produce
    def _produce(self) -> Sequence[NormalizedObservation]:
        """One cycle: the gates, the request, the §7.3 judgement, the value.

        A refused cycle makes **no** request, so every ceiling genuinely costs
        nothing and `transport_calls` is the evidence.
        """
        context = self._context
        now_ms = context.now_ms()
        now_utc = datetime.fromtimestamp(now_ms / 1000.0, tz=timezone.utc)

        if self.suspended_reason is not None:
            self._count(DEFERRED_SUSPENDED)
            return ()
        if self._transport is None:
            raise AdapterFault(FaultClass.CONTRACT_VIOLATION, "no_transport_attached",
                               source_id=self.source_id)

        today = now_utc.date()
        # Expected absence (A-5, D-G3-8): **no NEW publication is due today**,
        # which is not an outage. The state is set for the display, and age
        # keeps running — the store's and the display's concern, deliberately
        # not corrected here.
        #
        # **It does not stop a fetch.** A closing day means nothing new was
        # published, not that nothing is available: on a Saturday, Friday's
        # publication is still the newest and may not have been fetched yet.
        # Returning here would have made a service started over a weekend
        # refuse to fetch at all until Monday, which is the opposite of what
        # A-5 says. `due_publication` is what decides what to ask for.
        closed = self.calendar.is_closing_day(today)
        if closed:
            self.absence = ABSENCE_EXPECTED
            self._count(DEFERRED_CLOSING_DAY)

        publication = due_publication(now_utc, self.calendar)
        if publication is None:
            self.absence = ABSENCE_EXPECTED
            self._count(DEFERRED_NOT_DUE)
            return ()
        if not closed:
            self.absence = ABSENCE_NONE

        # One fetch per publication (D-G3-7), counted against the publication
        # date and not against wall-clock time. With a ledger configured the set
        # is durable, so a restart cannot buy a second; without one it is
        # process state, which is all a synthetic path needs.
        if publication in self.fetched_publications:
            self._count(DEFERRED_ALREADY_FETCHED)
            return ()
        if self.retries_this_publication > MAX_RETRIES_PER_PUBLICATION:
            self._count(DEFERRED_RETRY_CEILING)
            return ()
        if self.request_day != today:
            self.request_day = today
            self.requests_today = 0
        if self.requests_today >= MAX_REQUESTS_PER_DAY:
            self._count(DEFERRED_DAILY_CEILING)
            return ()
        if not self.breaker.allow(now_ms):
            self._count(DEFERRED_BREAKER_OPEN)
            return ()
        if self.next_attempt_ms is not None and now_ms < self.next_attempt_ms:
            self.breaker.release_probe(now_ms)
            self._count(DEFERRED_BACKOFF)
            return ()

        # The spend is recorded BEFORE the request, so a crash mid-request still
        # spends it — and if it cannot be recorded, **no request is made**. The
        # in-memory counter is rolled back so it matches what is on disk, and
        # the fault is permanent: an unwritable ledger needs an operator, not a
        # retry loop against the provider.
        self.requests_today += 1
        try:
            self._persist()
        except OSError:
            self.requests_today -= 1
            raised = AdapterFault(FaultClass.CONTRACT_VIOLATION, "ceiling_ledger_unwritable",
                                  source_id=self.source_id)
            self.breaker.record_failure(now_ms)
            raise raised
        self.transport_calls += 1
        try:
            response = self._transport.fetch(path=SERIES_PATH, publication=publication.isoformat())
        except AdapterFault as fault:
            self._on_failure(now_ms, fault)
            raise
        except Exception as exc:  # noqa: BLE001
            # A transport client reports `reason`; anything without one is a
            # defect in the client, which is `internal`.
            reason = getattr(exc, "reason", None)
            if isinstance(reason, str) and reason:
                fault = AdapterFault(classify_client_failure(reason), reason,
                                     source_id=self.source_id)
            else:
                fault = AdapterFault(FaultClass.INTERNAL, type(exc).__name__,
                                     source_id=self.source_id)
            self._on_failure(now_ms, fault)
            raise fault from None

        observation = self._read(response, publication, now_ms)
        # Success: the breaker closes, the backoff resets and the publication is
        # marked fetched, so no second request for it can be made.
        self.breaker.record_success(now_ms)
        self.next_attempt_ms = None
        self.retries_this_publication = 0
        self.fetched_publications.add(publication)
        self._persist_or_suspend()
        return (observation,)

    def _on_failure(self, now_ms: int, fault: AdapterFault) -> None:
        """Records a fault, applies backoff, and suspends on a throttle."""
        self.retries_this_publication += 1
        self.breaker.record_failure(now_ms)
        # AD-5 §7.2 through the shared policy: a **permanent** class has no
        # backoff because it has no retry, so `next_attempt_ms` stays None and
        # the adapter goes to `failed_permanent` instead of waiting to repeat a
        # request that cannot succeed.
        decision = self.backoff.next_decision(fault.fault_class)
        self.last_decision = decision
        if decision.retry and decision.wait_ms is not None:
            self.next_attempt_ms = now_ms + int(decision.wait_ms)
        # W-A: a throttle or a refusal is a **suspension trigger**, not just
        # another retry. The provider documents no limit, so being throttled is
        # evidence the self-imposed ceiling was wrong, and the source stops.
        if fault.reason in ("rate_limited", "forbidden") or fault.reason.startswith("unexpected_status_4"):
            self.suspend(f"provider_{fault.reason}")
        # The retry counter is a ceiling too: a restart must not reset it.
        self._persist_or_suspend()

    def _read(self, response, publication: date, now_ms: int) -> NormalizedObservation:
        """The §7.3 judgement, then the value. No partial acceptance."""
        def fault(reason: str, fault_class=FaultClass.CONTRACT_VIOLATION) -> AdapterFault:
            return AdapterFault(fault_class, reason, source_id=self.source_id)

        status = getattr(response, "status", None)
        if not isinstance(status, int):
            raised = fault("no_status")
            self._on_failure(now_ms, raised)
            raise raised
        fault_class, reason = classify_status(status)
        if fault_class is not None:
            raised = AdapterFault(fault_class, reason, source_id=self.source_id)
            self._on_failure(now_ms, raised)
            raise raised
        # A transport that stopped at its body cap delivered a **partial**
        # response. AD-5 §7.3 makes that a whole-response rejection: a
        # truncated CSV whose first rows happen to parse would otherwise be
        # accepted as a value, which is exactly the partial acceptance the rule
        # exists to prevent. Checked before the content type, because a
        # truncated response's headers can be perfectly well formed.
        if getattr(response, "truncated", False):
            raised = fault("truncated_response")
            self._on_failure(now_ms, raised)
            raise raised
        content_type = (getattr(response, "content_type", "") or "").split(";")[0].strip().lower()
        if content_type != EXPECTED_CONTENT_TYPE:
            raised = fault("wrong_content_type")
            self._on_failure(now_ms, raised)
            raise raised
        try:
            parsed = parse_csv(getattr(response, "body", None), source_id=self.source_id)
        except AdapterFault as raised:
            self._on_failure(now_ms, raised)
            raise
        # The publication the adapter asked for is the one it must get. A
        # different date would otherwise be stored with this publication's
        # timestamp, which is a false provenance statement.
        if parsed.day != publication:
            raised = fault("wrong_publication_date")
            self._on_failure(now_ms, raised)
            raise raised
        if not self._plausible(parsed.rate):
            raised = fault("implausible_rate")
            self._on_failure(now_ms, raised)
            raise raised
        return self.normalize(parsed)

    def _plausible(self, rate: str) -> bool:
        """The approved 0.50 to 2.00 band, compared as decimals (D-G3-11).

        Wide enough for any plausible rate, narrow enough to reject a decimal
        shift or an inverted quote. Compared with `Fraction` rather than `float`
        so the comparison cannot be wrong at a boundary.
        """
        from fractions import Fraction

        def as_fraction(text: str) -> Fraction:
            whole, _, part = text.partition(".")
            return Fraction(int(whole or 0)) + (Fraction(int(part), 10 ** len(part)) if part else 0)

        value = as_fraction(rate)
        return as_fraction(self.min_rate) <= value <= as_fraction(self.max_rate)

    def normalize(self, parsed: EcbObservation) -> NormalizedObservation:
        """Format work only (AD-5 §4): the published string, and its timestamp.

        `source_timestamp_basis` is **`published`**, and the timestamp comes from
        the **publication date**, never from the clock: the `retrieved_at`
        fallback is forbidden for this source (A-3, D-G3-10), so there is no code
        path here that could reach for one.
        """
        instant = publication_instant(parsed.day)
        return NormalizedObservation(
            event_type="fx_rate",
            subject=SUBJECT,
            payload={
                "base_currency": "EUR",
                "quote_currency": "USD",
                "rate_type": "mid",
                # Carried through as received: unrounded, unscaled, uninverted,
                # never crossed (L-C3, X-2).
                "rate": parsed.rate,
                "publication_date": parsed.day.isoformat(),
            },
            source_timestamp_ms=int(instant.timestamp() * 1000),
            source_timestamp_basis="published",
            sequence=None,
        )
