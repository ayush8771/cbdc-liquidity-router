"""Phase 3.7-S slice S4: static checks of e2e/p3_drills.py (AD-8 §8.3's drills R-1 to R-7).

No Docker and no stack here. What is checked is what can be checked without one, and what would
be a defect in the harness rather than in the system under test:

  * every drill of AD-8 §8.3 exists, and R-7 is asserted after each of the others rather than
    being one more drill of its own;
  * the drill runner may bounce only the services p3_stack allows, and `postgres` and `web` are
    not among them;
  * R-4's limitation — the container clock is NOT moved — is stated in the output, not buried;
  * the sample parsing the drills read their verdicts from is correct;
  * nothing in the file creates a role, grants a privilege or writes a knowledge fact.

The drills themselves are run by the manually triggered phase3-load workflow (owner decision
Q-8), which is where their evidence comes from.
"""
import re
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
DRILLS = REPO / "e2e" / "p3_drills.py"
TEXT = DRILLS.read_text(encoding="utf-8")
sys.path.insert(0, str(REPO / "infra" / "scripts"))
import p3_stack as p3  # noqa: E402


def test_the_file_exists_and_is_a_script():
    assert TEXT.startswith("#!/usr/bin/env python3")
    assert "AD-8 section 8.3" in TEXT


@pytest.mark.parametrize("drill", ["R-1", "R-2", "R-3", "R-4", "R-5", "R-6", "R-7"])
def test_every_ad8_drill_is_named(drill):
    assert drill in TEXT


def test_r1_to_r6_have_a_function_and_r7_is_asserted_after_each():
    for n in range(1, 7):
        assert re.search(rf"^def drill_r{n}\(", TEXT, re.M), f"R-{n} has no drill function"
    assert not re.search(r"^def drill_r7\(", TEXT, re.M), "R-7 is not a drill of its own"
    assert "check_non_interference(ctx, baseline, name)" in TEXT
    # It is called INSIDE the loop over the drills, so it runs after every one of them.
    loop = TEXT.split("for name in plan:", 1)[1]
    assert "check_non_interference" in loop.split("\ndef ", 1)[0]


def test_only_services_p3_stack_allows_are_restarted():
    restarted = set(re.findall(r'restart_service\(ctx\.state,\s*"([a-z]+)"\)', TEXT))
    assert restarted, "no service is restarted at all, so R-1 and R-2 cannot be doing their work"
    assert restarted <= set(p3.RESTARTABLE), f"{restarted - set(p3.RESTARTABLE)} is not restartable"
    assert "postgres" not in restarted and "web" not in restarted


def test_r4_states_its_limitation_in_the_output_rather_than_hiding_it():
    block = TEXT.split("def drill_r4(", 1)[1].split("\ndef ", 1)[0]
    assert "LIMITATION" in block
    assert "clock is NOT moved" in block or "clock is NOT moved" in TEXT
    assert "late events are injected" in block.lower()


def test_r5_uses_the_consistent_backup_module_and_destroys_the_schema_on_purpose():
    block = TEXT.split("def drill_r5(", 1)[1].split("\ndef ", 1)[0]
    assert "db_backup.backup" in block and "db_backup.restore" in block
    assert "drop schema public cascade" in block
    assert "recovery-point objective" in block, "the observation loss must be reported, not implied"


def test_r6_asserts_exit_code_zero_inside_the_grace_period():
    block = TEXT.split("def drill_r6(", 1)[1].split("\ndef ", 1)[0]
    assert 'code == 0' in block and "10 s grace period" in block
    assert '"stop", "-t", "10", "backend"' in block


def test_nothing_here_creates_a_role_grants_a_privilege_or_writes_a_fact():
    lowered = TEXT.lower()
    for forbidden in ("create role", "alter role", "grant ", "create user", "knowledge", "cognee"):
        assert forbidden not in lowered, forbidden


def test_the_drills_read_the_loopback_only_metrics_surface_and_do_not_publish_it():
    assert "127.0.0.1',port:9464" in TEXT
    assert "0.0.0.0" not in TEXT
    # The surface is reached by exec INSIDE the container, which is what makes it loopback only.
    assert '"exec", "-T", "backend"' in TEXT


def test_the_counter_helper_matches_labels_and_sums_series():
    sys.path.insert(0, str(REPO / "e2e"))
    samples = {
        'observation_events_total{source_id="synthetic.fx",outcome="validated"}': 10.0,
        'observation_events_total{source_id="synthetic.fx",outcome="late"}': 2.0,
        "observation_unaccounted_total": 0.0,
    }
    # Imported late and by file, so importing the module's heavy dependencies is not needed.
    namespace = {}
    body = TEXT.split("def total(", 1)[1]
    exec("def total(" + body.split("\ndef ", 1)[0], namespace)  # noqa: S102 - the function under test
    total = namespace["total"]
    assert total(samples, "observation_events_total") == 12.0
    assert total(samples, "observation_events_total", outcome="late") == 2.0
    assert total(samples, "observation_events_total", outcome="conflict") == 0.0
    assert total(samples, "observation_unaccounted_total") == 0.0
