"""The envelopes the GOV.UK intake actually GENERATES, against the normative schema.

Phase 3.6-L-partial, critical finding 2. The fixtures in `contracts/events/`
and the TypeScript review intake were each checked, but **nothing validated an
envelope this code produces**, so two violations shipped: `payload.subdivision`
was added to the review intake and to the producer without being added to
`contracts/events/event-envelope.v1.schema.json`, and
`source.gate3_decision_ref` was emitted as `{ref, status}` where the normative
schema -- and the observation envelope contract the ECB real path already uses
-- require a string.

This runs the real producer over the synthetic fixture and validates the result
with the project's own contract checker, so a producer change that leaves the
contract behind fails here.
"""
from __future__ import annotations

import datetime
import importlib.util
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
INGESTION = ROOT / "services" / "ingestion"


@pytest.fixture(scope="module")
def envelopes():
    sys.path.insert(0, str(INGESTION))
    from cbdc_ingestion import govuk_intake  # noqa: PLC0415
    from cbdc_ingestion.adapters.govuk_bank_holidays import (  # noqa: PLC0415
        GovUkBankHolidaysAdapter, parse_payload,
    )
    from tests import govuk_fixture  # noqa: PLC0415

    at = datetime.datetime(2026, 12, 6, 14, 51, 43, tzinfo=datetime.timezone.utc)
    parsed = parse_payload(govuk_fixture.body(), today=at.date())
    observations = GovUkBankHolidaysAdapter().normalize(parsed, at)
    built, refused = govuk_intake.envelopes_for(observations)
    assert refused == (), refused
    assert built, "the fixture document yields no envelope"
    return built


@pytest.fixture(scope="module")
def checker():
    """The project's own checker and validators -- not a second implementation."""
    spec = importlib.util.spec_from_file_location(
        "check_event_contracts", ROOT / "infra" / "scripts" / "check_event_contracts.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    instance = module.Checker(ROOT)
    validators = instance.load_schemas()
    assert validators is not None, instance.problems
    return instance, validators


def verdict(checker, envelope):
    instance, validators = checker
    return instance.verdict(validators, "envelope", {"instance": envelope})


def test_every_generated_envelope_conforms(envelopes, checker):
    for envelope in envelopes:
        assert verdict(checker, envelope) == [], envelope["event_id"]


def test_the_subdivision_is_carried_and_the_contract_admits_it(envelopes, checker):
    """B1-A: the field the normative schema was missing."""
    seen = {e["payload"]["subdivision"] for e in envelopes}
    assert seen == {"GB-EAW", "GB-SCT", "GB-NIR"}


def test_an_unapproved_subdivision_is_refused_by_the_contract(envelopes, checker):
    """The closed list is the contract's, not only the producer's."""
    envelope = dict(envelopes[0])
    envelope["payload"] = {**envelope["payload"], "subdivision": "GB-XYZ"}
    assert any("subdivision" in problem for problem in verdict(checker, envelope))


def test_the_gate3_reference_is_the_string_the_contract_requires(envelopes, checker):
    for envelope in envelopes:
        assert isinstance(envelope["source"]["gate3_decision_ref"], str)
    envelope = dict(envelopes[0])
    envelope["source"] = {**envelope["source"],
                          "gate3_decision_ref": {"ref": "x", "status": "active"}}
    assert any("gate3_decision_ref" in problem for problem in verdict(checker, envelope))
