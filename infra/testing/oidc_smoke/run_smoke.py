#!/usr/bin/env python3
"""Real OIDC login/logout smoke test against a live, disposable, loopback-only stack.

Phase 3.2, D-27 §6 tests O-1, O-2, O-5, O-6, G-2 and the end-to-end login that §7.1 records.
Everything here drives the stack from outside, through the web service's published loopback port,
exactly as a browser would: the provider is reached only through /idp/, so every step is
same-origin.

It assumes the stack is ALREADY running and reachable, and that `cbdc_app` owns the backend's
connection. It creates its own realm user through Keycloak's admin API, which is why it needs the
admin password; the realm itself imports no user by design (D-27 R8).

    python infra/testing/oidc_smoke/run_smoke.py \
        --origin http://localhost:8080 \
        --admin-password-file "$CBDC_SECRETS_DIR/keycloak_admin_password" \
        --user-id u-analyst-1

The `User` row for --user-id must already exist, because login never creates one (R8). Exits
non-zero on the first failed expectation and prints no password or token.

No provider, credential or address is hard-coded: the origin is passed in, so this runs on any
host port, which is what the CI job uses.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from http.cookiejar import CookieJar, DefaultCookiePolicy

# Every check records its own outcome, so one failure does not hide the rest.
RESULTS: list[tuple[str, bool, str]] = []

# Kept above Keycloak's quickLoginCheckMilliSeconds (1 s by default); see the note at its first use.
LOGIN_GAP_SECONDS = 1.5


def record(name: str, ok: bool, detail: str = "") -> None:
    RESULTS.append((name, ok, detail))


class _LoopbackSecurePolicy(DefaultCookiePolicy):
    """Sends `Secure` cookies over http to loopback, as browsers and curl do.

    Keycloak marks AUTH_SESSION_ID, KC_AUTH_SESSION_HASH and KC_RESTART `Secure` whatever the
    realm's sslRequired, because it pairs them with SameSite=None and the spec requires Secure
    there. Browsers treat http://localhost as a potentially trustworthy origin and accept them;
    `http.cookiejar` implements no such exception, so without this the provider answers
    "Restart login cookie not found" and no login can complete.

    This is a property of this TEST CLIENT on loopback, not a relaxation in the product. It also
    marks the real limit of running without TLS (AD10-D8): on any non-loopback host over plain
    http a browser would reject these cookies outright and login would not work at all.
    """

    _LOOPBACK = frozenset({"localhost", "localhost.local", "127.0.0.1", "::1"})

    def return_ok_secure(self, cookie, request) -> bool:  # noqa: ANN001
        host = urllib.parse.urlsplit(request.full_url).hostname or ""
        if host in self._LOOPBACK:
            return True
        return super().return_ok_secure(cookie, request)


class Client:
    """A cookie-keeping HTTP client that does NOT follow redirects.

    Not following them is the point: each hop's status, Location and Set-Cookie are what the
    acceptance criteria are about.
    """

    def __init__(self) -> None:
        self.jar = CookieJar(policy=_LoopbackSecurePolicy())
        # No redirect handler: a 3xx comes back as a response, not an exception.
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.jar),
            _NoRedirect(),
            urllib.request.HTTPSHandler(context=ssl.create_default_context()),
        )

    def request(
        self,
        method: str,
        url: str,
        *,
        data: bytes | None = None,
        headers: dict[str, str] | None = None,
        use_cookies: bool = True,
    ) -> tuple[int, dict[str, str], bytes]:
        req = urllib.request.Request(url, data=data, method=method)
        for key, value in (headers or {}).items():
            req.add_header(key, value)
        opener = self.opener
        if not use_cookies:
            opener = urllib.request.build_opener(_NoRedirect())
        try:
            with opener.open(req, timeout=30) as response:
                return response.status, dict(response.headers), response.read()
        except urllib.error.HTTPError as error:  # 4xx and 5xx
            return error.code, dict(error.headers), error.read()

    def cookie_names(self) -> set[str]:
        return {cookie.name for cookie in self.jar}


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):  # noqa: ANN002, ANN003
        return None


def _visible_text(payload: bytes) -> str:
    """The human-readable text of an HTML page, for diagnosing a refusal."""
    text = payload.decode("utf-8", "replace")
    text = re.sub(r"<(script|style|head)[^>]*>.*?</\1>", " ", text, flags=re.S | re.I)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text)).strip()


def wait_for(url: str, timeout: float) -> bool:
    """Polls until the stack answers, so the job does not race the containers."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=5) as response:
                if response.status < 500:
                    return True
        except Exception:  # noqa: BLE001 - any failure here just means "not ready yet"
            time.sleep(2)
    return False


def admin_token(origin: str, realm_admin: str, password: str) -> str:
    body = urllib.parse.urlencode(
        {
            "grant_type": "password",
            "client_id": "admin-cli",
            "username": realm_admin,
            "password": password,
        }
    ).encode()
    status, _headers, payload = Client().request(
        "POST",
        f"{origin}/idp/realms/master/protocol/openid-connect/token",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    if status != 200:
        raise SystemExit(f"could not obtain a Keycloak admin token: HTTP {status}")
    return json.loads(payload)["access_token"]


def ensure_realm_user(origin: str, realm: str, token: str, username: str, password: str) -> None:
    """Creates the realm user, with a complete profile.

    A first and last name are required: the realm's VERIFY_PROFILE action otherwise interrupts the
    login with a required-action page instead of returning a code.
    """
    body = json.dumps(
        {
            "username": username,
            "enabled": True,
            "emailVerified": True,
            "email": f"{username}@test.invalid",
            "firstName": "Smoke",
            "lastName": "Test",
            "requiredActions": [],
            "credentials": [{"type": "password", "value": password, "temporary": False}],
        }
    ).encode()
    status, _headers, _payload = Client().request(
        "POST",
        f"{origin}/idp/admin/realms/{realm}/users",
        data=body,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    # 409 means a previous run already created it, which is fine.
    if status not in (201, 409):
        raise SystemExit(f"could not create the realm user: HTTP {status}")


def start_login(client: Client, origin: str) -> str:
    """O-1: the authorization request must carry PKCE S256, state and nonce."""
    status, headers, _payload = client.request("GET", f"{origin}/api/v1/auth/login")
    location = headers.get("Location", "")
    query = urllib.parse.parse_qs(urllib.parse.urlparse(location).query)
    record("O-1 login redirects (302)", status == 302, f"HTTP {status}")
    record("O-1 PKCE S256", query.get("code_challenge_method") == ["S256"] and bool(query.get("code_challenge")))
    record("O-1 state present", bool(query.get("state")))
    record("O-1 nonce present", bool(query.get("nonce")))
    record("O-1 flow cookie set", "cbdc_login" in client.cookie_names())
    return location


def submit_credentials(client: Client, auth_url: str, username: str, password: str) -> str:
    """Posts the provider's own login form and returns the callback URL it redirects to."""
    _status, _headers, page = client.request("GET", auth_url)
    match = re.search(r'action="([^"]+)"', page.decode("utf-8", "replace"))
    if not match:
        raise SystemExit(
            "the provider's login page carried no form action; "
            f"page said: {_visible_text(page)[:300]!r}"
        )
    action = html.unescape(match.group(1))
    body = urllib.parse.urlencode({"username": username, "password": password}).encode()
    status, headers, _payload = client.request(
        "POST",
        action,
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    location = headers.get("Location", "")
    if status != 302 or "/api/v1/auth/callback" not in location:
        # The provider answers a refusal with a re-rendered page, so the status alone says nothing
        # about the cause. Surface its own visible text: "Invalid username or password" is a
        # credential or a brute-force lockout, "Restart login cookie not found" is a cookie problem,
        # and an nginx body means the edge limit refused it.
        raise SystemExit(
            f"the provider did not return a code: HTTP {status} -> {location[:120]}; "
            f"page said: {_visible_text(_payload)[:300]!r}"
        )
    return location


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", required=True, help="the stack's public origin, e.g. http://localhost:8080")
    parser.add_argument("--realm", default="cbdc")
    parser.add_argument("--admin-user", default="admin")
    parser.add_argument("--admin-password-file", required=True)
    parser.add_argument("--user-id", default="u-analyst-1", help="must equal an existing User.id (R8)")
    parser.add_argument("--unmapped-user-id", default="u-smoke-unmapped", help="an IdP user with no User row")
    # Not used by this script. It is created here so that run_rate_checks.py, which needs a SECOND
    # mapped user to show the per-user limit is keyed on the user, can run with --skip-user-setup and
    # make no admin call of its own (every admin call spends the edge budget it measures).
    parser.add_argument("--second-user-id", default="u-viewer-1", help="a second mapped user, for the rate checks")
    parser.add_argument("--password", default="SmokeOnly-Pw-123")
    parser.add_argument("--wait-seconds", type=float, default=180)
    args = parser.parse_args()

    origin = args.origin.rstrip("/")
    with open(args.admin_password_file, encoding="utf-8") as handle:
        admin_password = handle.read().strip()

    if not wait_for(f"{origin}/healthz", args.wait_seconds):
        print(f"FAIL the stack did not answer at {origin}/healthz", file=sys.stderr)
        return 2

    token = admin_token(origin, args.admin_user, admin_password)
    ensure_realm_user(origin, args.realm, token, args.user_id, args.password)
    ensure_realm_user(origin, args.realm, token, args.unmapped_user_id, args.password)
    ensure_realm_user(origin, args.realm, token, args.second_user_id, args.password)

    # ---- the happy path, end to end -------------------------------------------------
    client = Client()
    auth_url = start_login(client, origin)
    callback = submit_credentials(client, auth_url, args.user_id, args.password)
    status, headers, _payload = client.request("GET", callback)
    cookies = client.cookie_names()
    record("login callback redirects (302)", status == 302, f"HTTP {status}")
    record("session cookie set", "cbdc_session" in cookies)
    set_cookie = headers.get("Set-Cookie", "")
    record("session cookie HttpOnly", "HttpOnly" in set_cookie)
    record("session cookie SameSite=Lax", "SameSite=Lax" in set_cookie)

    status, _headers, payload = client.request("GET", f"{origin}/api/v1/auth/me")
    me = json.loads(payload) if status == 200 else {}
    record("GET /auth/me authenticated", status == 200, f"HTTP {status}")
    record("the mapped user is returned", me.get("userId") == args.user_id, str(me.get("userId")))
    record("authMode is oidc", me.get("authMode") == "oidc", str(me.get("authMode")))

    # G-2: a state-changing request without the CSRF header is refused.
    status, _headers, _payload = client.request(
        "POST", f"{origin}/api/v1/auth/logout", data=b"", headers={"Origin": origin}
    )
    record("G-2 logout without X-Requested-With is refused", status == 403, f"HTTP {status}")
    status, _headers, _payload = client.request("GET", f"{origin}/api/v1/auth/me")
    record("a refused logout leaves the cookie session unconfirmed and still restorable",
           status == 200, f"HTTP {status}")
    replay_client = Client()
    for cookie in client.jar:
        if cookie.name == "cbdc_session":
            replay_client.jar.set_cookie(cookie)

    status, _headers, _payload = client.request(
        "POST",
        f"{origin}/api/v1/auth/logout",
        data=b"",
        headers={"Origin": origin, "X-Requested-With": "XMLHttpRequest"},
    )
    record("logout succeeds (204)", status == 204, f"HTTP {status}")
    status, _headers, _payload = client.request("GET", f"{origin}/api/v1/auth/me")
    record("the session is gone after logout (401)", status == 401, f"HTTP {status}")
    record("logout clears the browser session cookie", "cbdc_session" not in client.cookie_names())
    had_revoked_cookie = "cbdc_session" in replay_client.cookie_names()
    replay_status, _headers, _payload = replay_client.request("GET", f"{origin}/api/v1/auth/me")
    record("a retained copy of the revoked cookie cannot restore the session",
           had_revoked_cookie and replay_status == 401,
           f"HTTP {replay_status}")

    # ---- O-5: replaying a consumed callback ----------------------------------------
    # Keycloak's quick-login detector treats the same account authenticating again within
    # quickLoginCheckMilliSeconds (1 s by default) as suspicious and temporarily disables it, which
    # would make the next flow fail with a generic "Invalid username or password" and would also
    # leave the account locked for whatever runs after this script. Each further flow therefore
    # waits. This is the brute-force protection the approved throttle retains; it is respected, not
    # disabled.
    time.sleep(LOGIN_GAP_SECONDS)
    replay = Client()
    replay_callback = submit_credentials(replay, start_login(replay, origin), args.user_id, args.password)
    first, _headers, _payload = replay.request("GET", replay_callback)
    again, _headers, _payload = replay.request("GET", replay_callback)
    record("O-5 first callback is accepted", first == 302, f"HTTP {first}")
    record("O-5 the replay is refused", again == 403, f"HTTP {again}")

    # ---- O-2: a tampered state ------------------------------------------------------
    time.sleep(LOGIN_GAP_SECONDS)
    tampered_client = Client()
    tampered_target = submit_credentials(
        tampered_client, start_login(tampered_client, origin), args.user_id, args.password
    )
    parsed = urllib.parse.urlparse(tampered_target)
    query = urllib.parse.parse_qs(parsed.query)
    query["state"] = ["tampered-state-value"]
    tampered = parsed._replace(query=urllib.parse.urlencode(query, doseq=True)).geturl()
    status, _headers, _payload = tampered_client.request("GET", tampered)
    record("O-2 a tampered state is refused", status == 403, f"HTTP {status}")

    # ---- O-6: an IdP subject with no User row --------------------------------------
    time.sleep(LOGIN_GAP_SECONDS)
    unmapped = Client()
    unmapped_callback = submit_credentials(
        unmapped, start_login(unmapped, origin), args.unmapped_user_id, args.password
    )
    status, _headers, _payload = unmapped.request("GET", unmapped_callback)
    record("O-6 an unmapped subject is refused", status == 403, f"HTTP {status}")
    status, _headers, _payload = unmapped.request("GET", f"{origin}/api/v1/auth/me")
    record("O-6 no session was granted", status == 401, f"HTTP {status}")

    failed = 0
    for name, ok, detail in RESULTS:
        if not ok:
            failed += 1
        print(f"{'ok  ' if ok else 'FAIL'} {name}{f' ({detail})' if detail else ''}")
    print(f"\n{len(RESULTS) - failed}/{len(RESULTS)} OIDC smoke checks passed")
    print("RESULT: OK" if failed == 0 else f"RESULT: {failed} FAILING")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
