#!/usr/bin/env python3
"""Focused rate-limit checks against a live, disposable, loopback-only stack.

Phase 3.2, D-27 §6 test G-4 and the §7.1 gap "a load test of the limits". Two opposite properties
are checked, because either one alone is misleading:

  * ordinary use is NOT throttled — repeated logins and the per-page-load `/auth/me` must pass;
  * the limits still EXIST — a flood on the auth zone must still be refused, and the backend's
    per-user engine limit must still answer 429 with `Retry-After` while a second user succeeds.

This is a focused functional check at a few requests per second, NOT a load or soak test. It says
nothing about behaviour at concurrency, about ENGINE_BUSY under real inference load, or about
latency. Those remain unmeasured; see the limitations recorded in D-27 §7.1.

    python infra/testing/oidc_smoke/run_rate_checks.py \
        --origin http://localhost:8080 \
        --admin-password-file "$CBDC_SECRETS_DIR/keycloak_admin_password"
"""

from __future__ import annotations

import argparse
import sys
import time
from concurrent.futures import ThreadPoolExecutor

# Reuse the smoke test's client and login helpers rather than restating the flow.
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
from run_smoke import (  # noqa: E402
    Client,
    admin_token,
    ensure_realm_user,
    start_login,
    submit_credentials,
    wait_for,
)

RESULTS: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    RESULTS.append((name, ok, detail))


# The ordinary `/api/` edge zone is 20 req/s with burst 40, per IP and shared behind NAT. An
# unpaced Python loop is slow on a Windows host (about 11 req/s) but fast on a CI runner (over 200
# req/s), where it empties that burst in a fraction of a second and every later request is refused
# by NGINX. The checks below would then be measuring the edge zone rather than the property they
# claim, and that is exactly how this first passed locally and failed in CI. 10 req/s is half the
# zone's rate, so it never accumulates, and it is still far brisker than a person clicking.
PACE_SECONDS = 0.1


def paced(count: int, call) -> list:  # noqa: ANN001
    """Runs `call` `count` times at PACE_SECONDS intervals, returning each result."""
    results = []
    for index in range(count):
        if index:
            time.sleep(PACE_SECONDS)
        results.append(call())
    return results


def full_login(origin: str, username: str, password: str) -> Client:
    client = Client()
    callback = submit_credentials(client, start_login(client, origin), username, password)
    client.request("GET", callback)
    return client


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", required=True)
    parser.add_argument("--realm", default="cbdc")
    parser.add_argument("--admin-user", default="admin")
    # Not needed with --skip-user-setup, which is how CI runs this: run_smoke.py has already created
    # the realm users, and every admin call goes through /idp/ and so spends the same edge budget
    # this script is trying to measure.
    parser.add_argument("--admin-password-file")
    parser.add_argument(
        "--skip-user-setup",
        action="store_true",
        help="the realm users already exist; make no admin API call",
    )
    parser.add_argument("--user-id", default="u-analyst-1")
    parser.add_argument("--second-user-id", default="u-viewer-1")
    parser.add_argument("--password", default="SmokeOnly-Pw-123")
    # The per-user engine limit is 10 per 60 s (src/app.ts engineLimit).
    parser.add_argument("--engine-limit", type=int, default=10)
    # Anything that ran before this script shares the edge bucket with it, because the per-IP zone
    # collapses to one bucket behind Docker NAT (AD-10 §5.3.1). run_smoke.py performs four logins and
    # several admin calls, which is most of the burst, so running this straight afterwards measures a
    # DEPLETED budget and the first admin token request comes back 429. The property under test here
    # is whether ORDINARY use fits a fresh budget, so the depletion is waited out rather than worked
    # around. 0 when nothing ran first.
    parser.add_argument("--settle-seconds", type=float, default=0)
    args = parser.parse_args()

    origin = args.origin.rstrip("/")
    if not args.skip_user_setup and not args.admin_password_file:
        parser.error("--admin-password-file is required unless --skip-user-setup is given")

    if not wait_for(f"{origin}/healthz", 180):
        print(f"FAIL the stack did not answer at {origin}/healthz", file=sys.stderr)
        return 2

    # Create the users BEFORE settling, so the admin traffic is part of what the settle waits out
    # rather than something spent out of the budget being measured.
    if not args.skip_user_setup:
        with open(args.admin_password_file, encoding="utf-8") as handle:
            admin_password = handle.read().strip()
        token = admin_token(origin, args.admin_user, admin_password)
        ensure_realm_user(origin, args.realm, token, args.user_id, args.password)
        ensure_realm_user(origin, args.realm, token, args.second_user_id, args.password)

    if args.settle_seconds > 0:
        print(f"letting the shared edge bucket refill for {args.settle_seconds:.0f}s before measuring")
        time.sleep(args.settle_seconds)

    # ---- ordinary use is not throttled ---------------------------------------------
    # Three logins back to back. Each spends about four requests in the strict edge zone (the login
    # redirect, the provider's auth page, its authenticate POST and the callback), so three is about
    # twelve and sits inside the approved burst of 20 (AD-10 §5.3.1). At the old 10 r/m the SECOND
    # login was already refused, which is the defect this asserts is gone.
    #
    # It is deliberately not a larger number. Five back-to-back logins is roughly the whole burst,
    # and because the per-IP bucket is shared behind NAT the approved configuration does not promise
    # to serve them from one address; asserting that it does would be asserting something the design
    # does not claim.
    # Spaced, not back to back. Keycloak's brute-force protection -- which the approved throttle
    # RETAINS and depends on -- includes a quick-login detector: the same account authenticating
    # again within quickLoginCheckMilliSeconds (1 s by default) is treated as suspicious and
    # temporarily disabled, after which the provider answers the login form with a generic
    # "Invalid username or password". Logins a few hundred milliseconds apart are not ordinary use
    # by any human measure, and firing them would be testing the edge limit by tripping the
    # brute-force control instead. 1.5 s stays clear of it and is still far faster than a person.
    login_gap_seconds = 1.5
    attempted_logins = 3
    logins = 0
    client = None
    for attempt in range(attempted_logins):
        if attempt:
            time.sleep(login_gap_seconds)
        try:
            client = full_login(origin, args.user_id, args.password)
        except SystemExit as error:  # submit_credentials raises on a non-302
            record(f"{attempted_logins} consecutive logins are not throttled", False, str(error))
            break
        status, _headers, _payload = client.request("GET", f"{origin}/api/v1/auth/me")
        if status != 200:
            record(f"{attempted_logins} consecutive logins are not throttled", False, f"/auth/me HTTP {status}")
            break
        logins += 1
    else:
        record(f"{attempted_logins} consecutive logins are not throttled", True, f"{logins}/{attempted_logins} logged in")
    if client is None or logins == 0:
        print("no session could be established; the remaining checks need one")
        return report()

    # A page load asks /auth/me once; a session's worth of navigation asks it many times.
    codes = paced(40, lambda: client.request("GET", f"{origin}/api/v1/auth/me")[0])
    record(
        "40 /auth/me requests are not throttled",
        all(code == 200 for code in codes),
        f"{codes.count(200)}/40 were 200, {codes.count(429)} were 429",
    )

    # Reading the application's own API at a page's rate.
    codes = paced(30, lambda: client.request("GET", f"{origin}/api/v1/transactions")[0])
    record(
        "30 GET /transactions are not throttled",
        all(code == 200 for code in codes),
        f"{codes.count(200)}/30 were 200, {codes.count(429)} were 429",
    )

    # ---- the limits still exist -----------------------------------------------------
    # G-4: the per-user engine limit. The body is deliberately invalid, so nothing is routed and no
    # row is written; the limiter runs before the body is parsed, so every attempt still counts.
    headers = {
        "Origin": origin,
        "X-Requested-With": "XMLHttpRequest",
        "Content-Type": "application/json",
    }
    def one_post():
        status, response_headers, _payload = client.request(
            "POST", f"{origin}/api/v1/transactions", data=b"{}", headers=headers
        )
        return status, response_headers.get("Retry-After")

    # Paced for the same reason: these must reach the BACKEND's per-user limiter. Unpaced on a fast
    # host the edge zone refuses them first, and a NGINX 429 carries no Retry-After, which makes the
    # per-user limit look broken when it was never consulted.
    attempts = paced(args.engine_limit + 3, one_post)
    statuses = [status for status, _retry in attempts]
    limited = [(status, retry) for status, retry in attempts if status == 429]
    record(
        "G-4 the per-user engine limit still refuses",
        len(limited) > 0,
        f"{statuses.count(429)} of {len(statuses)} refused; first {args.engine_limit} were {sorted(set(statuses[: args.engine_limit]))}",
    )
    record(
        "G-4 the refusal carries Retry-After",
        bool(limited) and all(retry for _status, retry in limited),
        f"Retry-After: {limited[0][1] if limited else 'none'}",
    )
    record(
        "G-4 the limit allows the quota first",
        statuses[0] != 429,
        f"first response {statuses[0]}",
    )

    # C1: the limit is keyed on the user, so a second user is unaffected by the first's 429.
    # A failure to log the second user in is RECORDED, not raised: an uncaught exit here would
    # discard every result above it, which is how a missing realm user once hid seven passing checks.
    time.sleep(login_gap_seconds)
    try:
        second = full_login(origin, args.second_user_id, args.password)
    except SystemExit as error:
        record("G-4 a second user still gets through", False, f"{args.second_user_id}: {error}")
    else:
        status, _headers, _payload = second.request(
            "POST", f"{origin}/api/v1/transactions", data=b"{}", headers=headers
        )
        record(
            "G-4 a second user still gets through",
            status != 429,
            f"HTTP {status} while the first user is refused",
        )

    # The edge zone must still cap a flood. It has to be CONCURRENT: the zone is a rate per second,
    # so 120 sequential requests at roughly one per second stay inside it and prove nothing. 240
    # requests over 24 connections arrive far faster than the configured rate.
    def one_login_request() -> int:
        return Client().request("GET", f"{origin}/api/v1/auth/login", use_cookies=False)[0]

    started = time.monotonic()
    with ThreadPoolExecutor(max_workers=24) as pool:
        flood = list(pool.map(lambda _: one_login_request(), range(240)))
    elapsed = time.monotonic() - started
    record(
        "the edge auth zone still caps a concurrent flood",
        429 in flood,
        f"{flood.count(429)} of 240 refused in {elapsed:.1f}s "
        f"({240 / elapsed:.0f} req/s offered)",
    )
    return report()


def report() -> int:
    failed = 0
    for name, ok, detail in RESULTS:
        if not ok:
            failed += 1
        print(f"{'ok  ' if ok else 'FAIL'} {name}{f' ({detail})' if detail else ''}")
    print(f"\n{len(RESULTS) - failed}/{len(RESULTS)} rate-limit checks passed")
    print("RESULT: OK" if failed == 0 else f"RESULT: {failed} FAILING")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
