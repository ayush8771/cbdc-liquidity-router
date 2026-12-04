"""Phase 3.6-S1: the synthetic announcement and bank-holiday generator.

Authorized in docs/PHASE3_36S_AUTHORIZATION.md and granted by the owner's
decisions D-1 to D-5 of 4 December 2026. Synthetic-only, quarantined on
arrival, and wired into no service route.
"""
from __future__ import annotations

import json
import subprocess
import sys

import pytest

from cbdc_ingestion import SCHEMA_VERSION
from cbdc_ingestion.announcements import (
    COUNTRIES,
    EVENT_TYPES,
    REVIEW_REQUIRED,
    SOURCE_ID,
    build_review_item,
    event_type_for,
    items,
)
from cbdc_ingestion.canonical import payload_sha256

SEED = 20261204
START = 1764800000000


def test_every_item_is_quarantined_for_review() -> None:
    # AD-4 §6: every unreviewed announcement or extracted item. A `validated`
    # announcement would bypass review entirely, so there must be no path to one.
    for n in range(1, 25):
        event = build_review_item(seed=SEED, sequence=n, retrieved_at_ms=START)
        assert event["validation"] == {"status": "quarantined", "reasons": [REVIEW_REQUIRED]}
        assert event["review"] is None, "a review is recorded by a reviewer, never by the producer"
        assert event["supersedes"] is None


def test_only_the_two_reviewable_types_are_produced() -> None:
    # Never fx_rate: an FX value is displayable, and whether a quarantined FX
    # observation can ever be released is still [OPEN] in AD-12 §6.2.
    produced = {build_review_item(seed=SEED, sequence=n, retrieved_at_ms=START)["event_type"]
                for n in range(1, 25)}
    assert produced == set(EVENT_TYPES)
    assert "fx_rate" not in produced


def test_both_types_appear_within_two_sequences() -> None:
    assert {event_type_for(1), event_type_for(2)} == set(EVENT_TYPES)


def test_all_four_synthetic_markers_agree() -> None:
    # AD-4 §3.2's four markers, plus the empty Gate 3 reference. This is what
    # keeps real observed data off a path with no privilege-level provenance
    # separation (AD11-D5 unimplemented).
    event = build_review_item(seed=SEED, sequence=1, retrieved_at_ms=START)
    assert event["provenance_class"] == "synthetic"
    assert event["source"]["transport"] == "synthetic"
    assert event["source"]["source_id"] == SOURCE_ID == "synthetic.announcements"
    assert event["source"]["source_id"].startswith("synthetic.")
    assert event["synthetic"]["seed"] == SEED
    assert event["source"]["source_url"] is None
    assert event["source"]["gate3_decision_ref"] is None, "Gate 3 is CLOSED"
    assert event["usage"] == "display_only"
    assert event["schema_version"] == SCHEMA_VERSION
    assert event["extraction"] is None, "no extraction tool is approved (C-13, ScrapeGraphAI)"


def test_determinism_payload_and_hash_do_not_depend_on_the_clock() -> None:
    # AD-1 §6 item 1, AD-12 §3.2: the same (seed, sequence) gives the same
    # payload and the same hash, whatever the wall clock said.
    a = build_review_item(seed=SEED, sequence=7, retrieved_at_ms=START)
    b = build_review_item(seed=SEED, sequence=7, retrieved_at_ms=START + 9_000_000)
    assert a["payload"] == b["payload"]
    assert a["payload_sha256"] == b["payload_sha256"]
    # The event id DOES depend on the source timestamp, by design, so a replay
    # needs the same injected clock to reproduce it exactly.
    assert a["event_id"] != b["event_id"]
    assert build_review_item(seed=SEED, sequence=7, retrieved_at_ms=START) == a


def test_a_different_seed_gives_a_different_payload() -> None:
    a = build_review_item(seed=SEED, sequence=3, retrieved_at_ms=START)
    b = build_review_item(seed=SEED + 1, sequence=3, retrieved_at_ms=START)
    assert a["payload"] != b["payload"]
    assert a["event_id"] != b["event_id"]


def test_the_event_id_distinguishes_the_two_types() -> None:
    # The type is in the UUIDv5 name for the same reason the pair is in the fx
    # one: the quarantine store's primary key dedupes on the id, so without the
    # type one type could silently displace the other.
    seen: dict = {}
    for n in range(1, 60):
        event = build_review_item(seed=SEED, sequence=n, retrieved_at_ms=START)
        key = event["event_id"]
        assert key not in seen, "two items share an event id"
        seen[key] = event["event_type"]


def test_payload_hash_matches_the_canonical_form() -> None:
    event = build_review_item(seed=SEED, sequence=2, retrieved_at_ms=START)
    assert event["payload_sha256"] == payload_sha256(event["event_type"], event["payload"])


def test_payloads_carry_exactly_the_ad4_fields() -> None:
    for n in range(1, 13):
        event = build_review_item(seed=SEED, sequence=n, retrieved_at_ms=START)
        if event["event_type"] == "announcement":
            assert set(event["payload"]) == {"issuer", "title", "summary", "country"}
        else:
            assert set(event["payload"]) == {"country", "date", "name"}
            # A LOCAL calendar date, with no time zone conversion (AD-4 §4).
            year, month, day = event["payload"]["date"].split("-")
            assert len(year) == 4 and 1 <= int(month) <= 12 and 1 <= int(day) <= 28
        assert event["payload"]["country"] in COUNTRIES


def test_text_is_printable_ascii_and_plainly_synthetic() -> None:
    # Printable ASCII is what the P-9 canonicalizer guarantees byte-identically
    # in both languages and what the backend's intake accepts. The SYNTHETIC
    # marker is so a reader cannot mistake an item for a real announcement.
    for n in range(1, 25):
        event = build_review_item(seed=SEED, sequence=n, retrieved_at_ms=START)
        for field, value in event["payload"].items():
            assert value.isascii() and value.isprintable(), f"{field} is not printable ASCII"
        text = " ".join(event["payload"].values())
        assert "SYNTHETIC" in text


def test_text_names_no_real_institution_rate_or_cap() -> None:
    # AD-12 §6.3 and Stage 1E: no item may look like a cited fact. The $500,000
    # cap in particular must never appear in generated text, because a reviewer
    # reading one could otherwise believe an item restated it.
    forbidden = ("500000", "500,000", "$500", "central bank", "Reserve Bank",
                 "Bangko Sentral", "Banxico", "regulation")
    for n in range(1, 25):
        text = " ".join(build_review_item(seed=SEED, sequence=n, retrieved_at_ms=START)["payload"].values())
        for word in forbidden:
            assert word.lower() not in text.lower(), f"generated text mentions {word!r}"


def test_items_are_sequenced_and_spaced() -> None:
    produced = items(SEED, 4, start_ms=START, interval_ms=1000)
    assert [e["source_sequence"] for e in produced] == ["1", "2", "3", "4"]
    assert len({e["event_id"] for e in produced}) == 4
    # retrieved_at <= emitted_at (AD-4 §5), by construction.
    for event in produced:
        t = event["timestamps"]
        assert t["retrieved_at"] == t["emitted_at"] == t["source_timestamp"]
        assert t["source_timestamp_basis"] == "observed"


@pytest.mark.parametrize("seed", [-1, 2 ** 53, True, 1.5, "7"])
def test_an_invalid_seed_is_refused(seed) -> None:
    with pytest.raises(ValueError):
        build_review_item(seed=seed, sequence=1, retrieved_at_ms=START)


@pytest.mark.parametrize("sequence", [0, -3, True, 2.5])
def test_an_invalid_sequence_is_refused(sequence) -> None:
    with pytest.raises(ValueError):
        build_review_item(seed=SEED, sequence=sequence, retrieved_at_ms=START)


def test_the_module_reaches_no_provider_transport_or_knowledge_layer() -> None:
    # The import surface IS the claim: no network client, no credential, no
    # scraping tool, and nothing from src/ or the knowledge layer.
    from pathlib import Path

    source = (Path(__file__).resolve().parents[1] / "cbdc_ingestion" / "announcements.py").read_text(encoding="utf-8")
    # Only the IMPORT lines, not the prose: the module's own comments discuss
    # the knowledge layer and the gates at length, and a substring scan over
    # the whole file would match those and prove nothing.
    imported = [line.strip() for line in source.splitlines()
                if line.strip().startswith(("import ", "from "))]
    for forbidden in ("requests", "urllib", "http", "socket", "ssl", "scrapegraph",
                      "src.", "memory", "knowledge", "subprocess", "prisma", "psycopg"):
        offenders = [line for line in imported if forbidden in line]
        assert offenders == [], f"announcements.py imports {forbidden!r}: {offenders}"
    # Positively: every import is the standard library, __future__, or a
    # sibling module of this package.
    allowed = {"from __future__ import annotations", "from typing import Optional",
               "import hashlib", "import json", "import uuid", "import argparse"}
    for line in imported:
        assert line in allowed or line.startswith("from ."), line


def test_the_cli_prints_reproducible_json_lines() -> None:
    # End to end as the harness uses it: the same arguments twice give byte-
    # identical output, which is what makes a review-flow run replayable.
    cmd = [sys.executable, "-m", "cbdc_ingestion.announcements",
           "--seed", str(SEED), "--count", "3", "--start-ms", str(START)]
    first = subprocess.run(cmd, capture_output=True, text=True, check=True, cwd=str(
        __import__("pathlib").Path(__file__).resolve().parents[1]))
    second = subprocess.run(cmd, capture_output=True, text=True, check=True, cwd=str(
        __import__("pathlib").Path(__file__).resolve().parents[1]))
    assert first.stdout == second.stdout
    lines = [json.loads(line) for line in first.stdout.strip().splitlines()]
    assert len(lines) == 3
    assert all(e["validation"]["status"] == "quarantined" for e in lines)
