"""Phase 3.6-S1: the deterministic, seeded synthetic *announcement* and
*bank_holiday* generator (AD-4 §4, §6; AD-12 Part B §6.4).

**Why it exists.** Milestone 3.6-S's exit wording is "the review flow works end
to end on synthetic items, with no automatic write". The review flow needs items
to review, and scope §6 permits exactly one source for them before the gates:
**the quarantine store and review queue with synthetic announcements**. An
announcement from a real provider needs **Gate 3**, and a write to the knowledge
layer needs an authorization **Gate 2** does not give: Gate 2 is APPROVED and
authorizes NO knowledge write (its O-2). Nothing here approaches either.

**This module is not part of the service.** `service.py`, `http_api.py`, the
D-24 generator and `GET /v1/latest` are untouched, so the service default is
unchanged: no route serves these envelopes and nothing polls for them. They are
produced by the small CLI at the bottom of this file, which the harness and the
tests call. Adding a transport for them would need an authorization of its own.

**Every envelope is quarantined on arrival.** `validation.status` is
`quarantined` with the single reason `REVIEW_REQUIRED`, which AD-4 §6 assigns to
"every unreviewed `announcement` or extracted item". There is no code path here
that can emit `validated`: a validated announcement would bypass review, which
is the one thing the review path exists to prevent. `review` and `supersedes`
are always `None` — a review is recorded by an authenticated reviewer, never
asserted by the producer.

**Determinism.** Every field is a pure function of the seed and the sequence,
with SHA-256 rather than `random`, so there is no generator state: the same
`(seed, sequence)` gives the same payload and the same `payload_sha256` on any
platform and at any time (AD-1 §6 item 1, AD-12 §3.2). The clock is injected and
used for timestamps only.

**The text is deliberately unmistakable.** Every title and summary says
SYNTHETIC and names no real institution, policy, rate or date in force. A reader
cannot mistake one for a real announcement, and nothing downstream may treat one
as a fact. It is also **printable ASCII only**, which is what the P-9
canonicalizer guarantees byte-identically in both languages, and what the
backend's intake validator accepts.

**Text is data.** AD-4 §4: it is shown escaped, never rendered as HTML, never
executed and never used as an instruction to a model. Nothing in this package
renders or interprets it.
"""
from __future__ import annotations

import hashlib
import json
import uuid
from typing import Optional

from . import GENERATOR_VERSION, SCHEMA_VERSION
from .canonical import payload_sha256
from .clock import SystemClock, format_timestamp

# A distinct source_id, so an announcement can never be mistaken for, or
# collide with, the D-24 `synthetic.fx` feed. It still begins `synthetic.`,
# which is one of AD-4 §3.2's four synthetic markers.
SOURCE_ID = "synthetic.announcements"

# A fixed, project-local namespace for synthetic announcement event IDs. It is
# an identifier, not a secret, and it must never change: changing it would
# renumber every event a given seed produces. Distinct from the fx namespace in
# `envelope.py`, so the two feeds cannot collide even at equal sequences.
EVENT_ID_NAMESPACE = uuid.UUID("8c2d4e61-9a7b-5f03-8e45-21b7c9d0e4f6")

# AD-4 §6's reason for an unreviewed announcement or extracted item. It is the
# ONLY status this module can produce.
REVIEW_REQUIRED = "REVIEW_REQUIRED"

# ISO 3166-1 alpha-3 countries from the Phase 1 corridors, so the items look
# like they belong to this project without naming any real institution.
COUNTRIES = ("PHL", "MEX", "IND", "ARE", "GBR")

# Deliberately fictional issuers. Each is plainly a placeholder: no real
# central bank, regulator, ministry or payment scheme is named anywhere.
ISSUERS = (
    "SYNTHETIC Example Monetary Authority",
    "SYNTHETIC Example Payments Board",
    "SYNTHETIC Example Settlement Council",
)

HOLIDAY_NAMES = (
    "SYNTHETIC Example Settlement Holiday",
    "SYNTHETIC Example Clearing Recess",
)

# The two reviewable types, alternating by sequence so one run exercises both.
EVENT_TYPES = ("announcement", "bank_holiday")

# A fixed base date for `bank_holiday` payloads. A LOCAL calendar date, with no
# time zone conversion (AD-4 §4), and deliberately a long way from any real
# holiday calendar.
HOLIDAY_BASE_YEAR = 2099


def _digest(seed: int, sequence: int, field: str) -> int:
    """A stable non-negative integer for one field of one item."""
    raw = hashlib.sha256(f"{int(seed)}|{int(sequence)}|{field}".encode("ascii")).digest()
    return int.from_bytes(raw[:8], "big")


def _pick(seed: int, sequence: int, field: str, options: tuple) -> str:
    # The modulo bias is negligible and irrelevant: these are demonstration
    # values, not a sample from a distribution anything relies on.
    return options[_digest(seed, sequence, field) % len(options)]


def event_type_for(sequence: int) -> str:
    """Alternates the two reviewable types, so both reach the queue."""
    return EVENT_TYPES[int(sequence) % len(EVENT_TYPES)]


def announcement_payload(seed: int, sequence: int) -> dict:
    """An AD-4 §4 `announcement` payload: issuer, title, summary, country."""
    country = _pick(seed, sequence, "country", COUNTRIES)
    issuer = _pick(seed, sequence, "issuer", ISSUERS)
    return {
        "issuer": issuer,
        "title": f"SYNTHETIC notice {int(sequence)} for {country} (test data, not a real announcement)",
        "summary": (
            f"SYNTHETIC review fixture, seed {int(seed)}, sequence {int(sequence)}. "
            "This text is generated test data. It states no real policy, rate, cap or date, "
            "it has no legal force, and approving it in review permits display only: "
            "it writes nothing to the knowledge layer, which needs Gate 2."
        ),
        "country": country,
    }


def bank_holiday_payload(seed: int, sequence: int) -> dict:
    """An AD-4 §4 `bank_holiday` payload: country, date, name.

    The date is a LOCAL calendar date with no time zone conversion, in a year
    far from any real holiday calendar, so it cannot be mistaken for one. Day
    and month are chosen so every produced date exists in every year.
    """
    country = _pick(seed, sequence, "country", COUNTRIES)
    month = _digest(seed, sequence, "month") % 12 + 1
    day = _digest(seed, sequence, "day") % 28 + 1  # 1-28: valid in every month
    return {
        "country": country,
        "date": f"{HOLIDAY_BASE_YEAR:04d}-{month:02d}-{day:02d}",
        "name": _pick(seed, sequence, "name", HOLIDAY_NAMES),
    }


def payload_for(seed: int, sequence: int) -> tuple:
    """The `(event_type, payload)` pair for one item."""
    event_type = event_type_for(sequence)
    payload = announcement_payload(seed, sequence) if event_type == "announcement" else bank_holiday_payload(seed, sequence)
    return event_type, payload


def event_id_for(seed: int, event_type: str, sequence: int, source_timestamp: str) -> str:
    """The UUIDv5 event ID of one generated item.

    The name is `seed|event_type|sequence|source_timestamp`. The TYPE is part of
    it for the same reason the pair is part of the fx ID (`envelope.py`): without
    it, two items with different types and different payloads could share an ID,
    and an ID is what the quarantine store's primary key dedupes on, so one type
    would silently displace the other.
    """
    return str(uuid.uuid5(EVENT_ID_NAMESPACE,
                          f"{int(seed)}|{event_type}|{int(sequence)}|{source_timestamp}"))


def build_review_item(*, seed: int, sequence: int, retrieved_at_ms: int,
                      case_id: str = "review", generator_version: str = GENERATOR_VERSION) -> dict:
    """One complete envelope, always `quarantined` with `REVIEW_REQUIRED`.

    `source_timestamp` equals `retrieved_at`: the generator is its own provider
    (AD-4 §5), so the moment it produces an item is the moment the item is
    observed. `emitted_at` equals them for the same reason, and AD-4 §5's
    `retrieved_at <= emitted_at` therefore holds by construction.
    """
    if not isinstance(seed, int) or isinstance(seed, bool) or not 0 <= seed <= 2 ** 53 - 1:
        raise ValueError("seed must be an integer in [0, 2^53 - 1] (AD-4 §3.2)")
    if not isinstance(sequence, int) or isinstance(sequence, bool) or sequence < 1:
        raise ValueError("sequence must be an integer of at least 1")

    event_type, payload = payload_for(seed, sequence)
    moment = format_timestamp(retrieved_at_ms)
    return {
        "schema_version": SCHEMA_VERSION,
        "event_id": event_id_for(seed, event_type, sequence, moment),
        "event_type": event_type,
        "usage": "display_only",
        "source": {"source_id": SOURCE_ID, "transport": "synthetic",
                   "source_url": None, "gate3_decision_ref": None},
        "provenance_class": "synthetic",
        "derived_from": [],
        "derivation": None,
        "timestamps": {
            "source_timestamp": moment,
            "source_timestamp_basis": "observed",
            "retrieved_at": moment,
            "emitted_at": moment,
        },
        "source_sequence": str(int(sequence)),
        "payload": payload,
        "payload_sha256": payload_sha256(event_type, payload),
        "raw_sha256": None,
        # AD-4 §6: every unreviewed announcement or extracted item. There is no
        # branch here that can produce `validated`.
        "validation": {"status": "quarantined", "reasons": [REVIEW_REQUIRED]},
        # No extraction tool is approved: C-13 and ScrapeGraphAI stay
        # unapproved, nothing here runs one, and nothing here scrapes.
        "extraction": None,
        # A review is recorded by an authenticated reviewer, never asserted by
        # the producer; and an item on intake supersedes nothing.
        "review": None,
        "supersedes": None,
        "synthetic": {"generator_version": generator_version, "seed": int(seed), "case_id": case_id},
    }


def items(seed: int, count: int, *, start_ms: Optional[int] = None,
          interval_ms: int = 1000, case_id: str = "review") -> list:
    """`count` items for `seed`, at sequences 1..count, one per `interval_ms`."""
    if count < 0:
        raise ValueError("count must not be negative")
    base = SystemClock().now_ms() if start_ms is None else int(start_ms)
    return [build_review_item(seed=seed, sequence=n, retrieved_at_ms=base + (n - 1) * int(interval_ms),
                              case_id=case_id)
            for n in range(1, int(count) + 1)]


def _main(argv: Optional[list] = None) -> int:
    """Harness CLI: one JSON envelope per line on stdout.

    Not a service route and not wired into `__main__.py`: it exists so the tests
    and the review harness can produce items without a transport. `--start-ms`
    makes a run fully reproducible, which `--seed` alone cannot, because the
    timestamps are part of the event id.

        python -m cbdc_ingestion.announcements --seed 20261204 --count 4 --start-ms 1764800000000
    """
    import argparse

    parser = argparse.ArgumentParser(description="Phase 3.6-S1 synthetic review items (quarantined, display-only).")
    parser.add_argument("--seed", type=int, required=True)
    parser.add_argument("--count", type=int, default=4)
    parser.add_argument("--start-ms", type=int, default=None,
                        help="Fix the first item's timestamp, making the run fully reproducible.")
    parser.add_argument("--interval-ms", type=int, default=1000)
    parser.add_argument("--case-id", default="review")
    args = parser.parse_args(argv)

    for event in items(args.seed, args.count, start_ms=args.start_ms,
                       interval_ms=args.interval_ms, case_id=args.case_id):
        print(json.dumps(event, separators=(",", ":"), sort_keys=True))
    return 0


if __name__ == "__main__":  # pragma: no cover - CLI entry point
    raise SystemExit(_main())
