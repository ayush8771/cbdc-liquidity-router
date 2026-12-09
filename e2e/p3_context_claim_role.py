#!/usr/bin/env python3
"""ContextClaim under the real cbdc_app role, and the browser T-9 capture end to end.

Phase 3.5-S2 exit requirements 6, 7 and 8 (docs/PHASE3_35S2_AUTHORIZATION.md section 9.3). Standard
library only, no new dependency.

  python e2e/p3_context_claim_role.py [--root DIR] [--keep]

What it does, against ONE disposable stack:

  Stage 1  Brings the stack up normally, so the `migrate` service applies all migrations as the
           schema OWNER. Nothing else could: cbdc_app holds no DDL privilege, by design.
  Stage 2  Applies the REAL infra/scripts/db-roles.sql inside the postgres container, substituting
           the current password placeholders exactly as services/backend/scripts/apply-db-roles.mjs
           does. The file is never copied or edited: a divergent copy would prove nothing.
  Stage 3  Asserts the privileges AS cbdc_app, by connecting as that role:
             - INSERT into "ContextClaim" succeeds (the grant works);
             - a second INSERT with the same (requestKind, recordId) is refused by the P-6 unique
               constraint, which is what becomes the 409;
             - SELECT, UPDATE and DELETE on "ContextClaim" are all REFUSED, so the append-only
               property of AD11-D13 is enforced by the database and not merely intended.
  Stage 4  Repoints the BACKEND at cbdc_app and recreates it with CONTEXT_CLAIMS=on and
           OBSERVATIONS_ROUTE_STATUS=on -- the browser capture is driven by the route_status
           frame, which the backend publishes only with that flag on. This is sound
           because `migrate` is a separate service that has already completed, so no DDL is needed
           at backend start-up. From here the running server is the OIDC role path.
  Stage 5  Runs the browser capture test (@t9) against that stack, so the claim the browser sends
           is written by a server connected as cbdc_app -- requirements 6 and 8 together with 7.

Exit status: 0 when every check passed, 1 on any failure, 2 on unusable arguments. Passwords are
generated per run, never printed and never written into the checkout.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "infra" / "scripts"))
import p3_stack as p3  # noqa: E402

ROLES_SQL = REPO / "infra" / "scripts" / "db-roles.sql"
WEB_ARGS = ["VITE_OBSERVATIONS=on", "VITE_CONTEXT_CLAIMS=on"]
RESULTS: list[tuple[str, bool, str]] = []

RECORD_SQL_ID = "11111111-2222-4333-8444-555555555555"


def check(name: str, ok: bool, detail: str = "") -> bool:
    RESULTS.append((name, bool(ok), detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(': ' + detail) if detail else ''}", flush=True)
    return bool(ok)


def sql_literal(value: str) -> str:
    """A PostgreSQL string literal, as apply-db-roles.mjs forms it."""
    return "'" + value.replace("'", "''") + "'"


def psql(state: dict, sql: str, user: str | None = None, password: str | None = None):
    """Runs one SQL string inside the postgres container. Returns the CompletedProcess."""
    if user is None:
        cmd = 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA -f -'
        env_pass = ""
    else:
        # The password reaches psql through the environment of the container's shell only: it is
        # never an argument, so it cannot appear in `docker inspect` or a process list.
        cmd = f'psql -v ON_ERROR_STOP=1 -h 127.0.0.1 -U {user} -d "$POSTGRES_DB" -tA -f -'
        env_pass = f"PGPASSWORD={password} "
    # subprocess directly, not p3.run: the SQL goes in on stdin, which p3.run does not forward.
    return subprocess.run(
        p3.compose_args(state) + ["exec", "-T", "postgres", "sh", "-c", env_pass + cmd],
        cwd=REPO, env=p3.compose_env(state), input=sql, text=True, timeout=120,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False,
    )


def refused(state: dict, sql: str, password: str) -> tuple[bool, str]:
    """True when cbdc_app is refused. The message is returned so a wrong reason cannot pass."""
    out = psql(state, sql, user="cbdc_app", password=password)
    text = (out.stdout or "").strip()
    return out.returncode != 0 and "permission denied" in text.lower(), text.splitlines()[-1][:120] if text else "(no output)"


def apply_roles(state: dict) -> str:
    """Applies the real db-roles.sql with fresh passwords. Returns cbdc_app's password."""
    app_password = secrets.token_hex(16)
    sql = ROLES_SQL.read_text(encoding="utf-8")
    passwords = {name: secrets.token_hex(16) for name in (
        "retention_password", "seed_password", "obs_reader_password", "review_reader_password"
    )}
    for name, value in {"app_password": app_password, **passwords}.items():
        sql = sql.replace(f":{name}", sql_literal(value))
    if re.search(r":\w*password", sql):
        raise RuntimeError("a :NAME placeholder was left unsubstituted in db-roles.sql")
    out = psql(state, sql)
    if out.returncode != 0:
        raise RuntimeError(f"db-roles.sql failed: {(out.stdout or '')[-400:]}")
    return app_password


def stage3_privileges(state: dict, password: str) -> None:
    claim = (
        'INSERT INTO "ContextClaim" (id, "requestKind", "recordId", "capturedAt", "userId", items) '
        "VALUES ('{id}', 'transaction', '" + RECORD_SQL_ID + "', now(), 'u-analyst-1', "
        "'[{{\"event_id\":null,\"subject\":\"EUR/USD\",\"label\":\"SIMULATED\",\"freshness\":\"fresh\",\"age_ms\":1200}}]'::jsonb);"
    )
    first = psql(state, claim.format(id="aaaaaaaa-0000-4000-8000-000000000001"), user="cbdc_app", password=password)
    check("requirement 7: cbdc_app can INSERT into ContextClaim (the GRANT works)",
          first.returncode == 0, (first.stdout or "").strip()[-160:] or "inserted")

    dup = psql(state, claim.format(id="aaaaaaaa-0000-4000-8000-000000000002"), user="cbdc_app", password=password)
    text = (dup.stdout or "").lower()
    check("requirement 7: a second claim for the same record is refused by the P-6 unique constraint (this is the 409)",
          dup.returncode != 0 and ("duplicate key" in text or "unique constraint" in text),
          (dup.stdout or "").strip().splitlines()[-1][:140] if dup.stdout else "(no output)")

    for verb, stmt in (
        ("SELECT", 'SELECT count(*) FROM "ContextClaim";'),
        ("UPDATE", 'UPDATE "ContextClaim" SET "userId" = \'x\';'),
        ("DELETE", 'DELETE FROM "ContextClaim";'),
    ):
        ok, why = refused(state, stmt, password)
        check(f"AD11-D13: cbdc_app is REFUSED {verb} on ContextClaim (append-only, enforced by the database)", ok, why)


def repoint_backend(state: dict, password: str) -> None:
    """Stage 4: the backend connects as cbdc_app, with the endpoint on."""
    env_file = Path(state["work"]) / "env" / "backend.env"
    drop = ("DATABASE_URL=", "CONTEXT_CLAIMS=", "OBSERVATIONS_ROUTE_STATUS=")
    lines = [l for l in env_file.read_text(encoding="utf-8").split('\n') if not l.startswith(drop)]
    # OBSERVATIONS_ROUTE_STATUS is needed as well as CONTEXT_CLAIMS: without it the backend
    # publishes no `route_status` frame (src/config/config.ts), and the browser capture is driven
    # by that frame, so nothing would ever be claimed. Both are set HERE, in this disposable
    # stack's own env file only -- no default and no committed configuration changes (D-24).
    lines += [
        f"DATABASE_URL=postgresql://cbdc_app:{password}@postgres:5432/cbdc",
        "CONTEXT_CLAIMS=on",
        "OBSERVATIONS_ROUTE_STATUS=on",
        "",
    ]
    env_file.write_text("\n".join(lines), encoding="utf-8", newline="\n")
    env_file.chmod(0o600)
    # --no-deps is required, not tidiness: `migrate` reads DATABASE_URL from this same
    # backend.env (infra/compose.yaml), and compose would re-run it to satisfy the backend's
    # `service_completed_successfully`. It would then attempt DDL as cbdc_app, which holds none,
    # and exit 1. With --no-deps only the backend is recreated; migrate stays completed.
    p3.run(p3.compose_args(state) + ["up", "-d", "--no-build", "--no-deps", "--force-recreate", "backend"],
           env=p3.compose_env(state), timeout=300)
    try:
        p3.wait_healthy(state, timeout_s=180)
    except RuntimeError as e:
        logs = p3.run(p3.compose_args(state) + ["logs", "--tail", "25", "backend"],
                      env=p3.compose_env(state), capture=True, check=False, timeout=60)
        check("stage 4: the backend came up healthy as cbdc_app, with CONTEXT_CLAIMS=on and OBSERVATIONS_ROUTE_STATUS=on", False,
              f"{e}; backend logs: {(logs.stdout or '')[-500:]}")
        raise
    check("stage 4: the backend came up healthy as cbdc_app, with CONTEXT_CLAIMS=on and OBSERVATIONS_ROUTE_STATUS=on", True,
          "migrate is a separate, already-completed service, so no DDL is needed at start-up")


def stage5_browser(state: dict, root: Path) -> int:
    npx = shutil.which("npx") or "npx"
    out_dir = root / "t9-output"        # Playwright's outputDir, cleared each run
    report_dir = root / "t9-reports"    # ours, so the report survives
    env = dict(
        os.environ,
        E2E_BASE_URL=f"http://127.0.0.1:{state['port']}",
        E2E_TOKENS_FILE=str(Path(state["work"]) / "smoke-tokens.json"),
        E2E_STACK_PROJECT=state["project"],
        E2E_STACK_ROOT=str(root),
        E2E_OUTPUT_DIR=str(out_dir),
        E2E_REPORT_DIR=str(report_dir),
        E2E_PYTHON=sys.executable,
        E2E_P3_STACK=str(REPO / "infra" / "scripts" / "p3_stack.py"),
    )
    print("")
    print(f"===== browser T-9 capture (project {state['project']}, port {state['port']})", flush=True)
    rc = subprocess.run(
        [npx, "playwright", "test", "-c", "playwright.p3.config.ts", "contextClaim.spec.ts", "--grep", "@t9"],
        cwd=REPO / "e2e", env=env,
    ).returncode
    report = report_dir / "t9-capture.json"
    if report.is_file():
        print("")
        print(report.read_text(encoding="utf-8"))
        print(f"report: {report}")
    check("requirements 6 and 8: the browser capture test passed against the cbdc_app-backed server", rc == 0,
          "e2e/p3/contextClaim.spec.ts @t9")
    return rc


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--root", type=Path, default=p3.default_root())
    ap.add_argument("--keep", action="store_true")
    ap.add_argument("--skip-browser", action="store_true", help="stages 1 to 4 only (the role evidence)")
    args = ap.parse_args(argv)

    try:
        state = p3.up(args.root, None, False, 0, True, WEB_ARGS)
    except p3.HarnessError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    try:
        password = apply_roles(state)
        check("stage 2: the real infra/scripts/db-roles.sql applied, placeholders substituted as the applier does", True)
        stage3_privileges(state, password)
        repoint_backend(state, password)
        if not args.skip_browser:
            stage5_browser(state, args.root)
    except Exception as e:  # noqa: BLE001 - one failed stage must still print the summary
        check(f"unexpected failure: {type(e).__name__}", False, str(e)[:300])
    finally:
        failed = [n for n, ok, _ in RESULTS if not ok]
        print("")
        print(f"RESULT: {len(RESULTS) - len(failed)} passed, {len(failed)} failed", flush=True)
        for n in failed:
            print(f"  failed: {n}", flush=True)
        if not args.keep:
            p3.cleanup(state, args.root)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
