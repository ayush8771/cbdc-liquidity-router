"""Start a disposable loopback academic demo or verify its offline PPO checkpoint."""
from __future__ import annotations

import argparse
import json
import secrets
import sys
from pathlib import Path

import p3_stack as p3

CHECKPOINT = "outputs/experiments/stage1d_entropy_multiseed_20261101_180551/seed42/entropy000/ppo_checkpoint.pt"
SHA256 = "3502639c1884e15d54dd115fba370d81234776b884433baf6fa8f60b8e07c48f"
CHECKPOINT_ID = "academic-seed42-entropy000"
PREFLIGHT = """
from cbdc_inference.checkpoints import resolve_gate
from cbdc_inference.engine import EngineWorker, ReplayState, Transaction
from cbdc_inference.settings import get_settings
s = get_settings()
gate = resolve_gate(s.ppo_checkpoint_id, s.approved_checkpoints_path, s.repo_root_resolved)
assert gate.enabled, gate.reason
worker = EngineWorker(s.repo_root_resolved, checkpoint=gate.checkpoint)
result = worker.route(Transaction("GBR", "PHL", 300000.0), ReplayState("2024-06-14"), "ppo_projected")
assert result.policy == "ppo_projected" and result.policy_status == "experimental"
assert result.checkpoint_sha256 == gate.checkpoint.sha256
print("PASS checkpoint hash, weights load and projected PPO inference", flush=True)
"""


def configure_ppo(state: dict) -> None:
    work = Path(state["work"])
    registry = work / "academic-checkpoints.json"
    registry.write_text(json.dumps({"approved": [{
        "checkpoint_id": CHECKPOINT_ID,
        "path": CHECKPOINT,
        "sha256": SHA256,
        "approved_by": "Project owner, private academic demonstration",
        "approved_on": "2026-12-10",
        "evidence": "docs/PHASE3_GATE1_APPROVAL.md and required per-start local preflight",
    }]}), encoding="utf-8")
    images = work / "images.yaml"
    original = images.read_text(encoding="utf-8")
    inference = f"  inference:\n    image: {p3.image_tag('inference', state['suffix'])}\n"
    assert original.count(inference) == 1
    mounts = [
        (registry, "/repo/services/inference/config/approved_checkpoints.json"),
        (p3.REPO / CHECKPOINT, f"/repo/{CHECKPOINT}"),
    ]
    for source, _ in mounts:
        if not source.is_file():
            raise p3.HarnessError(f"required demo artifact missing: {source}")
    overlay = inference + f"    environment:\n      CBDC_PPO_CHECKPOINT_ID: {CHECKPOINT_ID}\n    volumes:\n"
    for source, target in mounts:
        overlay += f"      - type: bind\n        source: {json.dumps(source.as_posix())}\n        target: {target}\n        read_only: true\n"
    images.write_text(original.replace(inference, overlay), encoding="utf-8")


def configure_oidc(state: dict) -> None:
    work = Path(state["work"])
    directory = work / "secrets"
    directory.mkdir()
    pg = next(line.split("=", 1)[1] for line in (work / "env/postgres.env").read_text().splitlines()
              if line.startswith("POSTGRES_PASSWORD="))
    roles = ("app", "retention", "seed", "obs_reader", "review_reader")
    passwords = {role: secrets.token_hex(24) for role in roles}
    files = {f"db_{role}_password": password for role, password in passwords.items()}
    files.update(database_url=f"postgresql://cbdc:{pg}@postgres:5432/cbdc",
                 oidc_client_secret=secrets.token_hex(32), keycloak_admin_password=secrets.token_hex(24))
    for role in ("app", "obs_reader", "review_reader"):
        account = f"cbdc_{role}" + ("_observed" if role.endswith("_reader") else "")
        files[f"database_url_{role}"] = f"postgresql://{account}:{passwords[role]}@postgres:5432/cbdc"
    for name, value in files.items():
        path = directory / name
        path.write_text(value, encoding="utf-8")
        path.chmod(0o644)  # Compose file secrets must be readable by container users.
    state.update(oidc=True, web_args=["VITE_OBSERVATIONS=on", "VITE_AUTH_MODE=oidc"])
    (work / "state.json").write_text(json.dumps(state), encoding="utf-8")


def create_demo_accounts(state: dict) -> Path:
    sys.path.insert(0, str(p3.REPO / "infra/testing/oidc_smoke"))
    from run_smoke import admin_token, ensure_realm_user

    work = Path(state["work"])
    origin = f"http://localhost:{state['port']}"
    token = admin_token(origin, "admin", (work / "secrets/keycloak_admin_password").read_text())
    accounts = {}
    for role in ("analyst", "viewer"):
        username = f"u-{role}-1"
        password = secrets.token_urlsafe(24)
        ensure_realm_user(origin, "cbdc", token, username, password)
        accounts[role] = {"username": username, "password": password}
    path = work / "demo-accounts.json"
    path.write_text(json.dumps(accounts, indent=2), encoding="utf-8")
    path.chmod(0o600)
    return path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--port", type=int)
    parser.add_argument("--dev-token", action="store_true", help="use local development tokens instead of Keycloak")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--verify-ppo", action="store_true", help="verify the checkpoint without starting the web stack")
    mode.add_argument("--ppo", action="store_true", help="preflight and serve the approved experimental policy")
    args = parser.parse_args()
    root = args.root.resolve()
    state = p3.prepare_config(root, p3.new_suffix(), p3.pick_port(args.port), p3.git_commit(), fault=True, engine=True)
    try:
        if not args.verify_ppo and not args.dev_token:
            configure_oidc(state)
        if args.verify_ppo or args.ppo:
            configure_ppo(state)
        for command in p3.build_commands(state):
            if not args.verify_ppo or p3.image_tag("inference", state["suffix"]) in command:
                p3.run(command)
        compose = p3.compose_args(state)
        env = p3.compose_env(state)
        if args.verify_ppo or args.ppo:
            p3.run(compose + ["run", "--rm", "-T", "--no-deps", "--entrypoint", "python",
                              "inference", "-c", PREFLIGHT], env=env)
        if args.verify_ppo:
            p3.cleanup(state, root)
            return
        p3.run(compose + ["up", "-d", "--no-build"], env=env)
        p3.wait_healthy(state)
        p3.seed(state)
        credentials = Path(state["work"]) / "smoke-tokens.json"
        host = "127.0.0.1"
        if state.get("oidc"):
            credentials = create_demo_accounts(state)
            host = "localhost"
        print(f"Demo: http://{host}:{state['port']}")
        print(f"Disposable analyst and viewer credentials: {credentials}")
        print(f'Cleanup: python infra/scripts/p3_stack.py down --root "{root}" --project {state["project"]}')
    except BaseException:
        p3.cleanup(state, root)
        raise


if __name__ == "__main__":
    main()
