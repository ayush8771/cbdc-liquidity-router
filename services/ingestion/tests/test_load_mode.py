"""Phase 3.7-S slice S2: the synthetic load modes (owner decision Q-2; AD-12 §3.3).

A load mode changes ONE number — the generator's per-pair interval — and nothing
else. Everything these tests check is therefore about the SCHEDULE: the rate it
produces, the fact that determinism, payloads, hashes and event identity are
untouched by it, and that the D-24 default is preserved exactly.

Not authorized, and asserted as such: `peak_b` (200 events/s for 60 s). AD-12
§3.3 records that Peak A and Peak B conflict and that neither was chosen; the
owner granted the 20/s sustained and 100/s burst modes only.
"""
from __future__ import annotations

import pytest

from cbdc_ingestion.clock import ManualClock, parse_timestamp
from cbdc_ingestion.generator import PAIR_INTERVAL_MS, PAIR_STAGGER_MS, FxGenerator, scheduled_ms, stagger_ms
from cbdc_ingestion.pairs import PAIRS
from cbdc_ingestion.service import LOOP_TICK_S, IngestionService, loop_tick_s
from cbdc_ingestion.settings import DEFAULT_LOAD_MODE, LOAD_CATCHUP, LOAD_MODES, from_environment
from cbdc_ingestion.validation import validate_fx_envelope

from .conftest import SEED, START_MS

BASE_ENV = {"CBDC_INGESTION_SEED": str(SEED)}


# ------------------------------------------------------------------- settings
def test_the_default_is_the_approved_d24_rate():
    settings = from_environment(dict(BASE_ENV))
    assert settings.load_mode == DEFAULT_LOAD_MODE == "off"
    assert settings.uses_load_mode is False
    assert settings.pair_interval_ms == PAIR_INTERVAL_MS == 2000
    assert settings.events_per_second == 2.0


@pytest.mark.parametrize("mode,interval,rate", [("off", 2000, 2.0), ("sustained", 200, 20.0), ("peak_a", 40, 100.0)])
def test_each_authorized_mode_sets_its_ad8_rate(mode, interval, rate):
    settings = from_environment({**BASE_ENV, "CBDC_INGESTION_LOAD_MODE": mode})
    assert settings.pair_interval_ms == interval
    assert settings.events_per_second == rate
    assert settings.uses_load_mode is (mode != "off")


def test_peak_b_is_refused_by_name():
    with pytest.raises(ValueError, match="peak_b"):
        from_environment({**BASE_ENV, "CBDC_INGESTION_LOAD_MODE": "peak_b"})


@pytest.mark.parametrize("value", ["burst", "20", "20/s", "SUSTAINED!", "on"])
def test_an_unknown_mode_fails_at_start_up_rather_than_defaulting(value):
    with pytest.raises(ValueError, match="CBDC_INGESTION_LOAD_MODE"):
        from_environment({**BASE_ENV, "CBDC_INGESTION_LOAD_MODE": value})


def test_a_blank_or_absent_value_is_the_default_and_the_name_is_case_insensitive():
    for value in ("", "   ", None):
        env = dict(BASE_ENV)
        if value is not None:
            env["CBDC_INGESTION_LOAD_MODE"] = value
        assert from_environment(env).load_mode == "off"
    assert from_environment({**BASE_ENV, "CBDC_INGESTION_LOAD_MODE": "Sustained"}).load_mode == "sustained"


def test_only_the_two_granted_modes_and_off_exist():
    assert sorted(LOAD_MODES) == ["off", "peak_a", "sustained"]


# ------------------------------------------------------------------ the rate
@pytest.mark.parametrize("mode,expected_per_second", [("off", 2), ("sustained", 20), ("peak_a", 100)])
def test_the_generator_emits_the_modes_rate_over_one_second(mode, expected_per_second):
    interval = LOAD_MODES[mode]
    generator = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS, pair_interval_ms=interval)
    # Driven at the loop's own sleep, as the service drives it: a rate the loop
    # cannot reach would show up here as a shortfall, not as a passing test.
    step = max(1, int(loop_tick_s(interval) * 1000))
    produced = 0
    now = START_MS
    while now <= START_MS + 1000:
        produced += len(generator.due(now))
        now += step
    # One extra tick of tolerance: the window's edge may include the pair whose
    # stagger falls exactly on it.
    assert expected_per_second <= produced <= expected_per_second + len(PAIRS)
    assert generator.skipped_ticks == 0, "the loop kept up with the schedule"


def test_the_sustained_mode_is_ten_times_the_d24_rate_exactly():
    assert LOAD_MODES["off"] == 10 * LOAD_MODES["sustained"]
    assert LOAD_MODES["sustained"] == 5 * LOAD_MODES["peak_a"]


def test_the_loop_sleep_shortens_with_the_interval_and_is_unchanged_at_d24():
    assert loop_tick_s(PAIR_INTERVAL_MS) == LOOP_TICK_S == 0.05
    assert loop_tick_s(200) == 0.05
    assert loop_tick_s(40) == 0.01
    assert loop_tick_s(1) == 0.002, "bounded below, so no load mode can make a busy loop"


def test_the_stagger_keeps_the_pairs_evenly_spread_at_every_rate():
    assert stagger_ms(PAIR_INTERVAL_MS) == PAIR_STAGGER_MS == 500
    assert stagger_ms(200) == 50
    assert stagger_ms(40) == 10
    # Every pair's offset stays inside its own interval, so two pairs never
    # collide and no pair's events are bunched.
    for interval in LOAD_MODES.values():
        assert stagger_ms(interval) * (len(PAIRS) - 1) < interval


# -------------------------------------------------------- what does NOT change
def test_a_load_mode_changes_no_payload_hash_or_event_id():
    """The rate is a schedule; the content is a pure function of seed and sequence."""
    slow = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS)
    fast = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS, pair_interval_ms=200)
    slow_events = {}
    now = START_MS
    while len(slow_events) < len(PAIRS):
        for event in slow.due(now):
            slow_events.setdefault(event["payload"]["base_currency"], event)
        now += 500
    fast_events = {}
    now = START_MS
    while len(fast_events) < len(PAIRS):
        for event in fast.due(now):
            fast_events.setdefault(event["payload"]["base_currency"], event)
        now += 50
    for base, slow_event in slow_events.items():
        fast_event = fast_events[base]
        assert slow_event["source_sequence"] == fast_event["source_sequence"] == "1"
        assert slow_event["payload"] == fast_event["payload"], base
        assert slow_event["payload_sha256"] == fast_event["payload_sha256"], base
    # The C-1 identity includes the source timestamp, which the schedule sets, so
    # a pair whose stagger differs between the modes gets a different event id for
    # the SAME payload. The first pair's first event falls at offset 0 in both, so
    # it is deliberately excluded here.
    later = PAIRS[-1]
    assert (slow_events[later.base]["timestamps"]["source_timestamp"]
            != fast_events[later.base]["timestamps"]["source_timestamp"])
    assert slow_events[later.base]["event_id"] != fast_events[later.base]["event_id"]


def test_two_generators_in_the_same_mode_stay_byte_identical():
    first = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS, pair_interval_ms=40)
    second = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS, pair_interval_ms=40)
    for step in range(1, 60):
        now = START_MS + step * 10
        assert first.due(now) == second.due(now), f"divergence at +{step * 10} ms"


def test_every_event_at_the_burst_rate_is_valid_and_uniquely_timestamped():
    generator = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS, pair_interval_ms=40)
    seen_ids = set()
    per_pair_timestamps = {p.key: set() for p in PAIRS}
    produced = 0
    for step in range(0, 200):
        for event in generator.due(START_MS + step * 10):
            produced += 1
            validate_fx_envelope(event)  # raises EnvelopeInvalid if it is not valid
            assert event["event_id"] not in seen_ids, "an event id repeated at the burst rate"
            seen_ids.add(event["event_id"])
            key = f"{event['payload']['base_currency']}/{event['payload']['quote_currency']}"
            stamp = event["timestamps"]["source_timestamp"]
            assert stamp not in per_pair_timestamps[key], "two events of one pair shared a timestamp"
            per_pair_timestamps[key].add(stamp)
            assert parse_timestamp(stamp) is not None
    assert produced >= 190, produced


def test_scheduled_ms_defaults_to_the_approved_slice_schedule():
    """Every pre-3.7 caller passes three arguments and must be unaffected."""
    for index in range(len(PAIRS)):
        for sequence in (1, 2, 17):
            assert scheduled_ms(START_MS, index, sequence) == (
                START_MS + index * PAIR_STAGGER_MS + (sequence - 1) * PAIR_INTERVAL_MS
            )


def test_a_negative_or_zero_interval_is_refused():
    for bad in (0, -1, 2.5, True, "200"):
        with pytest.raises(ValueError, match="pair_interval_ms"):
            FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS, pair_interval_ms=bad)


# ------------------------------------------------------------------- service
def test_the_service_default_is_d24_and_a_mode_only_changes_the_schedule():
    default = IngestionService(SEED, clock=ManualClock(START_MS), start_ms=START_MS)
    assert default.generator.pair_interval_ms == PAIR_INTERVAL_MS
    assert default.loop_tick_s == LOOP_TICK_S
    loaded = IngestionService(SEED, clock=ManualClock(START_MS), start_ms=START_MS, pair_interval_ms=200)
    assert loaded.generator.pair_interval_ms == 200
    assert loaded.loop_tick_s == 0.05


def test_the_service_applies_the_load_rate_through_tick():
    clock = ManualClock(START_MS)
    service = IngestionService(SEED, clock=clock, start_ms=START_MS, pair_interval_ms=200)
    applied = 0
    for step in range(0, 21):
        clock.set_ms(START_MS + step * 50)
        applied += service.tick()
    # 20 events/s: one per pair every 200 ms, so 4 pairs x 5 ticks in a second.
    assert 20 <= applied <= 24, applied
    assert service.generator.skipped_ticks == 0


# ------------------------------------------------- bounded catch-up (Phase 3.7-S)
# The first peak_a run reached 77 of AD-8 §6.2's 100 events/s. The cause was not
# the schedule: `due()` emitted at most one event per pair per call, so the rate
# was capped at four events per loop iteration, and a loop period above the 40 ms
# burst interval lost the difference as skipped ticks. These tests pin the fix and
# the fact that it changes nothing on the D-24 path.
def test_the_d24_default_bound_is_one_and_still_drops_the_backlog():
    generator = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS)
    assert generator.max_catchup == 1
    # Ten intervals pass between calls: exactly one event per pair, the newest.
    events = generator.due(START_MS + 10 * PAIR_INTERVAL_MS)
    assert len(events) == len(PAIRS)
    # Pair 0 falls on the mark; the staggered pairs are one interval behind it.
    assert [e["source_sequence"] for e in events] == ["11", "10", "10", "10"]
    assert generator.skipped_ticks == 10 + 3 * 9, "the skipped sequences are counted, not emitted"


def test_the_default_mode_keeps_the_bound_of_one():
    assert LOAD_CATCHUP["off"] == 1
    assert from_environment(dict(BASE_ENV)).max_catchup == 1
    assert IngestionService(SEED, clock=ManualClock(START_MS), start_ms=START_MS).generator.max_catchup == 1


@pytest.mark.parametrize("mode", ["sustained", "peak_a"])
def test_a_load_mode_raises_the_bound(mode):
    settings = from_environment({**BASE_ENV, "CBDC_INGESTION_LOAD_MODE": mode})
    assert settings.max_catchup == LOAD_CATCHUP[mode] == 16


@pytest.mark.parametrize("mode,expected_per_second", [("sustained", 20), ("peak_a", 100)])
def test_a_load_mode_reaches_its_rate_through_a_loop_slower_than_the_interval(mode, expected_per_second):
    """The rate follows the schedule, not the loop's wake-up period.

    The loop is driven here at 250 ms — far slower than either mode's interval,
    and slower than the real loop's measured jitter — so without the bounded
    catch-up this would reach 16 events/s at best.
    """
    interval = LOAD_MODES[mode]
    generator = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS,
                            pair_interval_ms=interval, max_catchup=LOAD_CATCHUP[mode])
    produced = 0
    for step in range(1, 21):  # 20 calls, 250 ms apart: a 5 s window
        produced += len(generator.due(START_MS + step * 250))
    rate = produced / 5.0
    assert rate >= 0.99 * expected_per_second, f"{rate} events/s"
    assert generator.skipped_ticks == 0, "nothing was dropped at this bound"


def test_the_bound_still_bounds_the_work_and_keeps_the_newest():
    generator = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS,
                            pair_interval_ms=40, max_catchup=4)
    events = generator.due(START_MS + 100 * 40)  # 100 intervals in one call
    per_pair = [e for e in events if e["payload"]["base_currency"] == PAIRS[0].base]
    assert len(per_pair) == 4, "the work per pair per call is bounded"
    assert [e["source_sequence"] for e in per_pair] == ["98", "99", "100", "101"], "the newest are kept"
    assert generator.skipped_ticks > 0, "what was dropped is counted, not hidden"


def test_a_bad_bound_is_refused():
    for bad in (0, -1, 2.5, True, "16"):
        with pytest.raises(ValueError, match="max_catchup"):
            FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS, max_catchup=bad)


def test_catch_up_events_stay_valid_unique_and_ordered_within_a_pair():
    generator = FxGenerator(SEED, ManualClock(START_MS), start_ms=START_MS,
                            pair_interval_ms=40, max_catchup=16)
    seen, stamps = set(), {p.key: [] for p in PAIRS}
    for step in range(1, 26):
        for event in generator.due(START_MS + step * 250):
            validate_fx_envelope(event)
            assert event["event_id"] not in seen
            seen.add(event["event_id"])
            key = f"{event['payload']['base_currency']}/{event['payload']['quote_currency']}"
            stamps[key].append(parse_timestamp(event["timestamps"]["source_timestamp"]))
    for key, values in stamps.items():
        assert values == sorted(values), f"{key} was emitted out of order"
        assert len(set(values)) == len(values), f"{key} repeated a timestamp"
