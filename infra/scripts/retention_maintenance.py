#!/usr/bin/env python3
"""Owner-run retention maintenance (R-2, R-3), DRY-RUN BY DEFAULT and disposable-only.

    python infra/scripts/retention_maintenance.py plan   --project P --root DIR
    python infra/scripts/retention_maintenance.py apply  --project P --root DIR --yes \\
           --disposable-confirm <the project name again>

**What the owner authorized, and the four lines this script will not cross.**

1. **`cbdc_app` is never the deleting role, and is never granted deletion.** Every statement
   here runs as the superuser the PostgreSQL container already has (`$POSTGRES_USER`), the same
   way `db_backup.py` does, so **no application role gains any capability** and
   `infra/scripts/db-roles.sql` is untouched. The grant a non-superuser path would need is
   prepared, statement by statement, and **UNAPPLIED**, in
   `docs/PHASE3_RETENTION_GRANT_PROPOSAL.md`.
2. **Append-only protection is not weakened.** Nothing here grants, revokes, alters a role,
   drops a constraint or touches a trigger. R-5's existing private grants are unchanged.
3. **It will not delete existing data.** `apply` refuses unless the target is a **disposable**
   project this repository's own harnesses created (`cbdc-p3s-<8 hex>`, `cbdc-37l-*`,
   `cbdc-ret-*`) AND the caller repeats the project name in `--disposable-confirm`. On anything
   else it is a `plan`-only tool. A matching retention-fixture identity is also required
   on the running PostgreSQL container. R-4's **N-8** stays mandatory before exposure.
4. **It takes a backup first.** `apply` runs the shipped `db_backup.backup()` — the same
   `pg_dump` drill R-5 uses — and **refuses to delete if the dump is missing or empty**. The
   dump's path and SHA-256 go into the run record, so recovery is the documented R-5 procedure
   with a dump taken seconds before the deletion.

**Safeguards that are assertions, not prose.** Before deleting a row this script:

* refuses any table not in `POLICY` (§3 of `docs/PHASE3_RETENTION_POLICY.md`);
* refuses a table whose adopted period is **not computable** — `User` has no deactivation
  timestamp at all (conflict **C-1**), so the disposable exercise requires an explicit ID and horizon;
* refuses to delete a `User` while any retained row references it (**C-2**), by counting the
  four foreign keys rather than cascading;
* refuses to delete an `ObservationEvent` at or beyond the **oldest consumer position**
  (**C-4**), so at-least-once delivery cannot become at-most-once;
* writes an **audit record** per run (JSON, outside the repository) naming the horizon, the
  counts before, the rows selected, the dump, the counts after and the difference, and
  **verifies the difference equals the plan** — a deletion that removed anything else fails the
  run.

`plan` opens no transaction and writes nothing. Exit status: 0 on success, 1 on a refusal or a
failed verification, 2 on unusable arguments.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import db_backup  # noqa: E402  (its psql helper, and R-5's own backup command)
import p3_stack as p3  # noqa: E402

# docs/PHASE3_RETENTION_POLICY.md §3, as the owner adopted it on 8 December 2026. `days=None`
# means "pilot + 365 days": the pilot has no end date yet, so nothing expires and the table is
# NEVER a delete target until an owner records that date. That is deliberate: a rolling window
# would delete research and review records this project's grants rest on.
PILOT_PLUS_365 = None
POLICY: dict = {
    # Column names are the SCHEMA's, verified against services/backend/prisma/schema.prisma --
    # not guessed. Several differ from the obvious `createdAt`: AuditLog and SecurityEvent use
    # `at`, the observation and quarantine tables use `insertedAt`, a review decision uses
    # `decidedAt`, and ContextClaim has two -- `receivedAt`, the server's own clock, is used
    # here, never the client-claimed `capturedAt`.
    "SecurityEvent": {"days": 90, "column": "at"},
    "Session": {"days": 365, "column": "createdAt"},
    "AuditLog": {"days": 365, "column": "at"},
    "ContextClaim": {"days": 365, "column": "receivedAt"},
    # C-1: no deactivation timestamp exists on User at all, so its adopted period cannot be
    # computed FROM THE ROW. `--deactivated-before` supplies the horizon instead: the operator
    # names an instant and the ids, and without it User is never a delete target.
    "User": {"days": "operator-supplied", "column": None},
    # ReviewerIdentity models deactivation as an append-only ROW, so the horizon is computable
    # from the deactivation row's own clock -- but selecting it needs the reviewer-identity
    # query, not a column predicate, so it stays operator-supplied for now (C-1 residual).
    "ReviewerIdentity": {"days": "operator-supplied", "column": "createdAt"},
    "ReviewRecord": {"days": PILOT_PLUS_365, "column": "decidedAt"},
    "QuarantinedEvent": {"days": PILOT_PLUS_365, "column": "insertedAt"},
    "KnowledgeUpdate": {"days": PILOT_PLUS_365, "column": "createdAt"},
    "ObservationEvent": {"days": PILOT_PLUS_365, "column": "insertedAt"},
    "ObservationConsumerPosition": {"days": PILOT_PLUS_365, "column": "updatedAt"},
    "ObservationHandoffCursor": {"days": PILOT_PLUS_365, "column": "updatedAt"},
    "TransactionRequest": {"days": PILOT_PLUS_365, "column": "createdAt"},
    # C-8: RoutingDecision and Allocation carry NO timestamp of their own. Their period is
    # pilot + 365 so nothing expires, but if one were ever adopted it would have to be measured
    # through the TransactionRequest they belong to, which is a schema question, not a flag here.
    "RoutingDecision": {"days": PILOT_PLUS_365, "column": None},
    "Allocation": {"days": PILOT_PLUS_365, "column": None},
    "Comparison": {"days": PILOT_PLUS_365, "column": "createdAt"},
    "Explanation": {"days": PILOT_PLUS_365, "column": "createdAt"},
}

# Only a project one of this repository's harnesses created. Anything else is plan-only.
DISPOSABLE = re.compile(r"^cbdc-(p3s-[0-9a-f]{8}|37l-[a-z0-9-]+|ret-[0-9a-f]{8})$")

# C-2: the four foreign keys into User. A User row is refused while any of them references it.
# Verified against the schema: all four are `onDelete: Restrict`, so PostgreSQL would refuse
# the delete anyway -- this counts them first so the refusal names the reason.
USER_REFERENCES = (("TransactionRequest", "createdById"), ("Comparison", "createdById"),
                   ("AuditLog", "userId"), ("Session", "userId"))


class Refusal(RuntimeError):
    """A safeguard said no. Always an exit 1, never a warning."""


def quote(name: str) -> str:
    # Identifiers come from POLICY, which is a literal in this file; the check is here so a
    # future edit cannot introduce one that is not a bare identifier.
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name):
        raise Refusal(f"refusing {name!r}: not a bare identifier")
    return f'"{name}"'


def counts(state: dict) -> dict:
    """Row count per policy table. A table the schema lacks is reported as None."""
    present = {line.strip() for line in
               db_backup.psql(state, "select tablename from pg_tables where schemaname='public'").splitlines()}
    known = [t for t in POLICY if t in present]
    parsed = db_backup.parse_counts(db_backup.psql(state, db_backup.counts_sql(known))) if known else {}
    return {t: (parsed.get(t, 0) if t in present else None) for t in POLICY}


def unread_before(state: dict, column: str, days: int) -> int:
    """C-4: how many events older than the horizon are still UNREAD by some consumer.

    Replay is ordered on `("commitXid", "seq")` and a consumer position is a **watermark XID**,
    so an event is unread by a consumer whose `positionXid` is below the event's `commitXid`.
    Deleting an unread event turns at-least-once delivery into at-most-once, which is loss and
    not redelivery.

    Returns 0 when there is no consumer at all — nothing is waiting, so nothing can be skipped.
    That replaces a blanket refusal: the first version refused whenever ANY position row
    existed, which made the check impossible to satisfy rather than safe.

    A count that cannot be read returns -1, and the caller refuses on anything but 0.
    """
    horizon = f"now() - interval '{int(days)} days'"
    sql = ('select count(*) from "ObservationEvent" e '
           f"where e.{quote(column)} < {horizon} "
           'and exists (select 1 from "ObservationConsumerPosition" p '
           'where p."positionXid" < e."commitXid")')
    out = db_backup.psql(state, sql)
    try:
        return int(out.strip().splitlines()[0])
    except (ValueError, IndexError):
        return -1  # unreadable: fail closed


def consumer_count(state: dict) -> int:
    out = db_backup.psql(state, 'select count(*) from "ObservationConsumerPosition"')
    try:
        return int(out.strip().splitlines()[0])
    except (ValueError, IndexError):
        return -1


def plan(state: dict, now: datetime | None = None, operator_ids: dict | None = None) -> dict:
    """What `apply` would delete, and why every other table is excluded. Writes nothing.

    `operator_ids`: {table: [id, ...]} for the families whose horizon the schema cannot express
    (conflict **C-1**). An id the operator names is still subject to every other safeguard --
    C-2's reference count in particular -- so naming one is a request, not an instruction.
    """
    now = now or datetime.now(timezone.utc)
    before = counts(state)
    items = []
    for table, rule in POLICY.items():
        days, column = rule["days"], rule["column"]
        if before.get(table) is None:
            items.append({"table": table, "selected": 0, "excluded": "the table is not in this schema"})
            continue
        if days is PILOT_PLUS_365:
            items.append({"table": table, "selected": 0,
                          "excluded": "pilot + 365 days: the pilot has no recorded end date, so "
                                      "nothing has expired"})
            continue
        if days == "operator-supplied":
            selected_ids = (operator_ids or {}).get(table) or []
            items.append({"table": table, "selected": len(selected_ids), "ids": selected_ids,
                          "column": column, "days": days,
                          "excluded": None if selected_ids else
                          "no deactivation timestamp exists on this schema (conflict C-1), so "
                          "the horizon must be supplied with --deactivated-before and --id; "
                          "none was"})
            continue
        if column is None:
            items.append({"table": table, "selected": 0,
                          "excluded": "the table carries no timestamp of its own (conflict C-8)"})
            continue
        horizon_sql = f"'{now.isoformat()}'::timestamptz - interval '{int(days)} days'"
        selected = db_backup.psql(
            state, f'select count(*) from {quote(table)} where {quote(column)} < {horizon_sql}')
        try:
            n = int(selected.strip().splitlines()[0])
        except (ValueError, IndexError) as exc:
            raise Refusal(f"could not count expired rows in {table}: {selected!r}") from exc
        items.append({"table": table, "selected": n, "days": int(days), "column": column,
                      "excluded": None})
    return {"at": now.isoformat(), "counts_before": before, "items": items,
            "consumers": consumer_count(state),
            "total_selected": sum(i["selected"] for i in items)}


def parse_operator_ids(pairs: list, deactivated_before: str) -> dict:
    """`["User=u-1"]` -> {"User": ["u-1"]}, and only for families whose period is operator-supplied.

    `--deactivated-before` is REQUIRED whenever an id is named: without a recorded instant the
    deletion has no horizon at all, which is the whole of conflict C-1.
    """
    out: dict = {}
    for pair in pairs or []:
        table, _, value = pair.partition("=")
        if table not in POLICY or POLICY[table]["days"] != "operator-supplied":
            raise Refusal(f"--id is only for a family whose horizon the schema cannot express; "
                          f"{table!r} is not one")
        if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", value or ""):
            raise Refusal(f"refusing id {value!r}: unusable")
        out.setdefault(table, []).append(value)
    if out and not deactivated_before:
        raise Refusal("--deactivated-before is required with --id (conflict C-1): a deletion "
                      "with no recorded horizon is not retention")
    if deactivated_before:
        try:
            datetime.fromisoformat(deactivated_before.replace("Z", "+00:00"))
        except ValueError as exc:
            raise Refusal(f"--deactivated-before {deactivated_before!r} is not an instant") from exc
    return out


def guard_disposable(state: dict, confirm: str | None) -> None:
    project = state["project"]
    if not DISPOSABLE.match(project):
        raise Refusal(
            f"refusing to delete anything in project {project!r}: `apply` runs only on a "
            "disposable project created by this repository's harnesses. R-2's authorization is "
            "to implement and test on disposable databases; existing data is never deleted.")
    if confirm != project:
        raise Refusal("--disposable-confirm must repeat the project name exactly")


def verify_disposable_target(state: dict) -> None:
    """Prove the running PostgreSQL fixture carries this disposable run's identity."""
    marker = state.get("retention_fixture_id", "")
    if not re.fullmatch(r"[0-9a-f]{32}", marker):
        raise Refusal("apply requires an identified disposable retention fixture")
    env = p3.compose_env(state)
    container = p3.run(p3.compose_args(state) + ["ps", "-q", "postgres"],
                       env=env, capture=True).stdout.strip()
    if not re.fullmatch(r"[0-9a-f]{12,64}", container):
        raise Refusal("apply requires one running disposable PostgreSQL fixture")
    label = p3.run(["docker", "inspect", "--format",
                    '{{index .Config.Labels "org.cbdc.retention-fixture"}}', container],
                   capture=True).stdout.strip()
    if label != marker:
        raise Refusal("the running PostgreSQL fixture does not match the disposable run")


def guard_user_references(state: dict) -> None:
    """C-2: never remove a User while a retained row references it."""
    for table, column in USER_REFERENCES:
        out = db_backup.psql(state, f"select count(*) from {quote(table)} "
                                    f"where {quote(column)} is not null")
        n = int(out.strip().splitlines()[0] or 0)
        if n:
            raise Refusal(f"C-2: {n} row(s) in {table} reference a User; a User is never removed "
                          "while a retained row references it")


def fingerprint_sql(table: str) -> str:
    # Include row identity and version, even for an update that leaves the column values equal.
    row = "to_jsonb(t)::text || ':' || t.xmin::text || ':' || t.ctid::text"
    return ("SELECT encode(sha256(convert_to(coalesce(string_agg(h, '' ORDER BY h), ''), "
            "'UTF8')), 'hex') FROM "
            f"(SELECT encode(sha256(convert_to({row}, 'UTF8')), 'hex') AS h "
            f"FROM public.{quote(table)} AS t) AS rows")


def apply(state: dict, out_dir: Path, now: datetime | None = None,
          operator_ids: dict | None = None, *, confirmation: str | None = None) -> dict:
    """Back up, then validate and execute the disposable plan in one transaction."""
    record = {"plan": None, "deleted": {}, "dump": None, "verified": False,
              "outcome": "refused"}
    try:
        guard_disposable(state, confirmation)
        verify_disposable_target(state)
        with db_backup.exported_snapshot(state) as source:
            record["snapshot"] = source["snapshot"]
            planned = plan(source, now, operator_ids)
            record["plan"] = planned
            if planned["total_selected"] == 0:
                record["note"] = "nothing has expired under the adopted periods; no row was deleted"
                record["outcome"] = "no_changes"
                return record

            before = {table: count for table, count in planned["counts_before"].items()
                      if count is not None}
            fingerprints = {
                table: db_backup.psql(source, fingerprint_sql(table)).strip()
                for table in before
            }
            if any(not re.fullmatch(r"[0-9a-f]{64}", value) for value in fingerprints.values()):
                raise Refusal("could not fingerprint the pre-backup retention snapshot")
            record["row_fingerprints"] = fingerprints
            dump = out_dir / f"retention-{datetime.now(timezone.utc):%Y%m%dT%H%M%S%fZ}.dump"
            meta = db_backup.backup(source, dump)
            if not meta.get("bytes"):
                raise Refusal("the pre-deletion backup is missing or empty; refusing to delete")
            record["dump"] = {key: meta[key] for key in ("path", "bytes", "sha256")}

        cutoff = datetime.fromisoformat(planned["at"]).isoformat()
        selected = {}
        statements = [
            f"IF ({fingerprint_sql(table)}) IS DISTINCT FROM '{value}' THEN "
            f"RAISE EXCEPTION 'retention snapshot changed since planning and backup: {table}'; END IF;"
            for table, value in fingerprints.items()
        ]
        for table, count in before.items():
            statements.append(f"IF (SELECT count(*) FROM {quote(table)}) <> {count} THEN "
                              f"RAISE EXCEPTION 'retention plan changed: {table}'; END IF;")
        for item in planned["items"]:
            if item["excluded"] or not item["selected"]:
                continue
            table, column, days = item["table"], item["column"], item["days"]
            if table == "User":
                for parent, reference in USER_REFERENCES:
                    statements.append(f"IF EXISTS (SELECT 1 FROM {quote(parent)} WHERE "
                                      f"{quote(reference)} IS NOT NULL) THEN "
                                      f"RAISE EXCEPTION 'C-2: retained {parent} references a User'; END IF;")
            if days == "operator-supplied":
                if any(not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", value) for value in item["ids"]):
                    raise Refusal("unusable operator id in retention plan")
                ids = ", ".join(f"'{value}'" for value in item["ids"])
                predicate = f'"id" IN ({ids})'
            else:
                horizon = f"'{cutoff}'::timestamptz - interval '{int(days)} days'"
                predicate = f"{quote(column)} < {horizon}"
                if table == "ObservationEvent":
                    statements.append(
                        f'IF EXISTS (SELECT 1 FROM "ObservationEvent" e WHERE e.{predicate} '
                        'AND EXISTS (SELECT 1 FROM "ObservationConsumerPosition" p '
                        'WHERE p."positionXid" < e."commitXid")) THEN '
                        "RAISE EXCEPTION 'C-4: expired observations remain unread'; END IF;")
            selected[table] = item["selected"]
            statements.append(f"DELETE FROM {quote(table)} WHERE {predicate}; GET DIAGNOSTICS n = ROW_COUNT; "
                              f"IF n <> {selected[table]} THEN "
                              f"RAISE EXCEPTION 'retention deletion did not match plan: {table}'; END IF;")
        after = {table: count - selected.get(table, 0) for table, count in before.items()}
        for table, count in after.items():
            statements.append(f"IF (SELECT count(*) FROM {quote(table)}) <> {count} THEN "
                              f"RAISE EXCEPTION 'retention verification failed: {table}'; END IF;")

        # One psql command and one transaction. A raised predicate, FK or count
        # error aborts the entire batch, including earlier DELETE statements.
        locks = ", ".join(quote(table) for table in sorted(before))
        sql = ("BEGIN ISOLATION LEVEL READ COMMITTED; SET LOCAL lock_timeout = '15s'; "
               f"LOCK TABLE {locks} IN SHARE ROW EXCLUSIVE MODE; "
               "DO $retention$ DECLARE n bigint; BEGIN "
               + " ".join(statements) + " END; $retention$; COMMIT;")
        record["outcome"] = "unconfirmed"
        try:
            db_backup.psql(state, sql)
        except p3.HarnessError as exc:
            # A lost client response can also reach here. Do not claim a committed result.
            raise Refusal(str(exc)) from exc
        record.update(outcome="committed", deleted=selected, verified=True,
                      counts_after={table: after.get(table) for table in POLICY},
                      difference={table: selected.get(table, 0) for table in POLICY})
        return record
    except Exception as exc:
        record["failure"] = {"type": type(exc).__name__, "message": str(exc)}
        raise
    finally:
        write_record(out_dir, record)


def write_record(out_dir: Path, record: dict) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"retention-run-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}.json"
    pending = path.with_suffix(".tmp")
    with pending.open("x", encoding="utf-8", newline="\n") as handle:
        json.dump(record, handle, indent=2, sort_keys=True)
        handle.flush()
        os.fsync(handle.fileno())
    pending.replace(path)
    print(f"audit record: {path}", flush=True)
    return path


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("action", choices=("plan", "apply"))
    ap.add_argument("--project", required=True)
    ap.add_argument("--root", type=Path, default=p3.default_root())
    ap.add_argument("--out", type=Path, help="where the audit record and dump go "
                                            "(default: <root>/<project>/retention)")
    ap.add_argument("--yes", action="store_true", help="required for apply")
    ap.add_argument("--disposable-confirm", default="",
                    help="required for apply: repeat the project name")
    ap.add_argument("--deactivated-before", default="",
                    help="C-1: the instant the named ids were deactivated before. The schema "
                         "carries no deactivation timestamp, so the operator supplies it.")
    ap.add_argument("--id", action="append", default=[], metavar="TABLE=ID",
                    help="C-1: a row the operator names as past its horizon, e.g. User=u-1. "
                         "Repeatable. Every other safeguard still applies.")
    args = ap.parse_args(argv)
    if args.action == "apply" and not args.yes:
        print("apply deletes rows: pass --yes", file=sys.stderr)
        return 2
    try:
        state = p3.load_state(args.root, args.project)
        out_dir = args.out or (Path(state["work"]) / "retention")
        operator_ids = parse_operator_ids(args.id, args.deactivated_before)
        if args.action == "plan":
            print(json.dumps(plan(state, None, operator_ids), indent=2, sort_keys=True))
        else:
            result = apply(state, out_dir, None, operator_ids, confirmation=args.disposable_confirm)
            print(json.dumps(result, indent=2, sort_keys=True))
    except (Refusal, p3.HarnessError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
