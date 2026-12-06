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
# A query must clear this to be answered at all; below it the retriever abstains.
# shortcut: one global threshold tuned once by hand on a 4-fact base, not learned; revisit if the base grows.
MIN_SCORE = 2.0


def tokenize(text: str) -> list:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOPWORDS and len(t) > 1]


def lexical_rank(query: str, documents: dict) -> list:
    """(fact_id, score) best first. Score = distinct query tokens found in the document."""
    q = set(tokenize(query))
    scored = [(fid, float(len(q & toks))) for fid, toks in documents.items()]
    return sorted([s for s in scored if s[1] >= MIN_SCORE], key=lambda s: (-s[1], s[0]))


def evaluate(ranked_per_query: list, queries: list, known_ids: set) -> dict:
    """ranked_per_query[i] is the ranked [(fact_id, score), ...] for queries[i]."""
    answerable = hit1 = recall_num = recall_den = 0
    abstain_total = abstain_ok = 0
    grounded_ok = 0
    per_query = []
    for q, ranked in zip(queries, ranked_per_query):
        expected = set(q["expected_fact_ids"])
        top1 = ranked[0][0] if ranked else None
        top3 = [f for f, _ in ranked[:3]]
        cited = [f for f, _ in ranked]
        ungrounded = [f for f in cited if f not in known_ids]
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
        "groundedness": round(grounded_ok / n, 4) if n else None,
        "abstention_accuracy": None if not abstain_total else round(abstain_ok / abstain_total, 4),
        "per_query": per_query,
    }


def run(retriever: str = "lexical", knowledge_path=DEFAULT_KNOWLEDGE_PATH, query_set_path=QUERY_SET_PATH,
        adapter=None) -> dict:
    kb = load_knowledge(knowledge_path)
    raw = Path(query_set_path).read_bytes()
    qset = json.loads(raw.decode("utf-8"))
    queries = qset["queries"]
    known = {f.fact_id for f in kb.facts}
    for q in queries:
        unknown = [f for f in q["expected_fact_ids"] if f not in known]
        if unknown:
            raise SystemExit(f"query set labels unknown fact_id(s) {unknown}: {q['query']!r}")

    if retriever == "lexical":
        docs = {f.fact_id: set(tokenize(fact_to_document(f))) for f in kb.facts}
        ranked = [lexical_rank(q["query"], docs) for q in queries]
    else:
        ranked = []
        for q in queries:
            got = adapter.retrieve(q["query"], top_k=3)
            # The adapter grounds text back to fact_ids; it carries no score, so rank order is its own.
            ranked.append([(fid, 1.0) for fid in got["grounded_fact_ids"]])

    result = evaluate(ranked, queries, known)
    result.update({
        "retriever": retriever,
        "knowledge_version": kb.knowledge_version, "knowledge_sha256": kb.sha256,
        "query_set_version": qset["query_set_version"],
        "query_set_sha256": hashlib.sha256(raw).hexdigest(),
        "min_score": MIN_SCORE if retriever == "lexical" else None,
        "fact_count": len(kb.facts),
        "generated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    })
    return result


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--live", action="store_true", help="use the Cognee adapter (needs local Ollama)")
    ap.add_argument("--yes", action="store_true", help="required with --live")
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

    result = run(retriever=retriever, adapter=adapter)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    out_dir = Path(args.out) if args.out else OUTPUT_ROOT / f"kp1_{retriever}_{stamp}"
    out_dir.mkdir(parents=True, exist_ok=False)  # never overwrite a previous run
    (out_dir / "retrieval_eval.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    print(f"retriever           {result['retriever']}")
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
