#!/usr/bin/env python3
"""Phase 3.7-L: does a REAL OIDC session cookie carry `Secure` over the private TLS listener?

    python infra/testing/oidc_smoke/run_tls_cookie_checks.py \
        --origin https://localhost:8443 --plain-origin http://localhost:8080 \
        --admin-password-file "$CBDC_SECRETS_DIR/keycloak_admin_password"

**Why this exists.** 3.7-L's S1 fixed a real defect: the TLS front sets
`X-Forwarded-Proto: https`, but every proxied location on the inner server overwrote it with its
own `$scheme`, which is `http` on the container's loopback. `isSecureRequest` therefore returned
false and `oidc.ts` built the session, flow and cleared cookies **without `Secure`** — and
because cookies ignore port, the still-published plaintext listener would have received the
session cookie in clear text. The fix was asserted only in the **rendered configuration**,
because `e2e/p3_tls.py` drives a dev-auth stack that mints no cookie at all. 3.7-L recorded that
as limitation **L-10**: "the `Secure` flag itself is not observed". This observes it.

**The paired control is the point.** `Secure` appearing over TLS proves little on its own — a
constant would satisfy it. So the same login step is driven twice against the **same running
stack**: once through the TLS listener and once through the plaintext one that the TLS overlay
deliberately keeps alive. The flag must be present on one and absent on the other, which is only
possible if it tracks the client's scheme through `isSecureRequest`. A constant fails, and so
does a regression of the `nginx.conf.template` map.

The plaintext half uses `GET /api/v1/auth/login`, which sets the flow cookie and needs no
callback: a full plaintext login cannot complete on this stack, because the provider's one exact
redirect URI is the https origin. Both halves go through the same `isSecureRequest(req)`
(`src/auth/oidc.ts` lines 200, 222 and 341), so the control exercises the code under test.

Exit status: 0 when every check passed, 1 on any failure, 2 on unusable arguments.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_smoke import (  # noqa: E402
    Client,
    admin_token,
    ensure_realm_user,
    start_login,
    submit_credentials,
    wait_for,
)

results: list = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}", flush=True)


def cookie(client, name: str):
    """The named cookie from the client's jar, or None.

    Read from the jar, not from the response header: `Client.request` returns
    `dict(response.headers)`, which collapses the several `Set-Cookie` headers of one response
    into a single value. The callback sets two — the cleared flow cookie and the session — so
    the first version of this check could not find the session at all and reported it missing
    while the session plainly worked.
    """
    for item in client.jar:
        if item.name == name:
            return item
    return None


def described(item) -> str:
    """A cookie's attributes, never its value."""
    if item is None:
        return "no such cookie"
    attrs = [f"path={item.path}"]
    if item.secure:
        attrs.append("Secure")
    if item.has_nonstandard_attr("HttpOnly"):
        attrs.append("HttpOnly")
    same_site = item.get_nonstandard_attr("SameSite")
    if same_site:
        attrs.append(f"SameSite={same_site}")
    return "; ".join(attrs)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--origin", required=True, help="the TLS origin, e.g. https://localhost:8443")
    parser.add_argument("--plain-origin", required=True, help="the plaintext origin of the SAME stack")
    parser.add_argument("--admin-password-file", required=True)
    parser.add_argument("--realm", default="cbdc")
    parser.add_argument("--admin-user", default="admin")
    parser.add_argument("--user-id", default="u-analyst-1", help="must equal an existing User.id (R8)")
    parser.add_argument("--password", default="SmokeOnly-Pw-123")
    parser.add_argument("--wait-seconds", type=float, default=240)
    args = parser.parse_args()

    origin = args.origin.rstrip("/")
    plain = args.plain_origin.rstrip("/")
    if not origin.startswith("https://") or not plain.startswith("http://"):
        print("--origin must be https and --plain-origin must be http", file=sys.stderr)
        return 2
    admin_password = Path(args.admin_password_file).read_text(encoding="utf-8").strip()

    if not wait_for(f"{origin}/healthz", args.wait_seconds):
        print(f"FAIL the stack did not answer at {origin}/healthz", file=sys.stderr)
        return 2
    record("the stack answers over TLS, so the run's CA is trusted by this process", True)

    token = admin_token(origin, args.admin_user, admin_password)
    ensure_realm_user(origin, args.realm, token, args.user_id, args.password)

    # ---- the TLS half: a real login, end to end, through the TLS listener.
    client = Client()
    auth_url = start_login(client, origin)
    record("a login starts over TLS and the provider URL is https",
           auth_url.startswith("https://"), auth_url.split("?")[0])
    callback = submit_credentials(client, auth_url, args.user_id, args.password)
    status, _headers, _payload = client.request("GET", callback)
    session = cookie(client, "cbdc_session")
    record("the callback completes over TLS (302)", status == 302, f"HTTP {status}")
    record("a REAL session cookie was minted", session is not None, described(session))
    record("THE CLAIM: the session cookie carries `Secure` over private TLS",
           session is not None and bool(session.secure), described(session))
    record("and it still carries HttpOnly and SameSite=Lax, unchanged by this milestone",
           session is not None and session.has_nonstandard_attr("HttpOnly")
           and session.get_nonstandard_attr("SameSite") == "Lax", described(session))

    status, _headers, payload = client.request("GET", f"{origin}/api/v1/auth/me")
    me = json.loads(payload) if status == 200 else {}
    record("the session works over TLS: /auth/me returns the mapped user on the oidc path",
           status == 200 and me.get("userId") == args.user_id and me.get("authMode") == "oidc",
           f"HTTP {status} {me.get('userId')} {me.get('authMode')}")

    # ---- the paired control, on the SAME stack: the plaintext listener must NOT claim Secure.
    plain_client = Client()
    status, _plain_headers, _payload = plain_client.request("GET", f"{plain}/api/v1/auth/login")
    plain_flow = cookie(plain_client, "cbdc_login")
    record("the plaintext listener of the same stack sets a flow cookie",
           plain_flow is not None, f"HTTP {status}")
    record("THE CONTROL: that cookie does NOT carry `Secure`, so the flag tracks the client's "
           "scheme and is not a constant",
           plain_flow is not None and not plain_flow.secure, described(plain_flow))

    tls_client = Client()
    tls_client.request("GET", f"{origin}/api/v1/auth/login")
    tls_flow = cookie(tls_client, "cbdc_login")
    record("and the SAME request over TLS does carry it: one stack, one code path, two answers",
           tls_flow is not None and bool(tls_flow.secure), described(tls_flow))

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} TLS cookie checks as specified", flush=True)
    if failed:
        print(f"RESULT: FAIL ({len(failed)} failing)", flush=True)
        return 1
    print("RESULT: OK", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
