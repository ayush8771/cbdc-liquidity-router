"""The GOV.UK bank-holidays adapter (Phase 3.6-L-partial S4).

**Authorized by the owner's approval of F-2A-1 option (i) and the S4 grant of
6 December 2026**, on the evidence of the two spent permissions: **Z-6**'s one
GET (`docs/PHASE3_36L_PARTIAL_PROGRESS.md` §9) and **G-TS1**'s one HEAD (§10.1).
The proposal is `docs/PHASE3_36L_F2A_TIMESTAMP_PROPOSAL.md`.

**The timestamp.** The provider publishes **no publication instant** — not in
the body (the field union over all 253 events is `{bunting, date, notes, title}`)
and not in the headers (**`Last-Modified` is absent**; `Date` is the CDN's
response time and `Age` dates a cache entry on one Fastly node). So this adapter
emits **`timestamp_basis: retrieved`**: `source_timestamp_ms` is **the instant
of our own successful fetch**, taken from the context clock and nothing else.
**No publication timestamp is invented, and the HTTP `Date`, `Age` and `ETag`
are never used as one.** The basis is permitted for **this one `source_id`
alone**, enforced in `registry.py` against a single literal.

**The event date is preserved separately**: each observation's payload carries
the holiday's own `date` verbatim as the provider published it, which is the
**subject matter**, never the publication instant.

**The `ETag` is a content identity and nothing more.** Z-6 and G-TS1 together
measured that it is the first 32 hex characters of the body's SHA-256, so it
identifies **which** content was served and never **when** it changed, and it
carries no freshness guarantee. It is recorded on the payload as
`content_identity` when the transport supplies one. **No change detection is
implemented**: this adapter does not compare ETags, does not skip a fetch on an
unchanged one, and makes no conditional request.

**Validation is strict and fail-closed.** Any deviation in the schema, the
division set, a date, or the coverage horizon is a **single
`contract_violation`** and **no observation is produced at all** — never a
partial batch.

**Nothing here ingests, stores, quarantines, displays or writes knowledge.** The
record stays inert by default (`GOVUK_BANK_HOLIDAYS_ADAPTER` off and
`CBDC_INGESTION_SOURCES` empty) and `REVIEW_REAL_INTAKE` stays off. The
event-envelope schema admits the `retrieved` basis for this one `source_id`
(F-2A-1 option (i), scoped in the schema's own `allOf` and in `registry.py`
against a single literal), so `cbdc_ingestion/govuk_intake.py` can build a real
envelope from these observations; **nothing in the running service calls it**,
and a person submits what it writes to stdout.

**The daily ceiling is durable only with a ledger.** With a `CeilingLedger`
injected (see `__init__`) `requests_today` survives a restart, so a crash loop
cannot hand back the day's single request. With `ledger=None` it is process
state, which every test and every synthetic path uses, and which is the
limitation the 7 December 2026 review recorded as finding 3.

**PROHIBITED, a term of the owner's X-2 grant of 7 December 2026
(`docs/PHASE3_36L_PARTIAL_EXIT.md` L-3): CONCURRENT OR SCHEDULED FETCHING.**
The ledger carries 3.3-L's own recorded shortcut — **no file lock** — so two
processes sharing one ledger each load a snapshot and overwrite the other's
counters, which is the restart bypass by another route; a scheduler repeats the
same hazard. **One hand-run process at a time**, as `run_single_fetch.py` is,
**until an exclusive lock exists that fails closed on a held lock.** Nothing in
the service schedules this adapter today, and the provider is reached only under
a named permission that the Compose overlay and
`infra/govuk_fetch/permission.py` both require.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from typing import Optional, Sequence

from .base import Adapter, AdapterContext, AdapterDescription, NormalizedObservation
from .ecb_fx import classify_client_failure
from .faults import AdapterFault, FaultClass
from .transport import assert_admissible

SOURCE_ID = "govuk.bank_holidays"
ADAPTER_ID = "govuk_bank_holidays"
EVENT_TYPE = "bank_holiday"

# The one URL, as a path. Not a template: no second resource can be requested
# by configuration.
RESOURCE_PATH = "/bank-holidays.json"
EXPECTED_CONTENT_TYPE = "application/json"
MAX_BODY_BYTES = 1 << 20

# The three divisions the Gate 3 record approves, exactly. A fourth key, or a
# missing one, is a contract violation rather than a partial read: the response
# is a single document and we either understand all of it or none.
DIVISIONS = ("england-and-wales", "scotland", "northern-ireland")
SUBJECTS = tuple((d,) for d in DIVISIONS)

# Each event's fields, exactly. Z-6 measured this set over all 253 events.
EVENT_FIELDS = ("title", "date", "notes", "bunting")

# L-G4's self-imposed ceiling, in code and not merely recorded in the registry:
# at most one request per calendar day. The provider documents no limit, and the
# absence of one is not permission.
MAX_REQUESTS_PER_DAY = 1

# Coverage: the response must cover the current year AND the next one, or it is
# refused. GOV.UK publishes a year or two ahead, so an uncovered year means the
# calendar has run out and a refusal is the only honest answer — the same shape
# as the ECB adapter's calendar-coverage refusal.
REQUIRED_COVERAGE_YEARS = 2

REQUIRED_REGISTRY_FIELDS = (
    "source_id", "transport", "provenance_class", "subjects", "event_types",
    "freshness_profile", "timestamp_basis", "dedup", "schedule",
    "endpoint", "egress_allowlist", "rate_limits", "gate3_decision_ref",
)

DEFERRED_DAILY_CEILING = "deferred_daily_ceiling"
DEFERRED_SUSPENDED = "deferred_suspended"


def _fault(reason: str, fault_class: FaultClass = FaultClass.CONTRACT_VIOLATION) -> AdapterFault:
    return AdapterFault(fault_class, reason, source_id=SOURCE_ID)


def _no_duplicate_keys(pairs: list) -> dict:
    """A duplicated JSON key is a refusal, not a last-one-wins silent pick."""
    seen: dict = {}
    for key, value in pairs:
        if key in seen:
            raise _fault("duplicate_json_key")
        seen[key] = value
    return seen


def _parse_day(text: object) -> date:
    """`YYYY-MM-DD` and nothing else. `date.fromisoformat` accepts more."""
    if not isinstance(text, str) or len(text) != 10 or text[4] != "-" or text[7] != "-":
        raise _fault("event_date_malformed")
    try:
        return date(int(text[0:4]), int(text[5:7]), int(text[8:10]))
    except ValueError:
        raise _fault("event_date_malformed") from None


def parse_payload(body: bytes, *, today: date) -> dict:
    """Strict validation of one response body. Returns `{division: [events]}`.

    Fail-closed: the first deviation raises, so a partially understood document
    yields **nothing**. The checks are the schema, the division set, every event's
    field set and types, the date format, duplicate dates within a division, and
    the coverage horizon.
    """
    if len(body) > MAX_BODY_BYTES:
        raise _fault("body_too_large")
    try:
        # Review finding 4, 7 December 2026. `json.loads` keeps the LAST of a
        # duplicated key, so `{"scotland": {...}, "scotland": {...}}` parsed
        # silently and the strict key-set checks below could not see it; a
        # duplicate is now a refusal. And CPython's decoder recurses, so a
        # deeply nested body raised RecursionError past these handlers instead
        # of being refused -- 1 MiB is ample room for thousands of levels.
        document = json.loads(body.decode("utf-8"), object_pairs_hook=_no_duplicate_keys)
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise _fault("body_not_json") from None
    except RecursionError:
        raise _fault("body_too_deeply_nested") from None
    if not isinstance(document, dict):
        raise _fault("document_not_an_object")
    if tuple(sorted(document)) != tuple(sorted(DIVISIONS)):
        raise _fault("division_set_unexpected")

    parsed: dict = {}
    for division in DIVISIONS:
        block = document[division]
        if not isinstance(block, dict) or tuple(sorted(block)) != ("division", "events"):
            raise _fault("division_block_unexpected")
        if block["division"] != division:
            raise _fault("division_slug_mismatch")
        events = block["events"]
        if not isinstance(events, list) or not events:
            raise _fault("division_has_no_events")
        seen: set = set()
        rows = []
        for event in events:
            if not isinstance(event, dict) or tuple(sorted(event)) != tuple(sorted(EVENT_FIELDS)):
                raise _fault("event_fields_unexpected")
            if not isinstance(event["title"], str) or not event["title"].strip():
                raise _fault("event_title_missing")
            if not isinstance(event["notes"], str):
                raise _fault("event_notes_not_a_string")
            if not isinstance(event["bunting"], bool):
                raise _fault("event_bunting_not_a_boolean")
            day = _parse_day(event["date"])
            # `dedup: within_run`: one division cannot hold one date twice.
            if day in seen:
                raise _fault("event_date_duplicated")
            seen.add(day)
            rows.append((day, event))
        years = {day.year for day, _event in rows}
        required = {today.year + offset for offset in range(REQUIRED_COVERAGE_YEARS)}
        if not required.issubset(years):
            # The calendar has run out. A refusal, never a silent short horizon.
            raise _fault("coverage_insufficient")
        parsed[division] = rows
    return parsed


class GovUkBankHolidaysAdapter(Adapter):
    """One resource, one event type, one request per calendar day."""

    def __init__(self, source_id: str = SOURCE_ID, ledger=None) -> None:
        super().__init__(source_id)
        self._transport = None
        self.transport_calls = 0
        # `ledger` is a SEAM, exactly as the ECB adapter's is and for the same
        # reasons: this package writes no file (`tests/test_boundary.py`), so
        # the implementation lives outside it in
        # `infra/ecb_fetch/ceiling_ledger.py`. With one configured the L-G4
        # ceiling is DURABLE -- a restart or a crash loop cannot hand back a
        # spent request. With none it is process state, which is what every
        # test and every synthetic path uses, and which is the limitation the
        # 7 December 2026 review recorded as finding 3.
        self.ledger = ledger
        stored = {} if ledger is None else ledger.load()
        self.requests_today = stored.get("requests_today", 0)
        self._request_day: Optional[date] = stored.get("request_day")
        self.suspended_reason: Optional[str] = None
        self.deferrals: dict = {DEFERRED_DAILY_CEILING: 0, DEFERRED_SUSPENDED: 0}
        # A ledger that cannot be WRITTEN is as bad as one that cannot be read:
        # the counter would advance in memory and vanish on the next start,
        # which is the bypass again. Proved by writing back the state just
        # loaded, so an unwritable path fails NOW, before a request exists.
        if ledger is not None:
            try:
                self._persist()
            except OSError as exc:
                raise _fault(f"ceiling_ledger_unwritable_{exc.__class__.__name__}")

    def _persist(self) -> None:
        """Writes the ceiling counter, when a ledger is configured.

        `fetched` and `retries_this_publication` are the ECB adapter's own
        counters and are not this source's: it fetches on a calendar day, not
        per publication, and makes no retry. They are written as empty and zero
        so one ledger class serves both, and this source keeps its OWN file.
        """
        if self.ledger is None:
            return
        self.ledger.save(fetched=(), request_day=self._request_day,
                         requests_today=self.requests_today,
                         retries_this_publication=0)

    # ------------------------------------------------------------------ describe
    def describe(self) -> AdapterDescription:
        return AdapterDescription(
            adapter_id=ADAPTER_ID,
            transports=("scheduled",),
            event_types=(EVENT_TYPE,),
            subjects=SUBJECTS,
            required_registry_fields=REQUIRED_REGISTRY_FIELDS,
            emits_timestamp_basis="retrieved",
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
            raise _fault("no_transport_attached")

    def _stop(self, *, deadline_ms: int = 2000) -> None:
        self._transport = None

    def suspend(self, reason: str) -> None:
        """Stops making requests, without pretending the source is healthy."""
        self.suspended_reason = str(reason)

    # ------------------------------------------------------------------- produce
    def _produce(self) -> Sequence[NormalizedObservation]:
        context = self._context
        now = datetime.fromtimestamp(context.clock.now_ms() / 1000, tz=timezone.utc)
        if self.suspended_reason is not None:
            self.deferrals[DEFERRED_SUSPENDED] += 1
            return ()
        # Review finding 3, 7 December 2026: only a day that ADVANCES resets the
        # counter. `!=` reset it on a clock that went backwards too, so a
        # rollback -- an NTP step, a container clock, a test clock reused --
        # bought another request on a day whose ceiling was already spent.
        if self._request_day is None or now.date() > self._request_day:
            self._request_day = now.date()
            self.requests_today = 0
            try:
                self._persist()
            except OSError as exc:
                self.suspend(f"ceiling_ledger_unwritable_{exc.__class__.__name__}")
                return ()
        if self.requests_today >= MAX_REQUESTS_PER_DAY:
            self.deferrals[DEFERRED_DAILY_CEILING] += 1
            return ()

        self.requests_today += 1
        # BEFORE the request, so a crash during one still spends it.
        try:
            self._persist()
        except OSError as exc:
            self.suspend(f"ceiling_ledger_unwritable_{exc.__class__.__name__}")
            self.requests_today -= 1
            raise _fault("ceiling_ledger_unwritable")
        self.transport_calls += 1
        try:
            response = self._transport.fetch(path=RESOURCE_PATH)
        except Exception as exc:  # the client's own failure type is not imported here
            reason = getattr(exc, "reason", None) or type(exc).__name__
            raise AdapterFault(classify_client_failure(str(reason)), str(reason),
                               source_id=SOURCE_ID) from None
        return self._read(response, now)

    def _read(self, response, now: datetime) -> Sequence[NormalizedObservation]:
        if getattr(response, "status", None) != 200:
            raise _fault(f"unexpected_status_{getattr(response, 'status', 'none')}",
                         FaultClass.PROVIDER_UNAVAILABLE)
        if getattr(response, "truncated", False):
            # A truncated prefix that happens to parse is the 3.7-L defect.
            raise _fault("response_truncated")
        content_type = (getattr(response, "content_type", "") or "").split(";")[0].strip()
        if content_type != EXPECTED_CONTENT_TYPE:
            raise _fault("unexpected_content_type")
        parsed = parse_payload(response.body, today=now.date())
        return self.normalize(parsed, now, getattr(response, "etag", None))

    # ----------------------------------------------------------------- normalize
    def normalize(self, parsed: dict, retrieved_at: datetime,
                  etag: Optional[str] = None) -> Sequence[NormalizedObservation]:
        """One observation per holiday, timestamped with OUR retrieval instant.

        `source_timestamp_basis` is **`retrieved`** (F-2A-1 option (i)): the
        provider gives no publication instant, so the only honest timestamp is
        when we fetched. The holiday's own date is carried in the payload, as the
        subject matter it is.
        """
        retrieved_ms = int(retrieved_at.timestamp() * 1000)
        observations = []
        for division in DIVISIONS:
            for day, event in parsed[division]:
                payload = {
                    "division": division,
                    "date": event["date"],          # verbatim, as published
                    "title": event["title"],
                    "notes": event["notes"],
                    "bunting": event["bunting"],
                    "retrieved_at": retrieved_at.isoformat(),
                }
                if etag is not None:
                    # Content identity only: which content was served, never when
                    # it changed and no freshness guarantee.
                    payload["content_identity"] = str(etag)
                observations.append(NormalizedObservation(
                    event_type=EVENT_TYPE,
                    subject=(division,),
                    payload=payload,
                    source_timestamp_ms=retrieved_ms,
                    source_timestamp_basis="retrieved",
                ))
                del day  # parsed for validation; the published string is carried
        return tuple(observations)
