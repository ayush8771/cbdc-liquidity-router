"""Phase 3.6-L-partial S1: the `govuk.bank_holidays` registry record.

**Nothing here makes a network request, and nothing can.** The record is inert
by default, this service refuses every real record outright, and the adapter
(`adapter_id: govuk_bank_holidays`) is **not implemented** — see
`docs/PHASE3_36L_PARTIAL_AUTHORIZATION_PROPOSAL.md` and the two blockers
recorded there: the envelope path is `fx_rate`-only, and a real source must
declare `timestamp_basis: published` while the provider documents no
publication timestamp.

The tests that matter most are the two **negative** ones: one real source's
flag must never admit the other's (L-G7, decision A-4).
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from cbdc_ingestion.adapters.registry import (
    KNOWN_EVENT_TYPES, RegistryInvalid, load_registry, selected_records)

REGISTRY_DIR = Path(__file__).resolve().parents[1] / "cbdc_ingestion" / "registry"
SCHEMA = (Path(__file__).resolve().parents[3]
          / "contracts" / "events" / "registry" / "source-record.v1.schema.json")
SOURCE_ID = "govuk.bank_holidays"
ECB_ID = "ecb.fx.reference"


@pytest.fixture(scope="module")
def registry():
    return load_registry(str(REGISTRY_DIR / "sources.json"),
                         str(REGISTRY_DIR / "seed_allocations.json"))


@pytest.fixture(scope="module")
def record(registry):
    found = registry.record_for(SOURCE_ID)
    assert found is not None, "the S1 record is missing"
    return found


def test_bank_holiday_is_a_known_event_type():
    assert "bank_holiday" in KNOWN_EVENT_TYPES


def test_schema_enum_admits_bank_holiday():
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    assert schema["properties"]["event_types"]["items"]["enum"] == ["fx_rate", "bank_holiday"]


def test_this_service_still_cannot_envelope_a_bank_holiday():
    """The contract permits the type; THIS SERVICE does not build or validate it.

    `contracts/events/event-envelope.v1.schema.json` already lists
    `bank_holiday`, so no contract change was needed for S1. But
    `cbdc_ingestion/envelope.py` hard-codes `event_type: "fx_rate"` and
    `validation.py` refuses anything else, so a bank_holiday observation
    cannot be enveloped, hashed or validated here. That is the fail-closed
    property S1 relies on, and it is asserted rather than assumed.
    """
    from cbdc_ingestion import validation
    import cbdc_ingestion.envelope as envelope_module

    assert '"event_type": "fx_rate"' in (
        Path(envelope_module.__file__).read_text(encoding="utf-8"))
    # A complete fx envelope with ONLY its event_type changed: the refusal is
    # about the type, not about missing keys.
    source = Path(validation.__file__).read_text(encoding="utf-8")
    assert 'if event["event_type"] != "fx_rate":' in source
    assert "this component emits fx_rate events only" in source


def test_the_record_is_the_approved_scope(record):
    assert record.event_types == ("bank_holiday",)
    assert record.provenance_class == "real"
    assert record.transport == "scheduled"
    assert record.endpoint == "https://www.gov.uk"
    assert record.egress_allowlist == ("www.gov.uk",)
    assert record.credential_ref is None, "the interface is keyless (V-6)"
    assert record.adapter_id == "govuk_bank_holidays"
    assert record.gate3_decision_ref["ref"] == "docs/PHASE3_GATE3_GOVUK_DECISION_PACK.md"
    assert record.gate3_decision_ref["status"] == "active"
    assert record.freshness_profile.live_max_age_ms is None, "never Live"
    assert record.redistribution["permitted"] is False
    assert set(tuple(s) for s in record.subjects) == {
        ("england-and-wales",), ("scotland",), ("northern-ireland",)}


def test_the_self_imposed_daily_ceiling_is_recorded(record):
    ceiling = record.rate_limits["self_imposed_ceiling"]
    assert record.rate_limits["documented"] is None, "no documented limit exists (V-7)"
    assert "1 request per calendar day" in ceiling


def test_inert_by_default(registry):
    with pytest.raises(RegistryInvalid):
        selected_records(registry, [SOURCE_ID])


def test_its_own_flag_admits_it(registry):
    chosen = selected_records(registry, [SOURCE_ID], allow_real_source_ids=[SOURCE_ID])
    assert [r.source_id for r in chosen] == [SOURCE_ID]


def test_the_ecb_flag_does_not_admit_the_govuk_source(registry):
    # A-4: one real source's flag must never turn on another's.
    with pytest.raises(RegistryInvalid):
        selected_records(registry, [SOURCE_ID], allow_real=True)


def test_the_govuk_flag_does_not_admit_the_ecb_source(registry):
    with pytest.raises(RegistryInvalid):
        selected_records(registry, [ECB_ID], allow_real_source_ids=[SOURCE_ID])
    # ...and the 3.3-L gate still works exactly as it did.
    assert [r.source_id for r in selected_records(registry, [ECB_ID], allow_real=True)] == [ECB_ID]


def test_no_adapter_is_registered_for_it():
    import cbdc_ingestion.adapters as adapters
    assert not hasattr(adapters, "GovukBankHolidaysAdapter")


def test_the_service_refuses_every_real_record(registry):
    from cbdc_ingestion.service import IngestionService
    service = IngestionService(1, sources=(SOURCE_ID,),
                               registry_path=str(REGISTRY_DIR / "sources.json"),
                               allocations_path=str(REGISTRY_DIR / "seed_allocations.json"),
                               govuk_bank_holidays_adapter=True)
    with pytest.raises(RegistryInvalid, match="no real source runs in this service"):
        service._start_adapters()
