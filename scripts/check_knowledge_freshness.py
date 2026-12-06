"""KP-2 read-only freshness check for the Stage 1E knowledge base.

A cited fact is only as good as the last time a person read the document. This
check reports, for every fact, whether that reading is still inside its declared
review interval.

**It is read-only by construction**: it imports the loader, holds no writer, and
has no path that opens the knowledge file for writing. It never edits a fact, a
date or a version.

Exit codes
    0  every cited fact has a review policy and none is past it
    1  at least one fact is STALE, has NO POLICY, or is UNKNOWN
    2  the knowledge base could not be loaded, or --today is not a date

A fact with no policy is reported as `NO POLICY` and **fails**, deliberately: a
check that passed when it could not verify would be worse than no check. For the
same reason a `source_checked_on` in the FUTURE is `UNKNOWN` and fails: nobody can
have read a document tomorrow, so the date is a typo or a fabrication, and the old
behaviour (reporting OK until the fictional date plus the interval) would have hidden
it for years.

Facts whose provenance tag is `project_assumption` or `synthetic` are `EXEMPT`:
they cite no external document, so there is nothing to re-read. The exemption is
by tag, so a future fact with one of those tags is exempt too - which is correct
only as long as such a fact really cites nothing.

    python scripts/check_knowledge_freshness.py
    python scripts/check_knowledge_freshness.py --today 2028-01-01
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import pandas as pd  # noqa: E402

from src.memory.knowledge import DEFAULT_KNOWLEDGE_PATH, KnowledgeValidationError, load_knowledge  # noqa: E402

EXEMPT_TAGS = ("project_assumption", "synthetic")


def check(knowledge, today) -> list:
    """[(status, fact_id, detail)]. Statuses: OK, STALE, NO POLICY, UNKNOWN, EXEMPT."""
    today = pd.Timestamp(today)
    rows = []
    for f in knowledge.facts:
        if f.provenance_tag in EXEMPT_TAGS:
            rows.append(("EXEMPT", f.fact_id, f"{f.provenance_tag}: cites no external document"))
            continue
        if f.source_checked_on is not None and f.source_checked_on > today:
            rows.append(("UNKNOWN", f.fact_id,
                         f"source_checked_on {f.source_checked_on.date()} is in the future; unverifiable"))
            continue
        stale = f.stale_on(today)
        if stale is None:
            rows.append(("NO POLICY", f.fact_id,
                         "needs source_checked_on and review_interval_days"))
        elif stale:
            due = f.source_checked_on + pd.Timedelta(days=f.review_interval_days)
            rows.append(("STALE", f.fact_id,
                         f"last read {f.source_checked_on.date()}, review was due {due.date()}"))
        else:
            due = f.source_checked_on + pd.Timedelta(days=f.review_interval_days)
            rows.append(("OK", f.fact_id, f"last read {f.source_checked_on.date()}, due {due.date()}"))
    return rows


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--today", default=None, help="date to judge against (default: now)")
    ap.add_argument("--path", default=DEFAULT_KNOWLEDGE_PATH)
    args = ap.parse_args(argv)
    try:
        kb = load_knowledge(args.path)
    except (KnowledgeValidationError, OSError) as e:
        print(f"FAIL could not load the knowledge base: {e}", file=sys.stderr)
        return 2

    try:
        today = pd.Timestamp(args.today) if args.today else pd.Timestamp.utcnow()
    except (ValueError, TypeError):
        print(f"FAIL --today {args.today!r} is not a date", file=sys.stderr)
        return 2
    today = today.strftime("%Y-%m-%d")
    rows = check(kb, today)
    for status, fact_id, detail in rows:
        print(f"{status:9} {fact_id}  {detail}")
    bad = [r for r in rows if r[0] in ("STALE", "NO POLICY", "UNKNOWN")]
    print(f"\nknowledge {kb.knowledge_version} sha256 {kb.sha256[:12]}  judged on {today}")
    print(f"RESULT: {'OK' if not bad else f'FAIL ({len(bad)} needing a re-read)'}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
