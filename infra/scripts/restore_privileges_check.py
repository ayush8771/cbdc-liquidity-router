#!/usr/bin/env python3
"""Phase 3.7-L: do the AD-11 Part A privileges still hold after drill R-5's restore?

    python infra/scripts/restore_privileges_check.py [--keep]

This closes 3.7-L's **L-3**, the second half of its acceptance criterion 5: "the drills and the
restore are re-run on the TLS configuration, **and the restored database passes the same live
privilege assertions (`verify-db-roles.mjs`) as before**". 3.7-L could not make that claim,
because the drills' disposable stack never had `db-roles.sql` applied, so there was no "as
before" to compare with. The owner authorized applying the **existing, unchanged**
`infra/scripts/db-roles.sql` in the disposable test stack only, which is what this does.

**It changes no privilege anywhere else, creates no role of its own, and writes no SQL.** It
runs the shipped `scripts/apply-db-roles.mjs` against the shipped `db-roles.sql`, and the
shipped `scripts/verify-db-roles.mjs` as the assertion. The backup and restore are the SAME
commands drill R-5 uses, imported from `infra/scripts/db_backup.py` rather than restated, so
this measures the real recovery procedure and not a lookalike.

**Only three services are started** — postgres, migrate and db-roles. The engine, the backend
and the web container play no part in a question about table privileges, and building them
would add several minutes for nothing.

The sequence, and why each step is there:

  1. apply the roles, then `verify-db-roles.mjs` — the BASELINE. Without it, a failure later
     could just as well mean the roles never applied.
  2. `pg_dump`, then `drop schema public cascade`, then `pg_restore` — R-5's own procedure.
  3. `verify-db-roles.mjs` again. **This is the measurement, not a formality**: R-5's dump and
     restore both carry `--no-privileges`, so whether a GRANT survives is a question about the
     procedure, and the answer is reported either way.
  4. re-apply the unchanged `db-roles.sql` and verify once more, which establishes whether
     recovery is completable at all and what it costs.

Exit status: 0 when the run reached a verdict and every check that should pass did, 1 on an
unexpected failure, 2 on unusable arguments or a stack that will not start.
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

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
sys.path.insert(0, str(HERE))
import db_backup  # noqa: E402  (the SAME dump and restore commands drill R-5 runs)
import p3_stack as p3  # noqa: E402

COMPOSE = REPO / "infra" / "compose.yaml"
ROLES_OVERLAY = REPO / "infra" / "compose.review-test.yaml"  # carries the one-shot db-roles service
ENV_EXAMPLES = REPO / "infra" / "env"
SECRET_FILES = ("db_app_password", "db_retention_password", "db_seed_password",
                "db_obs_reader_password",
                # Phase 3.6-L-partial S2 (Z-7): apply-db-roles.mjs requires one file
                # per role password, and the review queue's observed-family reader is
                # the fifth. Without it the db-roles service exits before granting
                # anything, so R-5's restore step would fail for a missing secret
                # rather than for the privilege gap this check measures.
                "db_review_reader_password")

results: list = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}", flush=True)


def info(message: str) -> None:
    print(f"INFO {message}", flush=True)


class StackError(RuntimeError):
    """The stack could not be prepared or started (exit status 2)."""


def prepare(work: Path) -> dict:
    """Disposable configuration OUTSIDE the checkout. Passwords are written, never returned."""
    (work / "env").mkdir(parents=True, exist_ok=False)
    (work / "secrets").mkdir(parents=True, exist_ok=False)
    owner_pw = secrets.token_hex(16)
    passwords = {name: secrets.token_hex(16) for name in SECRET_FILES}
    for name, value in passwords.items():
        path = work / "secrets" / name
        path.write_text(value, encoding="utf-8", newline="")
        path.chmod(0o644)  # read inside containers that run as a different uid
    for name in ("postgres", "backend", "inference", "web"):
        source = ENV_EXAMPLES / f"{name}.env.example"
        if not source.is_file():
            continue
        text = source.read_text(encoding="utf-8").replace("CHANGE_ME_LOCAL_ONLY", owner_pw)
        out = work / "env" / f"{name}.env"
        out.write_text(text, encoding="utf-8", newline="\n")
        out.chmod(0o600)
    # The token file the base compose mounts. No token here is ever used: nothing authenticates.
    tokens = {"users": [{"userId": "u-analyst-1", "email": "analyst@example.test",
                         "role": "analyst",
                         "tokenSha256": hashlib.sha256(secrets.token_hex(32).encode()).hexdigest()}]}
    (work / "dev-tokens.json").write_text(json.dumps(tokens), encoding="utf-8", newline="\n")
    (work / "dev-tokens.json").chmod(0o644)
    project = f"cbdc-37l-rp-{secrets.token_hex(4)}"
    return {"project": project, "work": str(work), "owner_pw": owner_pw,
            "app_pw": passwords["db_app_password"], "obs_pw": passwords["db_obs_reader_password"],
            # 3.6-L-partial S2 added a THIRD role. Omitting its URL made verify-db-roles.mjs
            # report `not run` for the review-reader checks, which the verifier counts as a
            # failure -- correctly -- so this check's own BASELINE failed on the first CI
            # dispatch (run 47993494354, "FAIL R-Q7 rev observed view expected allowed got not
            # run (no CBDC_REVIEW_READER_DATABASE_URL)").
            "review_pw": passwords["db_review_reader_password"]}


def compose_args(state: dict, *extra_profiles: str) -> list:
    return ["docker", "compose", "-p", state["project"],
            "-f", str(COMPOSE), "-f", str(ROLES_OVERLAY), "--profile", "full",
            *[a for p in extra_profiles for a in ("--profile", p)]]


def compose_env(state: dict) -> dict:
    work = Path(state["work"])
    env = dict(os.environ)
    for key in ("COMPOSE_FILE", "COMPOSE_PROJECT_NAME", "COMPOSE_PROFILES"):
        env.pop(key, None)
    env.update(
        CBDC_ENV_DIR=str(work / "env"),
        CBDC_SECRETS_DIR=str(work / "secrets"),
        CBDC_DEV_TOKENS_FILE=str(work / "dev-tokens.json"),
        # Interpolated when the overlay is PARSED, so it must be set even though the backend
        # service is never started here.
        CBDC_APP_DATABASE_URL=f"postgresql://cbdc_app:{state['app_pw']}@postgres:5432/cbdc",
        WEB_HOST_PORT="0",
        CBDC_GIT_COMMIT="",
    )
    return env


def run(state: dict, argv: list, *, check: bool = True, timeout: int = 900):
    done = subprocess.run(compose_args(state) + argv, cwd=REPO, env=compose_env(state),
                          capture_output=True, text=True, timeout=timeout)
    if check and done.returncode != 0:
        raise StackError(f"`{' '.join(argv[:3])}` failed with exit {done.returncode}: "
                         f"{((done.stdout or '') + (done.stderr or ''))[-400:]}")
    return done


def use_this_stack(state: dict) -> None:
    """Points db_backup's helpers at THIS stack.

    db_backup builds its commands through `p3_stack.compose_args`/`compose_env`, which know only
    the p3_stack harness's own file set. Rebinding those two is what lets the dump, the restore
    and the row counts here be the SAME code drill R-5 runs — the whole point of the check —
    rather than a second implementation that might differ in exactly the argument under test.
    """
    p3.compose_args = lambda _state, *_extra: compose_args(state)
    p3.compose_env = lambda _state: compose_env(state)


def apply_roles(state: dict) -> None:
    """The shipped apply-db-roles.mjs against the shipped, UNCHANGED db-roles.sql."""
    run(state, ["run", "--rm", "db-roles"])


def verify_roles(state: dict) -> tuple:
    """`verify-db-roles.mjs` in the same image, as ALL THREE roles. Returns (ok, summary)."""
    work = Path(state["work"])
    app_url = f"postgresql://cbdc_app:{state['app_pw']}@postgres:5432/cbdc"
    obs_url = f"postgresql://cbdc_obs_reader_observed:{state['obs_pw']}@postgres:5432/cbdc"
    review_url = (f"postgresql://cbdc_review_reader_observed:{state['review_pw']}"
                  "@postgres:5432/cbdc")
    done = subprocess.run(
        compose_args(state) + [
            "run", "--rm", "--no-deps",
            "-e", f"CBDC_APP_DATABASE_URL={app_url}",
            "-e", f"CBDC_OBS_READER_DATABASE_URL={obs_url}",
            # All THREE roles the current db-roles.sql creates: a `not run` check is a failure
            # in the verifier, so a missing URL is a missing assertion, never a pass.
            "-e", f"CBDC_REVIEW_READER_DATABASE_URL={review_url}",
            "--entrypoint", "node", "db-roles", "scripts/verify-db-roles.mjs",
        ],
        cwd=REPO, env=compose_env(state), capture_output=True, text=True, timeout=900)
    text = (done.stdout or "") + (done.stderr or "")
    # The script's own summary line, kept verbatim: the count is its evidence, not ours.
    summary = next((line.strip() for line in reversed(text.splitlines())
                    if "RESULT" in line or "checks" in line), text.strip().splitlines()[-1]
                   if text.strip() else "")
    failing = [line.strip() for line in text.splitlines()
               if line.strip().startswith("FAIL") or "permission denied" in line]
    not_run = [line for line in failing if "not run" in line]
    if not_run:
        # Loud, because this is exactly how the first CI dispatch failed and the reason was
        # one line deep in the output.
        info(f"{len(not_run)} verifier check(s) did NOT RUN; the first is: {not_run[0][:160]}")
    return done.returncode == 0, (summary or "")[:200] + (
        f" | first problem: {failing[0][:120]}" if failing and done.returncode != 0 else "")


def table_privilege_count(state: dict) -> int:
    """How many table-level grants cbdc_app holds, straight from the catalogue."""
    text = db_backup.psql(
        state,
        "select count(*) from information_schema.role_table_grants "
        "where grantee = 'cbdc_app'")
    try:
        return int(text.strip().splitlines()[0])
    except (ValueError, IndexError):
        return -1


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--keep", action="store_true", help="leave the stack and its dump in place")
    args = parser.parse_args(argv)

    root = Path(tempfile.mkdtemp(prefix="cbdc-37l-restore-"))
    state = prepare(root / "stack")
    # db_backup drives compose through its own helpers, which read these two keys.
    backup_state = {"project": state["project"], "work": state["work"]}
    info(f"project {state['project']}, configuration under {root} (outside the checkout)")
    try:
        info("starting postgres only: a question about table privileges needs no engine, "
             "backend or web container")
        run(state, ["up", "-d", "--wait", "--wait-timeout", "300", "postgres"])
        run(state, ["run", "--rm", "migrate"])
        # verify-db-roles.mjs inserts a Session for CBDC_VERIFY_USER_ID, so that User row has to
        # exist: without it the INSERT is refused for a FOREIGN KEY violation and would read as
        # a privilege failure. Found by the first run of this check.
        subprocess.run(compose_args(state, "seed") + ["run", "--rm", "seed"],
                       cwd=REPO, env=compose_env(state), capture_output=True, text=True,
                       timeout=900)
        use_this_stack(state)

        # ---- 1. the baseline.
        apply_roles(state)
        granted = table_privilege_count(state)
        record("the roles applied: cbdc_app holds table grants before anything else happens",
               granted > 0, f"{granted} table-level grants")
        ok, summary = verify_roles(state)
        record("BASELINE: verify-db-roles.mjs passes on the freshly migrated database", ok, summary)
        if not ok:
            info("the baseline failed, so nothing after this would mean anything")
            return 1

        # ---- 2. R-5's own procedure, with R-5's own commands.
        dump = root / "r5.dump"
        meta = db_backup.backup(backup_state, dump)
        record("R-5's pg_dump succeeded, with the same arguments the drill uses",
               meta["bytes"] > 0, f"{meta['bytes']} bytes, sha256 {meta['sha256'][:12]}")
        db_backup.psql(backup_state, "drop schema public cascade; create schema public")
        lost = table_privilege_count(state)
        record("the loss is real: the schema is gone, so no grant remains", lost == 0,
               f"{lost} grants")
        # D-F2 option (ii) made the restore FAIL CLOSED when the privilege split is missing, so
        # the refusal is now part of R-5 rather than an error in this check. It is caught here
        # and asserted, and the measurement below is unchanged.
        refusal = ""
        try:
            db_backup.restore(backup_state, dump)
        except p3.HarnessError as exc:
            refusal = str(exc)
        record("D-F2: the restore REFUSES to report success while cbdc_app holds no table "
               "privileges, and names R-5's remaining steps",
               bool(refusal) and "R-5 is NOT complete" in refusal and "db-roles.sql" in refusal,
               refusal.splitlines()[0] if refusal else "the restore reported success")
        restored_rows = db_backup.table_counts(backup_state)
        record("R-5's pg_restore brought the tables back",
               any(v for v in restored_rows.values() if v), json.dumps(restored_rows)[:140])

        # ---- 3. THE MEASUREMENT.
        after = table_privilege_count(state)
        ok_after, summary_after = verify_roles(state)
        info(f"after the restore, cbdc_app holds {after} table-level grants "
             f"(it held {granted} before)")
        if ok_after:
            record("the privilege split survives R-5's restore unaided", True, summary_after)
        else:
            info("MEASURED, and it is a finding rather than a surprise: R-5's dump and restore "
                 "both carry --no-privileges (infra/scripts/db_backup.py DUMP_ARGS and "
                 "RESTORE_ARGS), so pg_restore recreates every table with NO access control "
                 "list. The tables come back; the GRANTs do not.")
            record("the restore ALONE does not re-establish the privilege split, and this run "
                   "measured that rather than assuming it", after == 0,
                   f"{after} grants remain; verify-db-roles.mjs: {summary_after}")

            # ---- 4. is recovery completable, with nothing new authorized?
            apply_roles(state)
            regranted = table_privilege_count(state)
            ok_final, summary_final = verify_roles(state)
            record("re-applying the EXISTING, UNCHANGED db-roles.sql restores it in full, so "
                   "recovery needs no new grant, role or schema change",
                   ok_final and regranted == granted,
                   f"{regranted} grants against {granted} before; {summary_final}")
            record("and the privilege count is identical to the baseline, not merely non-zero",
                   regranted == granted, f"{regranted} vs {granted}")
    except StackError as error:
        print(f"FAIL the stack could not be prepared: {error}", file=sys.stderr)
        return 2
    finally:
        if not args.keep:
            subprocess.run(compose_args(state) + ["down", "-v", "--remove-orphans"],
                           cwd=REPO, env=compose_env(state), capture_output=True, text=True)
            shutil.rmtree(root, ignore_errors=True)
        else:
            info(f"kept: project {state['project']}, files under {root}")

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} restore-privilege checks as specified",
          flush=True)
    if failed:
        print(f"RESULT: FAIL ({len(failed)} failing)", flush=True)
        return 1
    print("RESULT: OK", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
