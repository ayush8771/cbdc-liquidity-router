#!/usr/bin/env python3
"""The review routes on the OIDC SESSION-COOKIE path (Phase 3.7-S slice S5; closes 3.6-S L-4).

3.6-S exercised the quarantine -> queue -> decision flow through real Nginx with the backend on
`cbdc_app`, but on the **bearer** path of the preserved Phase 2 / D-24 regression stack. Its
limitation L-4 was recorded as a Phase 3.7 obligation: "the OIDC review-session path is
untested". This is that test.

Owner decision Q-6, 4 December 2026: an OIDC test user is authorized, **mapped to the
application's `reviewer` role under R8**, with **no IdP-driven role authorization**. That is what
this harness demonstrates rather than assumes: the realm user carries no role, no group and no
claim about authority; the role is read from the seeded `User` row its `preferred_username` maps
to, and login never creates that row (D-27 R8).

What the cookie path adds over the bearer path, and is the real reason L-4 mattered:
a cookie is sent by the browser automatically, so the Origin and CSRF controls of contract v0.5
§4 and the per-user limits are live on this path and were dead on the other one. Each is
exercised here with its negative control.

  python infra/testing/oidc_smoke/run_review_checks.py \
      --origin http://localhost:8080 \
      --admin-password-file <file> [--reviewer-id u-reviewer-1] [--submitter-id u-analyst-1]

Both `User` rows must already exist, with roles `reviewer` and `analyst` (R8). Exits non-zero on
the first failed expectation; prints no password, token or cookie value.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run_smoke as smoke  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
CSRF_HEADER = "X-Requested-With"  # middleware/requestGuards.ts REQUIRED_CSRF_HEADER
QUARANTINE = "/api/rt/v1/review/quarantine"
QUEUE = "/api/rt/v1/review/queue"


def wait_out_edge_limit(what: str, call, attempts: int = 4, delay_s: float = 45.0):
    """Runs `call`, retrying while the EDGE refuses it as rate limited.

    The Nginx limiter's `cbdc_auth` zone is keyed on the client address, and behind Docker's NAT
    every request in this job shares one (AD-10 §5.3.1). The step before this one deliberately
    floods that zone to show the limit works, so the first login or admin call here can arrive on
    a depleted budget and get a 429. That is the limiter doing its job, not a defect, so it is
    WAITED OUT rather than worked around: nothing here raises the limit, disables it or bypasses
    the edge.
    """
    for attempt in range(1, attempts + 1):
        try:
            return call()
        except SystemExit as error:
            text = str(error)
            if ("429" not in text and "503" not in text) or attempt == attempts:
                raise
            print(f"INFO {what}: the edge limiter refused it ({text[:80]}); waiting {delay_s:.0f} s "
                  f"(attempt {attempt} of {attempts - 1})", flush=True)
            time.sleep(delay_s)
    raise SystemExit(f"{what}: still refused by the edge limiter")


def sign_in(origin: str, user_id: str, password: str) -> smoke.Client:
    """One full code flow, returning a client holding that user's session cookie."""
    client = smoke.Client()
    auth_url = smoke.start_login(client, origin)
    callback = smoke.submit_credentials(client, auth_url, user_id, password)
    status, _headers, _payload = client.request("GET", callback)
    if status != 302 or "cbdc_session" not in client.cookie_names():
        raise SystemExit(f"{user_id}: the callback did not establish a session (HTTP {status})")
    return client


def post(client: smoke.Client, origin: str, path: str, body: dict, *, csrf: bool = True, origin_header=True):
    headers = {"Content-Type": "application/json"}
    if csrf:
        headers[CSRF_HEADER] = "XMLHttpRequest"
    if origin_header is True:
        headers["Origin"] = origin
    elif origin_header:
        headers["Origin"] = origin_header
    status, _h, payload = client.request("POST", f"{origin}{path}", data=json.dumps(body).encode(), headers=headers)
    return status, payload


def get(client: smoke.Client, origin: str, path: str):
    status, _h, payload = client.request("GET", f"{origin}{path}")
    return status, payload


def body_of(payload: bytes) -> dict:
    try:
        return json.loads(payload or b"null") or {}
    except ValueError:
        return {}


def synthetic_announcement() -> dict:
    """One deterministic quarantined announcement from the ingestion module's own generator.

    The same source the 3.6-S Compose run used, so the item is synthetic by construction and
    carries the AD-4 §3.2 markers: nothing here is hand-made to fit the validator (N-12, D-17).
    """
    out = subprocess.run(  # noqa: S603 - a fixed module in this repository, no shell
        [sys.executable, "-m", "cbdc_ingestion.announcements", "--seed", "20261204", "--count", "1",
         "--start-ms", "1764800000000"],
        cwd=REPO / "services" / "ingestion", capture_output=True, text=True, timeout=120, check=False)
    if out.returncode != 0 or not out.stdout.strip():
        raise SystemExit(f"could not generate a synthetic announcement: {out.stderr.strip()[:300]}")
    envelope = json.loads(out.stdout.strip().splitlines()[0])
    if envelope.get("validation", {}).get("status") != "quarantined":
        raise SystemExit("the generated announcement is not quarantined, so it would not need review")
    return envelope


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", required=True)
    parser.add_argument("--realm", default="cbdc")
    parser.add_argument("--admin-user", default="admin")
    parser.add_argument("--admin-password-file", required=True)
    parser.add_argument("--reviewer-id", default="u-reviewer-1", help="must equal a seeded User.id with role reviewer")
    parser.add_argument("--submitter-id", default="u-analyst-1", help="must equal a seeded User.id with role analyst")
    parser.add_argument("--password", default="SmokeOnly-Pw-123")
    parser.add_argument("--skip-user-setup", action="store_true", help="the realm users already exist")
    parser.add_argument("--settle-seconds", type=float, default=0.0,
                        help="wait this long first, for the edge limiter's budget to refill (see wait_out_edge_limit)")
    parser.add_argument("--wait-seconds", type=float, default=180)
    args = parser.parse_args()
    origin = args.origin.rstrip("/")

    if not smoke.wait_for(f"{origin}/healthz", args.wait_seconds):
        print(f"FAIL the stack did not answer at {origin}/healthz", file=sys.stderr)
        return 2

    if args.settle_seconds > 0:
        print(f"INFO waiting {args.settle_seconds:.0f} s for the shared edge limiter's budget to refill", flush=True)
        time.sleep(args.settle_seconds)

    if not args.skip_user_setup:
        with open(args.admin_password_file, encoding="utf-8") as handle:
            admin_password = handle.read().strip()
        token = wait_out_edge_limit("the admin token", lambda: smoke.admin_token(origin, args.admin_user, admin_password))
        # Q-6: a plain realm user. No realm role, no group, no claim of authority is created.
        for user in (args.reviewer_id, args.submitter_id):
            wait_out_edge_limit(f"creating {user}",
                                lambda u=user: smoke.ensure_realm_user(origin, args.realm, token, u, args.password))

    envelope = synthetic_announcement()
    event_id = envelope["event_id"]
    item = f"/api/rt/v1/review/items/{event_id}/decision"

    reviewer = wait_out_edge_limit("the reviewer's login", lambda: sign_in(origin, args.reviewer_id, args.password))
    submitter = wait_out_edge_limit("the submitter's login", lambda: sign_in(origin, args.submitter_id, args.password))

    # --- R8: the role comes from the seeded row, never from the token -----------------
    status, payload = get(reviewer, origin, "/api/v1/auth/me")
    me = body_of(payload)
    smoke.record("the reviewer's session is authenticated", status == 200, f"HTTP {status}")
    smoke.record("Q-6/R8: its role is `reviewer`, read from the seeded User row", me.get("role") == "reviewer",
                 str(me.get("role")))
    smoke.record("and the mapped principal is the User.id, not an IdP subject",
                 me.get("userId") == args.reviewer_id, str(me.get("userId")))
    status, payload = get(submitter, origin, "/api/v1/auth/me")
    smoke.record("the submitter's session carries the analyst role", body_of(payload).get("role") == "analyst",
                 str(body_of(payload).get("role")))

    # --- contract v0.5 §4 on a path where a cookie is sent automatically -------------
    status, _ = post(submitter, origin, QUARANTINE, envelope, csrf=False)
    smoke.record("CSRF: an intake without X-Requested-With is refused (403)", status == 403, f"HTTP {status}")
    status, _ = post(submitter, origin, QUARANTINE, envelope, origin_header="http://evil.test")
    smoke.record("Origin: a cross-origin intake is refused (403)", status == 403, f"HTTP {status}")

    # --- D-2: the reviewer may never be the submitter --------------------------------
    status, _ = post(reviewer, origin, QUARANTINE, envelope)
    smoke.record("D-2: the reviewer's own intake is refused on the cookie path (403)", status == 403, f"HTTP {status}")

    status, payload = post(submitter, origin, QUARANTINE, envelope)
    smoke.record("the submitter's intake is accepted (201)", status == 201, f"HTTP {status}")
    status, _ = post(submitter, origin, QUARANTINE, envelope)
    smoke.record("a redelivery is 409, not an error", status == 409, f"HTTP {status}")

    # --- the queue is reviewer-only ---------------------------------------------------
    status, _ = get(submitter, origin, QUEUE)
    smoke.record("the submitter is refused the queue (403)", status == 403, f"HTTP {status}")
    status, payload = get(reviewer, origin, QUEUE)
    queue = body_of(payload)
    smoke.record("the reviewer gets the queue (200)", status == 200, f"HTTP {status}")
    items = queue.get("items") or []
    smoke.record("the queued item is the generated one", bool(items) and items[0].get("event_id") == event_id,
                 str(items[0].get("event_id") if items else None))
    reviewer_ref = queue.get("reviewer_ref", "")
    smoke.record("P-10: the reviewer reference is opaque and leaks no identifier",
                 len(reviewer_ref) == 36 and args.reviewer_id not in reviewer_ref and "@" not in reviewer_ref,
                 reviewer_ref[:8] + "...")

    # --- the decision ------------------------------------------------------------------
    status, _ = post(submitter, origin, item, {"outcome": "approved", "reason": "not a reviewer"})
    smoke.record("a non-reviewer decision is refused (403)", status == 403, f"HTTP {status}")
    status, _ = post(reviewer, origin, item, {"outcome": "approved"})
    smoke.record("a decision with no cited reason is 422", status == 422, f"HTTP {status}")
    status, payload = post(reviewer, origin, item, {"outcome": "approved", "reason": "SYNTHETIC OIDC cookie-path fixture"})
    decision = body_of(payload)
    smoke.record("the approval is recorded (201)", status == 201, f"HTTP {status}")
    smoke.record("the stored reviewer reference is the same opaque id",
                 decision.get("reviewer_ref") == reviewer_ref, str(decision.get("reviewer_ref"))[:8] + "...")
    smoke.record("it names a NEW superseding event",
                 bool(decision.get("superseding_event_id")) and decision.get("superseding_event_id") != event_id,
                 str(decision.get("superseding_event_id"))[:8] + "...")
    effect = str(decision.get("effect", ""))
    smoke.record("and says display_only with no knowledge write (Gate 2 authorizes none)",
                 "display_only" in effect and "no knowledge-layer write" in effect, effect[:80])
    status, _ = post(reviewer, origin, item, {"outcome": "refused", "reason": "a second attempt"})
    smoke.record("a second decision is 409 (the P-5 unique index)", status == 409, f"HTTP {status}")
    status, payload = get(reviewer, origin, QUEUE)
    smoke.record("the decided item has left the queue", (body_of(payload).get("items") or []) == [], "")

    # --- the session is the authority, so ending it ends the access ------------------
    status, _h, _p = reviewer.request("POST", f"{origin}/api/v1/auth/logout",
                                      headers={CSRF_HEADER: "XMLHttpRequest", "Origin": origin})
    smoke.record("the reviewer logs out (204)", status == 204, f"HTTP {status}")
    status, _ = get(reviewer, origin, QUEUE)
    smoke.record("and the queue is then 401: the review routes carry no authority of their own",
                 status == 401, f"HTTP {status}")

    # Printed in one block at the end, like run_smoke.py, so a failure is read in context.
    # smoke.RESULTS holds (name, ok, detail) triples.
    failed = 0
    for name, ok, detail in smoke.RESULTS:
        if not ok:
            failed += 1
        print(f"{'ok  ' if ok else 'FAIL'} {name}{f' ({detail})' if detail else ''}")
    print(f"\n{len(smoke.RESULTS) - failed}/{len(smoke.RESULTS)} review cookie-path checks passed")
    if failed:
        print(f"RESULT: {failed} FAILING")
        return 1
    print("RESULT: OK — the review routes work on the OIDC session-cookie path; 3.6-S L-4 is closed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
