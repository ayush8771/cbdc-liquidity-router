# API Contract v0.5 — authentication, sessions and request guards

**Status:** **APPROVED by the project owner, 2 December 2026.** An approved amendment to
`docs/PHASE2_API_CONTRACT.md` v0.4, in the form permitted by AD-10 §4.5 step (a).
**Approved under D-26: no independent human review.** Authorized by `docs/PHASE3_D27_AD10_32_AUTHORIZATION.md`
(AD10-D16).

**Scope.** This amendment replaces v0.4 **§3.0** and adds the rules in §3 to §6 below. **Every other part
of v0.4 is unchanged and remains normative**, including the endpoint table (§3.1), every response body,
the error envelope (§4), the append-only persistence rules (§6), 401-before-405 (Q14) and Q19.
`contracts/openapi/app.v1.yaml` is updated in the same change and stays **DRAFT** and non-normative.

## 1. Mode

`AUTH_MODE` selects **exactly one** mode per process. There is no dual-accept period: a process honours
bearer tokens or cookies, never both.

| `AUTH_MODE` | Credential | Status |
|---|---|---|
| `dev` | `Authorization: Bearer <64 hex>` | **Unchanged from v0.4** in behaviour. **No longer the default (D-28):** `AUTH_MODE` is required, and `dev` additionally needs `ALLOW_DEV_AUTH=true` or the process refuses to start. The backend still refuses to start with `NODE_ENV=production` in this mode. |
| `oidc` | `cbdc_session` cookie | New. The `NODE_ENV=production` refusal does **not** apply (v0.5 R9). |

Everything in v0.4 §3.0 continues to hold verbatim for `AUTH_MODE=dev`. The rules below apply only to
`AUTH_MODE=oidc`.

**Struck from v0.4 §3.0 and from AD-10 §4.5:** the "Mock mode. MSW accepts only `mock-viewer` and
`mock-analyst`" rule and AD-10's corresponding migration row. No MSW exists in the web application;
`VITE_API_MODE=preview` serves static preview data and authenticates nothing. The rule described
something that was never built.

## 2. Session model (`AUTH_MODE=oidc`)

- **Credential.** An opaque session id, 32 random bytes, base64url, in a cookie named `cbdc_session`:
  `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`. `Secure` is set only when the request arrived over
  TLS; on the loopback pilot it does not, which is a recorded residual of AD10-D8.
- **`SameSite=Lax`, not `Strict`.** The OIDC callback is a cross-site top-level `GET` navigation from the
  IdP and `Strict` would withhold the cookie on it. `Lax` withholds the cookie on every cross-site
  non-safe method; combined with §4's origin rule and required custom header, that is the control.
- **Storage.** The server stores the **SHA-256** of the session id, never the id (`docs/PHASE3_AD11_PART_A.md` §2).
- **Lifetime.** 30 minutes idle, 8 hours absolute. Both are checked on every request. A new session id is
  issued on every successful login.
- **Expiry while watching.** A user who only watches the observation panel, making no other request, is
  idle-expired while watching: the stream closes, the reconnect gets 401, and the sign-in handling runs
  (AD10-D15 option (a)). This is intended.
- **No token in the browser.** The frontend holds no credential in memory, `sessionStorage`,
  `localStorage`, a URL, a log or a `VITE_*` variable. It sends the cookie with `credentials:
  "same-origin"` and nothing else.

## 3. Endpoints added

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/auth/login` | public | Starts login. Responds `302` to the IdP's authorization endpoint. Sets a short-lived, `HttpOnly`, `SameSite=Lax` flow cookie holding only an opaque flow id; the PKCE verifier, `state` and `nonce` are held **server-side**. Must be reached by a **plain top-level navigation**, never a form submit, so CSP `form-action 'self'` stays correct. |
| `GET` | `/api/v1/auth/callback` | public | The IdP redirect target. Validates `state`, `nonce` and the PKCE verifier, and refuses on any failure, on replay, or on an unmapped subject. On success issues the session cookie and responds `302` to `/`. |
| `POST` | `/api/v1/auth/logout` | session | Deletes the session row, clears the cookie, closes that session's open streams, and responds `204`. Requires the origin check and `X-Requested-With` of §4. |

`GET /api/v1/auth/me` is unchanged except that `authMode` reports `"oidc"`. In `AUTH_MODE=dev` it still
reports `"dev"`. v0.4's statement that "there is no login or logout endpoint" is superseded for
`AUTH_MODE=oidc` only.

**Login refusal.** The IdP subject `(iss, sub)` is mapped to an **existing** seeded `User.id`. Login
**never creates a `User` row**. An unmapped subject is refused and the refusal is written as a
`SecurityEvent`; the user sees a generic failure that names no reason.

## 4. Origin, CSRF and Fetch Metadata

Applied by **method and prefix** — any non-safe method under `/api/` — never by a list of routes, so a
route added later cannot fall through.

| Request | `Origin` = own | `Origin` absent | `Origin: null` | other `Origin` |
|---|---|---|---|---|
| non-safe (`POST`, `PUT`, `PATCH`, `DELETE`) | allow | **403** | **403** | **403** |
| safe (`GET`, `HEAD`), including the stream | allow | allow **only if** `Sec-Fetch-Site` is `same-origin` or absent; **403** on `same-site` or `cross-site` | **403** | **403** |

- `Origin: null` is never treated as same-origin.
- Every non-safe request under `/api/` must carry **`X-Requested-With`**. A missing header is **403**.
- The **one exception** is `GET /api/v1/auth/callback`: a top-level cross-site `GET` navigation,
  protected by `state`, PKCE and `nonce` instead.
- The stream's origin check runs **before** a stream slot is reserved.
- No synchronizer token while the app stays same-origin and CORS stays off.

## 5. New error codes

All in the v0.4 §4 envelope.

| Status | Code | When | Headers |
|---|---|---|---|
| `403` | `ORIGIN_REFUSED` | the §4 origin or Fetch Metadata rule refuses | — |
| `403` | `CSRF_REFUSED` | `X-Requested-With` missing on a non-safe `/api/` request | — |
| `429` | `RATE_LIMITED` | the per-user limit is exceeded | `Retry-After` |
| `503` | `SESSION_STORE_UNAVAILABLE` | the session store cannot be read | `Retry-After` |

**`503`, never `401`, on a store failure.** Authentication and authorization **never fail open**: an
unreadable store grants nothing. It is also not a 401, so it never triggers the sign-in handling. The
D-24 client treats any 5xx as recoverable and reconnects with its existing backoff, so it needs no
change (AD-9 §3.5 is preserved). `SHUTTING_DOWN` keeps its own meaning and is not reused.

**Fail-open is confined to security-event logging.** A failed `SecurityEvent` insert never blocks or
alters a request, a sign-in or a sign-out; it is logged to stdout as `durable: false`.

## 6. Rate limits

| Layer | Limit | Note |
|---|---|---|
| Nginx, per IP | `/api/` 20 r/s burst 40; `/api/v1/auth/` 10 r/min | **Weak**: behind Docker's published ports Nginx commonly sees the gateway address for every client, making this one global bucket. Not relied on. |
| Express, per user | routing and comparison `POST`s: 10/min and 2 in flight | The engine pool has 2 workers and a 32-deep queue; one user must not fill it. |
| Streams | 3 per user, 20 total | Unchanged from AD-1 §3.5. |

The `/api/rt/v1` mutation limit of AD-10 §5.3 is **not** part of this amendment: no such route exists.
§4's prefix-and-method rule covers one when milestone 3.5 adds it.

## 7. Preserved stream semantics (AD-1 §3.3.4, AD-9 §3.5)

| Rule | v0.5 |
|---|---|
| A 401 on the stream is a permanent stop | **kept** |
| A late 401 from a superseded session is dropped | **kept**, re-based on the **session epoch** instead of token presence |
| The credential never appears in a URL, a log or another origin | **kept**; the cookie is `HttpOnly` |
| The stream request sends no cookies | **changed**: it sends the session cookie, same-origin only. It still follows no redirects |
| An authentication failure on the stream never changes routing | **kept** |
| *(new)* origin or Fetch Metadata refusal | **403**, which the client already treats as a stop |
| *(new)* session-store failure | **503**, which the client already treats as recoverable |
| *(new)* session revoked | the stream closes; **only that session's** streams close, not the user's others |

## 8. Sign-off

- [x] Project owner (Ayush), 2 December 2026, under D-26: no independent human review.
- [ ] Dev B drafting, Dev C review per D-23 — not obtainable under D-26, not claimed.

---

## 9. Scoped amendment, 3 December 2026 — `authMode` in `GET /api/v1/health`

**Status: APPROVED by the project owner, 3 December 2026**, under
`docs/PHASE3_D28_OIDC_ONLY_AUTHORIZATION.md`, in the same AD-10 §4.5 step (a) form as this document, and
in the order AD10-D16 requires: **contract revision first, then implementation**.
**Approved under D-26: no independent human review.**

**The defect.** v0.4 §3.1 fixes `GET /api/v1/health`'s `authMode` at the literal `"dev"`, and
`contracts/openapi/app.v1.yaml` encodes it as `const: dev`. §3 above changed `GET /api/v1/auth/me` to
report the active mode but did not change health, so under `AUTH_MODE=oidc` the readiness endpoint
**misreports the mode it is running in**. The OpenAPI `Me` schema was left at `const: dev` for the same
reason and is also wrong.

**The amendment, which is the whole of it.**

| Field | Was | Is |
|---|---|---|
| `GET /api/v1/health` → `authMode` | the literal `"dev"` (v0.4 §3.1) | the **active** mode: `"dev"` or `"oidc"` |
| `GET /api/v1/auth/me` → `authMode` | `const: dev` in the OpenAPI file | the **active** mode, which §3 above already required of the endpoint |

**Phase 2 is not broken, by construction.** Under `AUTH_MODE=dev` — every Phase 2 and D-24 stack, every
recorded fixture, the `api-smoke` check and the preserved regression suite — both endpoints return
`"dev"`, byte for byte as before. The amendment is observable **only** under `AUTH_MODE=oidc`, a mode
v0.4 does not describe. No status code, header, field name, field order, other field, error code or
endpoint changes, and no fixture changes.

**Not in this amendment:** nothing else in v0.4 or in §1 to §7 above. In particular it grants no new
error code (the `IDP_UNAVAILABLE` imprecision of D-27 §7.5 item 3 stays open) and does not make
`contracts/openapi/app.v1.yaml` normative: it stays **DRAFT**, and v0.4 plus this document remain the
normative pair.

### 9.1 Sign-off

- [x] Project owner (Ayush), 3 December 2026, under D-26: no independent human review.
- [ ] Independent review — not obtainable under D-26, not claimed.
