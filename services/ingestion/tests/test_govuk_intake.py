"""Phase 3.6-L-partial B-1/B-2: S4's observations as review-intake envelopes.

Synthetic fixtures only, no network, no database. The end-to-end half is
`infra/scripts/review_stack.sh` with CBDC_REVIEW_OBSERVED=1.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest
from cbdc_ingestion.adapters.govuk_bank_holidays import (DIVISIONS,
                                                         GovUkBankHolidaysAdapter,
                                                         parse_payload)
from cbdc_ingestion.canonical import payload_sha256
from cbdc_ingestion.govuk_intake import (COUNTRY, SUBDIVISIONS, NotAdmissible,
                                         envelope_for, envelopes_for, event_id_for, main)

APOSTROPHE = chr(0x2019)

from tests.govuk_fixture import body, document, event

RETRIEVED = datetime(2026, 12, 6, 14, 51, 43, tzinfo=timezone.utc)
YEARS = (2026, 2027)


def observations(doc=None):
    parsed = parse_payload(
        json.dumps(doc or document(YEARS)).encode("utf-8"), today=RETRIEVED.date())
    return GovUkBankHolidaysAdapter().normalize(parsed, RETRIEVED)


def test_the_payload_is_exactly_the_four_keys_the_intake_accepts():
    """B1-A: `subdivision` joins the three, and the hash covers it."""
    for envelope in envelopes_for(observations())[0]:
        assert sorted(envelope["payload"]) == ["country", "date", "name", "subdivision"]
        assert envelope["payload"]["country"] == COUNTRY == "GBR"
        assert envelope["payload"]["subdivision"] in set(SUBDIVISIONS.values())
        assert envelope["payload_sha256"] == payload_sha256("bank_holiday", envelope["payload"])


def test_every_division_maps_to_GBR_and_its_own_ISO_3166_2_code():
    """B1-A: alpha-3 cannot express a UK division, so 3166-2 carries it."""
    envelopes, refusals = envelopes_for(observations())
    assert refusals == ()
    assert {e["payload"]["country"] for e in envelopes} == {"GBR"}
    assert {e["payload"]["subdivision"] for e in envelopes} == {"GB-EAW", "GB-SCT", "GB-NIR"}
    assert SUBDIVISIONS == {"england-and-wales": "GB-EAW", "scotland": "GB-SCT",
                            "northern-ireland": "GB-NIR"}
    # The provider's own slug is never put in the payload: the contract's field
    # is ISO 3166-2, not a GOV.UK division name.
    for envelope in envelopes:
        assert not any(d in json.dumps(envelope["payload"]) for d in DIVISIONS)


def test_an_unmapped_division_is_refused_not_guessed():
    class Fake:
        event_type = "bank_holiday"
        source_timestamp_basis = "retrieved"
        source_timestamp_ms = 1
        payload = {"division": "wales", "date": "2027-01-01", "title": "A Holiday"}

    with pytest.raises(NotAdmissible, match="3166-2"):
        envelope_for(Fake())


def test_the_division_still_separates_identities():
    """The same date and title in two divisions are two different items."""
    ids = {e["event_id"] for e in envelopes_for(observations())[0]}
    assert len(ids) == sum(len(b["events"]) for b in document(YEARS).values())
    assert event_id_for("scotland", "2027-01-01", "A Holiday") \
        != event_id_for("england-and-wales", "2027-01-01", "A Holiday")


def test_the_identity_is_deterministic_so_a_redelivery_is_the_same_item():
    first = [e["event_id"] for e in envelopes_for(observations())[0]]
    second = [e["event_id"] for e in envelopes_for(observations())[0]]
    assert first == second


def test_the_envelope_is_real_quarantined_and_retrieved():
    envelope = envelopes_for(observations())[0][0]
    assert envelope["provenance_class"] == "real"
    assert envelope["synthetic"] is None
    assert envelope["usage"] == "display_only"
    assert envelope["validation"] == {"status": "quarantined", "reasons": ["REVIEW_REQUIRED"]}
    assert envelope["review"] is None and envelope["extraction"] is None
    assert envelope["supersedes"] is None and envelope["raw_sha256"] is None
    stamps = envelope["timestamps"]
    assert stamps["source_timestamp_basis"] == "retrieved"
    assert stamps["source_timestamp"] == stamps["retrieved_at"] == stamps["emitted_at"]
    assert stamps["source_timestamp"] == "2026-12-06T14:51:43.000Z"
    # A STRING, as both envelope contracts require on a `real` envelope. The
    # registry's `status` is asserted in `gate3_ref()`, not carried on the wire.
    assert envelope["source"]["gate3_decision_ref"] ==         "docs/PHASE3_GATE3_GOVUK_DECISION_PACK.md"
    assert envelope["source"]["source_url"] == "https://www.gov.uk/bank-holidays.json"


def test_a_non_ascii_title_is_carried_verbatim_and_hashed():
    """B1-B (ii): 54 of the 253 REAL titles carry U+2019. They are now admitted,
    unchanged: nothing transliterates, normalizes or rewrites provider text."""
    doc = document(YEARS)
    title = "New Year" + APOSTROPHE + "s Day"
    doc["scotland"]["events"][0] = event("2026-01-01", title)
    envelopes, refusals = envelopes_for(observations(doc))
    assert refusals == ()
    carried = [e for e in envelopes if e["payload"]["name"] == title]
    assert len(carried) == 1
    assert carried[0]["payload"]["name"] == title  # byte for byte, U+2019 intact
    assert carried[0]["payload_sha256"] == payload_sha256("bank_holiday", carried[0]["payload"])
    assert len(envelopes) == sum(len(b["events"]) for b in doc.values())


@pytest.mark.parametrize("title", [
    "a" + chr(1) + "b",            # a C0 control: unhashable
    "a" + chr(0x7F) + "b",         # DEL
    "a" + chr(0xFFFF) + "b",       # a non-character
    chr(0xD800),                   # an unpaired surrogate: no UTF-8 encoding
    "x" + chr(0xDC00),
])
def test_a_title_that_cannot_be_hashed_is_still_refused(title):
    doc = document(YEARS)
    doc["scotland"]["events"][0] = event("2026-01-01", title)
    envelopes, refusals = envelopes_for(observations(doc))
    assert len(refusals) == 1, refusals
    assert "control character" in refusals[0] or "surrogate" in refusals[0]


def test_a_long_title_is_refused():
    doc = document(YEARS)
    doc["scotland"]["events"][0] = event("2026-01-01", "x" * 201)
    assert len(envelopes_for(observations(doc))[1]) == 1


def test_an_observation_on_another_basis_is_refused():
    class Fake:
        event_type = "bank_holiday"
        source_timestamp_basis = "published"
        source_timestamp_ms = 1
        payload = {"division": "scotland", "date": "2027-01-01", "title": "A Holiday"}

    with pytest.raises(NotAdmissible, match="retrieved"):
        envelope_for(Fake())


def test_another_event_type_is_refused():
    class Fake:
        event_type = "fx_rate"
        source_timestamp_basis = "retrieved"
        source_timestamp_ms = 1
        payload = {"division": "scotland", "date": "2027-01-01", "title": "A Holiday"}

    with pytest.raises(NotAdmissible, match="bank_holiday"):
        envelope_for(Fake())


def test_the_cli_refuses_without_the_explicit_confirmation(tmp_path, capsys):
    path = tmp_path / "doc.json"
    path.write_bytes(body(years=YEARS))
    code = main([str(path), "--retrieved-at-ms", str(int(RETRIEVED.timestamp() * 1000))])
    assert code == 2
    assert "--confirm-real-intake is required" in capsys.readouterr().out


def test_the_cli_writes_one_envelope_per_line(tmp_path, capsys):
    path = tmp_path / "doc.json"
    path.write_bytes(body(years=YEARS))
    code = main([str(path), "--retrieved-at-ms", str(int(RETRIEVED.timestamp() * 1000)),
                 "--confirm-real-intake", "--limit", "2"])
    assert code == 0
    out = capsys.readouterr()
    lines = [line for line in out.out.strip().splitlines() if line]
    assert len(lines) == 2
    assert all(json.loads(line)["provenance_class"] == "real" for line in lines)
    assert "0 refused" in out.err


def test_neither_govuk_module_reaches_a_parser_scraper_or_knowledge_layer():
    """C-7 and C-10 at source level, for the two modules on the GOV.UK path.

    The import surface IS the claim: no HTML parser, no scraping tool, no
    network client, no database client, and nothing from `src/` or the knowledge
    layer. Only the import lines are scanned: these modules' prose discusses the
    knowledge layer and the gates at length, and a whole-file substring scan
    would match the documentation and prove nothing.
    """
    from pathlib import Path

    package = Path(__file__).resolve().parents[1] / "cbdc_ingestion"
    for name in ("govuk_intake.py", "adapters/govuk_bank_holidays.py"):
        source = (package / name).read_text(encoding="utf-8")
        imported = [line.strip() for line in source.splitlines()
                    if line.strip().startswith(("import ", "from "))]
        for forbidden in ("requests", "urllib", "http", "socket", "scrapegraph",
                          "bs4", "beautifulsoup", "lxml", "html", "src.", "memory",
                          "knowledge", "subprocess", "prisma", "psycopg", "cognee"):
            offenders = [line for line in imported if forbidden in line.lower()]
            assert offenders == [], f"{name} imports {forbidden!r}: {offenders}"
        for line in imported:
            assert (line.startswith("from .") or line.startswith("from __future__")
                    or line in {"import json", "import uuid", "import argparse", "import sys"}
                    or line.startswith(("from datetime import", "from typing import",
                                        "import ssl"))), f"{name}: {line}"
        # Review finding 7, 7 December 2026: the scan above reads IMPORT LINES,
        # so a dynamic import was invisible to it and the whole assertion could
        # have been a false positive. Neither module may reach for one.
        for dynamic in ("__import__", "importlib", "exec(", "eval("):
            assert dynamic not in source, f"{name} uses {dynamic}: the import scan cannot see it"


def test_the_intake_module_still_carries_no_provider_url_in_code():
    """The URL comes from the registry record, which is configuration under review."""
    from pathlib import Path

    source = (Path(__file__).resolve().parents[1] / "cbdc_ingestion"
              / "govuk_intake.py").read_text(encoding="utf-8")
    code = [line for line in source.splitlines()
            if not line.strip().startswith("#") and "https://" in line]
    # Only the docstring may quote it; no executable line may.
    assert all("www.gov.uk" not in line or '"""' in line or line.strip().startswith("*")
               for line in code), code


# ------------------------------ review findings 10 and 11, 7 December 2026

def test_a_withdrawn_gate_3_decision_fails_the_whole_run(monkeypatch):
    """Finding 11: it used to be one refusal per item, and exit 0.

    A missing or withdrawn Gate 3 decision is a condition of the SOURCE, so it
    must stop the run, not be reported 253 times as if each holiday were
    separately inadmissible.
    """
    from cbdc_ingestion import govuk_intake

    class _Record:
        endpoint = "https://www.gov.uk"
        gate3_decision_ref = {"ref": "docs/X.md", "status": "withdrawn"}

    class _Registry:
        def record_for(self, _source_id):
            return _Record()

    monkeypatch.setattr(govuk_intake, "load_registry", lambda: _Registry())
    items = observations()
    with pytest.raises(govuk_intake.SourceNotApproved):
        govuk_intake.envelopes_for(items)
    # And it is NOT the per-item type, so no caller can swallow it as a refusal.
    assert not issubclass(govuk_intake.SourceNotApproved, govuk_intake.NotAdmissible)


def test_the_registry_is_read_once_for_a_whole_run(monkeypatch):
    """Finding 11: two reads per observation, so 506 for one real document."""
    from cbdc_ingestion import govuk_intake

    loads = []
    original = govuk_intake.load_registry
    monkeypatch.setattr(govuk_intake, "load_registry",
                        lambda: (loads.append(1), original())[1])
    items = observations()
    envelopes, refusals = govuk_intake.envelopes_for(items)
    assert envelopes and refusals == ()
    assert len(loads) == 2, f"{len(loads)} registry loads for {len(items)} observations"


@pytest.mark.parametrize("value", ["0", "-1", "1", "99999999999999", "1700000000000"])
def test_the_cli_refuses_a_retrieved_instant_outside_its_window(value, tmp_path, capsys):
    """Finding 10: `type=int` accepted any integer, including 1970 and the year 50000."""
    document_path = tmp_path / "doc.json"
    document_path.write_text(json.dumps(document(YEARS)), encoding="utf-8")
    with pytest.raises(SystemExit) as raised:
        main([str(document_path), "--retrieved-at-ms", value, "--confirm-real-intake"])
    assert raised.value.code == 2
    assert "retrieved" in capsys.readouterr().err


def test_the_cli_accepts_the_present_instant():
    from datetime import datetime as _dt
    from cbdc_ingestion.govuk_intake import _retrieved_at_ms

    now = int(_dt.now(timezone.utc).timestamp() * 1000)
    assert _retrieved_at_ms(str(now)) == now
    with pytest.raises(Exception):
        _retrieved_at_ms("not-a-number")
