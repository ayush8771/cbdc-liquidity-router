"""Phase 3.6-L-partial S5: `infra/compose.govuk-egress.yaml` and control G-E8.

Static: the source files are parsed with PyYAML and read as text. **No Docker,
no network and no provider request.** The live 22/22-shaped evidence run needs a
Docker daemon and is recorded separately; these are the invariants a developer
machine can hold without one.

The tests that matter are the symmetry ones: each egress instance must prove it
**cannot reach the other provider** (**G-E8**), and the GOV.UK stack must carry
carry exactly **one** fetch service, the one request the owner named in **Z-6**,
bounded to one host and one path and writing its evidence outside the
repository.
"""
import importlib.util
import os
from pathlib import Path

import pytest
import yaml

INFRA = Path(__file__).resolve().parents[2]
GOVUK = INFRA / "compose.govuk-egress.yaml"
ECB = INFRA / "compose.ecb-egress.yaml"
CHECK = INFRA / "ecb_fetch" / "egress_check.py"


@pytest.fixture(scope="module")
def govuk():
    return yaml.safe_load(GOVUK.read_text(encoding="utf-8"))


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
    assert "www.gov.uk" in command[command.index("--allow") + 1]
    assert "--port" in command and command[command.index("--port") + 1] == "8888"


def test_the_proxy_is_the_unmodified_shared_script(govuk, ecb):
    # Decision A-3: one copy of a security control, not two.
    assert (govuk["services"]["egress-proxy"]["command"][2]
            == ecb["services"]["egress-proxy"]["command"][2]
            == "ecb_fetch/egress_proxy.py")


def test_the_only_fetch_service_is_the_one_z6_names(govuk):
    """Z-6: one request, and the evidence check may not be able to make it."""
    fetchers = [name for name, svc in govuk["services"].items()
                if "run_single_fetch" in str(svc.get("command"))]
    assert fetchers == ["govuk-fetch"]
    assert govuk["services"]["govuk-fetch"]["command"][2] == "govuk_fetch/run_single_fetch.py"
    # The evidence run stays a check, not a request.
    assert "run_single_fetch" not in str(govuk["services"]["egress-check"]["command"])


def test_the_fetch_writes_its_evidence_outside_the_repository(govuk):
    """The owner's amendment to X-9: the raw response is not committed."""
    sources = [v["source"] for v in govuk["services"]["govuk-fetch"]["volumes"]]
    evidence = [s for s in sources if "GOVUK_EVIDENCE_DIR" in s]
    assert len(evidence) == 1, sources
    # Unset, it points outside the repository at a path that does not exist,
    # with create_host_path false: the run fails rather than writing a provider
    # response into the checkout.
    assert evidence[0] == "${GOVUK_EVIDENCE_DIR:-/nonexistent-set-GOVUK_EVIDENCE_DIR}"
    mount = [v for v in govuk["services"]["govuk-fetch"]["volumes"]
             if "GOVUK_EVIDENCE_DIR" in v["source"]][0]
    assert mount["bind"]["create_host_path"] is False
    assert not any(s.startswith("./govuk_fetch/evidence") for s in sources)


def test_the_fetch_script_is_bound_to_one_host_and_one_path():
    text = (INFRA / "govuk_fetch" / "run_single_fetch.py").read_text(encoding="utf-8")
    assert 'HOST = "www.gov.uk"' in text
    assert 'PATH = "/bank-holidays.json"' in text
    # X-7: no invented timestamp, and X-6: nothing is interpreted.
    for key in ('"source_timestamp"', '"source_timestamp_basis"', '"observations"'):
        assert key not in text, key
    assert "json.loads" not in text  # X-6: the body is recorded, not interpreted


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
