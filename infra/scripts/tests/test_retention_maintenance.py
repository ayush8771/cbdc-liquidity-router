"""R-2/R-3: the retention maintenance script's safeguards, without a database.

The live evidence is `infra/scripts/retention_maintenance_check.py` (22/22, `RESULT: OK` on a
disposable PostgreSQL 18). These are the parts a developer machine can hold with no stack: that
the adopted periods match the policy document, that the column names match the schema, and that
the four lines the owner drew are in the code rather than only in the prose.
"""
import re
import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parents[1]
REPO = SCRIPTS.parents[1]
sys.path.insert(0, str(SCRIPTS))
import retention_maintenance as rm  # noqa: E402

SCHEMA = (REPO / "services" / "backend" / "prisma" / "schema.prisma").read_text(encoding="utf-8")
POLICY_DOC = (REPO / "docs" / "PHASE3_RETENTION_POLICY.md").read_text(encoding="utf-8")


def columns_of(model: str) -> list:
    body = re.search(rf"^model {model} \{{(.*?)^\}}", SCHEMA, re.S | re.M)
    assert body, f"{model} is not in the schema"
    return re.findall(r"^\s{2}(\w+)\s", body.group(1), re.M)


def test_the_policy_covers_every_model_in_the_schema():
    models = re.findall(r"^model (\w+) \{", SCHEMA, re.MULTILINE)
    assert sorted(rm.POLICY) == sorted(models), "the script's policy and the schema disagree"


@pytest.mark.parametrize("table", sorted(rm.POLICY))
def test_every_named_column_exists_on_its_table(table):
    column = rm.POLICY[table]["column"]
    if column is None:
        return
    assert column in columns_of(table), f"{table}.{column} is not a column"


def test_the_adopted_periods_are_the_ones_the_owner_recorded():
    # R-1, 8 December 2026: 90 days for SecurityEvent, 365 for Session, AuditLog, ContextClaim,
    # and everything else pilot + 365 (None here) or not computable.
    assert rm.POLICY["SecurityEvent"]["days"] == 90
    for table in ("Session", "AuditLog", "ContextClaim"):
        assert rm.POLICY[table]["days"] == 365, table
    # C-1: the schema has no deactivation timestamp, so the horizon comes from the operator.
    assert rm.POLICY["User"]["days"] == "operator-supplied"
    assert rm.POLICY["ReviewerIdentity"]["days"] == "operator-supplied"
    computable = [t for t, r in rm.POLICY.items() if isinstance(r["days"], int)]
    assert sorted(computable) == ["AuditLog", "ContextClaim", "SecurityEvent", "Session"]


def test_the_timestamp_columns_are_the_schemas_and_not_the_obvious_guess():
    # Several of these are NOT `createdAt`, and a wrong column would silently select nothing.
    assert rm.POLICY["AuditLog"]["column"] == "at"
    assert rm.POLICY["SecurityEvent"]["column"] == "at"
    # Never the client-claimed capturedAt.
    assert rm.POLICY["ContextClaim"]["column"] == "receivedAt"
    assert rm.POLICY["ObservationEvent"]["column"] == "insertedAt"
    assert rm.POLICY["ReviewRecord"]["column"] == "decidedAt"


def test_pilot_plus_365_is_never_a_delete_target():
    # The pilot has no recorded end date, so a rolling window must not creep in.
    assert rm.PILOT_PLUS_365 is None
    pilot = [t for t, r in rm.POLICY.items() if r["days"] is None]
    assert len(pilot) >= 10, pilot


def test_apply_refuses_any_project_that_is_not_disposable():
    for project in ("cbdc-production", "cbdc-router", "main", "", "cbdc-p3s-XXXXXXXX"):
        with pytest.raises(rm.Refusal):
            rm.guard_disposable({"project": project}, project)


@pytest.mark.parametrize("project", ["cbdc-p3s-deadbeef", "cbdc-ret-0a1b2c3d", "cbdc-37l-rp-x"])
def test_and_accepts_the_harnesses_own_disposable_names(project):
    rm.guard_disposable({"project": project}, project)


def test_the_confirmation_must_repeat_the_project_name():
    with pytest.raises(rm.Refusal):
        rm.guard_disposable({"project": "cbdc-ret-0a1b2c3d"}, "cbdc-ret-0a1b2c3e")


def test_apply_writes_a_refusal_audit_when_the_disposable_identity_is_missing(tmp_path):
    state = {"project": "cbdc-ret-deadbeef"}
    with pytest.raises(rm.Refusal, match="identified disposable"):
        rm.apply(state, tmp_path, confirmation=state["project"])
    [audit] = tmp_path.glob("retention-run-*.json")
    import json
    result = json.loads(audit.read_text(encoding="utf-8"))
    assert result["failure"]["type"] == "Refusal"
    assert result["outcome"] == "refused" and result["deleted"] == {}


def test_an_identifier_that_is_not_bare_is_refused():
    with pytest.raises(rm.Refusal):
        rm.quote('User"; drop table "User')


def test_the_script_grants_nothing_and_never_names_cbdc_app_as_a_deleter():
    text = (SCRIPTS / "retention_maintenance.py").read_text(encoding="utf-8")
    for pattern in (r"\bGRANT\s+\w+(\s*\([^)]*\))?\s+ON\b", r"\bCREATE\s+ROLE\b",
                    r"\bALTER\s+ROLE\b", r"\bTRUNCATE\b", r"\bDROP\s+", r"\bALTER\s+TABLE\b"):
        found = re.search(pattern, text.upper())
        assert found is None, f"{found.group(0)}: outside R-2's authorization"
    assert "cbdc_app" in text, "it should say in terms that cbdc_app is not the deleting role"


def test_the_four_safeguards_are_code_and_not_prose():
    text = (SCRIPTS / "retention_maintenance.py").read_text(encoding="utf-8")
    assert "db_backup.backup" in text, "a pre-deletion dump, with R-5's own command"
    assert "refusing to delete" in text, "a missing or empty dump must refuse"
    assert "write_record" in text, "an audit record per run"
    assert "retention verification failed" in text and "verified=True" in text
    assert "guard_user_references" in text and "guard_disposable" in text


def test_the_policy_document_and_the_script_agree_on_the_conflicts():
    for conflict in ("C-1", "C-2", "C-4"):
        assert conflict in POLICY_DOC, f"{conflict} must be flagged in the policy"
    text = (SCRIPTS / "retention_maintenance.py").read_text(encoding="utf-8")
    for conflict in ("C-1", "C-2", "C-4"):
        assert conflict in text, f"{conflict} must be enforced, not only flagged"


# ---- C-1 and C-4, finished -------------------------------------------------------------------

def test_an_id_may_only_be_named_for_an_operator_supplied_family():
    with pytest.raises(rm.Refusal):
        rm.parse_operator_ids(["AuditLog=x"], "2026-01-01T00:00:00Z")
    assert rm.parse_operator_ids(["User=u-1"], "2026-01-01T00:00:00Z") == {"User": ["u-1"]}


def test_naming_an_id_without_a_recorded_horizon_is_refused():
    """C-1: a deletion with no recorded instant is not retention."""
    with pytest.raises(rm.Refusal):
        rm.parse_operator_ids(["User=u-1"], "")


def test_an_unusable_horizon_or_id_is_refused():
    with pytest.raises(rm.Refusal):
        rm.parse_operator_ids(["User=u-1"], "last Tuesday")
    with pytest.raises(rm.Refusal):
        rm.parse_operator_ids(["User=u-1'; drop table \"User\" --"], "2026-01-01T00:00:00Z")


def test_nothing_is_named_by_default():
    assert rm.parse_operator_ids([], "") == {}


def test_the_c4_guard_is_a_watermark_comparison_not_a_blanket_refusal():
    text = (SCRIPTS / "retention_maintenance.py").read_text(encoding="utf-8")
    assert 'p."positionXid" < e."commitXid"' in text, (
        "C-4 must compare the consumer watermark with the event's commit XID; refusing whenever "
        "any position row exists made the check impossible to satisfy rather than safe"
    )
    assert "unread_before" in text
    # And it must refuse on an unreadable count, not pass.
    assert "return -1" in text and "C-4: expired observations remain unread" in text


@pytest.mark.parametrize("kwargs", [{}, {"confirmation": ""}, {"confirmation": "wrong"}])
def test_python_apply_requires_matching_confirmation_before_touching_database(tmp_path, monkeypatch, kwargs):
    def unexpected(*args):
        pytest.fail("confirmation must precede fixture verification and database access")

    monkeypatch.setattr(rm, "verify_disposable_target", unexpected)
    monkeypatch.setattr(rm.db_backup, "psql", unexpected)
    with pytest.raises(rm.Refusal, match="must repeat the project name"):
        rm.apply({"project": "cbdc-ret-deadbeef"}, tmp_path, **kwargs)
