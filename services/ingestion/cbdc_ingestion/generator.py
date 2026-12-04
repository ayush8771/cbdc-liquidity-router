"""The deterministic, seeded synthetic FX generator (AD-1 §3, AD-12 row).

One generator produces `fx_rate` observations for the four allowlisted pairs
(`pairs.py`) on a fixed schedule: **each pair every 2 s, staggered by 500 ms**,
which is the 2 events/s of AD-1 §3.

**Determinism.** A rate is a pure function of the seed, the pair and the pair's
sequence number. It uses SHA-256 rather than `random`, so there is no shared
generator state: pair order, thread interleaving, catch-up and replay cannot
change a value, and the same `(seed, sequence)` gives the same payload and the
same `payload_sha256` on any platform and at any time. This is what AD-1 §6
item 1 requires — "payloads and hashes do not depend on the clock" — and it is
why the clock is injected and used for timestamps only.

**The rates are deliberately unrealistic** (AD-1 §3, AD-12 row): every base
value is near 1-3 units of quote per base, which no real AED/MXN, EUR/USD,
GBP/PHP or USD/INR quote is. A reader cannot mistake one for market data, and
nothing downstream may treat one as a price. Observations never reach routing
(AD-6 §1, §4).

**Bounded work.** `due(now_ms)` emits at most `max_catchup` events per pair per
call, one by default: if the clock jumps forward, the skipped ticks are counted
and dropped rather than replayed as a backlog (AD-1 §3.4 — the ordering
watermark makes an old value age out safely, so there is nothing to gain from
emitting it).

**Why `max_catchup` exists** (Phase 3.7-S, S2). With the default bound of one,
the rate a loop can deliver is capped at one event per pair per loop iteration:
at AD-8 §6.2's burst interval of 40 ms a loop whose period jitters to 50 ms
reaches only 80 events/s whatever the schedule says, and the shortfall is
counted as skipped ticks. A load mode therefore raises the bound, so the rate
follows the SCHEDULE rather than the loop's wake-up period. The work stays
bounded — at most `max_catchup` per pair per call — and the newest sequences are
the ones kept, so overload still drops the oldest and never queues a backlog.
**The default is 1, which is the approved D-24 behaviour unchanged.**
"""
from __future__ import annotations

import hashlib
from decimal import Decimal
from typing import Optional

from . import GENERATOR_VERSION
from .clock import Clock
from .envelope import build_fx_event, fx_payload
from .pairs import PAIRS, Pair

# AD-1 §3: each pair is observed every 2 s, and the four pairs are staggered by
# 500 ms, so the component emits 2 events/s in total. This is the D-24 default
# and nothing changes it unless a load mode is selected explicitly
# (`settings.LOAD_MODES`, Phase 3.7-S slice S2, owner decision Q-2).
PAIR_INTERVAL_MS = 2000
PAIR_STAGGER_MS = 500

# Deliberately unrealistic base rates, in units of quote per one unit of base
# (AD-4 §4). USD/INR reuses AD-4 §10's example value.
BASE_RATES = {
    "AED/MXN": Decimal("1.100000"),
    "EUR/USD": Decimal("2.200000"),
    "GBP/PHP": Decimal("3.300000"),
    "USD/INR": Decimal("1.234500"),
}

# Each rate wanders within +/- this much of its base, in units of the last decimal
# place below. Small enough that a rate can never reach zero or change sign.
RATE_DECIMALS = 6
WOBBLE_STEPS = 10_000  # +/- 0.010000
_QUANTUM = Decimal(1).scaleb(-RATE_DECIMALS)

assert set(BASE_RATES) == {p.key for p in PAIRS}, "every allowlisted pair needs a base rate"


def rate_for(seed: int, pair: Pair, sequence: int) -> str:
    """The decimal-string rate for one observation. Independent of the clock.

    The offset is read from the SHA-256 of the seed, the pair and the sequence, so
    it is reproducible everywhere and needs no generator state. The result is
    always a positive decimal string with exactly `RATE_DECIMALS` places, which is
    the form AD-4 §4 requires.
    """
    digest = hashlib.sha256(f"{int(seed)}|{pair.key}|{int(sequence)}".encode("ascii")).digest()
    # 8 bytes is far more entropy than the 20 001 offsets need; the modulo bias is
    # negligible and irrelevant, because this is a demonstration value, not a sample
    # from a distribution anything relies on.
    offset = int.from_bytes(digest[:8], "big") % (2 * WOBBLE_STEPS + 1) - WOBBLE_STEPS
    rate = BASE_RATES[pair.key] + Decimal(offset) * _QUANTUM
    if rate <= 0:  # unreachable with these constants; asserted rather than assumed
        raise ValueError(f"generated a non-positive rate for {pair.key} at sequence {sequence}")
    return str(rate.quantize(_QUANTUM))


def scheduled_ms(start_ms: int, pair_index: int, sequence: int, pair_interval_ms: int = PAIR_INTERVAL_MS) -> int:
    """When observation `sequence` (from 1) of pair `pair_index` is due.

    `pair_interval_ms` defaults to the approved D-24 2 000 ms, so every existing
    caller is unchanged. A load mode passes its own interval; the stagger is a
    fixed fraction of it, so the four pairs stay evenly spread at every rate
    and two events of one pair are never given the same timestamp (AD-12 §3.3,
    "timestamps within a pair stay distinct at the highest rate").
    """
    stagger = stagger_ms(pair_interval_ms)
    return start_ms + pair_index * stagger + (sequence - 1) * pair_interval_ms


def stagger_ms(pair_interval_ms: int = PAIR_INTERVAL_MS) -> int:
    """The offset between consecutive pairs: a quarter of the interval, as in D-24."""
    if pair_interval_ms == PAIR_INTERVAL_MS:
        return PAIR_STAGGER_MS  # 500 ms exactly, the approved slice value
    return max(1, pair_interval_ms // len(PAIRS))


class FxGenerator:
    """Produces the next due envelopes. Holds one sequence counter per pair.

    It keeps no event, so its memory is four integers whatever the run length; the
    latest envelope per pair is held by `store.LatestStore`.
    """

    def __init__(self, seed: int, clock: Clock, *, start_ms: Optional[int] = None,
                 case_id: str = "normal", generator_version: str = GENERATOR_VERSION,
                 pair_interval_ms: int = PAIR_INTERVAL_MS, max_catchup: int = 1) -> None:
        if not isinstance(seed, int) or isinstance(seed, bool) or not 0 <= seed <= 2 ** 53 - 1:
            raise ValueError("seed must be an integer in [0, 2^53 - 1] (AD-4 §3.2)")
        self.seed = int(seed)
        self.clock = clock
        self.case_id = case_id
        self.generator_version = generator_version
        self.start_ms = clock.now_ms() if start_ms is None else int(start_ms)
        # Phase 3.7-S (S2): the only knob a load mode turns. The D-24 default is
        # the approved 2 000 ms, and a rate is a pure function of it: four pairs
        # at one event per interval each.
        if not isinstance(pair_interval_ms, int) or isinstance(pair_interval_ms, bool) or pair_interval_ms < 1:
            raise ValueError("pair_interval_ms must be a positive integer number of milliseconds")
        self.pair_interval_ms = int(pair_interval_ms)
        # Phase 3.7-S (S2): how many due sequences one `due()` call may emit per
        # pair. 1 is the D-24 behaviour and every pre-3.7 caller keeps it.
        if not isinstance(max_catchup, int) or isinstance(max_catchup, bool) or max_catchup < 1:
            raise ValueError("max_catchup must be a positive integer")
        self.max_catchup = int(max_catchup)
        # Sequence numbers run from 1 and are per pair; `source_sequence` carries the
        # value as an opaque string (AD-4 §2).
        self._next_sequence = {p.key: 1 for p in PAIRS}
        self.skipped_ticks = 0

    def next_due_ms(self) -> int:
        """When the earliest pair's next observation falls due."""
        return min(scheduled_ms(self.start_ms, i, self._next_sequence[p.key], self.pair_interval_ms)
                   for i, p in enumerate(PAIRS))

    def due(self, now_ms: Optional[int] = None) -> list:
        """The envelopes due at `now_ms`, in pair order, at most `max_catchup` per pair.

        The event's timestamps are the **scheduled** moment, not the moment the call
        happened, so a late or coarse poll does not make an event look fresher than
        the observation it stands for. `retrieved_at` and `emitted_at` equal the
        source timestamp because the generator is its own provider (AD-4 §5).
        """
        now_ms = self.clock.now_ms() if now_ms is None else int(now_ms)
        events = []
        for index, pair in enumerate(PAIRS):
            sequence = self._next_sequence[pair.key]
            if scheduled_ms(self.start_ms, index, sequence, self.pair_interval_ms) > now_ms:
                continue
            # Catch up without a backlog: jump straight to the newest due sequence and
            # count what was skipped. Computed arithmetically rather than by stepping,
            # so even a clock jumped forward by a year costs one division instead of
            # millions of iterations.
            latest = ((now_ms - self.start_ms - index * stagger_ms(self.pair_interval_ms))
                      // self.pair_interval_ms + 1)
            assert latest >= sequence, "a due sequence cannot precede the next one"
            # The window ends at `latest`, so overload drops the OLDEST sequences
            # and the newest value is always emitted. With the default bound of 1
            # this is exactly the pre-3.7 behaviour: only `latest` is emitted.
            first = max(sequence, latest - self.max_catchup + 1)
            self.skipped_ticks += first - sequence
            self._next_sequence[pair.key] = latest + 1
            for seq in range(first, latest + 1):
                events.append(self.build(pair, seq, scheduled_ms(self.start_ms, index, seq, self.pair_interval_ms)))
        return events

    def build(self, pair: Pair, sequence: int, moment_ms: int) -> dict:
        """One envelope for `pair` at `sequence`, observed at `moment_ms`."""
        payload = fx_payload(pair.base, pair.quote, rate_for(self.seed, pair, sequence))
        return build_fx_event(seed=self.seed, sequence=sequence, payload=payload,
                              retrieved_at_ms=moment_ms, case_id=self.case_id,
                              generator_version=self.generator_version)
