"""Phase 3.6-L-partial S4: the GOV.UK bank-holidays adapter.

**No network and no provider data.** Every document here is the synthetic
fixture of `tests/govuk_fixture.py`, in the shape Z-6 measured. The check
against the real stored response is `infra/govuk_fetch/verify_adapter_offline.py`,
which reads it from local secure storage outside Git and is not part of this
suite.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone

import pytest
from cbdc_ingestion.adapters.base import TIMESTAMP_BASES
from cbdc_ingestion.adapters.context import (AdapterContext, CancellationSignal,
                                             NullMetrics)
from cbdc_ingestion.adapters.faults import AdapterFault, FaultClass
from cbdc_ingestion.adapters.govuk_bank_holidays import (DIVISIONS, EVENT_TYPE,
                                                         DEFERRED_DAILY_CEILING,
                                                         DEFERRED_SUSPENDED,
                                                         MAX_REQUESTS_PER_DAY,
                                                         RESOURCE_PATH, SOURCE_ID,
                                                         GovUkBankHolidaysAdapter,
                                                         parse_payload)
from cbdc_ingestion.adapters.registry import (RETRIEVED_BASIS_SOURCE_ID,
                                              load_registry)

from tests.govuk_fixture import FakeGovUk, FakeResponse, body, document

TODAY = date(2026, 12, 6)
NOW = datetime(2026, 12, 6, 15, 0, 0, tzinfo=timezone.utc)
YEARS = (2026, 2027)


class _Clock:
    def __init__(self, moment: datetime) -> None:
        self.moment = moment

    def now_ms(self) -> int:
        return int(self.moment.timestamp() * 1000)


class _Sink:
    def __init__(self) -> None:
        self.observations: list = []
        self.quarantine: list = []
        self.faults: list = []

    def publish(self, channel: str, item) -> None:
        getattr(self, channel).append(item)


def _running(steps=None, moment: datetime = NOW):
    adapter = GovUkBankHolidaysAdapter()
    transport = FakeGovUk(steps=steps or [lambda path: FakeResponse(body=body(years=YEARS))])
    adapter.attach(transport)
    context = AdapterContext(source_id=SOURCE_ID, clock=_Clock(moment), sink=_Sink(),
                             cancellation=CancellationSignal(), metrics=NullMetrics())
    adapter.start(context)
    return adapter, transport


# ------------------------------------------------------------------ the timestamp
def test_the_basis_is_retrieved_and_the_timestamp_is_our_fetch_instant():
    adapter, _ = _running()
    items = adapter.produce()
    assert items
    for item in items:
        assert item.source_timestamp_basis == "retrieved"
        assert item.source_timestamp_ms == int(NOW.timestamp() * 1000)


def test_the_event_date_is_preserved_separately_and_verbatim():
    """The holiday's date is the subject matter, never the publication instant."""
    adapter, _ = _running()
    items = adapter.produce()
    published = {d: [e["date"] for e in document(YEARS)[d]["events"]] for d in DIVISIONS}
    for division in DIVISIONS:
        got = [i.payload["date"] for i in items if i.subject == (division,)]
        assert got == published[division]
    # And it is not confused with the timestamp.
    assert all(i.payload["retrieved_at"] == NOW.isoformat() for i in items)


def test_only_this_one_source_may_emit_retrieved():
    assert RETRIEVED_BASIS_SOURCE_ID == SOURCE_ID
    assert "retrieved" in TIMESTAMP_BASES
    records = {r.source_id: r for r in load_registry().records}
    assert records[SOURCE_ID].timestamp_basis == "retrieved"
    # The ECB record is untouched, and so is its never-live profile.
    assert records["ecb.fx.reference"].timestamp_basis == "published"
    assert records["ecb.fx.reference"].freshness_profile.live_max_age_ms is None
    assert records[SOURCE_ID].freshness_profile.live_max_age_ms is None


def test_the_record_and_the_description_agree():
    """A mismatch is a startup failure, so the two must be checked together."""
    description = GovUkBankHolidaysAdapter().describe()
    record = {r.source_id: r for r in load_registry().records}[SOURCE_ID]
    assert description.emits_timestamp_basis == record.timestamp_basis == "retrieved"
    assert description.event_types == (EVENT_TYPE,) == tuple(record.event_types)


def test_a_published_basis_is_refused_for_this_source():
    """The record may not claim a publication instant the provider never gives."""
    from pathlib import Path

    from cbdc_ingestion.adapters.registry import RegistryInvalid, parse_record
    path = (Path(__file__).resolve().parents[1] / "cbdc_ingestion" / "registry"
            / "sources.json")
    raw = json.loads(path.read_text(encoding="utf-8"))
    record = next(r for r in raw["sources"] if r["source_id"] == SOURCE_ID)
    record["timestamp_basis"] = "published"
    with pytest.raises(RegistryInvalid, match="retrieved"):
        parse_record(record)
    # And no other real record may adopt `retrieved`.
    ecb = next(r for r in raw["sources"] if r["source_id"] == "ecb.fx.reference")
    ecb["timestamp_basis"] = "retrieved"
    with pytest.raises(RegistryInvalid, match="published"):
        parse_record(ecb)


# ------------------------------------------------------------------ the ETag
def test_the_etag_is_recorded_as_content_identity_only():
    adapter, _ = _running()
    items = adapter.produce()
    assert all(i.payload["content_identity"].startswith("W/") for i in items)
    # It is never a timestamp, and the adapter implements no change detection:
    # a second day's fetch happens regardless of an unchanged ETag.
    adapter2, transport = _running(moment=NOW)
    adapter2.produce()
    adapter2._context.clock.moment = NOW.replace(day=7)
    adapter2.produce()
    assert transport.calls == [RESOURCE_PATH, RESOURCE_PATH]


def test_a_response_without_an_etag_still_produces():
    adapter, _ = _running(steps=[lambda path: FakeResponse(body=body(years=YEARS), etag=None)])
    items = adapter.produce()
    assert items and all("content_identity" not in i.payload for i in items)


# ------------------------------------------------------- strict, fail-closed schema
@pytest.mark.parametrize("mutate,reason", [
    (lambda d: d.pop("scotland"), "division_set_unexpected"),
    (lambda d: d.update({"wales": d["scotland"]}), "division_set_unexpected"),
    (lambda d: d["scotland"].update({"extra": 1}), "division_block_unexpected"),
    (lambda d: d["scotland"].update({"division": "alba"}), "division_slug_mismatch"),
    (lambda d: d["scotland"].update({"events": []}), "division_has_no_events"),
    (lambda d: d["scotland"]["events"][0].update({"extra": 1}), "event_fields_unexpected"),
    (lambda d: d["scotland"]["events"][0].pop("notes"), "event_fields_unexpected"),
    (lambda d: d["scotland"]["events"][0].update({"title": "  "}), "event_title_missing"),
    (lambda d: d["scotland"]["events"][0].update({"notes": None}), "event_notes_not_a_string"),
    (lambda d: d["scotland"]["events"][0].update({"bunting": "true"}),
     "event_bunting_not_a_boolean"),
    (lambda d: d["scotland"]["events"][0].update({"date": "2026-1-1"}), "event_date_malformed"),
    (lambda d: d["scotland"]["events"][0].update({"date": "2026-02-30"}), "event_date_malformed"),
    (lambda d: d["scotland"]["events"][1].update({"date": d["scotland"]["events"][0]["date"]}),
     "event_date_duplicated"),
])
def test_every_schema_deviation_is_one_contract_violation_and_yields_nothing(mutate, reason):
    broken = document(YEARS)
    mutate(broken)
    with pytest.raises(AdapterFault) as caught:
        parse_payload(json.dumps(broken).encode("utf-8"), today=TODAY)
    assert caught.value.reason == reason
    assert caught.value.fault_class is FaultClass.CONTRACT_VIOLATION


@pytest.mark.parametrize("raw,reason", [
    (b"not json", "body_not_json"),
    (b"[]", "document_not_an_object"),
    (b"\xff\xfe", "body_not_json"),
])
def test_a_body_that_is_not_the_document_is_refused(raw, reason):
    with pytest.raises(AdapterFault) as caught:
        parse_payload(raw, today=TODAY)
    assert caught.value.reason == reason


def test_an_oversized_body_is_refused_before_parsing():
    with pytest.raises(AdapterFault) as caught:
        parse_payload(b"{" + b" " * (1 << 20), today=TODAY)
    assert caught.value.reason == "body_too_large"


def test_coverage_short_of_the_next_year_is_a_refusal():
    """GOV.UK publishes a year or two ahead; a run-out calendar is refused."""
    with pytest.raises(AdapterFault) as caught:
        parse_payload(body(years=(2026,)), today=TODAY)
    assert caught.value.reason == "coverage_insufficient"
    # And the current year alone missing is equally a refusal.
    with pytest.raises(AdapterFault):
        parse_payload(body(years=(2027, 2028)), today=TODAY)
    # Two covered years pass, and a longer horizon passes too.
    assert parse_payload(body(years=(2026, 2027, 2028)), today=TODAY)


def test_a_valid_document_produces_one_observation_per_event():
    adapter, _ = _running()
    items = adapter.produce()
    expected = sum(len(block["events"]) for block in document(YEARS).values())
    assert len(items) == expected
    assert {i.subject for i in items} == {(d,) for d in DIVISIONS}
    assert all(i.event_type == EVENT_TYPE for i in items)


# ------------------------------------------------------------- transport failures
@pytest.mark.parametrize("response,reason", [
    (FakeResponse(status=503), "unexpected_status_503"),
    (FakeResponse(truncated=True), "response_truncated"),
    (FakeResponse(content_type="text/html"), "unexpected_content_type"),
])
def test_a_bad_response_produces_nothing(response, reason):
    adapter, _ = _running(steps=[lambda path: response])
    assert adapter.produce() == ()
    assert adapter.last_fault is not None and adapter.last_fault.reason == reason


def test_the_daily_ceiling_allows_one_request_per_calendar_day():
    adapter, transport = _running()
    assert MAX_REQUESTS_PER_DAY == 1
    assert adapter.produce()
    assert adapter.produce() == ()          # the ceiling, not a fault
    assert adapter.last_fault is None
    assert adapter.deferrals["deferred_daily_ceiling"] == 1
    adapter._context.clock.moment = NOW.replace(day=7)
    assert adapter.produce()
    assert transport.calls == [RESOURCE_PATH, RESOURCE_PATH]


def test_a_suspended_adapter_makes_no_request():
    adapter, transport = _running()
    adapter.suspend("owner_instruction")
    assert adapter.produce() == ()
    assert transport.calls == []
    assert adapter.deferrals["deferred_suspended"] == 1


def test_the_adapter_asks_for_one_path_and_nothing_else():
    adapter, transport = _running()
    adapter.produce()
    assert transport.calls == ["/bank-holidays.json"]


# ------------------------------- review findings 3 and 4, 7 December 2026

def test_a_clock_that_goes_backwards_does_not_buy_another_request():
    """Finding 3: the counter resets only when the day ADVANCES."""
    adapter, transport = _running(steps=[lambda path: FakeResponse(body=body(years=YEARS))] * 4)
    assert adapter.produce()
    assert transport.calls == [RESOURCE_PATH]
    # Same day: the ceiling defers, as it always did.
    assert adapter.produce() == ()
    # Backwards a day: this used to reset the counter and fetch again.
    adapter._context.clock.moment = NOW.replace(day=5)
    assert adapter.produce() == ()
    assert transport.calls == [RESOURCE_PATH], "a rollback bought a second request"
    assert adapter.deferrals[DEFERRED_DAILY_CEILING] == 2
    # Forwards: a genuinely new day still gets its request.
    adapter._context.clock.moment = NOW.replace(day=7)
    assert adapter.produce()
    assert transport.calls == [RESOURCE_PATH, RESOURCE_PATH]


def test_a_duplicated_division_key_is_refused_not_last_one_wins():
    """Finding 4: `json.loads` kept the last of a duplicated key, silently."""
    one = json.dumps(document(YEARS))
    # Two "scotland" members in one object: valid JSON, invalid document.
    doubled = one.replace('"scotland":', '"scotland": {"division": "scotland", '
                          '"events": []}, "scotland":', 1).encode("utf-8")
    with pytest.raises(AdapterFault) as raised:
        parse_payload(doubled, today=NOW.date())
    assert raised.value.reason == "duplicate_json_key"


def test_a_deeply_nested_body_is_a_refusal_not_a_recursion_error():
    """Finding 4: CPython's decoder recurses; RecursionError escaped unclassified."""
    deep = (b"[" * 200_000) + (b"]" * 200_000)
    with pytest.raises(AdapterFault) as raised:
        parse_payload(deep[: (1 << 20)], today=NOW.date())
    # Either refusal is correct and neither is a crash: the ceiling catches a
    # body this size first, and the recursion guard catches one that fits.
    assert raised.value.reason in ("body_too_large", "body_not_json",
                                  "body_too_deeply_nested")


def test_a_nesting_depth_that_fits_the_ceiling_is_still_a_clean_refusal():
    deep = (b"[" * 40_000) + (b"]" * 40_000)
    assert len(deep) < (1 << 20)
    with pytest.raises(AdapterFault) as raised:
        parse_payload(deep, today=NOW.date())
    assert raised.value.reason in ("body_not_json", "body_too_deeply_nested")


# ------------- finding 3's other half: the ceiling across a RESTART

_LEDGER_MODULE = []


def _ledger_module():
    """The real `infra/ecb_fetch/ceiling_ledger.py`, loaded ONCE.

    Once matters: re-executing it would give a second, distinct
    `LedgerUnreadable` class, and `pytest.raises` would not catch the one the
    other instance throws.
    """
    if not _LEDGER_MODULE:
        import importlib.util
        from pathlib import Path

        source = Path(__file__).resolve().parents[3] / "infra" / "ecb_fetch" / "ceiling_ledger.py"
        spec = importlib.util.spec_from_file_location("ceiling_ledger_for_test", source)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        _LEDGER_MODULE.append(module)
    return _LEDGER_MODULE[0]


def _ledger(path, label="GOV.UK"):
    module = _ledger_module()
    return module.CeilingLedger(path, label), module


def test_a_configured_ledger_holds_the_ceiling_across_a_restart(tmp_path):
    """Finding 3: without one, `requests_today` is process state and a restart
    hands the day's single request straight back."""
    path = tmp_path / "govuk-ceiling.json"
    first, _ = _ledger(path)
    adapter, transport = _running(steps=[lambda p: FakeResponse(body=body(years=YEARS))] * 3)
    adapter.ledger = first
    adapter._persist()
    assert adapter.produce()
    assert transport.calls == [RESOURCE_PATH]
    assert adapter.requests_today == 1

    # A NEW adapter, as a restart gives: same ledger file, same day.
    second, _ = _ledger(path)
    restarted = GovUkBankHolidaysAdapter(ledger=second)
    assert restarted.requests_today == 1
    assert restarted._request_day == NOW.date()
    restarted.attach(FakeGovUk(steps=[lambda p: FakeResponse(body=body(years=YEARS))]))
    restarted.start(AdapterContext(source_id=SOURCE_ID, clock=_Clock(NOW), sink=_Sink(),
                                   cancellation=CancellationSignal(), metrics=NullMetrics()))
    assert restarted.produce() == (), "the restart handed back a spent request"
    assert restarted.deferrals[DEFERRED_DAILY_CEILING] == 1
    assert restarted.transport.calls == []


def test_without_a_ledger_the_ceiling_is_process_state_only(tmp_path):
    """The recorded limitation, pinned so it cannot change unnoticed."""
    adapter, _ = _running()
    assert adapter.ledger is None
    assert adapter.produce()
    restarted, transport = _running()
    assert restarted.requests_today == 0
    assert restarted.produce(), "a ledger-less restart does NOT hold the ceiling"
    assert transport.calls == [RESOURCE_PATH]


def test_the_counter_is_written_BEFORE_the_request(tmp_path):
    """A crash during a request must still spend it."""
    path = tmp_path / "govuk-ceiling.json"
    ledger, _ = _ledger(path)
    adapter, _ = _running(steps=[lambda p: (_ for _ in ()).throw(RuntimeError("died mid-request"))])
    adapter.ledger = ledger
    adapter._persist()
    # `produce()` swallows the fault deliberately, so one bad poll cannot end
    # the whole tick; the point here is what reached the ledger first.
    assert adapter.produce() == ()
    import json as _json
    stored = _json.loads(path.read_text(encoding="utf-8"))
    assert stored["requests_today"] == 1, "a crashed request was not spent"


def test_an_unwritable_ledger_refuses_rather_than_running_uncounted(tmp_path):
    """A counter that cannot be stored cannot hold a ceiling."""
    path = tmp_path / "nope"
    path.mkdir()                      # a directory where the file must go
    ledger, module = _ledger(path / "x" / "y")
    (path / "x").write_text("not a directory", encoding="utf-8")
    # It must refuse, by whichever path the OS surfaces the bad location:
    # on Linux load() hits NotADirectoryError and raises LedgerUnreadable; on
    # Windows load() returns {} and _persist() then raises AdapterFault
    # (ceiling_ledger_unwritable). Either is the refusal this test wants; the
    # original union omitted LedgerUnreadable, which is the Linux/CI outcome.
    with pytest.raises((AdapterFault, module.LedgerUnreadable, OSError)):
        GovUkBankHolidaysAdapter(ledger=ledger)


def test_the_ledger_refusal_names_this_source_not_the_ECB(tmp_path):
    """One ledger class, two adapters: a refusal must not mislabel the source."""
    path = tmp_path / "corrupt.json"
    path.write_text("{ not json", encoding="utf-8")
    ledger, module = _ledger(path)
    with pytest.raises(module.LedgerUnreadable) as raised:
        ledger.load()
    assert "GOV.UK ceiling ledger" in str(raised.value)
    # And the default is unchanged, so every ECB message is what it was.
    default, _ = _ledger(path, label="ECB")
    with pytest.raises(module.LedgerUnreadable) as ecb:
        default.load()
    assert "ECB ceiling ledger" in str(ecb.value)


# ------------- finding 5: suspension is NOT reflected in the state machine

def test_a_suspended_adapter_still_reports_running_which_is_the_LIMITATION():
    """Review finding 5, 7 December 2026 — a DEFERRED limitation, pinned here.

    `suspend()` stops requests and records why, but the state machine stays
    `running`, so a suspended source does not report as unhealthy. Every fix is
    outside the 3.6-L-partial authorization: a transition to `degraded` moves
    what the internal status machine reports, which §5 excludes, and a new
    `suspended` state is AD-9 work that 3.3-L's N-5 already records as missing.
    **The same is true of the ECB adapter**, so this is not specific to this
    source.

    What bounds it: `adapter.state` has NO wire, response or display surface in
    this slice -- `service.py` logs it once at start-up and `SourceStatus` is a
    separate `SourcePipeline` construct -- and `suspended_reason` and the
    `deferred_suspended` counter DO carry the truth for anything reading the
    adapter itself.

    This test exists so the behaviour cannot change unnoticed: if a later
    change makes suspension visible in `state`, this fails and the limitation
    is re-read rather than silently resolved.
    """
    adapter, transport = _running(steps=[lambda p: FakeResponse(body=body(years=YEARS))] * 2)
    assert adapter.produce()                      # `starting` -> `running`
    assert adapter.state == "running"
    adapter.suspend("licensing_evidence_to_the_contrary")

    # The misleading half, recorded:
    assert adapter.state == "running", "suspension now moves the state: re-read finding 5"

    # The truthful half, which is what an operator reading the adapter sees:
    assert adapter.suspended_reason == "licensing_evidence_to_the_contrary"
    adapter._context.clock.moment = NOW.replace(day=8)   # past the daily ceiling
    assert adapter.produce() == ()
    assert adapter.deferrals[DEFERRED_SUSPENDED] == 1
    assert transport.calls == [RESOURCE_PATH], "a suspended adapter made a second request"


def test_the_no_concurrency_prohibition_is_recorded_where_an_implementer_hits_it():
    """X-2's operating prohibition, 7 December 2026 (exit record L-3).

    The ledger has no file lock, so concurrent or scheduled fetching is
    PROHIBITED until one exists. A prohibition only in a document is a
    prohibition nobody reads, so it lives in the adapter's own docstring too,
    and this asserts it is still there -- and that the ledger module still
    carries the shortcut the prohibition exists for.
    """
    from pathlib import Path

    import cbdc_ingestion.adapters.govuk_bank_holidays as module

    doc = module.__doc__ or ""
    assert "PROHIBITED" in doc and "CONCURRENT OR SCHEDULED FETCHING" in doc
    assert "no file lock" in doc
    assert "exclusive lock" in doc

    ledger_source = (Path(__file__).resolve().parents[3] / "infra" / "ecb_fetch"
                     / "ceiling_ledger.py").read_text(encoding="utf-8")
    assert "shortcut: no file lock" in ledger_source, \
        "the ledger's no-lock shortcut is gone: if a lock now exists, lift the prohibition"


def test_the_service_REFUSES_to_schedule_this_adapter_which_is_the_real_control():
    """The prohibition's factual basis, asserted rather than written in prose.

    The service's tick loop IS a scheduler: `_tick_adapters` calls `produce()`
    on every started adapter once a cycle. So "nothing schedules it" is true
    only because `_start_adapters` REFUSES every non-synthetic record outright
    -- a start-up failure that names 3.6-L-partial -- so selecting this source
    can never put it on that loop. That refusal is the control behind X-2's
    prohibition, and this test is what notices if it is relaxed.

    Source level deliberately: reaching the refusal for real needs a registry,
    a store and a clock, and the refusal is one `raise` whose condition is what
    matters.
    """
    from pathlib import Path

    source = (Path(__file__).resolve().parents[1] / "cbdc_ingestion"
              / "service.py").read_text(encoding="utf-8")
    plain = [line for line in source.splitlines()
             if not line.strip().startswith("#")]
    code = chr(10).join(plain)
    assert "if not record.is_synthetic:" in code, (
        "the service no longer refuses real records: X-2's prohibition now needs a lock")
    assert "no real source runs in this service" in code
    assert "def _tick_adapters" in code
    assert "for adapter, pipeline in self._pipelines" in code
