#!/usr/bin/env python3
"""S4's offline check: the SHIPPED parser against the REAL stored response.

**No network.** It reads Z-6's evidence file from local secure storage outside
Git (the owner's amendment to X-9), re-computes the body's SHA-256 against the
recorded one, and runs the shipped `parse_payload` and `normalize` on it. No
provider request is made, nothing is stored, displayed or written anywhere, and
the body is **never** copied into the repository.

    python infra/govuk_fetch/verify_adapter_offline.py \
        "C:/path/outside/the/repo/govuk_single_fetch_20261206T145143Z.json"

Run it with `-I`: the evidence directory holds downloaded data, and an
interpreter that imported from the current directory could run a planted module.
"""
from __future__ import annotations

import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services" / "ingestion"))

from cbdc_ingestion.adapters.govuk_bank_holidays import (  # noqa: E402
    DIVISIONS, EVENT_FIELDS, GovUkBankHolidaysAdapter, parse_payload)

EXPECTED_BODY_SHA256 = "d699abfad684b428392302cd9f3fd32f3550ff11ede9e6870954e5ea9046dd2c"
# G-TS1 measured this: the ETag is the first 32 hex characters of that digest.
# A content identity, never a timestamp and never a freshness guarantee.
EXPECTED_ETAG = 'W/"d699abfad684b428392302cd9f3fd32f"'


def main(argv) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    evidence = json.loads(Path(argv[1]).read_text(encoding="utf-8"))
    body = evidence["response_body"].encode("utf-8")
    now = datetime.now(timezone.utc)
    retrieved = datetime.fromisoformat(evidence["run_at"])

    results = []

    def record(name: str, ok: bool) -> None:
        results.append((name, bool(ok)))
        print(f"{'PASS' if ok else 'FAIL'} {name}")

    record("the evidence is Z-6's recorded response",
           hashlib.sha256(body).hexdigest() == EXPECTED_BODY_SHA256
           == evidence["response_body_sha256"])
    record("it was not truncated", evidence["response_truncated"] is False)

    try:
        parsed = parse_payload(body, today=retrieved.date())
    except Exception as exc:  # noqa: BLE001
        record(f"the shipped parser accepts it ({type(exc).__name__}: {exc})", False)
        parsed = None
    else:
        record("the shipped parser accepts the real response", True)
        record("the three approved divisions, exactly", tuple(parsed) == DIVISIONS)
        counts = {d: len(rows) for d, rows in parsed.items()}
        print(f"INFO events per division: {counts}")
        record("every event carries exactly the four measured fields",
               all(tuple(sorted(event)) == tuple(sorted(EVENT_FIELDS))
                   for rows in parsed.values() for _day, event in rows))
        years = sorted({day.year for rows in parsed.values() for day, _e in rows})
        print(f"INFO years covered: {years[0]}-{years[-1]}")
        record("the retrieval year and the next are covered",
               {retrieved.year, retrieved.year + 1}.issubset(set(years)))
        record("no field in the response is a publication timestamp",
               not any(k for rows in parsed.values() for _d, e in rows for k in e
                       if any(word in k.lower() for word in ("updat", "publi", "modif"))))

    if parsed is not None:
        items = GovUkBankHolidaysAdapter().normalize(parsed, retrieved, EXPECTED_ETAG)
        record("one observation per event", len(items) == sum(
            len(rows) for rows in parsed.values()))
        record("every basis is `retrieved`, never `published`",
               all(i.source_timestamp_basis == "retrieved" for i in items))
        record("every timestamp is OUR fetch instant",
               all(i.source_timestamp_ms == int(retrieved.timestamp() * 1000) for i in items))
        record("no timestamp is in the future or derived from this run",
               all(i.source_timestamp_ms < int(now.timestamp() * 1000) for i in items))
        record("the holiday's own date is preserved verbatim",
               all(i.payload["date"] == event["date"]
                   for i, (_d, event) in zip(items, [
                       row for division in DIVISIONS for row in parsed[division]])))
        record("the ETag is carried as content identity only",
               all(i.payload["content_identity"] == EXPECTED_ETAG for i in items)
               and all("etag" not in str(i.source_timestamp_basis) for i in items))

    failed = [name for name, ok in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks")
    print("RESULT: OK" if not failed else f"RESULT: FAIL ({len(failed)} failing)")
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
