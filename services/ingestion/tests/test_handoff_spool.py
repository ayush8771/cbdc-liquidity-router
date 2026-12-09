"""Phase 3.4-S3 acceptance criteria C1 to C6: the durable handoff spool and
`GET /v2/events` (docs/PHASE3_34S3_AUTHORIZATION.md §4).

Synthetic only, host loopback inside the test, no provider and no credential.
Every age bound runs on the injected clock; nothing waits.
"""
from __future__ import annotations

import json
import threading
import urllib.error
import urllib.request

import pytest

from cbdc_ingestion.clock import ManualClock
from cbdc_ingestion.http_api import EVENTS_PATH, HANDOFF_PROTOCOL_VERSION, make_server
from cbdc_ingestion.service import IngestionService
from cbdc_ingestion.spool import ACK_FILE, SPOOL_FILE, HandoffSpool, SpoolFull
from cbdc_ingestion import spool as spool_module

START_MS = 1_764_000_000_000


def envelope(event_id: str, rate: str = "1.2345") -> dict:
    return {"event_id": event_id, "event_type": "fx_rate",
            "payload": {"base_currency": "USD", "quote_currency": "INR",
                        "rate": rate, "rate_type": "mid"},
            "validation": {"status": "validated", "reasons": []}}


def spool_at(tmp_path, clock=None, **bounds) -> HandoffSpool:
    return HandoffSpool(str(tmp_path / "spool"), clock=clock or ManualClock(START_MS), **bounds)


# ------------------------------------------------------------------------- C1

def test_c1_entries_survive_a_restart(tmp_path):
    first = spool_at(tmp_path)
    positions = [first.append(envelope(f"e{i}")) for i in range(3)]
    assert positions == [1, 2, 3]

    # A new spool over the same directory: a restart, with nothing in memory.
    reopened = spool_at(tmp_path)
    assert [e.position for e in reopened.page()] == [1, 2, 3]
    assert [e.event_id for e in reopened.page()] == ["e0", "e1", "e2"]
    assert reopened.next_position == 4, "positions do not restart"
    assert reopened.append(envelope("e3")) == 4


def test_c1_acknowledged_entries_do_not_come_back_after_a_restart(tmp_path):
    first = spool_at(tmp_path)
    for i in range(4):
        first.append(envelope(f"e{i}"))
    assert first.acknowledge(2) == 2

    reopened = spool_at(tmp_path)
    assert [e.position for e in reopened.page()] == [3, 4]
    assert reopened.acknowledged == 2


# ------------------------------------------------------------------------- C2

def test_c2_a_torn_trailing_record_is_discarded_and_the_rest_served(tmp_path):
    spool = spool_at(tmp_path)
    for i in range(3):
        spool.append(envelope(f"e{i}"))

    # A crash in the middle of an append: a line with no newline, and only part
    # of its JSON.
    path = tmp_path / "spool" / SPOOL_FILE
    with open(path, "a", encoding="utf-8", newline="\n") as handle:
        handle.write('{"position":4,"at_ms":1,"event_id":"e3","envel')

    reopened = spool_at(tmp_path)
    served = reopened.page()
    assert [e.position for e in served] == [1, 2, 3], "every complete record is kept"
    assert reopened.counters()["torn_records"] == 1
    # The torn record was never half-served, and the file now holds only whole ones.
    assert path.read_text(encoding="utf-8").count("\n") == 3
    assert reopened.append(envelope("e4")) == 4


def test_c2_a_corrupt_middle_record_is_counted_not_served(tmp_path):
    spool = spool_at(tmp_path)
    spool.append(envelope("e0"))
    path = tmp_path / "spool" / SPOOL_FILE
    with open(path, "a", encoding="utf-8", newline="\n") as handle:
        handle.write('{"position":2,"at_ms":1}\n')  # no event_id, no envelope
        handle.write(json.dumps({"position": 3, "at_ms": 1, "event_id": "e2",
                                 "envelope": envelope("e2")}) + "\n")

    reopened = spool_at(tmp_path)
    assert [e.position for e in reopened.page()] == [1, 3]
    assert reopened.counters()["torn_records"] == 1


# ------------------------------------------------------------------------- C3
# Revised 3 December 2026: the bounds apply BACKPRESSURE and discard nothing.
# A durably spooled, unacknowledged entry is never dropped for a bound.

def test_c3_the_count_bound_refuses_the_append_and_keeps_everything(tmp_path):
    spool = spool_at(tmp_path, max_entries=3)
    for i in range(3):
        spool.append(envelope(f"e{i}"))
    assert spool.full is True

    for i in range(3, 6):
        with pytest.raises(SpoolFull):
            spool.append(envelope(f"e{i}"))

    assert [e.event_id for e in spool.page()] == ["e0", "e1", "e2"], "nothing was discarded"
    counters = spool.counters()
    assert counters["rejected_full"] == 3
    assert counters["appended"] == 3
    assert counters["occupancy"] == 3
    # The refusals are pre-acceptance loss and are counted, not hidden.
    assert "discarded_exhausted" not in counters

    # Acknowledging makes room again, and the positions continue.
    spool.acknowledge(2)
    assert spool.full is False
    assert spool.append(envelope("e6")) == 4


def test_c3_the_byte_bound_refuses_the_append_and_keeps_everything(tmp_path):
    spool = spool_at(tmp_path, max_bytes=600)
    appended = 0
    rejected = 0
    for i in range(20):
        try:
            spool.append(envelope(f"e{i}"))
            appended += 1
        except SpoolFull:
            rejected += 1
    assert appended > 0 and rejected > 0
    counters = spool.counters()
    assert counters["occupancy"] == appended, "every accepted entry is still there"
    assert counters["occupancy_bytes"] <= 600
    assert counters["rejected_full"] == rejected


def test_c3_age_is_reported_and_never_discards(tmp_path):
    clock = ManualClock(START_MS)
    spool = spool_at(tmp_path, clock=clock, stale_after_ms=60_000)
    spool.append(envelope("old"))
    assert spool.counters()["stale_unacknowledged"] == 0

    clock.advance_ms(90_000)
    counters = spool.counters()
    assert counters["oldest_age_ms"] == 90_000
    assert counters["stale_unacknowledged"] == 1, "a stalled consumer is visible"
    assert [e.event_id for e in spool.page()] == ["old"], "age discards nothing"

    # And it is still there after a restart, however old it is.
    assert [e.event_id for e in spool_at(tmp_path, clock=clock).page()] == ["old"]


def test_c3_a_full_spool_does_not_stop_the_service_and_the_refusal_is_counted(tmp_path):
    clock = ManualClock(START_MS)
    service = IngestionService(20261203, clock=clock, spool_dir=str(tmp_path / "s")).start(run_loop=False)
    try:
        service.spool.max_entries = 2
        for _ in range(4):
            clock.advance_ms(2000)
            service.tick()  # four events per tick, so the spool fills at once
        counters = service.spool_counters()
        assert counters["occupancy"] == 2
        assert counters["handoff_rejected"] > 0
        assert counters["handoff_rejected"] == counters["rejected_full"]
        # D-24 is unaffected: /v1/latest still has every pair's current value.
        assert len(service.store.events()) == 4
        assert service.state == "running"
    finally:
        service.stop()


# ------------------------------------------------- missing offsets (gap detection)

def test_a_missing_position_in_the_kept_window_is_detected_and_counted(tmp_path):
    spool = spool_at(tmp_path)
    for i in range(4):
        spool.append(envelope(f"e{i}"))

    # A record removed from the middle of the file: positions 1, 2 and 4 remain.
    path = tmp_path / "spool" / SPOOL_FILE
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    path.write_text("".join(lines[:2] + lines[3:]), encoding="utf-8", newline="")

    reopened = spool_at(tmp_path)
    assert reopened.counters()["position_gaps"] == 1
    assert [e.position for e in reopened.page()] == [1, 2, 4], "what is there is still served"


def test_a_whole_spool_reports_no_gap(tmp_path):
    spool = spool_at(tmp_path)
    for i in range(5):
        spool.append(envelope(f"e{i}"))
    spool.acknowledge(2)
    # The acknowledged prefix is not a gap: positions 3, 4, 5 are contiguous.
    assert spool_at(tmp_path).counters()["position_gaps"] == 0


# ------------------------------------------------------------------------- C4

def test_c4_acknowledgement_discards_only_at_or_below_the_position(tmp_path):
    spool = spool_at(tmp_path)
    for i in range(5):
        spool.append(envelope(f"e{i}"))

    assert spool.acknowledge(3) == 3
    assert [e.position for e in spool.page()] == [4, 5], "nothing above the position went"
    assert (tmp_path / "spool" / ACK_FILE).read_text(encoding="utf-8") == "3"

    # An acknowledgement that is not an advance discards nothing.
    assert spool.acknowledge(2) == 0
    assert spool.acknowledge(3) == 0
    assert [e.position for e in spool.page()] == [4, 5]
    assert spool.counters()["discarded_acknowledged"] == 3


def test_ack_persistence_failure_keeps_the_prefix_and_retries_the_same_position(tmp_path, monkeypatch):
    spool = spool_at(tmp_path)
    spool.append(envelope("retry"))
    with monkeypatch.context() as fault:
        def refuse(_position):
            raise OSError("injected acknowledgement write failure")
        fault.setattr(spool, "_write_ack", refuse)
        with pytest.raises(OSError, match="injected acknowledgement"):
            spool.acknowledge(1)
    assert spool.acknowledged == 0
    assert [entry.position for entry in spool_at(tmp_path).page()] == [1]
    assert spool.acknowledge(1) == 1
    assert spool_at(tmp_path).acknowledged == 1
    assert spool_at(tmp_path).page() == []


def test_c4_an_unacknowledged_entry_is_served_again_after_a_consumer_crash(tmp_path):
    spool = spool_at(tmp_path)
    for i in range(3):
        spool.append(envelope(f"e{i}"))
    page = spool.page()
    assert len(page) == 3
    # The consumer crashed before acknowledging: the same page comes back.
    assert [e.position for e in spool.page()] == [e.position for e in page]


# --------------------------------------------------------------------- C5, C6

class Endpoint:
    """The real HTTP endpoint on an ephemeral loopback port."""

    def __init__(self, service: IngestionService) -> None:
        self.service = service
        self.server = make_server(service, port=0)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"

    def get(self, path: str):
        with urllib.request.urlopen(self.base + path, timeout=5) as response:
            return response.status, json.loads(response.read().decode("utf-8"))

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.service.stop()


@pytest.fixture
def running(tmp_path):
    made = []

    def build(spool_dir: str = ""):
        clock = ManualClock(START_MS)
        service = IngestionService(20261203, clock=clock, spool_dir=spool_dir).start(run_loop=False)
        for _ in range(3):
            clock.advance_ms(2000)
            service.tick()
        endpoint = Endpoint(service)
        made.append(endpoint)
        return endpoint

    yield build
    for endpoint in made:
        endpoint.close()


def test_c5_v2_is_absent_without_a_spool_and_v1_is_identical_with_one(running, tmp_path):
    without = running()
    with pytest.raises(urllib.error.HTTPError) as refused:
        without.get(EVENTS_PATH)
    assert refused.value.code == 404
    assert json.loads(refused.value.read())["error"]["code"] == "NOT_FOUND"

    with_spool = running(str(tmp_path / "s"))
    status, page = with_spool.get(EVENTS_PATH)
    assert (status, page["protocol_version"]) == (200, HANDOFF_PROTOCOL_VERSION)

    # D-24 preserved: the same generator, seed and ticks give the same /v1 body
    # apart from the two fields that are diagnostic by design.
    _s1, a = without.get("/v1/latest")
    _s2, b = with_spool.get("/v1/latest")
    for body in (a, b):
        body.pop("instance_id")
        body.pop("generated_at")
    assert a == b


def test_c6_the_handoff_page_paginates_acknowledges_and_refuses_bad_input(running, tmp_path):
    endpoint = running(str(tmp_path / "s"))
    status, first = endpoint.get(EVENTS_PATH + "?limit=2")
    assert status == 200
    assert len(first["events"]) == 2
    assert first["position"] == {"after": 0, "next": 2}
    assert first["source_id"] == "synthetic.fx"
    assert first["positions"] == [1, 2], "each event carries its spool position"
    assert all(event["validation"]["status"] == "validated" for event in first["events"])

    # The same request again, having acknowledged nothing: the same two events.
    _s, repeat = endpoint.get(EVENTS_PATH + "?limit=2")
    assert [e["event_id"] for e in repeat["events"]] == [e["event_id"] for e in first["events"]]

    # Acknowledging advances and discards exactly those two.
    _s, second = endpoint.get(EVENTS_PATH + "?after=2&limit=2")
    assert second["position"]["after"] == 2
    assert [e["event_id"] for e in second["events"]] != [e["event_id"] for e in first["events"]]
    assert endpoint.service.spool.counters()["discarded_acknowledged"] == 2

    # Drained: an empty page reports `next` as the position asked for.
    last = endpoint.service.spool.next_position - 1
    _s, empty = endpoint.get(EVENTS_PATH + f"?after={last}")
    assert empty["events"] == []
    assert empty["position"] == {"after": last, "next": last}

    for bad in ("?after=-1", "?limit=0", "?limit=501", "?after=x", "?after=1&after=2",
                "?unknown=1", "?after=1&extra=2"):
        with pytest.raises(urllib.error.HTTPError) as refused:
            endpoint.get(EVENTS_PATH + bad)
        assert refused.value.code == 400, bad
        assert json.loads(refused.value.read())["error"]["code"] == "INVALID_REQUEST"


def test_c6_the_handoff_path_refuses_other_methods_and_bodies(running, tmp_path):
    endpoint = running(str(tmp_path / "s"))
    request = urllib.request.Request(endpoint.base + EVENTS_PATH, method="POST", data=b"{}")
    with pytest.raises(urllib.error.HTTPError) as refused:
        urllib.request.urlopen(request, timeout=5)
    assert refused.value.code == 405
    assert refused.value.headers["Allow"] == "GET"


def test_the_spool_survives_a_service_restart_over_the_same_directory(tmp_path):
    directory = str(tmp_path / "s")
    clock = ManualClock(START_MS)
    first = IngestionService(20261203, clock=clock, spool_dir=directory).start(run_loop=False)
    for _ in range(2):
        clock.advance_ms(2000)
        first.tick()
    spooled = [e.event_id for e in first.spool.page(limit=500)]
    assert spooled
    first.stop()

    second = IngestionService(20261203, clock=clock, spool_dir=directory).start(run_loop=False)
    try:
        assert [e.event_id for e in second.spool.page(limit=500)] == spooled
    finally:
        second.stop()


# --------------------------------------- S-3: the internal degraded handoff state

def test_s3_a_stalled_consumer_puts_the_handoff_in_the_internal_degraded_state(tmp_path):
    clock = ManualClock(START_MS)
    service = IngestionService(20261203, clock=clock, spool_dir=str(tmp_path / "s")).start(run_loop=False)
    try:
        service.spool.stale_after_ms = 60_000
        service.handoff_status.stale_after_ms = 60_000
        clock.advance_ms(2000)
        service.tick()
        assert service.spool_counters()["handoff_state"] == "ok"
        assert service.handoff_status.state == "ok"

        # Nobody acknowledges, and the backlog ages past the window.
        clock.advance_ms(90_000)
        counters = service.spool_counters()
        assert counters["handoff_state"] == "degraded"
        assert counters["stale_unacknowledged"] == 1
        snapshot = service.handoff_status.snapshot()
        assert snapshot["reasons"] == ["unacknowledged_backlog"]
        assert snapshot["degraded_transitions"] == 1

        # Acknowledging clears it, and the transition count does not grow again.
        service.spool.acknowledge(service.spool.next_position - 1)
        assert service.spool_counters()["handoff_state"] == "ok"
        assert service.handoff_status.snapshot()["degraded_transitions"] == 1
    finally:
        service.stop()


def test_s3_a_full_spool_is_degraded_too(tmp_path):
    clock = ManualClock(START_MS)
    service = IngestionService(20261203, clock=clock, spool_dir=str(tmp_path / "s")).start(run_loop=False)
    try:
        service.spool.max_entries = 2
        clock.advance_ms(2000)
        service.tick()  # four events per tick: two stored, two refused
        counters = service.spool_counters()
        assert counters["rejected_full"] > 0
        assert counters["handoff_state"] == "degraded"
        assert "spool_full" in service.handoff_status.snapshot()["reasons"]
    finally:
        service.stop()


def test_s3_degraded_is_never_a_published_or_source_state(tmp_path):
    """It is an internal axis: no wire body and no source status can carry it."""
    from cbdc_ingestion.status import (
        HANDOFF_STATES, INTERNAL_STATES, PUBLISHED_STATUSES, HandoffStatus)

    assert set(HANDOFF_STATES) == {"ok", "degraded"}
    assert "degraded" not in PUBLISHED_STATUSES
    assert "degraded" not in INTERNAL_STATES, "a consumer backlog must not mark the source down"

    clock = ManualClock(START_MS)
    service = IngestionService(20261203, clock=clock, spool_dir=str(tmp_path / "s")).start(run_loop=False)
    try:
        service.spool.stale_after_ms = 1
        service.handoff_status.stale_after_ms = 1
        clock.advance_ms(2000)
        service.tick()
        clock.advance_ms(10)
        assert service.spool_counters()["handoff_state"] == "degraded"
        # Neither response body gains a field, and /v1/latest keeps its closed shape.
        assert set(service.latest_response()) == {
            "protocol_version", "instance_id", "source_id", "generated_at", "events"}
        assert "degraded" not in json.dumps(service.latest_response())
        status = HandoffStatus("synthetic.fx", stale_after_ms=1)
        assert set(status.as_metric_labels()) == {"source_id", "handoff_state"}
    finally:
        service.stop()


# ------------------------------------------------- S-6: the machine contract

def test_s6_the_real_v2_body_conforms_to_the_shared_schema(running, tmp_path):
    """The live endpoint's body, judged by contracts/events/handoff-page.v1.schema.json
    and the same semantic rules the shared checker applies (AD-1 §3.7 P-8)."""
    import sys
    from pathlib import Path

    repo = Path(__file__).resolve().parents[3]
    sys.path.insert(0, str(repo / "infra" / "scripts"))
    try:
        from check_event_contracts import Checker, handoff_page_problems
    except ImportError:  # pragma: no cover - jsonschema/rfc8785 are optional here
        pytest.skip("the shared checker's dependencies are not installed")

    checker = Checker(repo)
    validators = checker.load_schemas()
    assert validators is not None and not checker.problems, checker.problems

    endpoint = running(str(tmp_path / "s"))
    _status, body = endpoint.get(EVENTS_PATH + "?limit=50")
    errors = sorted(validators["handoff-page"].iter_errors(body), key=lambda e: list(e.absolute_path))
    assert not errors, [e.message for e in errors]
    assert handoff_page_problems(body) == []
    assert body["positions"] == list(range(1, len(body["events"]) + 1))

    # The error body conforms too.
    with pytest.raises(urllib.error.HTTPError) as refused:
        endpoint.get(EVENTS_PATH + "?after=-1")
    error_body = json.loads(refused.value.read())
    assert not list(validators["handoff-page"].iter_errors(error_body))


# ----------------------------------------------- compaction (Phase 3.7-S, S2)

def _lines(tmp_path) -> int:
    text = (tmp_path / "spool" / SPOOL_FILE).read_text(encoding="utf-8")
    return len([line for line in text.split("\n") if line])


def test_an_acknowledged_prefix_is_left_in_the_file_until_compaction_is_due(tmp_path, monkeypatch):
    """The rewrite is amortized, and that changes nothing a reader can see.

    Acknowledging used to rewrite the whole file under the producer's lock, which
    costs O(backlog) on every pass. The prefix may now stay on disk: the
    acknowledgement is durable first and `_load` skips it by position.
    """
    monkeypatch.setattr(spool_module, "COMPACT_MIN_BYTES", 10 * 1024 * 1024)
    spool = spool_at(tmp_path)
    for i in range(10):
        spool.append(envelope(f"e{i}"))

    assert spool.acknowledge(5) == 5
    assert _lines(tmp_path) == 10, "the file was rewritten after all"
    # Nothing acknowledged is served, and a restart agrees.
    assert [e.position for e in spool.page()] == [6, 7, 8, 9, 10]
    assert [e.position for e in spool_at(tmp_path).page()] == [6, 7, 8, 9, 10]
    # The bounds are the kept window's, so the dead prefix does not refuse an append.
    assert spool.counters()["occupancy"] == 5
    assert spool.append(envelope("e10")) == 11


def test_the_file_is_compacted_once_the_dead_bytes_exceed_the_kept_window(tmp_path, monkeypatch):
    monkeypatch.setattr(spool_module, "COMPACT_MIN_BYTES", 1)
    spool = spool_at(tmp_path)
    for i in range(10):
        spool.append(envelope(f"e{i}"))

    assert spool.acknowledge(8) == 8
    assert _lines(tmp_path) == 2, "the dead prefix outweighed the kept window and should have gone"
    assert [e.position for e in spool.page()] == [9, 10]
    assert [e.position for e in spool_at(tmp_path).page()] == [9, 10]
