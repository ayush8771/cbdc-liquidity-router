"""N-4 / E-2 / AD-6 B-4, inference side: `infra/compose.engine-isolation.yaml`.

Static: the overlay is parsed with PyYAML and read as text. **No Docker and no network.** The
live evidence is `e2e/p3_inference_egress.py` (T-13, AD-10 §3.6 probes 1 to 8), which runs the
shipped probe inside the real inference container.

What these hold without a daemon: the overlay is **additive and off by default**, it moves the
engine to an `internal` network and leaves the backend as the only bridge, it hardens the
container at the level an image cannot, and it changes **no** default, port, volume, privilege,
credential or service.
"""
from pathlib import Path

import pytest
import yaml

INFRA = Path(__file__).resolve().parents[1].parent
OVERLAY = INFRA / "compose.engine-isolation.yaml"
BASE = INFRA / "compose.yaml"
HARNESS = INFRA.parent / "e2e" / "p3_inference_egress.py"
P3_STACK = INFRA / "scripts" / "p3_stack.py"


@pytest.fixture(scope="module")
def overlay():
    return yaml.safe_load(OVERLAY.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def base():
    return yaml.safe_load(BASE.read_text(encoding="utf-8"))


def test_it_touches_exactly_two_services_and_adds_none(overlay, base):
    assert set(overlay["services"]) == {"inference", "backend"}
    assert set(overlay["services"]) <= set(base["services"]), "it adds no service"


def test_the_engine_is_on_the_internal_network_alone(overlay):
    assert overlay["services"]["inference"]["networks"] == ["engine"]
    engine = overlay["networks"]["engine"]
    assert engine["internal"] is True, "without this the engine keeps a default route out"
    assert engine["enable_ipv6"] is False, "the probe verifies IPv4 isolation only"
    assert engine["driver_opts"]["com.docker.network.bridge.gateway_mode_ipv4"] == "isolated"


def test_the_backend_is_the_only_bridge(overlay):
    assert sorted(overlay["services"]["backend"]["networks"]) == ["default", "engine"]
    # And it is the ONLY service that keeps the default network while joining the engine's.
    bridges = [name for name, spec in overlay["services"].items()
               if "default" in (spec.get("networks") or []) and "engine" in (spec.get("networks") or [])]
    assert bridges == ["backend"]


def test_the_engine_is_hardened_at_the_container_level(overlay):
    engine = overlay["services"]["inference"]
    assert engine["read_only"] is True
    assert engine["cap_drop"] == ["ALL"]
    assert "no-new-privileges:true" in engine["security_opt"]
    # The one writable path, and it cannot be used to run anything new.
    assert len(engine["tmpfs"]) == 1
    tmpfs = engine["tmpfs"][0]
    assert tmpfs.startswith("/tmp:") and "noexec" in tmpfs and "nosuid" in tmpfs


def test_it_publishes_nothing_mounts_nothing_and_grants_nothing(overlay):
    text = OVERLAY.read_text(encoding="utf-8")
    for service in overlay["services"].values():
        for forbidden in ("ports", "volumes", "env_file", "privileged", "cap_add", "user",
                          "command", "entrypoint", "image", "build", "depends_on"):
            assert forbidden not in service, f"{forbidden} is not part of this overlay's scope"
    for forbidden in ("GRANT", "cbdc_app", "cbdc_retention", "DATABASE_URL", "PASSWORD",
                      "TOKEN", "SECRET", "proxy"):
        assert forbidden not in text, f"{forbidden} must not appear in an egress overlay"


def test_it_declares_no_volume_and_no_other_network(overlay):
    assert set(overlay["networks"]) == {"engine"}
    assert "volumes" not in overlay


def test_the_base_stack_is_unchanged_without_the_overlay(base):
    # The D-24 default: one implicit network, no engine isolation, nothing hardened here. If this
    # ever fails, the overlay stopped being an overlay.
    inference = base["services"]["inference"]
    assert "networks" not in inference and "read_only" not in inference
    assert "networks" not in base


def test_the_harness_selects_the_overlay_and_nothing_else_does(overlay):
    stack = P3_STACK.read_text(encoding="utf-8")
    assert 'ENGINE_OVERLAY = REPO / "infra" / "compose.engine-isolation.yaml"' in stack
    # Off unless asked for: the file list includes it only when the state says `engine`.
    assert '([ENGINE_OVERLAY] if state.get("engine") else [])' in stack
    assert 'engine: bool = False' in stack, "default off"
    harness = HARNESS.read_text(encoding="utf-8")
    assert "engine=True" in harness


def test_the_harness_makes_no_provider_request(overlay):
    harness = HARNESS.read_text(encoding="utf-8")
    for forbidden in ("gov.uk", "ecb.europa.eu", "https://", "urlopen", "requests.get"):
        assert forbidden not in harness, f"{forbidden}: every target is a container or this host"


def test_the_harness_asserts_the_probes_own_positive_controls_ran():
    # A probe that printed nothing has no FAIL lines either, which is how an empty run passes.
    harness = HARNESS.read_text(encoding="utf-8")
    assert "control: the probe can connect to its own service" in harness
    assert "control: the resolver works" in harness
    assert "PROBE_WRITE_PATH" in harness, "the read-only check needs a directory that exists"
    assert "distribution" in harness, "AD-10 §3.6 probe 4 names a distribution stand-in"


def test_named_t13_assertion_cannot_be_replaced_by_extra_pass_lines(monkeypatch):
    monkeypatch.syspath_prepend(str(INFRA.parent / "e2e"))
    from p3_inference_egress import missing_assertions

    rig = {"blocked": "postgres=172.20.0.2:9000", "gateway": "172.21.0.1:9001"}
    output = "PASS unrelated check\n" * 40
    assert "no default IPv4 route" in missing_assertions(output, rig)
    assert "no connection to postgres at 172.20.0.2:9000" in missing_assertions(output, rig)
    assert "no default IPv4 route" not in missing_assertions(output + "PASS no default IPv4 route", rig)
    assert "control: the resolver works" not in missing_assertions(output + "PASS control: the resolver works", rig)
    assert "control: the probe can connect to its own service" not in missing_assertions(
        output + "PASS control: the probe can connect to its own service: 127.0.0.1:8000", rig)


@pytest.mark.parametrize("failure", ["network", "create", "start"])
def test_sentinel_cleanup_only_removes_successful_creations(monkeypatch, failure):
    import importlib.util
    import subprocess

    monkeypatch.syspath_prepend(str(HARNESS.parent))
    spec = importlib.util.spec_from_file_location("p3_inference_egress", HARNESS)
    harness = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(harness)
    removals = []

    def docker(*args):
        if args[0] == failure:
            raise subprocess.CalledProcessError(1, args)
        return {"network": "owned-network-id", "create": "owned-container-id"}[args[0]]

    monkeypatch.setattr(harness, "docker", docker)
    monkeypatch.setattr(harness.p3, "run", lambda cmd, **kwargs: removals.append(cmd))
    with pytest.raises(subprocess.CalledProcessError):
        harness.create_sentinels({"project": "cbdc-p3s-deadbeef", "suffix": "fixture"}, "engine")

    expected = [] if failure == "network" else [["docker", "network", "rm", "owned-network-id"]]
    if failure == "start":
        expected.insert(0, ["docker", "rm", "-f", "owned-container-id"])
    assert removals == expected
