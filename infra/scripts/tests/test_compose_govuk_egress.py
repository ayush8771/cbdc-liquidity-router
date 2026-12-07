"""Phase 3.6-L-partial S5: `infra/compose.govuk-egress.yaml` and control G-E8.

Static: the source files are parsed with PyYAML and read as text. **No Docker,
no network and no provider request.** The live 22/22-shaped evidence run needs a
Docker daemon and is recorded separately; these are the invariants a developer
machine can hold without one.

The tests that matter are the symmetry ones: each egress instance must prove it
**cannot reach the other provider** (**G-E8**), and the GOV.UK stack must carry
carry **no request service at all**: the authorized requests (**Z-6**'s one GET
and **G-TS1**'s one HEAD) live in the `compose.govuk-fetch.yaml` overlay, which
must be named explicitly and which **requires** an evidence directory outside
the repository with no default.
"""
import importlib.util
import os
from pathlib import Path

import pytest
import yaml

INFRA = Path(__file__).resolve().parents[2]
GOVUK = INFRA / "compose.govuk-egress.yaml"
ECB = INFRA / "compose.ecb-egress.yaml"
OVERLAY = INFRA / "compose.govuk-fetch.yaml"
CHECK = INFRA / "ecb_fetch" / "egress_check.py"


@pytest.fixture(scope="module")
def govuk():
    return yaml.safe_load(GOVUK.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def overlay():
    return yaml.safe_load(OVERLAY.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def ecb():
    return yaml.safe_load(ECB.read_text(encoding="utf-8"))


def load_check(allowed: str):
    """The shared check module, loaded with one instance's allowlisted host."""
    before = os.environ.get("ECB_EGRESS_ALLOW")
    os.environ["ECB_EGRESS_ALLOW"] = allowed
    try:
        spec = importlib.util.spec_from_file_location(f"egress_check_{allowed}", CHECK)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module
    finally:
        if before is None:
            os.environ.pop("ECB_EGRESS_ALLOW", None)
        else:
            os.environ["ECB_EGRESS_ALLOW"] = before


# ------------------------------------------------------------------ G-E8
def test_each_instance_treats_the_other_provider_as_off_list():
    govuk_check = load_check("www.gov.uk")
    ecb_check = load_check("data-api.ecb.europa.eu")
    assert "data-api.ecb.europa.eu" in govuk_check.OFF_LIST
    assert "www.gov.uk" in ecb_check.OFF_LIST


def test_no_instance_declares_its_own_allowed_host_off_list():
    """Otherwise a run would assert that what it admits is refused."""
    for allowed in ("www.gov.uk", "data-api.ecb.europa.eu"):
        module = load_check(allowed)
        assert allowed not in module.OFF_LIST


def test_every_provider_host_is_named_in_one_place():
    module = load_check("www.gov.uk")
    assert set(module.PROVIDER_HOSTS) == {"data-api.ecb.europa.eu", "www.gov.uk"}


# ------------------------------------------------- the GOV.UK stack's shape
def test_the_private_network_has_no_gateway(govuk):
    assert govuk["networks"]["govuk_private"]["internal"] is True


def test_only_the_proxy_joins_both_networks(govuk):
    both = [name for name, svc in govuk["services"].items()
            if set(svc.get("networks") or []) >= {"govuk_private", "govuk_egress"}]
    assert both == ["egress-proxy"]


def test_the_proxy_allows_exactly_one_host_on_connect(govuk):
    command = govuk["services"]["egress-proxy"]["command"]
    assert command.count("--allow") == 1
    # Review finding 9, 7 December 2026: EXACT equality, not `in`. The old
    # assertion read `"www.gov.uk" in command[...]`, which passed against
    # `${GOVUK_EGRESS_ALLOW:-www.gov.uk}` whatever the variable was set to --
    # it matched the DEFAULT inside the string and proved nothing about the
    # host the proxy would actually admit.
    assert command[command.index("--allow") + 1] == "www.gov.uk"
    assert "--port" in command and command[command.index("--port") + 1] == "8888"


def test_neither_allowlist_can_be_changed_by_an_environment_variable(govuk, ecb):
    """Review finding 8: a literal host, so no variable can widen the one host.

    The rendered `docker compose config` is unchanged by this -- the variable
    forms defaulted to these same hosts -- so the existing 22/22 and 23/23
    egress records stay valid for the configuration they were taken on.
    """
    for stack, host in ((govuk, "www.gov.uk"), (ecb, "data-api.ecb.europa.eu")):
        allowed = stack["services"]["egress-proxy"]["command"]
        value = allowed[allowed.index("--allow") + 1]
        assert value == host, value
        assert "$" not in value, f"{value}: an interpolated allowlist is overridable"


def test_the_proxy_is_the_unmodified_shared_script(govuk, ecb):
    # Decision A-3: one copy of a security control, not two.
    assert (govuk["services"]["egress-proxy"]["command"][2]
            == ecb["services"]["egress-proxy"]["command"][2]
            == "ecb_fetch/egress_proxy.py")


def test_the_egress_file_carries_no_request_service(govuk):
    """The requests live in the overlay, so no command here can make one."""
    commands = " ".join(str(svc.get("command")) for svc in govuk["services"].values())
    assert "run_single_fetch" not in commands and "run_single_head" not in commands
    assert set(govuk["services"]) == {"egress-proxy", "egress-check"}


def test_the_overlay_holds_one_service_per_named_permission(overlay):
    """Z-6 is one GET and G-TS1 is one HEAD; each is its own hand-run service."""
    assert set(overlay["services"]) == {"govuk-fetch", "govuk-head"}
    assert overlay["services"]["govuk-fetch"]["command"][2] == "govuk_fetch/run_single_fetch.py"
    assert overlay["services"]["govuk-head"]["command"][2] == "govuk_fetch/run_single_head.py"


def test_the_overlay_requires_an_evidence_directory_with_no_default():
    """Unset, Compose fails at interpolation: no container, no network, no request.

    The raw response is held outside Git (the owner's amendment to X-9), so a
    default of any kind could let a request run with nowhere safe to write.
    """
    text = OVERLAY.read_text(encoding="utf-8")
    assert "${GOVUK_EVIDENCE_DIR:?" in text
    assert "${GOVUK_EVIDENCE_DIR:-" not in text
    assert "GOVUK_EVIDENCE_DIR" not in GOVUK.read_text(encoding="utf-8").split("services:")[1]
    mount = [v for v in yaml.safe_load(text)["x-request"]["volumes"]
             if "GOVUK_EVIDENCE_DIR" in v["source"]][0]
    assert mount["bind"]["create_host_path"] is False
    assert mount["target"] == "/work/evidence"


def test_the_overlay_is_confined_like_the_checks(overlay):
    for name, svc in overlay["services"].items():
        assert svc["networks"] == ["govuk_private"], name
        assert svc["read_only"] is True and svc["cap_drop"] == ["ALL"], name
        assert not svc.get("ports"), name
        assert svc["environment"]["ECB_EGRESS_ALLOW"] == "www.gov.uk", name


def test_the_request_scripts_are_bound_to_one_host_and_one_path():
    for script in ("run_single_fetch.py", "run_single_head.py"):
        text = (INFRA / "govuk_fetch" / script).read_text(encoding="utf-8")
        assert 'HOST = "www.gov.uk"' in text, script
        assert 'PATH = "/bank-holidays.json"' in text, script
        # X-7: no invented timestamp. X-6: nothing is interpreted.
        for key in ('"source_timestamp"', '"source_timestamp_basis"', '"observations"'):
            assert key not in text, (script, key)
        assert "json.loads" not in text, script


def test_nothing_is_published_to_the_host(govuk):
    for name, svc in govuk["services"].items():
        assert not svc.get("ports"), f"{name} publishes a port"


def test_no_credential_or_env_file_is_mounted(govuk):
    text = GOVUK.read_text(encoding="utf-8")
    assert "env_file" not in text
    for name, svc in govuk["services"].items():
        for key in (svc.get("environment") or {}):
            assert not any(word in key.upper()
                           for word in ("TOKEN", "SECRET", "PASSWORD", "KEY")), f"{name}:{key}"


def test_the_containers_are_locked_down(govuk):
    for name, svc in govuk["services"].items():
        assert svc["read_only"] is True, name
        assert svc["cap_drop"] == ["ALL"], name
        assert "no-new-privileges=true" in svc["security_opt"], name


def test_the_two_stacks_share_no_network_or_project_name(govuk, ecb):
    assert govuk["name"] != ecb["name"]
    assert set(govuk["networks"]) & set(ecb["networks"]) == set()


# --------------------------------------------------------------- the interlock
# Phase 3.6-L-partial, critical finding 1: before these, `docker compose up` on
# the two files started BOTH request services, and nothing refused a permission
# already spent.

def test_no_request_service_starts_without_its_profile(overlay):
    """`up` must start neither: each service is behind the `govuk-request` profile."""
    for name, service in overlay["services"].items():
        assert service.get("profiles") == ["govuk-request"], name


def test_a_request_needs_the_named_permission_with_no_default(overlay):
    """Unset, Compose fails at interpolation before a container exists."""
    for name, service in overlay["services"].items():
        declared = service["environment"]["GOVUK_REQUEST_PERMISSION"]
        assert declared.startswith("${GOVUK_REQUEST_PERMISSION:?"), name


def test_both_spent_permissions_are_refused():
    """A re-run under Z-6 or G-TS1 is refused, and an unspent one is admitted."""
    import os
    import sys

    sys.path.insert(0, str(INFRA / "govuk_fetch"))
    import permission  # noqa: PLC0415

    assert set(permission.SPENT) == {"Z-6", "G-TS1"}
    for spent in ("Z-6", "G-TS1", ""):
        os.environ["GOVUK_REQUEST_PERMISSION"] = spent
        try:
            permission.permission_or_refuse()
        except SystemExit as exit_code:
            assert exit_code.code == 2, spent
        else:
            raise AssertionError(f"{spent!r} was not refused")
    os.environ["GOVUK_REQUEST_PERMISSION"] = "  G-TS2  "
    assert permission.permission_or_refuse() == "G-TS2"
    del os.environ["GOVUK_REQUEST_PERMISSION"]


def test_every_request_script_asks_the_interlock_first():
    """A script run by hand is guarded too, not only one started by Compose."""
    for name in ("run_single_fetch.py", "run_single_head.py"):
        source = (INFRA / "govuk_fetch" / name).read_text(encoding="utf-8")
        assert "permission_or_refuse()" in source, name
        body = source.split("def main() -> int:", 1)[1]
        assert body.index("permission_or_refuse()") < body.index("ECB_EGRESS_PROXY"), name
