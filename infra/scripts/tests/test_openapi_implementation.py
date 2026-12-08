"""D-F7: `contracts/openapi/app.v1.yaml` reconciled against the implementation.

`check_contracts.py` already proves the fixtures validate against the schemas. What nothing
checked is the **surface**: that the operations the specification declares are exactly the
routes the backend registers. A specification prepared for formal approval has to be true about
that, and it is the one kind of drift a fixture cannot catch — a route added without a spec
entry has no fixture either.

The implementation's own tables are the authority: `API_ROUTES` and `AUTH_ROUTES` in
`services/backend/src/app.ts`, which `createApp` uses for its 405 answers and which a backend
test already holds in step with the registered handlers.

The Phase 3 `/api/rt/v1/*` surface is deliberately **not** in this specification: it is
default-off and governed by the Phase 3 records, not by Phase 2's contract. That is asserted
here too, so it is a recorded decision rather than an omission.
"""
import re
from pathlib import Path

import pytest
import yaml

REPO = Path(__file__).resolve().parents[3]
APP_TS = REPO / "services" / "backend" / "src" / "app.ts"
SPEC = REPO / "contracts" / "openapi" / "app.v1.yaml"
METHODS = ("get", "post", "put", "patch", "delete")


def route_table(name: str) -> dict:
    """`export const <name>: RouteMethods = Object.freeze({ ... })` from app.ts."""
    text = APP_TS.read_text(encoding="utf-8")
    match = re.search(rf"export const {name}: RouteMethods = Object\.freeze\(\{{(.*?)\}}\);",
                      text, re.DOTALL)
    assert match, f"{name} not found in app.ts: this test, not the code, is out of date"
    found = {}
    for path, methods in re.findall(r'"([^"]+)":\s*\[([^\]]*)\]', match.group(1)):
        found[path] = sorted(m.strip().strip('"').lower() for m in methods.split(",") if m.strip())
    assert found, f"{name} parsed as empty"
    return found


def implemented() -> dict:
    # Express `:id` is OpenAPI `{id}`.
    merged = {**route_table("API_ROUTES"), **route_table("AUTH_ROUTES")}
    return {re.sub(r":(\w+)", r"{\1}", path): methods for path, methods in merged.items()}


@pytest.fixture(scope="module")
def spec():
    return yaml.safe_load(SPEC.read_text(encoding="utf-8"))


def declared(spec) -> dict:
    return {path: sorted(m for m in item if m in METHODS) for path, item in spec["paths"].items()}


def test_the_specification_declares_exactly_the_registered_paths(spec):
    only_in_spec = sorted(set(declared(spec)) - set(implemented()))
    only_in_code = sorted(set(implemented()) - set(declared(spec)))
    assert only_in_spec == [], f"declared but not registered: {only_in_spec}"
    assert only_in_code == [], f"registered but not declared: {only_in_code}"


def test_every_path_declares_exactly_the_registered_methods(spec):
    wrong = {path: (methods, declared(spec)[path])
             for path, methods in implemented().items()
             if declared(spec).get(path) != methods}
    assert wrong == {}, f"method mismatch (registered, declared): {wrong}"


def test_the_phase3_surface_is_deliberately_absent(spec):
    # Default-off and governed by the Phase 3 records. If one of these ever appears here, the
    # Phase 2 contract has silently grown a Phase 3 capability.
    rt = sorted(set(re.findall(r'"(/api/rt/v1/[^"]*)"', APP_TS.read_text(encoding="utf-8"))))
    assert rt, "the Phase 3 routes were not found: this test is out of date"
    assert [p for p in declared(spec) if p.startswith("/api/rt/")] == []


def test_the_two_documents_carry_the_same_version():
    app_spec = yaml.safe_load(SPEC.read_text(encoding="utf-8"))
    inference = yaml.safe_load((REPO / "contracts" / "openapi" / "inference.v1.yaml")
                               .read_text(encoding="utf-8"))
    assert app_spec["info"]["version"] == inference["info"]["version"] == "0.4.0"


def test_the_approval_pack_records_the_decision_and_the_open_items():
    pack = (REPO / "docs" / "PHASE3_OPENAPI_APPROVAL.md").read_text(encoding="utf-8")
    for item in ("response-size limit", "AD11-D8", "Q20"):
        assert item in pack, f"{item} must stay disclosed as an open item"
    # D-F7, 8 December 2026: accepted as the owner's NORMATIVE CANDIDATES, and the mandatory
    # independent sign-offs must never be claimed to have happened.
    assert "normative candidates" in pack.lower()
    assert "have not occurred" in pack.lower()
    assert "D-20 is not satisfied" in pack or "D-20 is NOT satisfied" in pack


def test_no_document_claims_the_independent_signoffs_happened():
    for name in ("PHASE3_OPENAPI_APPROVAL.md", "PHASE2_STATUS.md"):
        text = (REPO / "docs" / name).read_text(encoding="utf-8")
        for claimed in ("approved by Dev A", "signed off by Dev", "Dev A, B and C approved"):
            assert claimed not in text, f"{name} must not claim a review that did not happen"
    readme = (REPO / "contracts" / "README.md").read_text(encoding="utf-8")
    assert "NOT occurred" in readme or "not occurred" in readme


def test_phase2_m0_is_not_recorded_as_closed():
    status = (REPO / "docs" / "PHASE2_STATUS.md").read_text(encoding="utf-8")
    m0 = next(line for line in status.splitlines() if line.startswith("| M0 "))
    assert "not** closed" in m0 or "not closed" in m0, "M0 closes on the sign-offs, not on D-F7"
