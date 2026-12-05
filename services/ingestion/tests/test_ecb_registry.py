"""Phase 3.3-L **S1**: the ECB registry record, and the ways it must stay inert.

The grant of 5 December 2026 (G-1, G-2) activates one `real` record,
`ecb.fx.reference`. S1 is **configuration only**: there is no adapter, and
there must be no way to reach one, because the binding order puts S2's
privilege migration before any line of code that can write a `real` row.

What is asserted here, each case on its own:

* the record is the approved one — host, basis, freshness, plausibility,
  ceiling, keyless, never Live, no redistribution;
* **C-1**: with `ECB_FX_ADAPTER` absent, nothing selects it and the D-24
  generator path is untouched;
* selection **fails closed**: the flag alone is not enough, and naming the
  source alone is not enough;
* with both on, start-up **refuses** rather than running a stand-in, because
  S3 does not exist yet;
* the record's own negatives: a second host, a credential, a `none` basis, a
  non-null `live_max_age_ms`, permitted redistribution and a missing ceiling
  are each a startup failure.
"""
from __future__ import annotations

import copy
import json

import pytest

from cbdc_ingestion.adapters.registry import (
    RegistryInvalid,
    SOURCES_PATH,
    load_registry,
    parse_record,
    selected_records,
)
from cbdc_ingestion.settings import from_environment

SOURCE_ID = "ecb.fx.reference"
HOST = "data-api.ecb.europa.eu"
SHIPPED = json.loads(SOURCES_PATH.read_text(encoding="utf-8"))


def the_record() -> dict:
    """A deep copy of the shipped ECB record, for the negative cases."""
    raw = [r for r in SHIPPED["sources"] if r["source_id"] == SOURCE_ID]
    assert raw, "the ECB record must ship"
    return copy.deepcopy(raw[0])


# ------------------------------------------------- the approved record, as approved
def test_the_shipped_record_is_the_gate3_approved_one():
    record = load_registry().record_for(SOURCE_ID)
    assert record is not None
    assert record.provenance_class == "real" and record.transport == "scheduled"
    assert record.provider_id == "ecb"
    assert record.event_types == ("fx_rate",)
    assert record.subjects == (("EUR", "USD", "mid"),)
    assert record.endpoint == f"https://{HOST}", "the API host, not the HTML portal (§10)"
    assert record.egress_allowlist == (HOST,), "exactly one host (A-7)"
    assert record.credential_ref is None, "the interface is keyless (V-7)"
    assert record.gate3_decision_ref == {
        "ref": "docs/PHASE3_GATE3_APPROVAL.md", "status": "active"}
    assert record.timestamp_basis == "published", "D-G3-10 reading (i)"
    assert record.retention_policy_ref == "ecb-reference-rates-v1"
    assert record.redistribution["permitted"] is False, "L-C4"
    assert record.dedup == "within_run"


def test_the_freshness_and_plausibility_values_are_d_g3_11s():
    record = load_registry().record_for(SOURCE_ID)
    profile = record.freshness_profile
    assert profile.expected_interval_ms == 86_400_000
    assert profile.live_max_age_ms is None, "NEVER Live (D-4, W-2)"
    assert profile.stale_after_ms == 129_600_000, "stale at 1.5 days"
    assert profile.unavailable_after_ms == 604_800_000, "withdrawn at 7 days"
    assert profile.clock_tolerance_ms == 60_000
    bounds = record.plausibility["ranges"]["fx_rate:EUR/USD/mid"]
    assert bounds == {"min": "0.50", "max": "2.00"}, "decimal strings, not floats"
    assert isinstance(bounds["min"], str) and isinstance(bounds["max"], str)


def test_the_self_imposed_ceiling_is_recorded():
    """D-G3-7. The record states it; **S3 enforces it in code**, and S3 does
    not exist yet, so this asserts the configuration only."""
    limits = load_registry().record_for(SOURCE_ID).rate_limits
    assert limits["documented"] is None, "no documented limit was found (W-A)"
    ceiling = limits["self_imposed_ceiling"]
    assert "1 fetch per publication" in ceiling
    assert "3 retries" in ceiling and "6 requests/day" in ceiling


def test_no_seed_allocation_exists_for_a_real_source():
    """A seed is a synthetic-generator safeguard (AD-12 §3.1). A real source
    must neither need nor have one."""
    assert load_registry().allocation_for(SOURCE_ID) is None


# ----------------------------------------------------------------- C-1: inert by default
def test_the_flag_is_absent_and_off_by_default():
    assert from_environment({}).ecb_fx_adapter is False
    for off in ("", " ", "0", "off", "false", "no", "OFF"):
        assert from_environment({"ECB_FX_ADAPTER": off}).ecb_fx_adapter is False
    for on in ("1", "on", "true", "yes"):
        assert from_environment({"ECB_FX_ADAPTER": on}).ecb_fx_adapter is True


def test_the_default_environment_selects_nothing_at_all():
    """C-1: no source named, so the registry is not even consulted."""
    settings = from_environment({})
    assert settings.sources == () and settings.uses_adapter_path is False
    assert selected_records(load_registry()) == ()


def test_the_flag_alone_selects_nothing():
    """The flag permits; it does not select. `CBDC_INGESTION_SOURCES` selects."""
    assert selected_records(load_registry(), (), allow_real=True) == ()


def test_naming_the_source_without_the_flag_is_a_refusal():
    """Fail closed: `allow_real` defaults to False, so a caller that has not
    read the flag cannot select the real source by accident."""
    with pytest.raises(RegistryInvalid, match="ECB_FX_ADAPTER"):
        selected_records(load_registry(), (SOURCE_ID,))


def test_with_both_on_the_record_is_selectable():
    records = selected_records(load_registry(), (SOURCE_ID,), allow_real=True)
    assert [r.source_id for r in records] == [SOURCE_ID]


def test_the_synthetic_source_is_unaffected_by_the_flag():
    """D-24 preservation: the synthetic path behaves identically either way."""
    for allow in (False, True):
        records = selected_records(load_registry(), ("synthetic.fx",), allow_real=allow)
        assert [r.source_id for r in records] == ["synthetic.fx"]


def test_starting_the_service_on_the_real_source_refuses_rather_than_substituting():
    """No observation path carries real data (3.3-L exit non-claim N-3).

    The adapter exists and is driven only by the A-7-confined single fetch, so a
    service asked for the real source must stop — never quietly run the
    synthetic one, and never admit real data to an observation path."""
    from cbdc_ingestion.service import IngestionService

    service = IngestionService(20261125, sources=(SOURCE_ID,), ecb_fx_adapter=True)
    with pytest.raises(RegistryInvalid, match="no real source runs in this service"):
        service._start_adapters()


# ------------------------------------------------------- the record's own negatives
@pytest.mark.parametrize("mutation, expected", [
    ({"egress_allowlist": [HOST, "data.ecb.europa.eu"]}, "exactly one host"),
    ({"egress_allowlist": ["data.ecb.europa.eu"]}, "single egress_allowlist entry"),
    ({"endpoint": f"http://{HOST}"}, "https"),
    ({"endpoint": f"https://{HOST}/service/data?format=csv"}, "query or fragment"),
    ({"credential_ref": "ecb-api-key"}, "keyless"),
    ({"timestamp_basis": "none"}, "retrieved_at"),
    ({"timestamp_basis": "observed"}, "published timestamp"),
    ({"schedule": None}, "needs a schedule"),
    ({"provider_id": None}, "provider_id"),
    ({"rate_limits": {"documented": None, "self_imposed_ceiling": None}}, "fetch ceiling"),
    ({"redistribution": {"permitted": True, "audience": "public"}}, "redistribution"),
    ({"gate3_decision_ref": None}, "Gate 3"),
    ({"gate3_decision_ref": {"ref": "x", "status": "withdrawn"}}, "not 'active'"),
    ({"transport": "websocket"}, "not authorized"),
    ({"source_id": "synthetic.ecb"}, "prefix"),
])
def test_each_departure_from_the_approved_record_is_a_startup_failure(mutation, expected):
    raw = the_record()
    raw.update(mutation)
    with pytest.raises(RegistryInvalid, match=expected):
        parse_record(raw)


def test_a_derived_record_is_refused_outright():
    """X-2. `scheduled` is authorized now, so a `derived` record would
    otherwise load — and skip the real-source assertions, which key on `real`."""
    raw = the_record()
    raw["provenance_class"] = "derived"
    with pytest.raises(RegistryInvalid, match="derived"):
        parse_record(raw)


def test_a_non_null_live_max_age_is_a_startup_failure():
    """"Never Live" is enforced on the record, not left to the display."""
    raw = the_record()
    raw["freshness_profile"] = dict(raw["freshness_profile"], live_max_age_ms=60_000)
    with pytest.raises(RegistryInvalid, match="NEVER live"):
        parse_record(raw)


def test_the_positive_control_still_parses():
    """So the negatives above are not refusing everything."""
    assert parse_record(the_record()).source_id == SOURCE_ID
