# D-28: Narrow successor to D-27 — the Phase 3 pilot is OIDC-only

**Status:** **APPROVED by the project owner, 3 December 2026.**
**Approved under D-26: no independent human review.**

This record is a **narrow successor to `docs/PHASE3_D27_AD10_32_AUTHORIZATION.md`**. It overrides exactly
one clause of it — AD10-D16's "`dev` remains the default" — and nothing else. Every other D-27 decision,
correction (C1 to C5) and requirement stays in force as written.

It does not pass a gate, lower an exit criterion, or authorize exposure beyond the private development
environment (D-16). An external security review remains a genuine precondition for **Gate 4**; solo
self-approval cannot substitute for it. **All four capability gates stay CLOSED.** D-18 is unchanged.
`docs/PHASE3_AD10_THREAT_MODEL.md` stays **DRAFT v0.2** as a document.

## 1. What is decided

| # | Decision |
|---|---|
| **D28-1** | **The Phase 3 pilot is OIDC-only.** The pilot deployment is the `infra/compose.oidc.yaml` overlay, and it runs `AUTH_MODE=oidc`. No pilot process may run development bearer authentication. |
| **D28-2** | **There is no dev-auth default on any process path.** `AUTH_MODE` already had no default (D-27); in addition, `AUTH_MODE=dev` now **fails closed at startup** unless the operator sets `ALLOW_DEV_AUTH=true` explicitly. A process cannot fall into dev mode through an unset, blank or inherited variable. |
| **D28-3** | **Isolated Phase 2 and D-24 regression compatibility is preserved.** The base `infra/compose.yaml` stack, its `infra/env/backend.env.example` configuration, the `dev-tokens` mechanism and the v0.4 bearer path are unchanged in behaviour, and are declared **non-pilot regression infrastructure**. They carry the explicit `ALLOW_DEV_AUTH=true` opt-in. This preserves D-27 §3 and the R-1 requirement that the Phase 2 and D-24 suites pass unchanged under `AUTH_MODE=dev`. |
| **D28-4** | **The opt-in is development-only.** `ALLOW_DEV_AUTH=true` may be set only on a stack reachable by the developer alone (D-16), and never together with the oidc overlay. The pre-existing refusal of `NODE_ENV=production` with `AUTH_MODE=dev` (D-27 R9) is unchanged and still applies. |

## 2. What is **not** authorized, and is not claimed

| Item | State |
|---|---|
| **Deleting the dev-auth code** (`src/auth/devAuth.ts`, `src/config/devTokens.ts`, the token file, the web app's token paste path) | **Not authorized and not done.** D28-3 needs it: the Phase 2 regression suite and the base stack both exercise it. |
| **The §7.1 "dev mode removed" content item** | **NOT met.** See §4. |
| `GET /api/v1/health` reporting `authMode` | **Unchanged, and known wrong under oidc.** The field is pinned to the literal `dev` by contract v0.4 §3.1 and `contracts/openapi/app.v1.yaml` (`const: dev`), which v0.5 did not revise. Correcting it needs a contract revision (D-27 §4.5), which this record does not grant. |
| The web bundle's `VITE_AUTH_MODE` default (`dev`, in `services/web/Dockerfile`) | **Unchanged, deliberately.** The base stack builds the web image with no build arg, so flipping the default would break the preserved Phase 2 regression for no security gain: the bundle's mode selects only whether the browser sends a bearer or a cookie, and the backend gate of D28-2 is what refuses dev auth. The pilot overlay sets `VITE_AUTH_MODE=oidc` explicitly, under its own `cbdc-web:oidc` tag (D-27 §7.2). |
| TLS on the published port (AD10-D8) | **Still unapproved**, still a precondition of any non-loopback use (D-27 §7.4). |
| Any milestone, gate or exit-criterion change | **None.** |

## 3. Implementation

| Where | Change |
|---|---|
| `services/backend/src/config/config.ts` | `AUTH_MODE=dev` without `ALLOW_DEV_AUTH=true` (case-insensitive, trimmed) is a configuration problem, so `loadConfig` throws `ConfigError` and the process exits before it listens. Fail closed: any other value, blank or unset, refuses. |
| `services/backend/src/routes/auth.ts` | `authMe` no longer defaults its mode parameter to `"dev"`; the mode is always passed from the app. |
| `infra/env/backend.env.example` | Documents that there is no default, carries the explicit `ALLOW_DEV_AUTH=true` opt-in, and states that this file configures the **non-pilot** regression stack. |
| Tests | `services/backend/test/unit/config.test.ts`: the refusal (6 values), the acceptance (3 values) and that the opt-in is ignored under `oidc`. `infra/scripts/tests/test_env_examples.py`: the example carries the opt-in. Existing dev-mode configuration tests updated to pass it. |

**Not changed:** `src/app.ts` keeps `options.auth?.mode ?? "dev"` for an in-process app constructed without an
auth provider. That is the isolated Phase 2 test harness path (D28-3): such an app has no session provider,
and with no dev users supplied every protected route returns 401, so it authenticates nobody. It is not a
deployment path — `src/server.ts` always passes the mode `loadConfig` validated — but it **is** a remaining
in-process dev default, which is why §4 does not claim the criterion is met.

## 4. Honest status of the milestone 3.2 content item

`docs/PHASE3_SCOPE.md` §7.1 lists **"dev mode removed"**. This record does **not** satisfy that item as
worded, and no one should record it as satisfied:

- the dev-auth code path still exists and still works when the operator opts in;
- `src/app.ts` still defaults an auth-provider-less app to `dev` (§3);
- `GET /api/v1/health` still reports `authMode: "dev"` under oidc (§2).

What is satisfied is the narrower, verified statement: **no Phase 3 pilot process can run development
authentication, and no process can reach dev mode without an explicit operator opt-in.** Whether that is
accepted as the 3.2 content item, or whether the item requires deleting the dev path outright — which would
require withdrawing D28-3 and rewriting the Phase 2 regression suite and the base stack — is an **open owner
decision** (§5).

## 5. Verification run, 3 December 2026

| Command | Result |
|---|---|
| `cd services/backend ; npx tsc --noEmit` | clean |
| `cd services/backend ; npm test` | **2130 pass, 0 fail**, 220 suites, 15.3 s |
| `cd services/backend ; npx tsx --test test/unit/{config,server-startup,auth,appOidc,health,observationIsolation}.test.ts` | **184 pass, 0 fail**, 24 suites (focused re-run after the documentation edits) |
| `python -m pytest infra/scripts/tests/test_env_examples.py -q` | **5 passed** |

Not run: the Compose stacks, the Playwright suites, `phase3-oidc-smoke`, and the Phase 1 and ingestion
suites. No code they cover was changed, but the fail-closed gate is unexercised against a real stack until
CI runs; `phase3-oidc-smoke` is the only workflow that triggers on this branch (D-27 §7.6), and it runs
`AUTH_MODE=oidc`, which this change does not affect. **A base-stack (`AUTH_MODE=dev`) Compose run has not
been performed since this change**; it depends on `backend.env` being regenerated from the updated example,
or on `ALLOW_DEV_AUTH=true` being added to an existing one. An operator with a stale `backend.env` will see
the backend refuse to start, with the reason named in its output.

## 6. Minimum outstanding approvals blocking subsequent Target B work

Ordered by what each unblocks. Only owner approval is required for all of them (D-26); none needs an
external reviewer except where stated.

| # | Approval | What it blocks |
|---|---|---|
| 1 | **Accept §4's narrower statement as the §7.1 "dev mode removed" item, or require outright deletion of the dev path** | Whether **milestone 3.2 is complete**. Everything below in this table is reached only through 3.2, because **3.7 depends on 3.2** and no other code milestone is actionable (§2.2.6). |
| 2 | **AD-8 as a whole** (only the synthetic rows are approved, 26 November 2026) | **Milestone 3.7** (a §7.3 Feeds dependency) and **official exit criterion 9**: F-5's targets stay provisional and no load test has a budget to measure against. **AD8-Q4 and Q8** must also be settled before 3.4. |
| 3 | **AD-11 as a document** (DRAFT v0.3; only Part A, P-7 and P-8, is approved) | **Milestone 3.7**, its other §7.3 Feeds dependency. Also retires the "approved decisions inside a DRAFT" position that D-26, D-27 and this record create. |

With 1, 2 and 3, **milestone 3.7 becomes startable** — subject to its own exit needing official criterion 5
for the exposed pilot, which **Gate 4** governs, and Gate 4 needs the **external security review** that
cannot be self-approved (D-26 §1.1).

Not in the minimum set, because they block other milestones rather than the next Target B step: **AD-2 and
AD-3** (3.4), **AD-6 Part 2 to AD-9** (3.5), **AD-12 Part B** (3.6), **AD-4 Part 2**, **AD-10** as a
document, **AD-13** (per-gate evidence templates for criterion 10), and a **Gate 3**-approved provider
(3.3-L). **AD-10 as a document** is the one of these worth pairing with item 3, for the same
DRAFT-with-approved-decisions reason.
