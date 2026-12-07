#!/usr/bin/env python3
"""Runtime security checks for a running Phase 2 Compose project (arch §8, M6). Standard library only.

Looks at the containers of one Compose project, found by the exact label
`com.docker.compose.project=<project>`, with the docker CLI:

  * only `web` has a host port binding, and it is on 127.0.0.1 and maps container port 80;
  * backend, inference, postgres and migrate publish nothing;
  * the development token file is mounted read-only (and a write inside the container fails);
  * no container is restarting in a loop;
  * the generated tokens and database password appear in no container log and in no extra file given
    with --scan (the smoke test's output);
  * the web port is not reachable on the machine's other address, and 4000 and 8000 are closed on loopback.

  python3 e2e/stack-security.py --project NAME --web-port 18080 --tokens-file F --env-file postgres.env [--scan FILE]

Secrets are read from files, are never printed, and a failure message never contains a value.
Exit code 0 only if every check passes.
"""
from __future__ import annotations

import argparse
import json
import re
import socket
import subprocess
import sys
from pathlib import Path

SERVICES = {"postgres", "migrate", "inference", "backend", "web"}
TOKEN_TARGET = "/app/dev-tokens.json"


# --- reading the project ------------------------------------------------------------------------

def docker(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["docker", *args], capture_output=True, text=True)


def project_containers(project: str) -> dict[str, dict]:
    """{service: docker-inspect dict} for the project's containers."""
    ids = docker("ps", "-a", "-q", "--filter", f"label=com.docker.compose.project={project}").stdout.split()
    if not ids:
        return {}
    inspected = json.loads(docker("inspect", *ids).stdout)
    return {c["Config"]["Labels"]["com.docker.compose.service"]: c for c in inspected}


# --- checks (pure: they take inspect data and raise AssertionError) -----------------------------

def check_services_present(by_service: dict) -> None:
    missing = SERVICES - set(by_service)
    assert not missing, f"containers missing from the project: {sorted(missing)}"


def check_published_ports(by_service: dict, web_port: int) -> None:
    for name, c in by_service.items():
        bindings = (c["HostConfig"].get("PortBindings") or {})
        live = {p: b for p, b in (c["NetworkSettings"].get("Ports") or {}).items() if b}
        if name != "web":
            assert not bindings and not live, f"{name} must not publish a host port (found {sorted(set(bindings) | set(live))})"
            continue
        assert set(bindings) == {"80/tcp"}, f"web must publish only 80/tcp, found {sorted(bindings)}"
        entries = bindings["80/tcp"]
        assert len(entries) == 1, f"web must have one binding for 80/tcp, found {len(entries)}"
        assert entries[0].get("HostIp") == "127.0.0.1", f"web must bind 127.0.0.1, found {entries[0].get('HostIp')!r}"
        assert str(entries[0].get("HostPort")) == str(web_port), f"web host port is {entries[0].get('HostPort')!r}, expected {web_port}"


def check_token_mounts(by_service: dict) -> None:
    holders = []
    for name, c in by_service.items():
        for m in c.get("Mounts") or []:
            if m.get("Destination", "").endswith("dev-tokens.json"):
                holders.append(name)
                assert m.get("Destination") == TOKEN_TARGET, f"{name}: token file mounted at {m.get('Destination')!r}"
                assert m.get("RW") is False, f"{name}: the token file must be mounted read-only"
    assert holders == ["backend"], f"only the backend may hold the token file, found {holders}"


def check_no_restart_loops(by_service: dict) -> None:
    for name, c in by_service.items():
        assert c.get("RestartCount", 0) == 0, f"{name} restarted {c.get('RestartCount')} time(s)"


def check_no_secrets(label: str, text: str, needles: list[str]) -> None:
    found = sum(1 for n in needles if n and n in text)
    assert found == 0, f"{found} generated secret value(s) appear in {label}"


def check_no_secrets_in_inspect(by_service: dict, needles: list[str], env_allowed: "tuple[str, ...] | list[str]" = (), secrets_profile: bool = False) -> str:
    """AD10-D9 (D-27 R4, C3): no secret value in any container's configured environment.

    Under the `secrets` profile every value arrives as a file under /run/secrets, so the
    environment must carry only *_FILE paths. This is the check that would catch a well-meant
    `DATABASE_URL: ${...}` creeping back into compose.yaml.
    """
    checked = []
    for name, c in sorted(by_service.items()):
        env = c.get("Config", {}).get("Env") or []
        # Default (non-secrets) stack: the DB password is passed into container environments by
        # design -- POSTGRES_PASSWORD on postgres, and the DATABASE_URL credential on backend,
        # migrate and seed via compose.yaml's env files. `env_allowed` carries exactly that value,
        # so it is tolerated in env HERE only; every token is still forbidden in env, and every
        # secret -- the DB password included -- is still searched for in logs and image history.
        # Under the secrets profile nothing is tolerated: the password must not be in env at all.
        env_needles = list(needles) if secrets_profile else [n for n in needles if n not in env_allowed]
        check_no_secrets(f"the {name} container's environment", "\n".join(env), env_needles)
        # The "*_FILE names an absolute path" rule is a secrets-profile property: there every
        # value is a file under /run/secrets. The default dev stack sets e.g.
        # DEV_TOKENS_FILE=./dev-tokens.json (a RELATIVE path, resolved against the backend
        # workdir) by design (infra/env/backend.env.example), so only enforce this under the
        # secrets profile. The value-scan above already catches any KNOWN secret value placed
        # in a *_FILE variable in either stack.
        if secrets_profile:
            for entry in env:
                key, _, value = entry.partition("=")
                if key.endswith("_FILE"):
                    assert value.startswith("/"), f"{name}: {key} is not a path"
        checked.append(name)
    return f"{len(checked)} container environments"


def check_no_secrets_in_image_history(by_service: dict, needles: list[str]) -> str:
    """No secret value baked into an image layer (AD10-D9). Build arguments included."""
    images = sorted({c.get("Config", {}).get("Image") or c["Image"] for c in by_service.values()})
    for image in images:
        p = docker("history", "--no-trunc", "--format", "{{.CreatedBy}}{{.Comment}}", image)
        if p.returncode != 0:
            continue  # an image pulled by digest may have no local history; nothing to leak from
        check_no_secrets(f"the history of {image}", p.stdout, needles)
    return f"{len(images)} images"


# --- checks that need the live stack ------------------------------------------------------------

def check_token_file_not_writable(container_id: str) -> None:
    r = docker("exec", container_id, "sh", "-c", f"echo x >> {TOKEN_TARGET}")
    assert r.returncode != 0, "a write to the mounted token file succeeded"


def refused(host: str, port: int) -> bool:
    s = socket.socket()
    s.settimeout(3)
    try:
        s.connect((host, port))
        return False
    except OSError:
        return True
    finally:
        s.close()


def primary_address() -> str | None:
    """The address this machine uses for outbound traffic. A UDP connect sends no packet."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.0.2.1", 9))  # TEST-NET-1: never routed
        ip = s.getsockname()[0]
        return None if ip.startswith("127.") else ip
    except OSError:
        return None
    finally:
        s.close()


# --- runner -------------------------------------------------------------------------------------

class Report:
    def __init__(self):
        self.failures = []

    def check(self, name, fn):
        try:
            note = fn() or ""
            print(f"PASS  {name}" + (f"  ({note})" if note else ""), flush=True)
        except AssertionError as e:
            self.failures.append(name)
            print(f"FAIL  {name}: {e}", flush=True)
        except Exception as e:
            self.failures.append(name)
            print(f"FAIL  {name}: {type(e).__name__}: {e}", flush=True)


def read_needles(tokens_file: str, env_file: str) -> list[str]:
    tokens = json.loads(Path(tokens_file).read_text(encoding="utf-8"))
    needles = [v["token"] for v in tokens.values()]
    m = re.search(r"^POSTGRES_PASSWORD=(\S+)", Path(env_file).read_text(encoding="utf-8"), re.M)
    if m:
        needles.append(m.group(1))
    return [n for n in needles if len(n) >= 16]  # refuse to search for a trivially short value


def read_secret_needles(secrets_dir: str | None) -> list[str]:
    """The Phase 3.2 Compose secret values (AD10-D9), so they can be searched for too.

    Reading them here is the only way to prove they are absent everywhere else. The file contents
    are never printed; only counts and labels are.
    """
    if not secrets_dir:
        return []
    needles = []
    missing = []
    # database_url_app is the one the BACKEND actually connects with (AD-11 Part A: the
    # application runs as cbdc_app, not the owner), so leaving it out would have meant the
    # live credential was the only one never searched for.
    for name in ("database_url", "database_url_app", "oidc_client_secret", "keycloak_admin_password",
                 "db_app_password", "db_retention_password", "db_seed_password"):
        path = Path(secrets_dir) / name
        if not path.is_file():
            missing.append(name)
            continue
        value = path.read_text(encoding="utf-8").rstrip("\r\n")
        if name.startswith("database_url"):
            # The URL itself is not the secret; the password inside it is.
            m = re.search(r"://[^:/@]+:([^@]+)@", value)
            if m:
                needles.append(m.group(1))
            else:
                missing.append(f"{name} (no password in the URL)")
            continue
        needles.append(value)
    # A silent skip would make every search below pass over an empty list, so the check that
    # proves AD10-D9 would report success having looked for nothing.
    if missing:
        raise ValueError("secret files missing or unreadable: " + ", ".join(missing))
    return [n for n in needles if len(n) >= 16]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--project", required=True, help="the exact Compose project name")
    ap.add_argument("--web-port", type=int, required=True)
    ap.add_argument("--tokens-file", required=True)
    ap.add_argument("--env-file", required=True, help="postgres.env, for the generated password")
    ap.add_argument("--scan", action="append", default=[], help="extra file to scan for the secrets (repeatable)")
    ap.add_argument("--secrets-dir", default=None,
                    help="CBDC_SECRETS_DIR, for the Phase 3.2 Compose secret values (AD10-D9)")
    args = ap.parse_args(argv)

    try:
        needles = read_needles(args.tokens_file, args.env_file) + read_secret_needles(args.secrets_dir)
    except (OSError, ValueError, KeyError, TypeError) as e:
        print(f"cannot read the tokens or env file ({type(e).__name__}: {e})", file=sys.stderr)
        return 2
    # Every search below is "does this value appear anywhere"; with no needles they all pass
    # having looked for nothing, which would make the AD10-D9 result meaningless.
    if not needles:
        print("no secret values to search for: the tokens, env or secrets files yielded none",
              file=sys.stderr)
        return 2
    by_service = project_containers(args.project)
    r = Report()
    r.check("all five services have a container", lambda: check_services_present(by_service))
    if r.failures:
        return 1
    r.check("only web publishes a host port, on 127.0.0.1 -> 80", lambda: check_published_ports(by_service, args.web_port))
    r.check("the token file is mounted read-only, and only in the backend", lambda: check_token_mounts(by_service))
    r.check("a write to the mounted token file fails", lambda: check_token_file_not_writable(by_service["backend"]["Id"]))
    r.check("no container restarted", lambda: check_no_restart_loops(by_service))
    # AD10-D9 (D-27 R4, C3): the two places a secret would leak if it were passed as a value.
    # The count is printed so a run that searched for too few values is visible in the log.
    r.check(f"{len(needles)} secret values were collected to search for", lambda: f"{len(needles)} values")
    # The DB password is in the default stack's container env by design (see check_no_secrets_in_inspect);
    # tolerate ONLY that value in env when not under the secrets profile. Tokens stay forbidden in env.
    db_password = []
    _m = re.search(r"^POSTGRES_PASSWORD=(\S+)", Path(args.env_file).read_text(encoding="utf-8"), re.M)
    if _m and len(_m.group(1)) >= 16:
        db_password = [_m.group(1)]
    r.check("no secret value in any container's environment", lambda: check_no_secrets_in_inspect(by_service, needles, env_allowed=db_password, secrets_profile=args.secrets_dir is not None))
    r.check("no secret value in any image's history", lambda: check_no_secrets_in_image_history(by_service, needles))
    for name, c in sorted(by_service.items()):
        def scan_logs(c=c, name=name):
            p = docker("logs", c["Id"])
            check_no_secrets(f"the {name} log", p.stdout + p.stderr, needles)
        r.check(f"no generated secret in the {name} log", scan_logs)
    for path in args.scan:
        r.check(f"no generated secret in {Path(path).name}", lambda path=path: check_no_secrets(Path(path).name, Path(path).read_text(encoding="utf-8", errors="replace"), needles))

    def closed_ports():
        for port in (4000, 8000):
            assert refused("127.0.0.1", port), f"127.0.0.1:{port} accepts connections"
    r.check("backend and inference ports are closed on loopback", closed_ports)

    def not_on_other_address():
        ip = primary_address()
        if ip is None:
            return "skipped: no non-loopback address found"
        assert refused(ip, args.web_port), f"web is reachable on {ip}:{args.web_port}"
        return f"{args.web_port} refused on the other address"
    r.check("web is not reachable on the machine's other address", not_on_other_address)

    print(f"\n{'all checks passed' if not r.failures else str(len(r.failures)) + ' check(s) failed'}")
    return 1 if r.failures else 0


if __name__ == "__main__":
    sys.exit(main())
