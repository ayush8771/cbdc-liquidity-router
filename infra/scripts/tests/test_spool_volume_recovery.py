"""Phase 3.4-S3: the private Compose spool volume, verified in a real container.

The claim under test is the narrow AD-1 §3.6 [P-6] amendment: the ingestion
image keeps a **read-only root filesystem** and gets **exactly one** writable
path, a private named volume, and the durable spool survives the container
being destroyed and replaced. Nothing is published, no credential exists and the
container is on no user-defined network.

Docker is required. With `CBDC_REQUIRE_DOCKER=1` a missing docker CLI fails
instead of skipping, as in test_compose_observations.py.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
IMAGE = "cbdc-ingestion:spool-recovery-test"
VOLUME = "cbdc-ingestion-spool-recovery-test"
CONTAINER = "cbdc-ingestion-spool-recovery-test"
SPOOL = "/var/lib/cbdc-ingestion/spool"


def docker(*args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["docker", *args], capture_output=True, text=True, check=check)


def _docker_ready() -> bool:
    return shutil.which("docker") is not None and docker("version", check=False).returncode == 0


pytestmark = pytest.mark.skipif(
    (os.name == "nt" or not _docker_ready()) and os.environ.get("CBDC_REQUIRE_DOCKER") != "1",
    reason="docker is not available, or the image under test is Linux-only and this is Windows",
)


@pytest.fixture(scope="module")
def image():
    if not _docker_ready():
        pytest.fail("docker is required (CBDC_REQUIRE_DOCKER=1) but is not available")
    build = docker("build", "-t", IMAGE, str(REPO / "services" / "ingestion"), check=False)
    assert build.returncode == 0, build.stderr[-2000:]
    docker("volume", "rm", "-f", VOLUME, check=False)
    docker("volume", "create", VOLUME, check=False)
    yield IMAGE
    docker("rm", "-f", CONTAINER, check=False)
    docker("volume", "rm", "-f", VOLUME, check=False)
    docker("image", "rm", "-f", IMAGE, check=False)


def start(spool: bool = True) -> None:
    """Starts the container with the same controls the overlay sets."""
    docker("rm", "-f", CONTAINER, check=False)
    args = [
        "run", "-d", "--name", CONTAINER,
        "--read-only",
        "--user", "10001:10001",
        "--cap-drop", "ALL",
        "--security-opt", "no-new-privileges:true",
        "--pids-limit", "64", "--memory", "128m",
        "-v", f"{VOLUME}:{SPOOL}",
        "-e", "CBDC_INGESTION_SEED=20261203",
    ]
    if spool:
        args += ["-e", f"CBDC_INGESTION_SPOOL_DIR={SPOOL}"]
    run = docker(*args, IMAGE, check=False)
    assert run.returncode == 0, run.stderr[-2000:]
    deadline = time.time() + 60
    while time.time() < deadline:
        state = docker("inspect", "-f", "{{.State.Health.Status}}", CONTAINER, check=False).stdout.strip()
        if state == "healthy":
            return
        assert state != "unhealthy", docker("logs", CONTAINER, check=False).stderr[-2000:]
        time.sleep(1)
    raise AssertionError("the container did not become healthy")


def get(path: str) -> dict:
    """Reads a path from inside the container: nothing is published."""
    script = (
        "import json,sys,urllib.request\n"
        f"r=urllib.request.urlopen('http://127.0.0.1:8300{path}',timeout=5)\n"
        "print(json.dumps({'status':r.status,'body':json.loads(r.read())}))"
    )
    result = docker("exec", CONTAINER, "python", "-c", script, check=False)
    assert result.returncode == 0, result.stderr[-2000:]
    return json.loads(result.stdout)


def test_the_spool_survives_the_container_being_destroyed_and_replaced(image):
    start()
    # Wait for the generator to produce and spool at least two pages' worth.
    deadline = time.time() + 30
    first: list = []
    while time.time() < deadline and len(first) < 4:
        page = get("/v2/events?limit=50")
        assert page["status"] == 200
        first = page["body"]["events"]
        if len(first) < 4:
            time.sleep(1)
    assert len(first) >= 4, "the container spooled nothing"
    ids = [e["event_id"] for e in first]
    positions = first and get("/v2/events?limit=50")["body"]["positions"]
    assert positions[: len(ids)] == list(range(1, len(ids) + 1)), "contiguous offsets"

    # Destroy the container entirely and start a new one on the same volume.
    docker("rm", "-f", CONTAINER)
    start()
    after = get("/v2/events?limit=50")["body"]
    recovered = [e["event_id"] for e in after["events"]]
    assert recovered[: len(ids)] == ids, "the spool came back, in position order"
    assert after["positions"][0] == 1, "the unacknowledged prefix is still there"


def test_the_root_filesystem_stays_read_only_and_the_spool_is_the_only_writable_path(image):
    start()
    denied = docker("exec", CONTAINER, "python", "-c",
                    "open('/app/x','w').write('x')", check=False)
    assert denied.returncode != 0, "the root filesystem must be read-only"
    assert "Read-only file system" in denied.stderr or "Permission denied" in denied.stderr

    allowed = docker("exec", CONTAINER, "python", "-c",
                     f"open('{SPOOL}/probe','w').write('x')", check=False)
    assert allowed.returncode == 0, allowed.stderr[-500:]
    docker("exec", CONTAINER, "python", "-c", f"import os; os.remove('{SPOOL}/probe')", check=False)

    # No credential, no database variable and no published port reached the container.
    env = docker("inspect", "-f", "{{json .Config.Env}}", CONTAINER).stdout
    assert not any(word in env.lower() for word in ("password", "secret", "token", "database_url"))
    ports = docker("inspect", "-f", "{{json .NetworkSettings.Ports}}", CONTAINER).stdout
    assert '"HostPort"' not in ports, "nothing is published"


def test_without_the_setting_the_handoff_path_does_not_exist(image):
    """D-24 unchanged: the volume may be mounted and the spool still off."""
    start(spool=False)
    missing = docker("exec", CONTAINER, "python", "-c",
                     "import urllib.request,urllib.error\n"
                     "try:\n"
                     "    urllib.request.urlopen('http://127.0.0.1:8300/v2/events',timeout=5)\n"
                     "    print('SERVED')\n"
                     "except urllib.error.HTTPError as e:\n"
                     "    print(e.code)", check=False)
    assert missing.stdout.strip() == "404", missing.stdout + missing.stderr
    assert get("/v1/latest")["status"] == 200, "/v1/latest is unaffected"
