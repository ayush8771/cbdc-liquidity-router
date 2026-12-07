"""Milestone 3.3-S exit evidence: the *stale* half of "outage and stale handling".

Ingestion deliberately publishes no status and derives no freshness
(`cbdc_ingestion/status.py`): a failed adapter stops producing, `/v1/latest`
keeps answering 200 with its last-held value, and the values **age** through
`stale` to `unavailable` in Express, on Express's own clock (AD-4 §7, AD-1 §3.3).

That split means the registry record's `freshness_profile` and Express's
`PROFILE` are two copies of one set of thresholds, with nothing between them.
`test_registry.py` checks the record's internal ordering invariant and the
backend's own suite checks `PROFILE`'s, but neither notices if the two drift —
and a drift would make the adapter path's stale behaviour silently different
from the record it ships with.

Scope: a read-only cross-check. No production code changes; this asserts the
existing values agree. Express keeps ownership of the derivation.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

_ROOT = Path(__file__).resolve().parents[3]
_RECORDS = _ROOT / "services/ingestion/cbdc_ingestion/registry/sources.json"
_CONSTANTS = _ROOT / "services/backend/src/observations/constants.ts"

_FIELDS = (
    "expected_interval_ms",
    "live_max_age_ms",
    "stale_after_ms",
    "unavailable_after_ms",
    "clock_tolerance_ms",
)


def _express_profile() -> dict[str, int | None]:
    """The `PROFILE` object literal from the backend constants, by text.

    Parsed rather than imported because the ingestion suite has no Node
    toolchain. A rename or a restructure makes this fail loudly instead of
    passing vacuously, which is the point.
    """
    source = _CONSTANTS.read_text(encoding="utf-8")
    match = re.search(r"export const PROFILE[^=]*=\s*Object\.freeze\(\{(.*?)\}\)", source, re.S)
    assert match, f"PROFILE object literal not found in {_CONSTANTS}"
    body = match.group(1)
    profile: dict[str, int | None] = {}
    for name in _FIELDS:
        field = re.search(rf"\b{name}\s*:\s*(null|\d+)", body)
        assert field, f"PROFILE is missing {name}"
        profile[name] = None if field.group(1) == "null" else int(field.group(1))
    return profile


def _all_records() -> list[dict]:
    return json.loads(_RECORDS.read_text(encoding="utf-8"))["sources"]


def _synthetic_records() -> list[dict]:
    return [r for r in _all_records() if r["provenance_class"] == "synthetic"]


@pytest.mark.parametrize("record", _synthetic_records(), ids=lambda r: r["source_id"])
def test_the_shipped_record_and_express_agree_on_the_freshness_thresholds(record):
    assert record["freshness_profile"] == _express_profile(), (
        "the registry record and Express's PROFILE have drifted; the adapter path's "
        "stale and unavailable behaviour would no longer match its shipped record"
    )


def test_express_holds_no_profile_for_the_real_ecb_source_yet():
    """A recorded 3.3-L gap, not an accident.

    Express's `PROFILE` is a **single** frozen object, written for the synthetic
    panel. The ECB record carries its own, much longer thresholds, and nothing
    in the backend reads them yet: that is S4's work, and until it is done no
    ECB value may be displayed. Asserted so the two cannot be assumed aligned.
    """
    ecb = [r for r in _all_records() if r["source_id"] == "ecb.fx.reference"]
    assert ecb, "the ECB record must ship"
    assert ecb[0]["freshness_profile"] != _express_profile()
    assert ecb[0]["freshness_profile"]["live_max_age_ms"] is None, "never Live (D-4)"


def test_the_parse_is_not_passing_vacuously():
    profile = _express_profile()
    assert set(profile) == set(_FIELDS)
    assert profile["stale_after_ms"] > 0 and profile["unavailable_after_ms"] > profile["stale_after_ms"]
