"""AD-8 §8.3.1: `restore_privileges_check.py` must assert the CURRENT role model.

Static, no Docker. The live run needs a PostgreSQL stack and is recorded separately.

Why this file exists: the first ever `phase3-hardening` dispatch (run 47993494354) failed its
`restore` job at its own BASELINE, with *"FAIL R-Q7 rev observed view expected allowed got not
run (no CBDC_REVIEW_READER_DATABASE_URL)"*. `db-roles.sql` creates five roles, three of which
`verify-db-roles.mjs` connects as, and the check supplied only two URLs. A verifier check that
does not run counts as a failure — correctly — so the measurement never happened.

These tests hold the check in step with `db-roles.sql`, which is the thing that drifted.
"""
import re
from pathlib import Path

INFRA = Path(__file__).resolve().parents[1]
CHECK = INFRA / "restore_privileges_check.py"
ROLES_SQL = INFRA / "db-roles.sql"
REPO = INFRA.parents[1]
VERIFIER = REPO / "services" / "backend" / "scripts" / "verify-db-roles.mjs"

# The role URLs verify-db-roles.mjs reads. A role it cannot connect as leaves its own half
# unasserted, which the verifier reports as `not run` and treats as a failure.
REQUIRED_URLS = ("CBDC_APP_DATABASE_URL", "CBDC_OBS_READER_DATABASE_URL",
                 "CBDC_REVIEW_READER_DATABASE_URL")


def check_text() -> str:
    return CHECK.read_text(encoding="utf-8")


def test_the_verifier_still_reads_exactly_these_role_urls():
    # If the verifier grows a fourth role URL, this fails and the check below must follow it.
    verifier = VERIFIER.read_text(encoding="utf-8")
    # APP_DATABASE_URL is the documented alias for the first one, not a fourth role.
    found = sorted(set(re.findall(r"CBDC_\w*DATABASE_URL", verifier)))
    assert found == sorted(REQUIRED_URLS), f"the verifier's role URLs changed: {found}"


def test_the_check_supplies_every_role_url_the_verifier_reads():
    text = check_text()
    missing = [name for name in REQUIRED_URLS if name not in text]
    assert missing == [], f"not supplied, so their checks would not run: {missing}"


def test_it_names_every_login_role_db_roles_sql_creates():
    sql = ROLES_SQL.read_text(encoding="utf-8")
    roles = sorted(set(re.findall(r"CREATE ROLE (\w+) LOGIN", sql)))
    assert len(roles) >= 5, f"the walk found only {roles}"
    text = check_text()
    # Only the three the verifier connects as need a URL here; the other two (cbdc_retention,
    # cbdc_seed) are asserted BY those connections, and cbdc_retention is granted nothing.
    for role in ("cbdc_app", "cbdc_obs_reader_observed", "cbdc_review_reader_observed"):
        assert role in roles, f"{role} is no longer created by db-roles.sql"
        assert role in text, f"{role} has no connection in the restore check"


def test_every_role_password_secret_is_written():
    text = check_text()
    for secret in ("db_app_password", "db_obs_reader_password", "db_review_reader_password"):
        assert secret in text, f"{secret} must be written, or db-roles fails before granting"


def test_a_not_run_check_is_reported_loudly_and_never_as_a_pass():
    text = check_text()
    assert '"not run" in line' in text, (
        "a verifier check that did not run must be surfaced: that is how run 47993494354's "
        "cause sat one line deep in the output"
    )
    # And the overall verdict still comes from the verifier's exit status, not from parsing.
    assert "done.returncode == 0" in text


def test_it_still_applies_and_re_applies_only_the_existing_unchanged_sql():
    text = check_text()
    assert 'run(state, ["run", "--rm", "db-roles"])' in text, "the shipped applier, unchanged"
    # SQL-shaped statements, not the words: the module's prose explains WHY a GRANT does not
    # survive a restore, which a bare word check would forbid.
    for pattern in (r"GRANT\s+\w+(\s*\([^)]*\))?\s+ON", r"CREATE\s+ROLE",
                    r"ALTER\s+ROLE", r"DROP\s+ROLE", r"psql\s+-f"):
        found = re.search(pattern, text.upper().replace("`", "")) or re.search(pattern, text)
        assert found is None, f"{found.group(0)}: this check writes no SQL of its own"
