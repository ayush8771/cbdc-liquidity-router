#!/usr/bin/env python3
"""AD-6 Part 2 T-13 and AD-10 §3.6 probes 1 to 8: the engine has no route out.

    python e2e/p3_inference_egress.py --up [--root DIR] [--keep]
    python e2e/p3_inference_egress.py --project cbdc-p3s-xxxxxxxx

This is the **inference side of B-4** (**E-2**, Gate 4 prerequisite **N-4**), which 3.3-L,
3.4-L, 3.5-L and 3.7-L each had to leave outstanding and which D-25 waived for the D-24 slice
only. T-5 is ingestion-side only, and T-13 has never been run.

It brings up ONE disposable Phase 2 stack with `infra/compose.engine-isolation.yaml` — the
default-deny overlay — and then asserts, against the REAL inference container:

* the container's and the network's settings, read from **Docker** rather than inferred: the
  engine is on an `internal` network with an isolated gateway and no IPv6, on that network
  alone, with a read-only root filesystem, every capability dropped and no published port;
* **positive controls first.** The refusals below mean nothing unless there is something to
  refuse, so the run creates sentinels aliased `postgres`, `ingestion` and `distribution` on an
  ordinary network and a listener on this host, and proves each is reachable the way the engine
  would have to reach it, from a container on that ordinary network. The backend's own path to
  the engine is proved by the end-to-end API smoke, which routes a transaction through it;
* then the **shipped probe** (`infra/scripts/probe_ingestion_isolation.py`, the same script T-5
  runs) INSIDE the inference container: no external name resolves, no external address connects,
  the host is unreachable through this network's gateway, none of the sentinels resolves or
  connects, IPv6 is absent, the process is not root, the root filesystem is read-only and no
  credential-like variable is set.

**No provider request is made or is possible**: every target is a container or this host, and
the engine has no route to anything else, which is the property under test.

**It changes nothing.** The overlay is off unless this harness (or an explicit third `-f`) asks
for it, the D-24 defaults are unchanged, nothing is published beyond loopback (D-16), and no
privilege, role, schema or image changes. **Running it passes no gate**: AD-10 §3.6 stage 4,
closing B-4 and retiring D-25, is the owner's record, not this script's.

Exit status: 0 when every check passed, 1 on any failure, 2 on unusable arguments.
"""
from __future__ import annotations

import argparse
import ipaddress
import json
import re
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "infra" / "scripts"))
import p3_stack as p3  # noqa: E402

PROBE = REPO / "infra" / "scripts" / "probe_ingestion_isolation.py"
TCP_CHECK = REPO / "infra" / "scripts" / "tcp_check.py"
# The engine's own port, and a path inside its image whose directory exists — without a real
# directory the probe's read-only check cannot be made, and it says so rather than passing.
ENGINE_PORT = 8000
ENGINE_WRITE_PATH = "/repo/services/inference/.p3-write-test"
# Stand-ins for the services the engine must not reach. `distribution` is AD-10 §3.6 probe 4's
# third name: no such service exists yet, and the engine must not reach it when it does.
SENTINELS = ("postgres", "ingestion", "distribution")
SENTINEL_PORT = 9000
IPV4 = re.compile(r"^\d{1,3}(\.\d{1,3}){3}$")

results: list = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}", flush=True)


def docker(*args: str, timeout: int = 120) -> str:
    done = subprocess.run(["docker", *args], capture_output=True, text=True, timeout=timeout, check=True)
    return (done.stdout or "").strip()


def inspect(container: str, template: str) -> str:
    return docker("inspect", "-f", template, container)


def container_id(state: dict, service: str) -> str:
    out = p3.run(p3.compose_args(state) + ["ps", "-q", service], env=p3.compose_env(state),
                 capture=True).stdout.strip()
    return out.splitlines()[0] if out else ""


def networks_of(container: str) -> list:
    return sorted(filter(None, inspect(
        container, "{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}").split()))


def exec_in(state: dict, service: str, argv: list, env: dict | None = None, stdin_file: Path | None = None) -> subprocess.CompletedProcess:
    cmd = p3.compose_args(state) + ["exec", "-T"]
    for key, value in (env or {}).items():
        cmd += ["-e", f"{key}={value}"]
    cmd += [service, *argv]
    handle = stdin_file.open("rb") if stdin_file else None
    try:
        return subprocess.run(cmd, cwd=p3.REPO, env=p3.compose_env(state), stdin=handle,
                              capture_output=True, text=True, timeout=600)
    finally:
        if handle:
            handle.close()


# ---- the engine's container and network, as Docker reports them --------------------------------

def check_settings(state: dict) -> str:
    """Asserts the overlay took effect. Returns the engine network's name."""
    engine = container_id(state, "inference")
    backend = container_id(state, "backend")
    record("the inference container is running", bool(engine), engine[:12] or "not found")
    if not engine:
        raise p3.HarnessError("no inference container: nothing below could be measured")

    expected_network = f"{state['project']}_engine"
    nets = networks_of(engine)
    record("the engine is on the `engine` network and NOTHING else, so postgres, the web "
           "container and any future peer are unreachable by name",
           nets == [expected_network], " ".join(nets))
    record("the backend is on BOTH networks and is therefore the only bridge (AD-10 §9 item 1)",
           sorted(networks_of(backend)) == sorted([f"{state['project']}_default", expected_network]),
           " ".join(networks_of(backend)))

    members = json.loads(inspect(expected_network, "{{json .Containers}}") or "null") or {}
    record("only backend and inference are attached to the engine network",
           set(members) == {engine, backend}, f"{len(members)} attached containers")
    internal = inspect(expected_network, "{{.Internal}}")
    record("the engine network is `internal`, so Docker installs no route out of it",
           internal == "true", internal)
    mode = inspect(expected_network,
                   '{{index .Options "com.docker.network.bridge.gateway_mode_ipv4"}}')
    record("and it is in isolated gateway mode, so the bridge holds no address the host could "
           "be reached at (AD-1 §3.6)", mode == "isolated", mode or "not set")
    ipv6 = inspect(expected_network, "{{.EnableIPv6}}")
    record("IPv6 is disabled on it: this probe verifies IPv4 isolation only, so IPv6 must not "
           "be enabled by accident", ipv6 == "false", ipv6)
    subnets = inspect(expected_network, "{{range .IPAM.Config}}{{.Subnet}} {{end}}")
    record("and it has IPv4 subnets only", ":" not in subnets, subnets)

    record("the engine's root filesystem is read-only",
           inspect(engine, "{{.HostConfig.ReadonlyRootfs}}") == "true",
           inspect(engine, "{{.HostConfig.ReadonlyRootfs}}"))
    record("every capability is dropped",
           inspect(engine, "{{json .HostConfig.CapDrop}}") == '["ALL"]',
           inspect(engine, "{{json .HostConfig.CapDrop}}"))
    record("no capability is added back",
           inspect(engine, "{{json .HostConfig.CapAdd}}") in ("null", "[]"),
           inspect(engine, "{{json .HostConfig.CapAdd}}"))
    record("no-new-privileges is set",
           "no-new-privileges:true" in inspect(engine, "{{json .HostConfig.SecurityOpt}}"),
           inspect(engine, "{{json .HostConfig.SecurityOpt}}"))
    record("the engine is not privileged",
           inspect(engine, "{{.HostConfig.Privileged}}") == "false",
           inspect(engine, "{{.HostConfig.Privileged}}"))
    bindings = inspect(engine, "{{json .HostConfig.PortBindings}}")
    record("the engine publishes no port", bindings in ("{}", "null"), bindings)
    proxies = [n for n in inspect(engine, "{{range .Config.Env}}{{println .}}{{end}}").splitlines()
               if re.match(r"(?i)(https?|all|no)_proxy=", n.strip())]
    record("the engine's environment names no proxy", not proxies, ", ".join(proxies))
    return expected_network


# ---- positive controls: the things it must not reach do exist and do answer ---------------------

def create_sentinels(state: dict, engine_network: str) -> dict:
    """Sentinels on an ORDINARY network, a host listener, and proof that both are reachable."""
    project = state["project"]
    net = f"{project}_t13sentinel"
    image = p3.image_tag("inference", state["suffix"])
    owned = {"network": None, "containers": []}
    try:
        return start_sentinels(state, engine_network, net, image, owned)
    except Exception:
        remove_sentinels(owned)
        raise


def start_sentinels(state: dict, engine_network: str, net: str, image: str, owned: dict) -> dict:
    project = state["project"]
    owned["network"] = docker("network", "create", net)
    for name in SENTINELS:
        container = docker("create", "--name", f"{project}-t13-{name}", "--network", net,
               "--network-alias", name, "--read-only", "--cap-drop", "ALL",
               "--security-opt", "no-new-privileges", image,
               "python", "-m", "http.server", str(SENTINEL_PORT), "--bind", "0.0.0.0")
        owned["containers"].append(container)
        docker("start", container)
    addresses = {}
    for name in SENTINELS:
        ip = inspect(f"{project}-t13-{name}",
                     "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}")
        addresses[name] = ip
    record("the sentinels exist and have addresses, so a refusal below is a refusal of "
           "something real", all(IPV4.match(ip or "") for ip in addresses.values()),
           json.dumps(addresses))

    # A listener on THIS host, reached the way the engine would have to reach it: through the
    # gateway of the network it is on. The ordinary network proves the route works at all.
    host_port = p3.pick_port(None)
    listener = f"{project}-t13-hostlistener"
    # A listener in the DOCKER HOST's own network namespace, which is what the engine would
    # reach through a gateway address. `--network host` rather than a published port on purpose:
    # a port published to 127.0.0.1 is reachable from this machine but NOT through the bridge
    # gateway on Docker Desktop, where the Docker host is a VM — so the control failed while the
    # isolation it was meant to support held. CI's ingestion probe uses a host process for the
    # same reason; this is that, portably. It is not published, so nothing outside the Docker
    # host can reach it.
    sentinel_gateway = inspect(net, "{{range .IPAM.Config}}{{.Gateway}} {{end}}").split()
    if not (sentinel_gateway and IPV4.match(sentinel_gateway[0])):
        raise p3.HarnessError("the ordinary sentinel network reports no gateway")
    container = docker("create", "--name", listener, "--network", "host",
           "--read-only", "--cap-drop", "ALL", image,
           "python", "-m", "http.server", str(host_port), "--bind", sentinel_gateway[0])
    owned["containers"].append(container)
    docker("start", container)
    gateway_target = f"{sentinel_gateway[0]}:{host_port}"

    control_command = ["docker", "run", "--rm", "-i", "--network", net, image, "python", "-",
                       *[f"{name}:{SENTINEL_PORT}" for name in SENTINELS],
                       *[f"{ip}:{SENTINEL_PORT}" for ip in addresses.values()], gateway_target]
    # docker run -d does not wait for http.server to bind. Retry the same
    # ordinary-network assertions, keeping any persistent refusal fatal.
    for attempt in range(5):
        with TCP_CHECK.open("rb") as script:
            control = subprocess.run(control_command, stdin=script, capture_output=True,
                                     text=True, timeout=300)
        if control.returncode == 0:
            break
        if attempt < 4:
            time.sleep(1)
    record("CONTROL: from a container on an ORDINARY network every sentinel answers by name and "
           "by address, and the host listener answers through that network's gateway",
           control.returncode == 0, (control.stdout or control.stderr).strip()[-200:])

    # The gateway address the ENGINE would have to use. In isolated gateway mode Docker reports
    # none, and the subnet's first address — where a gateway would have been — is probed instead.
    engine_gateway = inspect(engine_network, "{{range .IPAM.Config}}{{.Gateway}} {{end}}").split()
    if engine_gateway and IPV4.match(engine_gateway[0]):
        probe_gateway = f"{engine_gateway[0]}:{host_port}"
    else:
        subnet = inspect(engine_network, "{{range .IPAM.Config}}{{.Subnet}} {{end}}").split()[0]
        probe_gateway = f"{next(ipaddress.ip_network(subnet).hosts())}:{host_port}"
    return {
        **owned,
        "blocked": ",".join(f"{n}={addresses[n]}:{SENTINEL_PORT}" for n in SENTINELS),
        "gateway": probe_gateway,
    }


def remove_sentinels(rig: dict) -> None:
    for name in rig["containers"]:
        p3.run(["docker", "rm", "-f", name], capture=True, check=False)
    if rig["network"]:
        p3.run(["docker", "network", "rm", rig["network"]], capture=True, check=False)


# ---- T-13 itself -------------------------------------------------------------------------------

def negative_control(state: dict, rig: dict) -> None:
    """The control that was MISSING: prove the probe FAILS when the isolation is absent.

    The first version of this harness tried to mutate the overlay instead — removing
    `internal: true`, and separately putting the engine back on the default network — and
    **neither produced a clean negative**: each made `docker compose up` fail to start the
    stack, so no run ever reached a check, and "a weakened overlay makes this harness fail"
    could not be claimed.

    This does it properly and repeatably. The SAME probe, with the SAME targets, runs inside a
    container built from the SAME inference image on the ORDINARY sentinel network — which has
    a gateway and a route out. It must FAIL, and it must fail on the isolation assertions
    specifically, not on a missing variable or a broken positive control.
    """
    image = p3.image_tag("inference", state["suffix"])
    done = subprocess.run(
        ["docker", "run", "--rm", "-i", "--network", rig["network"],
         "-e", f"PROBE_BLOCKED={rig['blocked']}", "-e", f"PROBE_GATEWAY={rig['gateway']}",
         "-e", "PROBE_T13=1",
         "-e", f"PROBE_SELF_PORT={SENTINEL_PORT}",
         "-e", f"PROBE_WRITE_PATH={ENGINE_WRITE_PATH}",
         # A listener on its OWN port first, so the probe's own-port positive control PASSES
         # here too. Without it the negative control failed partly because the probe could not
         # reach itself, which a reader could fairly read as "the probe was broken" rather than
         # "the isolation was absent". `exec` so the probe inherits stdin.
         "--entrypoint", "sh", image, "-c",
         f"python -m http.server {SENTINEL_PORT} --bind 127.0.0.1 >/dev/null 2>&1 & "
         "sleep 2; exec python -"],
        stdin=PROBE.open("rb"), capture_output=True, text=True, timeout=600)
    output = (done.stdout or "") + (done.stderr or "")
    failures = [line for line in output.splitlines() if line.startswith("FAIL")]
    record("NEGATIVE CONTROL: the same probe, with the same targets, FAILS in a container on an "
           "ordinary network — so a pass inside the engine is a property of the isolation and "
           "not of the probe",
           done.returncode != 0 and bool(failures),
           f"exit {done.returncode}, {len(failures)} FAIL line(s)")
    # And it must fail for the right reasons. An external name resolving is the single most
    # direct refutation of "no route out"; the sentinels being reachable refutes probe 4.
    text = chr(10).join(failures)
    passes = [line for line in output.splitlines() if line.startswith("PASS")]
    record("and it fails on the isolation assertions themselves — an external name resolves and "
           "the sentinels are reachable — while its OWN positive controls still pass, so the "
           "failure cannot be read as a broken probe",
           "an external name does not resolve" in text
           and all(f"{name} does not resolve" in text and f"no connection to {name} at " in text
                   for name in SENTINELS)
           and all(f"FAIL no connection to {target}" in failures for target in ("1.1.1.1:443", "8.8.8.8:53"))
           and any("control: the probe can connect to its own service" in p for p in passes)
           and any("control: the resolver works" in p for p in passes),
           "; ".join(failures)[:200])


def missing_assertions(output: str, rig: dict) -> set[str]:
    expected = {"probe targets supplied", "control: the probe can connect to its own service",
                "control: the resolver works", "runs as a non-root user",
                "root filesystem is read-only", "no credential-like environment variable",
                "an external name does not resolve", "no connection to 1.1.1.1:443",
                "no connection to 8.8.8.8:53", "no default IPv4 route",
                "IPv6 is disabled for this container (only loopback ::1)",
                f"no connection to the host listener through the gateway {rig['gateway']}"}
    for target in rig["blocked"].split(","):
        name, address = target.split("=", 1)
        expected.update({f"{name} does not resolve", f"no connection to {name} at {address}"})
    lines = output.splitlines()
    return {name for name in expected
            if not any(line == f"PASS {name}" or line.startswith(f"PASS {name}: ") for line in lines)}


def run_checks(state: dict, baseline: dict) -> None:
    import p3_noninterference as parity

    context = parity.sp.make_ctx(state)
    status, health = parity.api(context, "GET", "/api/v1/health", "analyst")
    record("backend and its inference dependency report healthy",
           status == 200 and isinstance(health, dict) and health.get("status") == "ok", f"HTTP {status}")
    current = parity.collect(context, "engine isolation")
    for field in ("decision_id", "decision", "route_response", "compare_response"):
        differences = parity.diff(baseline[field], current[field])
        record(f"backend parity with the ordinary stack: {field}", not differences, "; ".join(differences[:2]))
    engine_network = check_settings(state)

    # The end-to-end control: a transaction is routed through the engine on this very stack. If
    # the overlay had cut the backend's path to the engine, this is what would fail, so it is
    # the positive control for "isolated, and still working".
    record("CONTROL: the end-to-end API smoke still routes through the isolated engine",
           p3.smoke(state) == 0, "e2e/api-smoke.py")

    peer = subprocess.run(
        ["docker", "run", "--rm", "-i", "--network", engine_network,
         p3.image_tag("inference", state["suffix"]), "python", "-", f"inference:{ENGINE_PORT}"],
        stdin=TCP_CHECK.open("rb"), capture_output=True, text=True, timeout=300)
    record("CONTROL: a peer ON the engine network reaches the engine by name, so the engine's "
           "own listener works and the refusals below are about routing, not about a dead port",
           peer.returncode == 0, (peer.stdout or peer.stderr).strip()[-200:])

    rig = create_sentinels(state, engine_network)
    try:
        negative_control(state, rig)
        probe = exec_in(state, "inference", ["python", "-"], env={
            "PROBE_T13": "1",
            "PROBE_BLOCKED": rig["blocked"],
            "PROBE_GATEWAY": rig["gateway"],
            "PROBE_SELF_PORT": str(ENGINE_PORT),
            "PROBE_WRITE_PATH": ENGINE_WRITE_PATH,
        }, stdin_file=PROBE)
        output = (probe.stdout or "") + (probe.stderr or "")
        print(output.rstrip(), flush=True)
        failures = [line for line in output.splitlines() if line.startswith("FAIL")]
        passes = [line for line in output.splitlines() if line.startswith("PASS")]
        record("T-13: the shipped isolation probe passes INSIDE the inference container "
               "(AD-10 §3.6 probes 1 to 7)",
               probe.returncode == 0 and not failures and not missing_assertions(output, rig),
               f"{len(passes)} passed, {len(failures)} failed"
               f"; missing {sorted(missing_assertions(output, rig))}"
               + (f"; first: {failures[0][:120]}" if failures else ""))
        # The probe's own positive controls must have run: a probe that reported nothing would
        # otherwise satisfy "no FAIL lines".
        record("and its own positive controls ran: it reached its own port and resolved a name",
               any("control: the probe can connect to its own service" in line for line in passes)
               and any("control: the resolver works" in line for line in passes))
        record("and the read-only check was really made, against a directory that exists",
               any("root filesystem is read-only" in line and ENGINE_WRITE_PATH in line
                   for line in passes),
               "; ".join(line for line in passes if "read-only" in line)[:160])
    finally:
        remove_sentinels(rig)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--project", help="an existing stack started with the engine overlay")
    parser.add_argument("--up", action="store_true", help="start a disposable stack, run, remove it")
    parser.add_argument("--root", type=Path, default=p3.default_root())
    parser.add_argument("--keep", action="store_true", help="leave the stack up afterwards")
    args = parser.parse_args(argv)
    if bool(args.project) == bool(args.up):
        print("choose exactly one of --project and --up", file=sys.stderr)
        return 2

    if args.project:
        state = p3.load_state(args.root, args.project)
        if not state.get("engine"):
            print(f"{args.project} was not started with the engine-isolation overlay",
                  file=sys.stderr)
            return 2
    else:
        # observations=False: the plain Phase 2 stack. A question about the engine's egress needs
        # no ingestion component, and building one would add minutes for nothing.
        state = p3.up(args.root, observations=False, engine=True)
    try:
        import p3_noninterference as parity

        ordinary = p3.up(args.root, observations=False)
        try:
            if not state.get("commit") or ordinary.get("commit") != state["commit"]:
                raise p3.HarnessError("comparison stacks must use the same recorded Git commit")
            baseline = parity.collect(parity.sp.make_ctx(ordinary), "ordinary engine network")
        finally:
            p3.cleanup(ordinary, args.root)
        run_checks(state, baseline)
    except (RuntimeError, p3.HarnessError, subprocess.SubprocessError, OSError) as error:
        record("the run completed", False, f"{type(error).__name__}: {str(error)[:200]}")
    finally:
        if args.up and not args.keep:
            p3.cleanup(state, args.root)

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} inference-egress checks as specified",
          flush=True)
    if failed:
        print(f"RESULT: FAIL ({len(failed)} failing)", flush=True)
        return 1
    print("RESULT: OK", flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except p3.HarnessError as error:
        print(f"FAIL {error}", file=sys.stderr)
        raise SystemExit(2) from None
