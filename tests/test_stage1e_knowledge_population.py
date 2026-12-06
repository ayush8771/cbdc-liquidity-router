"""KP-1 - real, cited knowledge facts, and the proof that routing feasibility is unchanged.

The decision under test is P5: a knowledge update NEVER affects routing feasibility.
That is enforced structurally - an `informational` fact is read by nobody in
StaticMemoryProvider._decide - and these tests are the enforcement.

    python -m pytest tests/test_stage1e_knowledge_population.py
"""
import ast
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scripts.eval_memory_retrieval import evaluate, run as run_eval  # noqa: E402
from src.memory.cognee_adapter import CogneeAdapter, fact_to_document  # noqa: E402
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


# --- KP-2 -------------------------------------------------------------------------
# Added 6 December 2026 under docs/PHASE1_KP2_PASS_CRITERIA.md. Criteria C-1 to C-5.

from scripts.check_knowledge_freshness import check as freshness_check  # noqa: E402
from scripts.eval_memory_retrieval import (JURISDICTION_TERMS, build_index,  # noqa: E402
                                           covered_jurisdictions, lexical_rank, named_jurisdictions,
                                           normalise, out_of_domain, run as run_eval_file, singular,
                                           tokenize, uncovered_jurisdiction)

PROJECT_CORRIDORS = [("USA", "IND"), ("GBR", "PHL"), ("ARE", "MEX")]


def test_c1_4_corridor_coverage_is_reported_not_claimed():
    """Which project corridors have a scoped fact, and which do not. This test
    documents the gap rather than asserting it away: KP-1 L-1."""
    kb = _live()
    informational = [f for f in kb.facts if f.rule_type == "informational"]
    covered = {c for c in PROJECT_CORRIDORS
               if any(f.applies_to(*c) and not f.is_global for f in informational)}
    uncovered = [c for c in PROJECT_CORRIDORS if c not in covered]
    # USA->IND is covered by the two US facts; GBR->PHL and ARE->MEX are NOT, because
    # every primary source for them was unreadable (KP-2 results section 3.1).
    assert ("USA", "IND") in covered
    assert ("GBR", "PHL") in uncovered and ("ARE", "MEX") in uncovered, \
        "if a fact now covers these, update docs/PHASE1_KP2_RESULTS.md rather than deleting this test"


FORBIDDEN_MEMORY_MODULES = frozenset(
    {"knowledge", "provider", "cognee_adapter", "explanation_audit"})


def _memory_imports(path):
    """Every memory module `path` imports, found by walking the AST.

    A substring search was the first version of this and it was evadable: neither
    `from src.memory import knowledge` nor `from ..memory import provider` contains
    any of the strings it looked for, and it also matched comments. Parsing the
    import statements is the only way this test actually enforces the boundary.
    """
    found = set()
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            for alias in node.names:
                parts = alias.name.split(".")
                if "memory" in parts:
                    found |= FORBIDDEN_MEMORY_MODULES & set(parts)
        elif isinstance(node, ast.ImportFrom):
            parts = (node.module or "").split(".")
            if "memory" in parts:
                found |= FORBIDDEN_MEMORY_MODULES & set(parts)
                found |= FORBIDDEN_MEMORY_MODULES & {a.name for a in node.names}
    return found


def test_c2_3_knowledge_is_not_a_ppo_input():
    """No environment, training or model module may import the memory layer. A-4
    forbids knowledge as a PPO input, and this is the source-level enforcement."""
    offenders = []
    for folder in ("envs", "training", "models"):
        for path in (ROOT / "src" / folder).rglob("*.py"):
            hit = _memory_imports(path)
            if hit:
                offenders.append(f"{path.relative_to(ROOT)}: {sorted(hit)}")
    assert not offenders, offenders


def test_the_import_check_would_catch_an_evasive_import(tmp_path):
    """The check itself, mutation-tested: four spellings of the same violation."""
    for line in ("from src.memory import knowledge",
                 "from ..memory import provider",
                 "import src.memory.cognee_adapter",
                 "from src.memory.explanation_audit import audit"):
        f = tmp_path / "m.py"
        f.write_text(line, encoding="utf-8")
        assert _memory_imports(f), line
    f = tmp_path / "ok.py"
    f.write_text("from ..memory.cognee_layer import CogneeMemoryLayer  # the sanctioned wrapper",
                 encoding="utf-8")
    assert not _memory_imports(f), "the environment's own wrapper is allowed"


def test_a_dated_informational_fact_leaves_the_environment_constructible():
    """Regression for the review's finding: legacy_constraints() applied its
    undated-only guard to EVERY fact, so a dated informational fact raised
    NotImplementedError out of the CBDCLiquidityEnv constructor - a knowledge update
    that cannot change a decision could still stop every decision."""
    raw = json.loads((ROOT / "data" / "knowledge" / "regulatory_facts.json").read_text("utf-8"))
    for f in raw["facts"]:
        if f["rule_type"] == "informational":
            f["effective_from"] = "2024-12-30"
            f["effective_to"] = "2030-01-01"
    dated = build_knowledge_base(raw)
    p = StaticMemoryProvider(dated)
    assert p.legacy_constraints() == {"max_single_transfer_usd": 500000.0, "restricted_corridors": []}
    # And the decisions themselves are still the undated base's decisions.
    plain = StaticMemoryProvider(_live())
    for corridor in CORRIDORS:
        for amount in AMOUNTS:
            for date in DATES:
                assert p.check_transaction(*corridor, amount, date) == \
                       plain.check_transaction(*corridor, amount, date)
    # A dated or corridor-scoped FEASIBILITY fact is still refused, which is the
    # guard this fix deliberately preserved.
    raw2 = json.loads((ROOT / "data" / "knowledge" / "regulatory_facts.json").read_text("utf-8"))
    for f in raw2["facts"]:
        if f["rule_type"] == "max_single_transfer_usd":
            f["effective_from"] = "2025-01-01"
    try:
        StaticMemoryProvider(build_knowledge_base(raw2)).legacy_constraints()
    except NotImplementedError as e:
        assert "approved environment change" in str(e)
    else:
        raise AssertionError("a dated cap must still be refused")


def test_c5_a_future_source_checked_on_is_unknown_not_ok():
    """Nobody read a document tomorrow. Before the review fix a one-character year
    typo (2026 -> 2062) reported OK and exited 0 for 37 years."""
    raw = json.loads((ROOT / "data" / "knowledge" / "regulatory_facts.json").read_text("utf-8"))
    for f in raw["facts"]:
        if f["rule_type"] == "informational":
            f["source_checked_on"] = "2062-12-06"
    rows = freshness_check(build_knowledge_base(raw), "2026-12-06")
    statuses = {r[0] for r in rows}
    assert "UNKNOWN" in statuses and "OK" not in statuses, rows


def test_c3_the_domain_gate_does_not_refuse_a_regulatory_query():
    """The veto list must not silence ordinary regulatory vocabulary. `fee`, `routing`,
    `allocation` and `reward` were removed from it for exactly this reason."""
    index = build_index(_live().facts)
    for q in ("what records must a US financial institution keep when routing a funds transfer?",
              "is a remittance fee counted toward the Liberalised Remittance Scheme limit?"):
        assert not out_of_domain(q), q
        assert lexical_rank(q, index), q


def test_c4_2_a_fabricated_citation_drops_groundedness():
    """The cognee-mock metric, mutation-tested. It used to filter the adapter's output
    down to known ids, so groundedness was 1.0 whatever the adapter said."""
    kb = _live()
    bare = CogneeAdapter.__new__(CogneeAdapter)
    bare.knowledge, bare.dataset_name = kb, "mutation-test"
    got = bare.ground("q", [{"text": "fact_id: not_a_real_fact\nrule: invented"}], "CHUNKS")
    assert got["grounded_fact_ids"] == [] and got["results"][0]["unknown_fact_ids"] == ["not_a_real_fact"]
    cited = got["grounded_fact_ids"] + got["results"][0]["unknown_fact_ids"]
    r = evaluate([[(f, 1.0) for f in cited]], [{"query": "q", "expected_fact_ids": ["global_max_single_transfer_usd"]}],
                 {f.fact_id for f in kb.facts})
    assert r["groundedness"] == 0.0 and r["citing_query_count"] == 1


def test_c2_4_generator_cap_still_equals_the_knowledge_cap():
    from src.training.transaction_generator import MAX_REGULATORY_TRANSFER_USD
    assert _live().by_id["global_max_single_transfer_usd"].value == float(MAX_REGULATORY_TRANSFER_USD)


def test_c5_freshness_check_is_read_only_and_flags_staleness():
    kb = _live()
    before = (kb.sha256, kb.knowledge_version, [f.to_dict() for f in kb.facts])
    rows = freshness_check(kb, "2026-12-06")
    assert {r[0] for r in rows} <= {"OK", "STALE", "NO POLICY", "EXEMPT"}
    assert not [r for r in rows if r[0] in ("STALE", "NO POLICY")], rows
    # Every cited fact becomes stale once its interval passes: the check is live, not decorative.
    later = freshness_check(kb, "2099-01-01")
    assert [r for r in later if r[0] == "STALE"], later
    assert any(r[0] == "EXEMPT" for r in rows), "the project assumption cites no document"
    kb2 = _live()
    assert (kb2.sha256, kb2.knowledge_version, [f.to_dict() for f in kb2.facts]) == before, \
        "the freshness check must not modify the knowledge base"


def test_c5_2_every_cited_fact_carries_a_review_policy():
    for f in _live().facts:
        if f.provenance_tag.startswith("real_"):
            assert f.source_checked_on is not None and f.review_interval_days, f.fact_id
            assert f.stale_on("2026-12-06") is False, f.fact_id


def test_freshness_policy_fields_are_validated():
    _raises = None
    from src.memory.knowledge import KnowledgeValidationError, build_knowledge_base
    for bad in (0, -1, 2.5, True):
        try:
            build_knowledge_base({"schema_version": 1, "knowledge_version": "t", "facts": [{
                "fact_id": "x", "rule_type": "informational", "value": None,
                "scope": {"sender": "*", "receiver": "*"}, "effective_from": None, "effective_to": None,
                "provenance_tag": "real_regulation", "verified": True, "source": "s",
                "review_interval_days": bad}]})
        except KnowledgeValidationError as e:
            assert "review_interval_days" in str(e)
        else:
            raise AssertionError(f"accepted review_interval_days={bad!r}")


def test_c3_out_of_domain_queries_are_refused_before_scoring():
    """Bridge liquidity, congestion, venues, fees and latency are synthetic simulator
    state, never regulatory facts. A knowledge retriever must not answer them."""
    index = build_index(_live().facts)
    for q in ("what is the bridge liquidity on the GBR to PHL corridor?",
              "which venue has the lowest fee for AED to MXN?",
              "how much latency does the cheapest bridge add?"):
        assert out_of_domain(q) and lexical_rank(q, index) == []
    assert not out_of_domain("what is the Liberalised Remittance Scheme limit?")
    assert lexical_rank("what is the Liberalised Remittance Scheme limit?", index)


def test_c3_5_query_set_is_split_and_every_query_is_assigned():
    qset = json.loads((ROOT / "data" / "knowledge" / "retrieval_eval_queries.json").read_text("utf-8"))
    splits = [q.get("split") for q in qset["queries"]]
    assert set(splits) == {"dev", "heldout"} and None not in splits
    for name in ("dev", "heldout"):
        part = [q for q in qset["queries"] if q["split"] == name]
        assert len(part) >= 15 and sum(1 for q in part if not q["expected_fact_ids"]) >= 3, name


def test_c3_1_groundedness_is_one_on_both_splits_for_both_retrievers():
    for split in ("dev", "heldout"):
        for retriever in ("lexical", "cognee-mock"):
            r = run_eval(retriever=retriever, split=split)
            assert r["groundedness"] == 1.0, (retriever, split, r["groundedness"])
            assert all(not q["ungrounded_fact_ids"] for q in r["per_query"])
            # Groundedness and abstention accuracy are both vacuously perfect for a
            # retriever that answers nothing, so the non-degeneracy guard is part of
            # the assertion rather than a separate nicety.
            assert r["precision_at_1"] >= 0.5, (retriever, split, "answers almost nothing")
            assert r["abstention_accuracy"] is not None and r["answerable_count"] >= 10


def test_a_retriever_that_abstains_on_everything_fails_the_metrics():
    """A retriever that answers nothing still scores a perfect 1.0 on abstention, so
    the other metrics have to catch it. Since the review fix, groundedness is None
    rather than a free 1.0 - there is no citing query to be grounded about - and
    precision and recall are 0."""
    queries = [{"query": "a", "expected_fact_ids": ["x"]}, {"query": "b", "expected_fact_ids": []}]
    degenerate = evaluate([[], []], queries, {"x"})
    assert degenerate["abstention_accuracy"] == 1.0, "silence always scores here"
    assert degenerate["groundedness"] is None and degenerate["citing_query_count"] == 0
    assert degenerate["precision_at_1"] == 0.0 and degenerate["recall_at_3"] == 0.0


def test_grouped_numerals_are_matchable():
    """The cap is rendered "500,000.00 USD", which tokenised to {500, 000, 00}, so the
    query "500000" could not match the one fact that states it."""
    assert normalise("500,000.00 USD") == "500000 USD"
    assert "500000" in tokenize("A single cross-border transfer must not exceed 500,000.00 USD.")
    assert "3000" in tokenize("a transmittal of funds in the amount of $3,000 or more")
    # A bare year or a plain integer is untouched.
    assert "2026" in tokenize("read on 2026-12-06") and "10000" in tokenize("more than $10,000")


def test_plural_folding_is_conservative():
    assert singular("deposits") == "deposit" and singular("withdrawals") == "withdrawal"
    # Short tokens and the -ss/-us/-is endings must survive: currency and unit codes matter.
    for token in ("usd", "eur", "gbp", "business", "status", "analysis", "its"):
        assert singular(token) == token, token


def test_the_number_fix_makes_the_cap_query_reachable():
    """Regression for the two held-out precision failures (KP-2 section 4.2)."""
    index = build_index(_live().facts)
    top = [f for f, _ in lexical_rank("which deposits and withdrawals must a bank report?", index)]
    assert top and top[0] == "us_currency_transaction_report_usd_10000", top


# --- KP-4: conservative jurisdiction-aware abstention ------------------------------

FROZEN2 = ROOT / "data" / "knowledge" / "retrieval_eval_queries_frozen2.json"


def test_covered_jurisdictions_are_derived_from_the_corpus():
    """Not a hardcoded list: the rule reads what the facts actually mention."""
    index = build_index(_live().facts)
    assert covered_jurisdictions(index) == frozenset({"USA", "IND", "EU"})
    for j in ("PHL", "ARE", "MEX", "GBR"):
        assert j not in covered_jurisdictions(index), j


def test_a_query_naming_an_uncovered_jurisdiction_abstains():
    index = build_index(_live().facts)
    for q in ("what is the Philippine outward remittance documentation threshold?",
              "what is the UAE central bank limit on outbound remittances?",
              "what is Mexico's reporting threshold for incoming transfers?",
              "which British regulation governs payer information on a transfer?"):
        assert uncovered_jurisdiction(q, index), q
        assert lexical_rank(q, index) == [], q


def test_a_query_naming_a_covered_jurisdiction_is_still_answered():
    index = build_index(_live().facts)
    for q, expected in (("how much may an Indian resident remit abroad in one year?",
                         "rbi_lrs_annual_limit_usd_250000"),
                        ("when did Regulation (EU) 2023/1113 start to apply?",
                         "eu_tfr_2023_1113_application_date"),
                        ("which deposits and withdrawals must a bank report?",
                         "us_currency_transaction_report_usd_10000")):
        assert not uncovered_jurisdiction(q, index), q
        ranked = lexical_rank(q, index)
        assert ranked and ranked[0][0] == expected, (q, ranked)


def test_adding_a_jurisdiction_fact_makes_its_queries_answerable_with_no_code_change():
    """The property that makes this a data rule rather than a blocklist. The fact below
    is built IN MEMORY for the test and is never written to the knowledge base: no
    unsourced fact may enter it."""
    raw = json.loads((ROOT / "data" / "knowledge" / "regulatory_facts.json").read_text("utf-8"))
    raw["facts"].append({
        "fact_id": "test_only_philippine_placeholder", "rule_type": "informational", "value": None,
        "scope": {"sender": "PHL", "receiver": "*"}, "effective_from": None, "effective_to": None,
        "provenance_tag": "synthetic", "verified": False,
        "source": "TEST FIXTURE ONLY, not a real source and never written to the knowledge base.",
        "notes": "A Philippine outward remittance documentation threshold would be stated here.",
        "source_checked_on": None, "review_interval_days": None})
    index = build_index(build_knowledge_base(raw).facts)
    assert "PHL" in covered_jurisdictions(index)
    q = "what is the Philippine outward remittance documentation threshold?"
    assert not uncovered_jurisdiction(q, index)
    assert lexical_rank(q, index), "a covered jurisdiction must become answerable"
    # The real base is untouched.
    assert "PHL" not in covered_jurisdictions(build_index(_live().facts))


def test_the_jurisdiction_terms_table_is_about_this_project_s_corridors():
    assert set(JURISDICTION_TERMS) == {"USA", "IND", "EU", "GBR", "PHL", "ARE", "MEX"}
    assert named_jurisdictions("a question with no place in it") == frozenset()


def test_frozen2_validation_set_is_labelled_and_measured_whole():
    qset = json.loads(FROZEN2.read_text("utf-8"))
    assert all(q["split"] == "frozen2" for q in qset["queries"])
    assert len(qset["queries"]) >= 20
    assert sum(1 for q in qset["queries"] if not q["expected_fact_ids"]) >= 8
    known = {f.fact_id for f in _live().facts}
    for q in qset["queries"]:
        assert all(i in known for i in q["expected_fact_ids"]), q["query"]
    r = run_eval_file(query_set_path=FROZEN2)
    assert r["groundedness"] == 1.0 and r["abstention_accuracy"] >= 0.8
    assert r["precision_at_1"] >= 0.9 and r["recall_at_3"] >= 0.9
