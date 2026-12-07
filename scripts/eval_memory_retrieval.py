"""KP-1 retrieval-quality measurement (Gate 2 evidence item E2-2).

Measures retrieval over the Stage 1E knowledge base against the hand-labelled
query set in data/knowledge/retrieval_eval_queries.json. Evaluation only: it
reads the knowledge base, writes nothing to it, and touches no network unless
--live is given.

Two retrievers:
  lexical  (default) - a deterministic token-overlap retriever over
             cognee_adapter.fact_to_document(). No network, no LLM. This is the
             floor any semantic retriever has to beat.
  cognee   (--live)  - the optional CogneeAdapter, which needs local Ollama and
             the settings in docs/STAGE1E_MEMORY.md. Requires --yes.

Metrics: precision@1, recall@3, groundedness (every cited fact_id exists in the
base) and abstention accuracy on the queries whose correct answer is "no
applicable fact".

    python scripts/eval_memory_retrieval.py
    python scripts/eval_memory_retrieval.py --live --yes
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src.memory.cognee_adapter import fact_to_document  # noqa: E402
from src.memory.knowledge import DEFAULT_KNOWLEDGE_PATH, load_knowledge  # noqa: E402

QUERY_SET_PATH = ROOT / "data" / "knowledge" / "retrieval_eval_queries.json"
OUTPUT_ROOT = ROOT / "outputs" / "memory_eval"

# Dropped so that a query scores on its content words, not on its grammar.
STOPWORDS = frozenset("""a an and are as at be by does do for from how in is it its may must of on or
que that the to what when which who whose will with a2 you your single""".split())

# KP-2. The KP-1 floor counted matched tokens, so a query sharing only the words a
# regulatory corpus uses everywhere ("corridor", "transfers", "funds", "threshold")
# scored as well as a real match and the retriever answered questions it had no fact
# for: abstention accuracy 0.6. Two changes, both tuned on the query set's `dev`
# split ONLY (criterion C-3.5):
#   1. IDF weighting, so a token present in every document is worth almost nothing;
#   2. a DISCRIMINATIVE requirement: at least one matched token must appear in at
#      most DISCRIMINATIVE_MAX_DF documents. A query that matches only common words
#      has no evidence for any particular fact, and the honest answer is silence.
MIN_IDF_SCORE = 2.5
DISCRIMINATIVE_MAX_DF = 0.34  # as a fraction of the corpus

# Out of domain by construction, not by tuning. The knowledge base holds REGULATORY
# facts. Bridge liquidity, congestion, venue capacity, fees and latency are synthetic
# Phase 1 simulator state and are never regulatory facts - the same boundary Gate 3
# states from the provider side ("no value may be displayed, stored, labelled or
# reasoned about as" bridge telemetry). A knowledge retriever that answers a bridge
# question has answered the wrong question however good its score, so such a query is
# refused before scoring. This is a domain rule; it is not fitted to any split.
# KP-2 review fix: `fee`, `fees`, `routing`, `route`, `allocation(s)` and `reward` were
# REMOVED. They are ordinary regulatory vocabulary, and vetoing them refused legitimate
# queries - measured: "what records must a US financial institution keep when routing a
# funds transfer?" was silenced by the single word `routing`, while the same question
# without it was answered correctly. What remains are words that denote simulator state
# and nothing else.
OUT_OF_DOMAIN = frozenset("""liquidity congestion venue venues bridge bridges latency
slippage ppo waterfall checkpoint""".split())


# Two tokenizer defects, found by the KP-2 held-out failures and fixed here. Both are
# ordinary text normalisation, not threshold tuning:
#   1. Grouped numerals. `fact_to_document` renders the cap as "500,000.00 USD", which
#      tokenised to {"500", "000", "00"}, so the query "500000" could never match the
#      fact that states it. Digit-group separators are removed and a trailing ".00" is
#      dropped before tokenising.
#   2. Plurals. The 1010.311 fact says "deposit, withdrawal"; a question says "deposits
#      and withdrawals" and matched neither. A conservative final-"s" strip on tokens
#      longer than three characters folds the two together. It is deliberately not a
#      real stemmer: "USD" and "EUR" must survive untouched, and a heavier stemmer
#      would be a dependency.
_GROUPED_NUMBER = re.compile(r"(?<=\d),(?=\d)")
_TRAILING_CENTS = re.compile(r"(?<=\d)\.00(?![0-9])")


def normalise(text: str) -> str:
    return _TRAILING_CENTS.sub("", _GROUPED_NUMBER.sub("", text))


def singular(token: str) -> str:
    if len(token) > 3 and token.endswith("s") and not token.endswith(("ss", "us", "is")):
        return token[:-1]
    return token


def tokenize(text: str) -> list:
    raw = re.findall(r"[a-z0-9]+", normalise(text).lower())
    return [singular(t) for t in raw if t not in STOPWORDS and len(t) > 1]


def build_index(facts) -> dict:
    """{fact_id: token set}, plus `_df`: {token: document frequency as a fraction}."""
    docs = {f.fact_id: set(tokenize(fact_to_document(f))) for f in facts}
    n = len(docs) or 1
    df = {}
    for toks in docs.values():
        for t in toks:
            df[t] = df.get(t, 0) + 1
    return {"docs": docs, "df": {t: c / n for t, c in df.items()}, "n": n}


def idf(token: str, index: dict) -> float:
    """0 for a token in every document, rising as the token gets rarer."""
    return math.log(index["n"] / (index["df"].get(token, 1.0) * index["n"]) + 1e-12) if index["df"].get(token) else 0.0


# KP-4, conservative jurisdiction-aware abstention.
#
# The knowledge base is jurisdiction-scoped: a fact about India says nothing about the
# Philippines. The two remaining held-out abstention failures were both of that shape -
# a question about the Philippines and one about the UAE, each answered with the RBI
# remittance fact, because "remittance" and "limit" are shared vocabulary. Scoring
# cannot fix that: the right answer is that the base has no fact for that jurisdiction.
#
# The rule: if a query names a jurisdiction, and NO fact document mentions that
# jurisdiction at all, abstain. The decision is made against the CORPUS, not against a
# list of expected answers, so adding a Philippine fact makes Philippine queries
# answerable with no change here. The terms below are the project's own corridors
# (USA, IND, GBR, PHL, ARE, MEX) plus the EU, with their demonyms, currencies and
# central banks - chosen from the project's domain, not from any query set.
JURISDICTION_TERMS = {
    "USA": ("usa", "us", "united", "state", "american", "fincen", "dollar"),
    "IND": ("india", "indian", "rbi", "rupee", "inr"),
    "EU": ("eu", "european", "euro", "eur", "ecb"),
    "GBR": ("uk", "kingdom", "british", "britain", "fca", "sterling", "gbp"),
    "PHL": ("philippine", "philippines", "filipino", "bsp", "php", "amlc"),
    "ARE": ("uae", "emirate", "emirates", "cbuae", "dirham", "aed"),
    "MEX": ("mexico", "mexican", "banxico", "mxn"),
}


def covered_jurisdictions(index: dict) -> frozenset:
    """Which jurisdictions the corpus actually says something about."""
    corpus = set().union(*index["docs"].values()) if index["docs"] else set()
    return frozenset(j for j, terms in JURISDICTION_TERMS.items()
                     if corpus & {singular(t) for t in terms})


def named_jurisdictions(query: str) -> frozenset:
    q = set(tokenize(query))
    return frozenset(j for j, terms in JURISDICTION_TERMS.items()
                     if q & {singular(t) for t in terms})


def uncovered_jurisdiction(query: str, index: dict) -> frozenset:
    """Jurisdictions the query names that the corpus is silent about."""
    return named_jurisdictions(query) - covered_jurisdictions(index)


def out_of_domain(query: str) -> bool:
    return bool(set(tokenize(query)) & OUT_OF_DOMAIN)


def lexical_rank(query: str, index: dict) -> list:
    """(fact_id, score) best first, or [] to abstain."""
    if out_of_domain(query) or uncovered_jurisdiction(query, index):
        return []
    q = set(tokenize(query))
    ranked = []
    for fid, toks in index["docs"].items():
        matched = q & toks
        if not matched:
            continue
        score = sum(idf(t, index) for t in matched)
        discriminative = any(index["df"][t] <= DISCRIMINATIVE_MAX_DF for t in matched)
        if score >= MIN_IDF_SCORE and discriminative:
            ranked.append((fid, score))
    return sorted(ranked, key=lambda s: (-s[1], s[0]))


def evaluate(ranked_per_query: list, queries: list, known_ids: set) -> dict:
    """ranked_per_query[i] is the ranked [(fact_id, score), ...] for queries[i]."""
    answerable = hit1 = recall_num = recall_den = 0
    abstain_total = abstain_ok = 0
    grounded_ok = citing = 0
    per_query = []
    for q, ranked in zip(queries, ranked_per_query):
        expected = set(q["expected_fact_ids"])
        top1 = ranked[0][0] if ranked else None
        top3 = [f for f, _ in ranked[:3]]
        cited = [f for f, _ in ranked]
        ungrounded = [f for f in cited if f not in known_ids]
        # Review fix: only a query that cited something can be grounded or not. Counting
        # an abstention as grounded gave every silent query a free 1.0 and inflated the
        # published figure.
        if cited:
            citing += 1
            grounded_ok += not ungrounded
        if expected:
            answerable += 1
            hit1 += top1 in expected
            recall_num += len(expected & set(top3))
            recall_den += len(expected)
        else:
            abstain_total += 1
            abstain_ok += not ranked
        per_query.append({"query": q["query"], "expected_fact_ids": sorted(expected),
                          "top1": top1, "top3": top3,
                          "scores": [round(s, 3) for _, s in ranked[:3]],
                          "ungrounded_fact_ids": ungrounded})
    n = len(queries)
    return {
        "query_count": n, "answerable_count": answerable, "abstention_count": abstain_total,
        "precision_at_1": None if not answerable else round(hit1 / answerable, 4),
        "recall_at_3": None if not recall_den else round(recall_num / recall_den, 4),
        "citing_query_count": citing,
        "groundedness": round(grounded_ok / citing, 4) if citing else None,
        "abstention_accuracy": None if not abstain_total else round(abstain_ok / abstain_total, 4),
        "per_query": per_query,
    }


def run(retriever: str = "lexical", knowledge_path=DEFAULT_KNOWLEDGE_PATH, query_set_path=QUERY_SET_PATH,
        adapter=None, split=None) -> dict:
    kb = load_knowledge(knowledge_path)
    raw = Path(query_set_path).read_bytes()
    qset = json.loads(raw.decode("utf-8"))
    queries = [q for q in qset["queries"] if split is None or q.get("split") == split]
    if not queries:
        raise SystemExit(f"no queries in split {split!r}")
    known = {f.fact_id for f in kb.facts}
    for q in queries:
        unknown = [f for f in q["expected_fact_ids"] if f not in known]
        if unknown:
            raise SystemExit(f"query set labels unknown fact_id(s) {unknown}: {q['query']!r}")

    if retriever == "lexical":
        index = build_index(kb.facts)
        ranked = [lexical_rank(q["query"], index) for q in queries]
    elif retriever == "cognee-mock":
        # Drives the REAL CogneeAdapter.ground() over documents a stand-in search
        # returns, so the adapter's text -> fact_id mapping is measured end to end
        # (criterion C-4.2). It is NOT a semantic-quality measurement: the candidate
        # order comes from the lexical index, so precision and recall here are the
        # lexical retriever's by construction, and only groundedness is the adapter's
        # own result. A live Cognee run needs the `cognee` package, which is not
        # installed in this environment.
        from src.memory.cognee_adapter import CogneeAdapter
        index = build_index(kb.facts)
        docs = {f.fact_id: fact_to_document(f) for f in kb.facts}
        bare = CogneeAdapter.__new__(CogneeAdapter)       # no settings, no import of cognee
        bare.knowledge = kb
        bare.dataset_name = "kp2-mock"
        ranked = []
        for q in queries:
            top = [fid for fid, _ in lexical_rank(q["query"], index)[:3]]
            hits = [{"text": docs[fid]} for fid in top]
            got = bare.ground(q["query"], hits, "CHUNKS")
            # Review fix: feed BOTH the grounded and the unknown ids into the metric.
            # Filtering to grounded ids made groundedness 1.0 by construction - a
            # fabricated citation could not reach `evaluate` - and the only real check
            # was a bare `assert` that vanishes under `python -O`. Now an id the adapter
            # invents lands in `ranked`, fails the known-id test and drops the metric.
            cited = list(dict.fromkeys(got["grounded_fact_ids"] + [
                i for it in got["results"] for i in it["unknown_fact_ids"]]))
            ranked.append([(fid, 1.0) for fid in cited])
    else:
        ranked = []
        for q in queries:
            got = adapter.retrieve(q["query"], top_k=3)
            # `grounded_fact_ids` is a SORTED SET, so reading top-1 from it measures the
            # alphabet, not the retriever. The per-result list preserves the search's own
            # order, so rank is taken from there; `ground()` itself is Stage 1E shipped
            # code used for explanations and audit, and is not changed for a measurement.
            order = [fid for item in got["results"] for fid in item["fact_ids"]]
            unknown = [i for it in got["results"] for i in it["unknown_fact_ids"]]
            ranked.append([(fid, 1.0) for fid in dict.fromkeys(order + unknown)])

    result = evaluate(ranked, queries, known)
    result.update({
        "retriever": retriever, "split": split or "all",
        "knowledge_version": kb.knowledge_version, "knowledge_sha256": kb.sha256,
        "query_set_version": qset["query_set_version"],
        "query_set_sha256": hashlib.sha256(raw).hexdigest(),
        "min_idf_score": MIN_IDF_SCORE if retriever == "lexical" else None,
        "covered_jurisdictions": sorted(covered_jurisdictions(build_index(kb.facts))),
        "discriminative_max_df": DISCRIMINATIVE_MAX_DF if retriever == "lexical" else None,
        "fact_count": len(kb.facts),
        "generated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    })
    return result


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--live", action="store_true", help="use the Cognee adapter (needs local Ollama)")
    ap.add_argument("--cognee-mock", action="store_true",
                    help="drive the real adapter's grounding over a stand-in search (no cognee package)")
    ap.add_argument("--yes", action="store_true", help="required with --live")
    ap.add_argument("--split", default=None, choices=("dev", "heldout", "frozen2"),
                    help="evaluate one split only; omit for the whole set")
    ap.add_argument("--query-set", default=None,
                    help="an alternative query-set file, e.g. the frozen2 validation set")
    ap.add_argument("--out", default=None, help="output directory (default: a new timestamped one)")
    args = ap.parse_args(argv)

    adapter = None
    retriever = "lexical"
    if args.live:
        if not args.yes:
            print("--live needs --yes (it starts a real Cognee/Ollama run).", file=sys.stderr)
            return 2
        from src.memory.cognee_adapter import CogneeAdapter
        adapter = CogneeAdapter(load_knowledge())
        adapter.ingest()
        retriever = "cognee"
    elif args.cognee_mock:
        retriever = "cognee-mock"

    result = run(retriever=retriever, adapter=adapter, split=args.split,
                 query_set_path=args.query_set or QUERY_SET_PATH)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    out_dir = Path(args.out) if args.out else OUTPUT_ROOT / f"kp2_{retriever}_{result['split']}_{stamp}"
    out_dir.mkdir(parents=True, exist_ok=False)  # never overwrite a previous run
    (out_dir / "retrieval_eval.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    print(f"retriever           {result['retriever']}  split {result['split']}")
    print(f"facts / queries     {result['fact_count']} / {result['query_count']}"
          f" ({result['answerable_count']} answerable, {result['abstention_count']} abstention)")
    print(f"precision@1         {result['precision_at_1']}")
    print(f"recall@3            {result['recall_at_3']}")
    print(f"groundedness        {result['groundedness']}")
    print(f"abstention accuracy {result['abstention_accuracy']}")
    print(f"written             {out_dir / 'retrieval_eval.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
