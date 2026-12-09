"""Phase 3.7-S slice S4: the PostgreSQL-consistent backup and restore (owner decision Q-5).

No Docker and no database here: these are the pure parts — the commands that are run inside the
container, the SQL that counts rows, the parsing of psql output, and the CLI's refusals. The
drill that actually dumps, destroys and restores a live database is e2e/p3_drills.py R-5, which
needs a stack.

The point of the command assertions is Q-5 itself: the dump must be a `pg_dump` snapshot (not a
volume copy), it must run as the superuser the container already has (`$POSTGRES_USER`, never a
new role), and no application role may be named anywhere — `cbdc_app`, `cbdc_retention` and
AD-11 Part A must stay untouched (exclusions X-4, X-5).
"""
import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
import db_backup as db  # noqa: E402


def test_the_dump_is_a_pg_dump_snapshot_not_a_volume_copy():
    cmd = db.dump_command()
    assert cmd[:4] == ["exec", "-T", "postgres", "sh"]
    script = cmd[-1]
    assert "pg_dump" in script and "--format=custom" in script
    for forbidden in ("cp ", "tar ", "rsync", "/var/lib/postgresql/data", "docker cp"):
        assert forbidden not in script, f"Q-5 chose a consistent dump, not a file copy: {forbidden}"


def test_the_restore_drops_and_recreates_and_fails_loudly():
    script = db.restore_command()[-1]
    assert "pg_restore" in script
    for flag in ("--clean", "--if-exists", "--exit-on-error"):
        assert flag in script, flag


@pytest.mark.parametrize("script", [db.dump_command()[-1], db.restore_command()[-1]])
def test_neither_command_names_an_application_role(script):
    assert '-U "$POSTGRES_USER"' in script, "the superuser the container already has, never a new role"
    for role in ("cbdc_app", "cbdc_retention", "cbdc_seed", "cbdc_obs_writer", "pg_read_all_data"):
        assert role not in script, f"{role} must not appear: no privilege change is authorized (B-2, X-4)"


def test_no_command_creates_a_role_or_grants_anything():
    text = (SCRIPTS / "db_backup.py").read_text(encoding="utf-8")
    for sql in ("create role", "alter role", "grant ", "create user"):
        assert sql not in text.lower(), f"{sql!r} would be a privilege change, which Q-5 avoids by design"


def test_counts_sql_covers_the_phase2_records_and_the_observation_tables():
    sql = db.counts_sql(db.PHASE2_TABLES + db.OBSERVATION_TABLES)
    for table in db.PHASE2_TABLES + db.OBSERVATION_TABLES:
        assert f'from "{table}"' in sql, table
    assert sql.count("union all") == len(db.PHASE2_TABLES + db.OBSERVATION_TABLES) - 1
    assert "AuditLog" in sql and "RoutingDecision" in sql


def test_parse_counts_reads_psql_output_and_ignores_noise():
    text = 'AuditLog|12\nRoutingDecision|3\n\nNOTICE: something\nObservationEvent|0\n'
    assert db.parse_counts(text) == {"AuditLog": 12, "RoutingDecision": 3, "ObservationEvent": 0}


def test_restore_refuses_without_the_explicit_yes(tmp_path, capsys):
    dump = tmp_path / "d.dump"
    dump.write_bytes(b"x")
    code = db.main(["restore", "--project", "cbdc-p3s-deadbeef", "--root", str(tmp_path), "--from", str(dump)])
    assert code == 2
    assert "--yes" in capsys.readouterr().err


def test_backup_needs_an_output_path(tmp_path, capsys):
    assert db.main(["backup", "--project", "cbdc-p3s-deadbeef", "--root", str(tmp_path)]) == 2
    assert "--out" in capsys.readouterr().err


def test_an_unknown_project_is_refused_before_any_docker_command(tmp_path, capsys):
    # p3_stack.load_state refuses any project name this harness did not create.
    code = db.main(["counts", "--project", "not-ours", "--root", str(tmp_path)])
    assert code == 1
    assert "refusing project" in capsys.readouterr().err


# ---- D-F2 option (ii): the restore fails closed on a lost privilege split ----------------------
#
# The measured defect (infra/scripts/restore_privileges_check.py, 8/8): DUMP_ARGS and RESTORE_ARGS
# both carry --no-privileges, so pg_restore recreates every table with an empty ACL -- 32 cbdc_app
# grants before, 0 after. The documented three-step R-5 is unchanged; this makes its step 2
# impossible to skip silently.

STATE = {"project": "cbdc-p3s-deadbeef", "work": "/nowhere", "suffix": "deadbeef", "port": 1}


@pytest.fixture
def fake_psql(monkeypatch):
    """Answers the two catalogue queries db_backup.privilege_state asks, and nothing else."""
    def make(role_rows: str, grant_rows: str):
        def psql(_state, sql, timeout=120):
            if "pg_roles" in sql:
                return role_rows
            if "role_table_grants" in sql:
                return grant_rows
            raise AssertionError(f"unexpected query: {sql}")
        monkeypatch.setattr(db, "psql", psql)
    return make


def test_the_privilege_state_is_present_when_the_role_holds_table_privileges(fake_psql):
    fake_psql("1\n", "32\n")
    assert db.privilege_state(STATE) == {"role": "present", "tables": 32, "verdict": "present"}


def test_the_privilege_state_is_lost_when_the_role_exists_with_nothing(fake_psql):
    fake_psql("1\n", "0\n")
    assert db.privilege_state(STATE)["verdict"] == "lost"


def test_the_privilege_state_is_absent_when_there_is_no_split_to_lose(fake_psql):
    fake_psql("0\n", "")
    assert db.privilege_state(STATE) == {"role": "absent", "tables": 0, "verdict": "absent"}


def test_an_unreadable_privilege_count_is_not_a_pass(fake_psql):
    fake_psql("1\n", "NOTICE: nothing\n")
    assert db.privilege_state(STATE)["tables"] == -1


@pytest.fixture
def restore_with(monkeypatch, tmp_path):
    """A restore whose pg_restore succeeds, with the privilege answers given."""
    dump = tmp_path / "d.dump"
    dump.write_bytes(b"x")

    def make(privileges: dict):
        monkeypatch.setattr(db, "_compose", lambda *a, **k: 0)
        monkeypatch.setattr(db, "table_counts", lambda _s, tables=None: {"AuditLog": 7})
        monkeypatch.setattr(db, "privilege_state", lambda _s: privileges)
        return dump
    return make


def test_the_restore_refuses_to_report_success_when_the_privileges_are_lost(restore_with):
    dump = restore_with({"role": "present", "tables": 0, "verdict": "lost"})
    with pytest.raises(Exception) as caught:
        db.restore(STATE, dump)
    message = str(caught.value)
    assert "R-5 is NOT complete" in message
    assert "db-roles.sql" in message and "verify-db-roles.mjs" in message


def test_an_unreadable_privilege_state_also_refuses(restore_with):
    dump = restore_with({"role": "present", "tables": -1, "verdict": "lost"})
    with pytest.raises(Exception):
        db.restore(STATE, dump)


@pytest.mark.parametrize("role,verdict,tables", [("present", "present", 1), ("absent", "absent", 0)])
def test_restore_does_not_confuse_catalogue_counts_with_grant_verification(restore_with, role, verdict, tables):
    dump = restore_with({"role": role, "tables": tables, "verdict": verdict})
    with pytest.raises(db.p3.HarnessError, match="verify-db-roles"):
        db.restore(STATE, dump)


@pytest.mark.parametrize("rows", ["", "2", "1\n0", "unexpected"])
def test_unexpected_role_count_is_unknown(fake_psql, rows):
    fake_psql(rows, "")
    assert db.privilege_state(STATE)["verdict"] == "unknown"


def test_explicit_disposable_drill_can_restore_an_unrestricted_fixture(restore_with):
    dump = restore_with({"role": "absent", "tables": 0, "verdict": "absent"})
    assert db.restore(STATE, dump, disposable_without_roles=True)["counts"] == {"AuditLog": 7}


def test_the_gate_reads_the_catalogue_and_never_re_applies_the_roles():
    text = (SCRIPTS / "db_backup.py").read_text(encoding="utf-8")
    # D-F2 option (iii) was NOT taken: the dump artefact stays privilege-free on both ends.
    assert "--no-privileges" in db.DUMP_ARGS and "--no-privileges" in db.RESTORE_ARGS
    for forbidden in ("apply-db-roles.mjs\"", "run\", \"--rm\", \"db-roles"):
        assert forbidden not in text, "re-applying the roles is the operator's step, not this script's"


def test_a_missing_dump_is_refused(tmp_path):
    with pytest.raises(Exception):
        db.restore({"project": "cbdc-p3s-deadbeef", "work": str(tmp_path), "suffix": "deadbeef", "port": 1},
                   tmp_path / "absent.dump")
