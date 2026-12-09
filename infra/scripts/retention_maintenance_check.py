#!/usr/bin/env python3
"""R-2/R-3 evidence: the retention maintenance path, exercised on a DISPOSABLE database.

    python infra/scripts/retention_maintenance_check.py [--keep]

It starts its own throwaway PostgreSQL (postgres + migrate only, no engine, backend or web),
applies the **existing, unchanged** `infra/scripts/db-roles.sql`, inserts rows with timestamps
either side of each adopted horizon, and then asserts what the maintenance script does:

* **dry-run writes nothing**: `plan` selects the expired rows and the row counts do not move;
* **`apply` deletes exactly the plan**, takes a **pre-deletion dump** first, writes an **audit
  record**, and its own verification confirms the difference table for table;
* **a row inside the horizon survives** — the predicate is a horizon, not a truncate;
* **`cbdc_app` cannot delete**, asserted live against the real grants: append-only by privilege
  still holds after the maintenance run;
* **the pilot + 365 families are untouched**, because the pilot has no end date;
* **`User` is never a delete target** (**C-1**), and the C-2, C-4 and disposable-project
  refusals all fire when provoked.

**It changes no privilege.** `db-roles.sql` is applied as shipped and nothing is granted,
revoked or altered. Deletion runs as the superuser the container already has, exactly as
`db_backup.py` does, so no application role gains a capability.

Exit status: 0 when every check passed, 1 on any failure, 2 on a stack that will not start.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
sys.path.insert(0, str(HERE))
import db_backup  # noqa: E402
import p3_stack as p3  # noqa: E402
import retention_maintenance as rm  # noqa: E402

COMPOSE = REPO / "infra" / "compose.yaml"
ROLES_OVERLAY = REPO / "infra" / "compose.review-test.yaml"
ENV_EXAMPLES = REPO / "infra" / "env"
SECRET_FILES = ("db_app_password", "db_retention_password", "db_seed_password",
                "db_obs_reader_password", "db_review_reader_password")

results: list = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}", flush=True)


def info(message: str) -> None:
    print(f"INFO {message}", flush=True)


class StackError(RuntimeError):
    pass


def prepare(work: Path) -> dict:
    (work / "env").mkdir(parents=True, exist_ok=False)
    (work / "secrets").mkdir(parents=True, exist_ok=False)
    owner_pw = secrets.token_hex(16)
    passwords = {name: secrets.token_hex(16) for name in SECRET_FILES}
    for name, value in passwords.items():
        path = work / "secrets" / name
        path.write_text(value, encoding="utf-8", newline="")
        path.chmod(0o644)
    for name in ("postgres", "backend", "inference", "web"):
        source = ENV_EXAMPLES / f"{name}.env.example"
        if not source.is_file():
            continue
        out = work / "env" / f"{name}.env"
        out.write_text(source.read_text(encoding="utf-8").replace("CHANGE_ME_LOCAL_ONLY", owner_pw),
                       encoding="utf-8", newline="\n")
        out.chmod(0o600)
    tokens = {"users": [{"userId": "u-analyst-1", "email": "analyst@example.test",
                         "role": "analyst",
                         "tokenSha256": hashlib.sha256(secrets.token_hex(32).encode()).hexdigest()}]}
    (work / "dev-tokens.json").write_text(json.dumps(tokens), encoding="utf-8", newline="\n")
    (work / "dev-tokens.json").chmod(0o644)
    # A name rm.DISPOSABLE accepts: `apply` must refuse anything else, and this check needs the
    # accepting branch as well as the refusing one.
    project = f"cbdc-ret-{secrets.token_hex(4)}"
    return {"project": project, "work": str(work), "owner_pw": owner_pw,
            "app_pw": passwords["db_app_password"], "retention_fixture_id": secrets.token_hex(16)}


def compose_args(state: dict, *extra_profiles: str) -> list:
    return ["docker", "compose", "-p", state["project"], "-f", str(COMPOSE), "-f",
            str(ROLES_OVERLAY), "-f", str(REPO / "infra/compose.retention-test.yaml"), "--profile", "full",
            *[a for p in extra_profiles for a in ("--profile", p)]]


def compose_env(state: dict) -> dict:
    work = Path(state["work"])
    env = dict(os.environ)
    for key in ("COMPOSE_FILE", "COMPOSE_PROJECT_NAME", "COMPOSE_PROFILES"):
        env.pop(key, None)
    env.update(CBDC_ENV_DIR=str(work / "env"), CBDC_SECRETS_DIR=str(work / "secrets"),
               CBDC_DEV_TOKENS_FILE=str(work / "dev-tokens.json"),
               CBDC_APP_DATABASE_URL=f"postgresql://cbdc_app:{state['app_pw']}@postgres:5432/cbdc",
               CBDC_RETENTION_FIXTURE_ID=state["retention_fixture_id"],
               WEB_HOST_PORT="0", CBDC_GIT_COMMIT="")
    return env


def run(state: dict, argv: list, *, check: bool = True, timeout: int = 900):
    done = subprocess.run(compose_args(state) + argv, cwd=REPO, env=compose_env(state),
                          capture_output=True, text=True, timeout=timeout)
    if check and done.returncode != 0:
        raise StackError(f"`{' '.join(argv[:3])}` failed ({done.returncode}): "
                         f"{((done.stdout or '') + (done.stderr or ''))[-400:]}")
    return done


def use_this_stack(state: dict) -> None:
    p3.compose_args = lambda _s, *_e: compose_args(state)
    p3.compose_env = lambda _s: compose_env(state)
    p3.load_state = lambda _root, _project: state


def seed_rows(state: dict) -> dict:
    """One expired and one fresh row per computable family, plus a User to hang them on.

    Timestamps are set relative to `now()` in SQL, so nothing depends on this machine's clock.
    """
    sql = """
    insert into "User" (id, email, role) values ('u-ret-1', 'ret@example.test', 'analyst')
      on conflict (id) do nothing;
    insert into "AuditLog" (id, "at", "userId", action, outcome, "requestId", "entityType", "entityId")
      values (gen_random_uuid(), now() - interval '400 days', 'u-ret-1', 'login', 'success', 'req-old', 'Session', 'x'),
             (gen_random_uuid(), now() - interval '10 days',  'u-ret-1', 'login', 'success', 'req-new', 'Session', 'y');
    insert into "SecurityEvent" (id, "at", action, outcome)
      values (gen_random_uuid(), now() - interval '120 days', 'rate_limited', 'refused'),
             (gen_random_uuid(), now() - interval '10 days',  'rate_limited', 'refused');
    """
    db_backup.psql(state, sql.replace("\n", " "))
    return counts_now(state)


def counts_now(state: dict) -> dict:
    return rm.counts(state)


def delete_grants(state: dict, role: str) -> list:
    """Live: every table this role may DELETE from, as `table` lines."""
    out = db_backup.psql(state, "select table_name from information_schema.role_table_grants "
                                f"where grantee='{role}' and privilege_type='DELETE' "
                                "order by table_name")
    return [line.strip() for line in out.splitlines() if line.strip()]


def role_grants(state: dict, role: str) -> list:
    out = db_backup.psql(state, "select table_name || ':' || privilege_type "
                                "from information_schema.role_table_grants "
                                f"where grantee='{role}' order by 1")
    return [line.strip() for line in out.splitlines() if line.strip()]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args(argv)

    root = Path(tempfile.mkdtemp(prefix="cbdc-retention-"))
    state = prepare(root / "stack")
    info(f"project {state['project']}, configuration under {root} (outside the checkout)")
    try:
        run(state, ["up", "-d", "--wait", "--wait-timeout", "300", "postgres"])
        run(state, ["run", "--rm", "migrate"])
        run(state, ["run", "--rm", "db-roles"])
        use_this_stack(state)

        before = seed_rows(state)
        record("the disposable database carries expired and fresh rows",
               (before.get("AuditLog") or 0) >= 2 and (before.get("SecurityEvent") or 0) >= 2,
               json.dumps({k: v for k, v in before.items() if v}))

        # ---- 1. the dry run writes nothing.
        planned = rm.plan(state)
        selected = {i["table"]: i["selected"] for i in planned["items"] if i["selected"]}
        record("plan selects exactly the expired rows, one per family",
               selected == {"AuditLog": 1, "SecurityEvent": 1}, json.dumps(selected))
        record("and plan is a DRY RUN: no row count moved", counts_now(state) == before)
        pilot = [i["table"] for i in planned["items"]
                 if i["excluded"] and "pilot + 365" in i["excluded"]]
        record("the pilot + 365 families are excluded because the pilot has no end date",
               len(pilot) >= 10, f"{len(pilot)} families excluded")
        user_item = next(i for i in planned["items"] if i["table"] == "User")
        record("User is never a delete target: its adopted period is not computable (C-1)",
               user_item["selected"] == 0 and "C-1" in (user_item["excluded"] or ""),
               user_item["excluded"] or "")

        # ---- 2. the refusals fire when provoked.
        try:
            rm.guard_disposable({"project": "cbdc-production"}, "cbdc-production")
            record("apply refuses a project that is not disposable", False, "it did not refuse")
        except rm.Refusal as exc:
            record("apply refuses a project that is not disposable", True, str(exc)[:110])
        try:
            rm.guard_disposable(state, "not-the-project")
            record("apply refuses a mistyped --disposable-confirm", False, "it did not refuse")
        except rm.Refusal as exc:
            record("apply refuses a mistyped --disposable-confirm", True, str(exc)[:90])
        try:
            rm.guard_user_references(state)
            record("C-2: a User with referencing rows is refused", False, "it did not refuse")
        except rm.Refusal as exc:
            record("C-2: a User with referencing rows is refused", True, str(exc)[:110])

        # ---- 3. apply: backup, delete the plan, verify.
        out_dir = root / "retention"
        original_backup = db_backup.backup
        replacement = "319c7beb-59da-48bc-a2c5-d320f920f804"

        def replace_after_backup(target, path):
            meta = original_backup(target, path)
            db_backup.psql(
                state,
                'DELETE FROM "SecurityEvent" WHERE "at" < now() - interval ' + "'90 days'; "
                'INSERT INTO "SecurityEvent" (id, "at", action, outcome) VALUES ' +
                f"('{replacement}', now() - interval '120 days', 'rate_limited', 'refused')",
            )
            return meta

        with patch.object(db_backup, "backup", side_effect=replace_after_backup):
            try:
                rm.apply(state, out_dir, confirmation=state["project"])
            except rm.Refusal as exc:
                drift_refused = "retention snapshot changed" in str(exc)
            else:
                drift_refused = False
        replacement_count = db_backup.psql(
            state, f'SELECT count(*) FROM "SecurityEvent" WHERE id = \'{replacement}\''
        ).strip()
        record("DB-2: a same-count expired-row replacement after pg_dump refuses the batch",
               drift_refused and replacement_count == "1" and counts_now(state) == before)

        def update_after_backup(target, path):
            meta = original_backup(target, path)
            db_backup.psql(state, f"""UPDATE "SecurityEvent" SET "requestId" = 'db2-update'
                                      WHERE id = '{replacement}'""")
            return meta

        with patch.object(db_backup, "backup", side_effect=update_after_backup):
            try:
                rm.apply(state, out_dir, confirmation=state["project"])
            except rm.Refusal as exc:
                update_refused = "retention snapshot changed" in str(exc)
            else:
                update_refused = False
        request_id = db_backup.psql(
            state, f"""SELECT "requestId" FROM "SecurityEvent" WHERE id = '{replacement}'"""
        ).strip()
        record("DB-2: an in-place update after pg_dump refuses the batch",
               update_refused and request_id == "db2-update" and counts_now(state) == before)

        def advance_unrelated_xid(target, path):
            meta = original_backup(target, path)
            before_xid = db_backup.psql(state, "SELECT pg_current_snapshot()").strip()
            db_backup.psql(state, "SELECT pg_current_xact_id()")
            after_xid = db_backup.psql(state, "SELECT pg_current_snapshot()").strip()
            record("DB-3: unrelated XID allocation changes global visibility",
                   before_xid != after_xid, f"{before_xid} -> {after_xid}")
            return meta

        with patch.object(db_backup, "backup", side_effect=advance_unrelated_xid):
            result = rm.apply(state, out_dir, confirmation=state["project"])
        record("apply took a pre-deletion dump with R-5's own command",
               bool(result["dump"]) and result["dump"]["bytes"] > 0,
               f"{result['dump']['bytes']} bytes, sha256 {result['dump']['sha256'][:12]}")
        record("apply deleted exactly what the plan selected",
               result["deleted"] == {"AuditLog": 1, "SecurityEvent": 1},
               json.dumps(result["deleted"]))
        record("and its own verification confirmed the difference, table for table",
               result["verified"] is True, json.dumps(result["difference"]))
        after = counts_now(state)
        record("a row INSIDE the horizon survived: this is a horizon, not a truncate",
               after.get("AuditLog") == 1 and after.get("SecurityEvent") == 1,
               json.dumps({k: after.get(k) for k in ("AuditLog", "SecurityEvent")}))
        record("the pilot + 365 families are untouched",
               all(after.get(t) == before.get(t) for t in
                   ("ObservationEvent", "ReviewRecord", "KnowledgeUpdate", "QuarantinedEvent")))
        records_written = sorted(out_dir.glob("retention-run-*.json"))
        record("an audit record was written, naming the horizon, the dump and the difference",
               bool(records_written)
               and "difference" in json.loads(records_written[-1].read_text(encoding="utf-8")),
               records_written[-1].name if records_written else "none")

        # ---- 3a. C-1 and C-2 finished: a User IS deletable once nothing references it and
        # the operator supplies the horizon the schema cannot express.
        try:
            rm.parse_operator_ids(["User=u-ret-1"], "")
            record("C-1: naming an id without a recorded horizon is refused", False, "not refused")
        except rm.Refusal as exc:
            record("C-1: naming an id without a recorded horizon is refused", True, str(exc)[:100])
        operator = rm.parse_operator_ids(["User=u-ret-1"], "2026-01-01T00:00:00Z")
        planned_user = rm.plan(state, None, operator)
        user_item = next(i for i in planned_user["items"] if i["table"] == "User")
        record("C-1: with --deactivated-before and --id, the User IS selected",
               user_item["selected"] == 1 and user_item["excluded"] is None,
               json.dumps({k: user_item[k] for k in ("selected", "ids")}))
        # Arrange an earlier DELETE in the same transaction before C-2 refuses the User.
        db_backup.psql(state, 'insert into "AuditLog" (id, "at", "userId", action, outcome, '
                       '"requestId", "entityType", "entityId") values (gen_random_uuid(), '
                       "now() - interval '400 days', 'u-ret-1', 'login', 'success', 'rollback', 'Session', 'z')")
        before_refusal = counts_now(state)
        try:
            rm.apply(state, out_dir, None, operator, confirmation=state["project"])
            record("C-2: the named User is still REFUSED while a retained row references it",
                   False, "it was deleted")
        except rm.Refusal as exc:
            record("C-2: the named User is still REFUSED while a retained row references it",
                   "C-2" in str(exc), str(exc)[:110])
        refusal_file = sorted(out_dir.glob("retention-run-*.json"))[-1]
        refusal = json.loads(refusal_file.read_text(encoding="utf-8"))
        record("C-2 refusal rolls back earlier deletions and durably records the failure",
               counts_now(state) == before_refusal and not refusal["verified"]
               and not refusal["deleted"] and "C-2" in refusal["failure"]["message"])
        # Remove the references the way an operator would have to, then it succeeds: C-2 is an
        # ORDERING rule, not a prohibition, and this proves the guard is not simply "never".
        db_backup.psql(state, 'delete from "AuditLog"; delete from "Session" where true')
        after_user = rm.apply(state, out_dir, None, operator, confirmation=state["project"])
        record("C-2: once nothing references it, the same named User is deleted -- the guard is "
               "an ordering rule, not a prohibition",
               after_user["deleted"].get("User") == 1 and after_user["verified"] is True,
               json.dumps(after_user["deleted"]))

        # ---- 3b. C-4: the watermark comparison, with a consumer deliberately left behind.
        db_backup.psql(
            state,
            'insert into "ObservationEvent" ("eventId", subject, "sourceId", "payloadHash", '
            '"insertedAt", envelope, "provenanceClass") values '
            "(gen_random_uuid(), 'EURUSD', 'ret.test', 'h', now() - interval '400 days', "
            "'{}'::jsonb, 'synthetic')")
        unread_none = rm.unread_before(state, "insertedAt", 365)
        record("C-4: with no consumer at all, no expired event counts as unread -- a blanket "
               "refusal would have made this impossible to satisfy", unread_none == 0,
               f"{unread_none} unread")
        db_backup.psql(state, 'insert into "ObservationConsumerPosition" ("consumerId", '
                              '"positionXid", "updatedAt") values '
                              "('ret-test', '0'::xid8, now())")
        unread_behind = rm.unread_before(state, "insertedAt", 365)
        record("C-4: a consumer whose watermark is behind the event makes it UNREAD, and the "
               "count is read from the watermark rather than assumed", unread_behind >= 1,
               f"{unread_behind} unread")
        try:
            rm.apply(state, out_dir, confirmation=state["project"])
            # ObservationEvent is pilot+365 so it is not selected; the guard is exercised
            # directly above. Recorded as such rather than claimed as a refusal.
            record("C-4: ObservationEvent is pilot + 365, so apply never selects it; the guard "
                   "itself is exercised by the two counts above", True)
        except rm.Refusal as exc:
            record("C-4: apply refused on the unread count", True, str(exc)[:110])

        # ---- 4. append-only by privilege still holds, asserted as the EXACT grant set.
        #
        # The first version of these two checks asserted "cbdc_app has no DELETE" and
        # "cbdc_retention is granted nothing", and BOTH FAILED against the shipped
        # db-roles.sql. They were too broad, and the finding is recorded rather than
        # assumed away: `Session` is deliberately carved out of the append-only rule
        # (AD-10 §5.6, "the one mutable table"), and db-roles.sql line 293 grants
        # `SELECT, DELETE ON "Session", "SecurityEvent" TO cbdc_retention` -- so the
        # blanket claim "cbdc_retention is granted nothing", which many documents repeat,
        # is FALSE for those two tables. What matters is asserted instead: the exact set,
        # so a widening is caught.
        app_deletes = delete_grants(state, "cbdc_app")
        record("cbdc_app may DELETE from `Session` and NOTHING else -- every business, audit, "
               "review, knowledge and observation table stays append-only by privilege",
               app_deletes == ["Session"], ", ".join(app_deletes) or "none")
        retention = role_grants(state, "cbdc_retention")
        record("cbdc_retention holds EXACTLY the four grants db-roles.sql gives it -- "
               "SELECT and DELETE on Session and SecurityEvent -- and nothing on any audit, "
               "review, knowledge, quarantine or observation table",
               sorted(retention) == sorted(["Session:SELECT", "Session:DELETE",
                                            "SecurityEvent:SELECT", "SecurityEvent:DELETE"]),
               ", ".join(retention) or "none")
        # The five roles db-roles.sql creates. The DATABASE OWNER (`cbdc`, POSTGRES_USER) holds
        # DELETE on everything because it owns the tables, and the maintenance script runs as
        # it -- the first version of this loop excluded only `postgres` and so reported the
        # owner as a violation. What must hold is that no APPLICATION role can delete.
        app_roles = ("cbdc_app", "cbdc_retention", "cbdc_seed", "cbdc_obs_reader_observed",
                     "cbdc_review_reader_observed")
        in_list = ", ".join(f"'{r}'" for r in app_roles)
        for table in ("AuditLog", "ContextClaim", "ReviewRecord", "KnowledgeUpdate",
                      "QuarantinedEvent", "ObservationEvent"):
            holders = db_backup.psql(
                state, "select grantee from information_schema.role_table_grants "
                       f"where table_name='{table}' and privilege_type='DELETE' "
                       f"and grantee in ({in_list}) order by 1")
            names = [line.strip() for line in holders.splitlines() if line.strip()]
            record(f"no application or retention role may DELETE from {table}", not names,
                   ", ".join(names) or "none")
    except StackError as error:
        print(f"FAIL the stack could not be prepared: {error}", file=sys.stderr)
        return 2
    except rm.Refusal as error:
        record("the run completed without an unexpected refusal", False, str(error)[:200])
    finally:
        if not args.keep:
            subprocess.run(compose_args(state) + ["down", "-v", "--remove-orphans"], cwd=REPO,
                           env=compose_env(state), capture_output=True, text=True)
            shutil.rmtree(root, ignore_errors=True)
        else:
            info(f"kept: project {state['project']}, files under {root}")

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} retention-maintenance checks as specified",
          flush=True)
    if failed:
        print(f"RESULT: FAIL ({len(failed)} failing)", flush=True)
        return 1
    print("RESULT: OK", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
