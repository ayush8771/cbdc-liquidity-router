#!/usr/bin/env python3
"""PostgreSQL-consistent backup and restore for a disposable Phase 3 stack (Phase 3.7-S, slice S4).

Owner decision Q-5, 4 December 2026: **a PostgreSQL-consistent backup and restore, NOT a live
volume copy.** A file-level copy of a running database's volume is a torn copy unless the server
is stopped first; `pg_dump` takes a single transaction's snapshot, so what it writes is a
consistent database as of one instant, with the server still serving.

**It creates no role and changes no privilege.** It runs `pg_dump` and `pg_restore` as the
**superuser that already exists inside the database container** (`$POSTGRES_USER`, set by the
image's own environment), through `docker compose exec`. So blocker B-2 — "a backup needs a role
that can read everything" — is answered without adding one: `cbdc_app`'s narrow grants, the
append-only tables and **AD-11 Part A stay exactly as they are**, and no application role gains
the ability to read or delete anything (exclusions X-4, X-5).

The dump never leaves this host: it is written to a path the caller gives, outside the
repository, and nothing is uploaded, published or shared.

  python infra/scripts/db_backup.py backup  --project P --root DIR --out FILE
  python infra/scripts/db_backup.py restore --project P --root DIR --from FILE
  python infra/scripts/db_backup.py counts  --project P --root DIR

`restore` is destructive by construction: it drops and recreates every object the dump contains
(`pg_restore --clean --if-exists`). It refuses to run unless `--yes` is given.

Exit status: 0 on success, 1 on failure, 2 on unusable arguments.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import p3_stack as p3  # noqa: E402

# The Phase 2 records a restore must bring back, and the Phase 3 observation tables, whose loss
# AD-8 §8.1 says is bounded and must be REPORTED, not hidden (drill R-5).
PHASE2_TABLES = ("User", "TransactionRequest", "RoutingDecision", "Comparison", "Explanation", "AuditLog")
OBSERVATION_TABLES = ("ObservationEvent", "ObservationHandoffCursor")

# `-Fc` is the custom format: compressed, and restorable selectively. `pg_dump` is consistent by
# construction (one snapshot); `--serializable-deferrable` would wait for a safe snapshot and is
# deliberately not used, because a research pilot's dump must not block on a long transaction.
DUMP_ARGS = ("--format=custom", "--no-owner", "--no-privileges")
RESTORE_ARGS = ("--format=custom", "--clean", "--if-exists", "--no-owner", "--no-privileges", "--exit-on-error")


def dump_command(snapshot: str | None = None) -> list:
    """The shell run INSIDE the postgres container. The dump goes to stdout, binary."""
    args = DUMP_ARGS if snapshot is None else (*DUMP_ARGS, f"--snapshot={checked_snapshot(snapshot)}")
    return ["exec", "-T", "postgres", "sh", "-c",
            'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" ' + " ".join(args)]


def restore_command() -> list:
    """The shell run INSIDE the postgres container, reading the dump from stdin."""
    return ["exec", "-T", "postgres", "sh", "-c",
            'exec pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" ' + " ".join(RESTORE_ARGS)]


def counts_sql(tables) -> str:
    """One statement that returns a row count per table, as `table=count` lines."""
    parts = [f"select '{t}' as t, count(*) as n from \"{t}\"" for t in tables]
    return " union all ".join(parts) + " order by t"


def parse_counts(text: str) -> dict:
    """`table|count` lines from `psql -tA` into a dict. Unparsable lines are ignored."""
    out = {}
    for line in text.splitlines():
        name, sep, value = line.strip().partition("|")
        if sep and value.strip().isdigit():
            out[name] = int(value.strip())
    return out


def _state(args) -> dict:
    return p3.load_state(args.root, args.project)


def _compose(state: dict, argv: list, stdin=None, stdout=None, timeout: int = 600) -> int:
    import subprocess

    cmd = p3.compose_args(state) + argv
    return subprocess.run(cmd, cwd=p3.REPO, env=p3.compose_env(state), stdin=stdin, stdout=stdout,
                          timeout=timeout, check=False).returncode


PSQL = ["exec", "-T", "postgres", "sh", "-c",
        'exec psql -X -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tA -F"|" "$@"', "sh"]


def checked_snapshot(snapshot: str) -> str:
    if not re.fullmatch(r"[0-9A-Fa-f]+-[0-9A-Fa-f]+-[0-9]+", snapshot):
        raise p3.HarnessError("PostgreSQL did not return a valid exported snapshot")
    return snapshot


@contextmanager
def exported_snapshot(state: dict):
    """Keep the PostgreSQL transaction alive until all snapshot readers have finished."""
    cmd = p3.compose_args(state) + PSQL
    with subprocess.Popen(cmd, cwd=p3.REPO, env=p3.compose_env(state), text=True,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
        with ThreadPoolExecutor(max_workers=1) as reader:
            try:
                proc.stdin.write("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n"
                                 "SELECT pg_export_snapshot();\n")
                proc.stdin.flush()
                snapshot = reader.submit(proc.stdout.readline).result(timeout=30).strip()
                yield {**state, "snapshot": checked_snapshot(snapshot)}
            finally:
                proc.stdin.close()
                try:
                    proc.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()


def psql(state: dict, sql: str, timeout: int = 120) -> str:
    args = []
    if snapshot := state.get("snapshot"):
        args = ["-c", "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
                "-c", f"SET TRANSACTION SNAPSHOT '{checked_snapshot(snapshot)}'"]
    out = p3.run(p3.compose_args(state) + PSQL + args + ["-c", sql],
                 env=p3.compose_env(state), capture=True, check=False, timeout=timeout)
    if out.returncode != 0:
        raise p3.HarnessError(f"psql failed: {(out.stderr or out.stdout).strip()[:300]}")
    return out.stdout


def table_counts(state: dict, tables=None) -> dict:
    """Row counts for the Phase 2 records and, when they exist, the observation tables.

    A table the schema does not have is reported as absent rather than as zero: a missing table
    and an empty one are different findings after a restore.
    """
    wanted = tuple(tables or (PHASE2_TABLES + OBSERVATION_TABLES))
    present = {line.strip() for line in psql(state, "select tablename from pg_tables where schemaname='public'").splitlines()}
    known = [t for t in wanted if t in present]
    counts = parse_counts(psql(state, counts_sql(known))) if known else {}
    return {t: counts.get(t, 0) if t in present else None for t in wanted}


def backup(state: dict, out_path: Path) -> dict:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    before = table_counts(state)
    with out_path.open("wb") as handle:
        command = dump_command(state["snapshot"]) if "snapshot" in state else dump_command()
        code = _compose(state, command, stdout=handle)
    if code != 0 or not out_path.exists() or out_path.stat().st_size == 0:
        raise p3.HarnessError(f"pg_dump failed (exit {code}, {out_path.stat().st_size if out_path.exists() else 0} bytes)")
    digest = hashlib.sha256(out_path.read_bytes()).hexdigest()
    return {"path": str(out_path), "bytes": out_path.stat().st_size, "sha256": digest, "counts": before}


def privilege_state(state: dict) -> dict:
    """Does the restored database still carry AD-11 Part A's table privileges? (D-F2)

    Read from the catalogue as the superuser the container already has. It needs no role
    password, creates nothing and changes nothing.

    Three verdicts, and the middle one is the measured defect:
      `absent`  — no `cbdc_app` role, so this database has no privilege split to lose. That is
                  the drills' disposable stack (3.7-L L-3), where `db-roles.sql` was never
                  applied.
      `lost`    — the role exists and holds NO table-level privilege. This is what
                  `restore_privileges_check.py` measured: both DUMP_ARGS and RESTORE_ARGS carry
                  `--no-privileges`, so `pg_restore` recreates every table with an empty ACL.
      `present` — the role exists and holds table-level privileges.
    """
    role = psql(state, "select count(*) from pg_roles where rolname = 'cbdc_app'").strip()
    if role not in ("0", "1"):
        return {"role": "unknown", "tables": -1, "verdict": "unknown"}
    if role == "0":
        return {"role": "absent", "tables": 0, "verdict": "absent"}
    text = psql(state, "select count(*) from information_schema.role_table_grants "
                       "where grantee = 'cbdc_app'")
    try:
        tables = int(text.strip().splitlines()[0])
    except (ValueError, IndexError):
        tables = -1  # unreadable: fail closed, never pass
    return {"role": "present", "tables": tables,
            "verdict": "present" if tables > 0 else "lost"}


# What an operator must still do when the restore left no privileges (AD-8 §8.3.1, R-5 steps 2
# and 3). Printed, never run: re-applying the roles is the operator's step, not this script's.
R5_REMAINING = (
    "R-5 is NOT complete. The tables are restored and the privileges are not.\n"
    "  step 2: re-apply the existing, unchanged infra/scripts/db-roles.sql through the shipped\n"
    "          services/backend/scripts/apply-db-roles.mjs, as the database owner;\n"
    "  step 3: run services/backend/scripts/verify-db-roles.mjs and see it green BEFORE\n"
    "          restarting the services. A backend started against a privilege-less database\n"
    "          fails with `permission denied` at its first query, which reads as an\n"
    "          application fault rather than an incomplete recovery."
)


def restore(state: dict, from_path: Path, *, disposable_without_roles: bool = False) -> dict:
    if not from_path.is_file():
        raise p3.HarnessError(f"no dump at {from_path}")
    with from_path.open("rb") as handle:
        code = _compose(state, restore_command(), stdin=handle)
    # pg_restore reports a non-zero status for the DROPs of objects a clean database does not
    # have; --if-exists removes that case, so a non-zero status here is a real failure.
    if code != 0:
        raise p3.HarnessError(f"pg_restore failed (exit {code})")
    # A count cannot establish the role matrix. Keep restricted recovery
    # incomplete until the operator re-applies and runs the shipped verifier.
    privileges = privilege_state(state)
    if not (disposable_without_roles and privileges == {"role": "absent", "tables": 0, "verdict": "absent"}):
        raise p3.HarnessError(
            f"the restore completed but cbdc_app holds {privileges['tables']} table privileges.\n"
            + R5_REMAINING)
    return {"path": str(from_path), "counts": table_counts(state), "privileges": privileges}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("action", choices=("backup", "restore", "counts"))
    ap.add_argument("--project", required=True)
    ap.add_argument("--root", type=Path, default=p3.default_root())
    ap.add_argument("--out", type=Path, help="where to write the dump (backup)")
    ap.add_argument("--from", dest="source", type=Path, help="the dump to restore (restore)")
    ap.add_argument("--yes", action="store_true", help="required for restore: it drops and recreates objects")
    args = ap.parse_args(argv)
    # Argument problems first, before anything touches a project or Docker: an unusable command
    # line is a 2, and it must not depend on whether a stack happens to exist.
    if args.action == "backup" and args.out is None:
        print("backup needs --out", file=sys.stderr)
        return 2
    if args.action == "restore":
        if args.source is None:
            print("restore needs --from", file=sys.stderr)
            return 2
        if not args.yes:
            print("restore drops and recreates every object in the dump: pass --yes", file=sys.stderr)
            return 2
    try:
        state = _state(args)
        if args.action == "counts":
            print(json.dumps(table_counts(state), indent=2, sort_keys=True))
        elif args.action == "backup":
            print(json.dumps(backup(state, args.out), indent=2, sort_keys=True))
        else:
            print(json.dumps(restore(state, args.source), indent=2, sort_keys=True))
    except (p3.HarnessError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
