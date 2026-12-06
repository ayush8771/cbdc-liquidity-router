"""KP-1 - real, cited knowledge facts, and the proof that routing feasibility is unchanged.

The decision under test is P5: a knowledge update NEVER affects routing feasibility.
That is enforced structurally - an `informational` fact is read by nobody in
StaticMemoryProvider._decide - and these tests are the enforcement.

    python -m pytest tests/test_stage1e_knowledge_population.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scripts.eval_memory_retrieval import evaluate, run as run_eval  # noqa: E402
from src.memory.cognee_adapter import fact_to_document  # noqa: E402
from src.memory.knowledge import (FEASIBILITY_RULE_TYPES, RULE_TYPES, build_knowledge_base,  # noqa: E402
                                  load_knowledge)
from src.memory.provider import REASON_OK, StaticMemoryProvider  # noqa: E402

CORRIDORS = [("USA", "IND"), ("IND", "USA"), ("GBR", "PHL"), ("ARE", "MEX"), ("*", "*"), ("USA", "USA")]
AMOUNTS = [0.0, 1.0, 2999.0, 3000.0, 3001.0, 249999.0, 250000.0, 250001.0,
           499999.99, 500000.0, 500000.01, 1e9]
DATES = [None, "2024-12-29", "2024-12-30", "2025-09-30", "2026-12-06"]


def _live():
    return load_knowledge()


def _feasibility_only(kb):
    """The same base with every informational fact removed."""
    return build_knowledge_base({
        "schema_version": kb.schema_version, "knowledge_version": kb.knowledge_version,
        "facts": [f.to_dict() for f in kb.facts if f.rule_type in FEASIBILITY_RULE_TYPES],
    })


# --- P5: feasibility is unchanged ---------------------------------------------

def test_informational_facts_change_no_feasibility_decision():
    full = StaticMemoryProvider(_live())
    stripped = StaticMemoryProvider(_feasibility_only(_live()))
    for sender, receiver in CORRIDORS:
        for amount in AMOUNTS:
            for date in DATES:
                a = full.check_transaction(sender, receiver, amount, date)
                b = stripped.check_transaction(sender, receiver, amount, date)
                assert a == b, f"{sender}->{receiver} {amount} on {date}: {a} != {b}"


def test_informational_facts_are_never_decisive():
    p = StaticMemoryProvider(_live())
    informational = {f.fact_id for f in _live().facts if f.rule_type == "informational"}
    assert informational, "KP-1 must have populated at least one informational fact"
    for sender, receiver in CORRIDORS:
        for amount in AMOUNTS:
            for date in DATES:
                e = p.explain(sender, receiver, amount, date)
                assert not (set(e["decisive_fact_ids"]) & informational), e["decisive_fact_ids"]


def test_the_frozen_cap_is_the_only_feasibility_fact_and_is_unchanged():
    kb = _live()
    caps = [f for f in kb.facts if f.rule_type in FEASIBILITY_RULE_TYPES]
    assert [f.fact_id for f in caps] == ["global_max_single_transfer_usd"]
    cap = caps[0]
    assert cap.value == 500000.0 and cap.is_global and cap.is_undated
    assert cap.provenance_tag == "project_assumption" and cap.verified is False
    p = StaticMemoryProvider(kb)
    assert p.check_transaction("USA", "IND", 500000.0) == (True, REASON_OK)
    assert p.check_transaction("USA", "IND", 500000.01)[0] is False


def test_informational_is_not_a_feasibility_rule_type():
    assert "informational" in RULE_TYPES
    assert "informational" not in FEASIBILITY_RULE_TYPES


# --- Provenance of the populated facts ----------------------------------------

def test_every_informational_fact_is_real_cited_and_value_free():
    for f in _live().facts:
        if f.rule_type != "informational":
            continue
        assert f.value is None, f.fact_id
        assert f.provenance_tag.startswith("real_"), f.fact_id
        assert f.verified is True, f.fact_id
        assert "http" in f.source, f"{f.fact_id}: source carries no citable URL"
        assert "2026-12-06" in f.source, f"{f.fact_id}: source carries no retrieval date"
        assert "INFORMATIONAL ONLY" in f.notes or "INFORMATIONAL" in f.notes, f.fact_id


def test_informational_facts_render_without_claiming_a_restriction():
    for f in _live().facts:
        if f.rule_type == "informational":
            doc = fact_to_document(f)
            assert "Informational only" in doc and "are restricted" not in doc, f.fact_id


# --- Retrieval quality --------------------------------------------------------

def test_query_set_labels_only_known_facts_and_has_abstention_cases():
    qset = json.loads((ROOT / "data" / "knowledge" / "retrieval_eval_queries.json").read_text("utf-8"))
    known = {f.fact_id for f in _live().facts}
    assert sum(1 for q in qset["queries"] if not q["expected_fact_ids"]) >= 3, "need abstention cases"
    for q in qset["queries"]:
        assert all(i in known for i in q["expected_fact_ids"]), q["query"]


def test_retrieval_evaluation_runs_offline_and_reports_every_metric():
    r = run_eval()  # lexical: no network, no LLM
    assert r["retriever"] == "lexical" and r["fact_count"] == len(_live().facts)
    assert r["knowledge_sha256"] and r["query_set_sha256"]
    for metric in ("precision_at_1", "recall_at_3", "groundedness", "abstention_accuracy"):
        assert 0.0 <= r[metric] <= 1.0, (metric, r[metric])
    assert r["groundedness"] == 1.0, "a cited fact_id that is not in the base is a fabrication"


def test_metrics_are_computed_not_hardcoded():
    queries = [{"query": "a", "expected_fact_ids": ["x"]}, {"query": "b", "expected_fact_ids": []}]
    perfect = evaluate([[("x", 1.0)], []], queries, {"x"})
    assert (perfect["precision_at_1"], perfect["recall_at_3"], perfect["abstention_accuracy"],
            perfect["groundedness"]) == (1.0, 1.0, 1.0, 1.0)
    worst = evaluate([[("y", 1.0)], [("ghost", 1.0)]], queries, {"x"})
    assert worst["precision_at_1"] == 0.0 and worst["recall_at_3"] == 0.0
    assert worst["abstention_accuracy"] == 0.0 and worst["groundedness"] == 0.0
