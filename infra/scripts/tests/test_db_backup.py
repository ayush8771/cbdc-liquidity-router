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


def test_a_missing_dump_is_refused(tmp_path):
    with pytest.raises(Exception):
        db.restore({"project": "cbdc-p3s-deadbeef", "work": str(tmp_path), "suffix": "deadbeef", "port": 1},
                   tmp_path / "absent.dump")
