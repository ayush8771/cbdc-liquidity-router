"""Start a disposable loopback academic demo or verify its offline PPO checkpoint."""
from __future__ import annotations

import argparse
import json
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


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--port", type=int)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--verify-ppo", action="store_true", help="verify the checkpoint without starting the web stack")
    mode.add_argument("--ppo", action="store_true", help="preflight and serve the approved experimental policy")
    args = parser.parse_args()
    root = args.root.resolve()
    state = p3.prepare_config(root, p3.new_suffix(), p3.pick_port(args.port), p3.git_commit(), fault=True, engine=True)
    try:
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
        print(f"Demo: http://127.0.0.1:{state['port']}")
        print(f"Disposable analyst and viewer credentials: {Path(state['work']) / 'smoke-tokens.json'}")
        print(f'Cleanup: python infra/scripts/p3_stack.py down --root "{root}" --project {state["project"]}')
    except BaseException:
        p3.cleanup(state, root)
        raise


if __name__ == "__main__":
    main()
