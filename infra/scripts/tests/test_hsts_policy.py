"""N-3: the deployment-specific HSTS safeguard (Gate 4 prerequisite, not a waiver).

Two things are asserted here, both without Docker:

1. `services/web/tls.conf.template` builds the directive from `WEB_HSTS_MAX_AGE` and
   `WEB_HSTS_EXTRA`, and with both at their private defaults renders **byte-identically** to
   what 3.7-L measured, `max-age=60` -- no `includeSubDomains`, no `preload` (BL-7).
2. `services/web/15-cbdc-hsts-policy.sh` REFUSES TO START the container when a non-loopback
   origin is paired with a private-length policy. The script is the shipped guard, run here as
   the container runs it, so a check that passes is a check that exercised it.

The negative half matters more than the positive half: every case below that ends in exit 1 is
a configuration that would otherwise have shipped a named origin with `max-age=60`.
"""
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
WEB = REPO / "services" / "web"
GUARD = WEB / "15-cbdc-hsts-policy.sh"
TLS_TEMPLATE = WEB / "tls.conf.template"
PRODUCTION_MAX_AGE = 31536000

BASH = next(iter(Path("C:/Program Files/Git/bin").glob("bash.exe")), None) or shutil.which("bash")
pytestmark = pytest.mark.skipif(BASH is None, reason="the guard is a POSIX shell script")


def render(template: str, **values: str) -> str:
    """What the nginx entrypoint's envsubst produces. A variable it is not given renders empty."""
    out = template
    for name in ("WEB_HSTS_MAX_AGE", "WEB_HSTS_EXTRA"):
        out = out.replace("${" + name + "}", values.get(name, ""))
    return out


def hsts_directive(**values: str) -> str:
    rendered = render(TLS_TEMPLATE.read_text(encoding="utf-8"), **values)
    lines = [line.strip() for line in rendered.splitlines()
             if line.strip().startswith("add_header Strict-Transport-Security")]
    assert len(lines) == 1, f"expected exactly one HSTS directive, got {lines}"
    return lines[0]


def guard(**env: str):
    """The shipped guard, with exactly the WEB_HSTS_* variables given.

    The rest of the environment is inherited (a bare environment will not start a process on
    Windows), but every WEB_HSTS_* name is removed first, so a developer's shell cannot make a
    refusal pass or a pass refuse.
    """
    import os
    base = {k: v for k, v in os.environ.items() if not k.startswith("WEB_HSTS_")}
    return subprocess.run([BASH, str(GUARD)], env={**base, **env},
                          capture_output=True, text=True, timeout=30)


# ---- the rendered directive -----------------------------------------------------------------

def test_the_private_default_renders_exactly_what_37l_measured():
    assert hsts_directive(WEB_HSTS_MAX_AGE="60") == \
        'add_header Strict-Transport-Security "max-age=60" always;'


def test_the_directive_carries_always_so_error_responses_are_covered():
    assert hsts_directive(WEB_HSTS_MAX_AGE="60").endswith('always;')


def test_neither_includesubdomains_nor_preload_is_hard_coded():
    template = TLS_TEMPLATE.read_text(encoding="utf-8")
    directive_lines = [line for line in template.splitlines()
                       if "add_header Strict-Transport-Security" in line]
    for forbidden in ("includeSubDomains", "preload"):
        assert forbidden not in "".join(directive_lines), \
            f"{forbidden} must come from WEB_HSTS_EXTRA, never from the template (BL-7)"


def test_a_deployment_value_reaches_the_directive():
    directive = hsts_directive(WEB_HSTS_MAX_AGE=str(PRODUCTION_MAX_AGE),
                               WEB_HSTS_EXTRA="; includeSubDomains")
    assert directive == ('add_header Strict-Transport-Security '
                         f'"max-age={PRODUCTION_MAX_AGE}; includeSubDomains" always;')


def test_the_overlay_always_defines_both_variables():
    # The nginx entrypoint substitutes only variables that EXIST in the environment, so an
    # undefined WEB_HSTS_EXTRA would leave `${WEB_HSTS_EXTRA}` in the served header.
    overlay = (REPO / "infra" / "compose.tls.yaml").read_text(encoding="utf-8")
    for name in ("WEB_HSTS_MAX_AGE", "WEB_HSTS_EXTRA", "WEB_HSTS_ORIGIN"):
        assert f"{name}: ${{{name}" in overlay, f"{name} must always be set, empty by default"
    assert 'NGINX_ENVSUBST_FILTER: "^(BACKEND_|IDP_|NGINX_LOCAL_RESOLVERS|WEB_HSTS_)"' in overlay


# ---- the guard: what it lets through --------------------------------------------------------

@pytest.mark.parametrize("origin", [
    "",                            # no origin declared: the private stack
    "http://localhost:8080",
    "https://localhost:8443",
    "http://127.0.0.1:8080",
    "https://127.0.0.1:8443",
    "https://[::1]:8443",
])
def test_the_private_stack_is_untouched(origin):
    done = guard(WEB_HSTS_ORIGIN=origin, WEB_HSTS_MAX_AGE="60")
    assert done.returncode == 0, done.stderr


def test_an_empty_environment_is_allowed_because_there_is_no_hsts_at_all():
    # Without the TLS overlay the web container sets no HSTS header, so there is nothing to check.
    assert guard().returncode == 0


def test_a_correct_deployment_configuration_passes_and_says_so():
    done = guard(WEB_HSTS_ORIGIN="https://pilot.example", WEB_HSTS_MAX_AGE=str(PRODUCTION_MAX_AGE),
                 WEB_HSTS_EXTRA="; includeSubDomains")
    assert done.returncode == 0, done.stderr
    assert "max-age=31536000; includeSubDomains" in done.stdout


# ---- the guard: what it refuses -------------------------------------------------------------

@pytest.mark.parametrize("env,because", [
    ({"WEB_HSTS_ORIGIN": "https://127.example.invalid", "WEB_HSTS_MAX_AGE": "60"},
     "a DNS name beginning with 127 is not a loopback address"),
    ({"WEB_HSTS_ORIGIN": "https://pilot.example", "WEB_HSTS_MAX_AGE": "31536000",
      "WEB_HSTS_EXTRA": "; bogus-includeSubDomains"}, "a substring is not a directive"),
    ({"WEB_HSTS_ORIGIN": "https://[::1].example", "WEB_HSTS_MAX_AGE": "60"},
     "a bracketed prefix is not a loopback authority"),
    ({"WEB_HSTS_ORIGIN": "https://pilot.example", "WEB_HSTS_MAX_AGE": "60",
      "WEB_HSTS_EXTRA": "; includeSubDomains"}, "the 3.7-L private max-age on a named origin"),
    ({"WEB_HSTS_ORIGIN": "https://pilot.example", "WEB_HSTS_MAX_AGE": str(PRODUCTION_MAX_AGE - 1),
      "WEB_HSTS_EXTRA": "; includeSubDomains"}, "one second under a year"),
    ({"WEB_HSTS_ORIGIN": "https://pilot.example", "WEB_HSTS_MAX_AGE": str(PRODUCTION_MAX_AGE)},
     "no includeSubDomains"),
    ({"WEB_HSTS_ORIGIN": "https://pilot.example"}, "no max-age at all"),
    ({"WEB_HSTS_ORIGIN": "https://pilot.example", "WEB_HSTS_MAX_AGE": "forever",
      "WEB_HSTS_EXTRA": "; includeSubDomains"}, "a non-numeric max-age"),
    ({"WEB_HSTS_ORIGIN": "http://pilot.example", "WEB_HSTS_MAX_AGE": str(PRODUCTION_MAX_AGE),
      "WEB_HSTS_EXTRA": "; includeSubDomains"}, "HSTS over plaintext means nothing"),
])
def test_a_deployment_shaped_misconfiguration_refuses_to_start(env, because):
    done = guard(**env)
    assert done.returncode == 1, f"{because}: expected a refusal, got {done.returncode}"
    assert "REFUSING TO START" in done.stderr
    assert "N-3" in done.stderr, "the refusal must name the prerequisite it enforces"


def test_the_guard_prints_what_it_saw_so_a_refusal_is_diagnosable():
    done = guard(WEB_HSTS_ORIGIN="https://pilot.example", WEB_HSTS_MAX_AGE="60")
    assert "WEB_HSTS_ORIGIN=https://pilot.example" in done.stderr
    assert "WEB_HSTS_MAX_AGE=60" in done.stderr
    assert "WEB_HSTS_EXTRA=<unset>" in done.stderr


def test_the_guard_is_installed_in_the_image_entrypoint_and_is_executable():
    dockerfile = (WEB / "Dockerfile").read_text(encoding="utf-8")
    assert "COPY --chmod=755 15-cbdc-hsts-policy.sh /docker-entrypoint.d/" in dockerfile, \
        "an uninstalled guard guards nothing"


def test_the_guard_makes_no_request_and_reads_no_secret():
    text = GUARD.read_text(encoding="utf-8")
    for forbidden in ("curl", "wget", "nc ", "/run/secrets", "openssl s_client"):
        assert forbidden not in text, f"{forbidden}: the guard exposes nothing and fetches nothing"
