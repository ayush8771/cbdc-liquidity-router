# D-28: Narrow successor to D-27 — the Phase 3 pilot is OIDC-only

**Status:** **APPROVED by the project owner, 3 December 2026.**
**Approved under D-26: no independent human review.**

**The owner's grant, 3 December 2026, relayed not quoted:** dev authentication is retained **only** for
isolated Phase 2 regression compatibility, and the **Phase 3 pilot must be OIDC-only**. §1 and §5 are that
grant implemented and verified; §4 and §6 are what it does **not** establish.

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
| **D28-5** | **The pilot configuration is verified, not assumed.** `infra/compose.oidc.yaml` sets `AUTH_MODE: oidc` **and blanks `ALLOW_DEV_AUTH`**, so the pilot refuses to start if its mode is ever changed to `dev` rather than silently inheriting the regression stack's opt-in from `backend.env`. A static test holds both halves of this. |
| **D28-6** | **`GET /api/v1/health` reports the active mode.** Authorized through the scoped contract amendment `docs/PHASE2_API_CONTRACT_V05.md` **§9**, approved in the same act and, per AD10-D16, **before** the implementation. Under `AUTH_MODE=dev` the response is unchanged byte for byte, so Phase 2 is not broken. |

## 2. What is **not** authorized, and is not claimed

| Item | State |
|---|---|
| **Deleting the dev-auth code** (`src/auth/devAuth.ts`, `src/config/devTokens.ts`, the token file, the web app's token paste path) | **Not authorized and not done.** D28-3 needs it: the Phase 2 regression suite and the base stack both exercise it. |
| **The §7.1 "dev mode removed" content item** | **NOT met.** See §4. |
| `GET /api/v1/health` reporting `authMode` | **Fixed** under D28-6, through the scoped v0.5 §9 amendment. Not an exclusion any more. |
| Any other contract change | **Not authorized.** v0.5 §9 is confined to the two `authMode` fields. No new error code (the `IDP_UNAVAILABLE` imprecision of D-27 §7.5 item 3 stays open), and `contracts/openapi/app.v1.yaml` stays DRAFT and non-normative. |
| The web bundle's `VITE_AUTH_MODE` default (`dev`, in `services/web/Dockerfile`) | **Unchanged, deliberately.** The base stack builds the web image with no build arg, so flipping the default would break the preserved Phase 2 regression for no security gain: the bundle's mode selects only whether the browser sends a bearer or a cookie, and the backend gate of D28-2 is what refuses dev auth. The pilot overlay sets `VITE_AUTH_MODE=oidc` explicitly, under its own `cbdc-web:oidc` tag (D-27 §7.2). |
| TLS on the published port (AD10-D8) | **Still unapproved**, still a precondition of any non-loopback use (D-27 §7.4). |
| Any milestone, gate or exit-criterion change | **None.** |

## 3. Implementation

| Where | Change |
|---|---|
| `services/backend/src/config/config.ts` | `AUTH_MODE=dev` without `ALLOW_DEV_AUTH=true` (case-insensitive, trimmed) is a configuration problem, so `loadConfig` throws `ConfigError` and the process exits before it listens. Fail closed: any other value, blank or unset, refuses. |
| `services/backend/src/routes/auth.ts` | `authMe` no longer defaults its mode parameter to `"dev"`; the mode is always passed from the app. |
| `infra/env/backend.env.example` | Documents that there is no default, carries the explicit `ALLOW_DEV_AUTH=true` opt-in, and states that this file configures the **non-pilot** regression stack. |
| `docs/PHASE2_API_CONTRACT_V05.md` §9 | The scoped amendment: both `authMode` fields report the **active** mode. Contract first, then implementation (AD10-D16). |
| `services/backend/src/routes/health.ts`, `src/app.ts` | `healthCheck` takes the active mode instead of emitting the literal `"dev"`. |
| `contracts/openapi/app.v1.yaml` (DRAFT) | `Health.authMode` and `Me.authMode`: `const: dev` → `enum: [dev, oidc]`. The `Me` schema was already wrong against v0.5 §3. |
| `services/web/src/api/types.ts` | `MeResponse.authMode` widened to `"dev"` or `"oidc"`, matching v0.5 §3. |
| `infra/compose.oidc.yaml` | `ALLOW_DEV_AUTH: ""` on the pilot backend (D28-5). |
| Tests | `services/backend/test/unit/config.test.ts`: the refusal (6 values), the acceptance (3 values) and that the opt-in is ignored under `oidc`. `infra/scripts/tests/test_env_examples.py`: the example carries the opt-in. Existing dev-mode configuration tests updated to pass it. `test/unit/appOidc.test.ts`: health reports `"oidc"` under the oidc app, with the field order unchanged. `infra/scripts/tests/test_compose.py`: the overlay is oidc-only and blanks the opt-in; the base stack does not set the opt-in itself, so it stays visible and removable in `backend.env`. |

**Not changed:** `src/app.ts` keeps `options.auth?.mode ?? "dev"` for an in-process app constructed without an
auth provider. That is the isolated Phase 2 test harness path (D28-3): such an app has no session provider,
and with no dev users supplied every protected route returns 401, so it authenticates nobody. It is not a
deployment path — `src/server.ts` always passes the mode `loadConfig` validated — but it **is** a remaining
in-process dev default, which is why §4 does not claim the criterion is met.

## 4. Honest status of the milestone 3.2 content item

`docs/PHASE3_SCOPE.md` §7.1 lists **"dev mode removed"**. This record does **not** satisfy that item as
worded, and no one should record it as satisfied:

- the dev-auth code path still exists and still works when the operator opts in;
- `src/app.ts` still defaults an auth-provider-less app to `dev` (§3).

~~`GET /api/v1/health` still reports `authMode: "dev"` under oidc~~ — **resolved**, 3 December 2026 (D28-6).

What is satisfied is the narrower, verified statement: **no Phase 3 pilot process can run development
authentication, and no process can reach dev mode without an explicit operator opt-in.** Whether that is
accepted as the 3.2 content item, or whether the item requires deleting the dev path outright — which would
require withdrawing D28-3 and rewriting the Phase 2 regression suite and the base stack — is an **open owner
decision** (§5).

## 5. Verification run, 3 December 2026

### 5.1 The pilot configuration fails closed against dev auth — verified, not assumed

| Check | Command | Result |
|---|---|---|
| The pilot renders oidc-only | `CBDC_ENV_DIR=… CBDC_SECRETS_DIR=… docker compose -f infra/compose.yaml -f infra/compose.oidc.yaml --profile full config` | `AUTH_MODE: oidc` and **`ALLOW_DEV_AUTH: ""`** on `backend`, from a `backend.env` generated from the shipped example that contains `ALLOW_DEV_AUTH=true`. The overlay overrides it. |
| The regression stack is unaffected | `CBDC_ENV_DIR=… docker compose -f infra/compose.yaml --profile full config` | `AUTH_MODE: dev`, `ALLOW_DEV_AUTH: "true"` — the preserved Phase 2 / D-24 stack still starts. |
| The pilot's own environment refuses dev auth | the backend run with the pilot's `ALLOW_DEV_AUTH=""` and `AUTH_MODE` forced to `dev` | `Failed to start backend. Invalid backend configuration: - AUTH_MODE=dev needs ALLOW_DEV_AUTH=true …`. It exits before it listens. |
| The invariant is held by a test | `python -m pytest infra/scripts/tests/test_compose.py` | the overlay is `oidc` with the opt-in blanked; the base stack does not set the opt-in itself. |

**What this is, and what it is not.** It is static rendering plus a real startup refusal with the pilot's
own environment. It is **not** a live pilot login: that needs Keycloak and is what `phase3-oidc-smoke`
covers, and it was **not run here**.

### 5.2 Focused tests

| Command | Result |
|---|---|
| `cd services/backend ; npx tsc --noEmit` | clean |
| `cd services/backend ; npx tsx --test test/unit/{health,appOidc,config,auth,server-startup,inferenceHealth,meta}.test.ts` | **234 pass, 0 fail**, 28 suites |
| `cd services/backend ; npm test` (full backend suite, before the §9 contract work) | **2130 pass, 0 fail**, 220 suites |
| `python -m pytest infra/scripts/tests/test_compose.py test_env_examples.py test_compose_observations.py` | **44 passed** |
| `python infra/scripts/check_contracts.py` | **89 fixtures, 2 OpenAPI documents: OK** |
| `python -m pytest infra/scripts/tests/test_check_contracts.py` | **139 passed** |
| `cd services/web ; npm run typecheck` | clean |

**Not run, and why:** the Compose stacks were rendered, not started; `phase3-oidc-smoke`, Playwright, the
Phase 1 suite and the ingestion suite were not run. **The `services/web` vitest suite does not run in this
environment** — `npm test -- auth` fails with "Vitest failed to find the current suite" and collects no
tests. **This is pre-existing**: it fails identically with this change's only web edit stashed. The web
edit is a type widening, which `npm run typecheck` covers.

**Operator note.** An existing `backend.env` without `ALLOW_DEV_AUTH=true` will now make the base stack
refuse to start, naming the reason in its output. Regenerate it from `infra/env/backend.env.example` or
add the line.

## 6. Milestone 3.2 is not closed

Per the instruction not to close 3.2 without evidence, and §4: the evidence above supports **"no pilot
process can run dev auth, and no process can reach dev mode without an explicit opt-in"**, and the health
defect is fixed. It does **not** support the §7.1 wording **"dev mode removed"**, because the dev path
still exists and `src/app.ts` still has an in-process dev default. **3.2 stays open** until the owner
decides which of the two the item means (§7 item 1).

## 7. Minimum owner decisions to approve AD-8 and AD-11

All of these are the owner's alone under D-26; none is obtainable from an independent reviewer, and none
of the reviewer sign-offs recorded in either document covers them. Nothing here is decided by this record.

### 7.0 The prior decision

| # | Decision | What it blocks |
|---|---|---|
| 1 | **Accept §4's narrower statement as the §7.1 "dev mode removed" item, or require outright deletion of the dev path** (which means withdrawing D28-3 and rewriting the Phase 2 regression suite and the base stack) | Whether **3.2 is complete**. 3.7 depends on 3.2, and no other code milestone is actionable (scope §2.2.6), so this gates everything below. |

### 7.1 AD-8 (`docs/PHASE3_AD8_BUDGETS.md`, DRAFT v0.8, synthetic rows only)

**Nine open questions. AD8-Q6 is decided; Q1 to Q5 and Q7 to Q10 are open**, and each already carries a
recommendation in §11 that the owner can accept as written. The minimum is to decide all nine.

| Question | What it decides | Note |
|---|---|---|
| **AD8-Q1** | T1→T6 delivery latency is the meaning of F-5's "event-to-display", source delay reported separately | Also closes the 3.1 plan §6 risk and **P2** |
| **AD8-Q2** | an `announcement` source may be displayed with no `stale_after_ms` | **Touches AD-4 §7, which is approved text.** Either this decision or an AD-4 revision; the cheaper path is to decide it here and record that it amends AD-4 §7 |
| **AD8-Q3** | §6.1's availability figures are research-pilot objectives, not guarantees | The one that matters most for **3.7**'s monitoring content |
| **AD8-Q4** | the §6.2 envelope (20 events/s sustained, 100 burst) stands as the design ceiling | **Required before 3.4** |
| **AD8-Q5** | `3 × expected_interval_ms` becomes the **general** stale rule, not only the synthetic one | |
| **AD8-Q7** | the two delivery guarantees G-1 and G-2 get separate indicators and acceptance | |
| **AD8-Q8** | §6.2.1's reconciliation rule: if AD-2 exceeds the envelope, AD-8 is revised and re-measured first | **Required before 3.4** |
| **AD8-Q9** | whether T6 render instrumentation is wanted, and in which form | **The only one with no acceptable-as-is answer:** its recommendation names Dev C and Dev D, who do not exist under D-26. The owner decides alone, or defers it and accepts that §3.1's end-to-end target stays **unmeasurable** |
| **AD8-Q10** | the slice's measured arrival latency is **not** evidence for the T1→T6 budget | Accepting this is what makes Q9 consequential |

**Approving AD-8 does not by itself close exit criterion 9.** Criterion 9 needs the budget **and** a load
test measured against it; no load test exists, and while **Q9** is undecided the end-to-end target has no
measurement endpoint at all (§2.4 gap 1a). Expect criterion 9 to stay unmet after approval.

**Cheaper alternative, if 3.7 is the only goal:** a **bounded approval** in the Part A / synthetic-rows
form — the §6.1 objectives and the monitoring and recovery rows 3.7 actually consumes — which needs only
**Q3**, plus **Q1** and **Q10** if any latency figure is cited. That leaves the document DRAFT, so F-5
stays provisional and criterion 9 stays unmet, and **Q4 and Q8 still have to be settled before 3.4**.

### 7.2 AD-11 (`docs/PHASE3_AD11_AUDIT_PERSISTENCE.md`, DRAFT v0.3)

**Fourteen decisions, AD11-D1 to AD11-D15.** AD11-D7 is effectively settled for 3.2 by the approved
**Part A** (P-7, P-8). Of the remainder:

| Group | Decisions | What the owner has to do |
|---|---|---|
| **Accept as recommended** | **D1, D2, D3, D4, D5, D6, D8, D9, D11, D12, D15** (11) | Each carries a provisional recommendation; accepting them as written is one act. D6's retention values stay **Gate 3-bound**, so accepting them authorizes no retention run |
| **Needs a second document moved with it** | **D10** (atomic P-5/P-10 + P-7 mechanism) | Must be decided **jointly with AD-10's AD10-D14**, or the two documents diverge. AD-10 is a DRAFT this record does not touch, so this is **two decisions in one act**, not one |
| **Policy, no recommendation** | **D13** (reviewer-identity erasure) | The document states it is not an engineering decision. Needs policy, requester and approver, or an explicit **deferral** that records no erasure privilege exists |
| **Cannot be decided here** | **D14** (gap-safe replay) | It is **the same decision as AD-2's AD2-D8**, and AD-2 is unwritten and unapproved. **Approving AD-11 as a whole is therefore blocked on AD-2** unless D14 is explicitly carved out and deferred |

**So the minimum to approve AD-11 as a document is:** the 11 recommended decisions, **plus** D10 taken
jointly with AD10-D14, **plus** a D13 policy or deferral, **plus** an explicit **carve-out of D14** —
otherwise AD-2 comes first. Note also that **neither reviewer has re-reviewed v0.3** (Nisarga requested
changes on the v0.2 path), so any approval is a D-26 solo approval of unreviewed text, as D-27 and this
record also are.

**Cheaper alternative:** an **AD-11 Part B**, scoped to the record families milestone 3.7 needs, in the
same form as the approved Part A. That avoids D13 and D14 entirely and is the smallest honest unit.

### 7.3 What remains blocked either way

**Milestone 3.7** becomes startable with item 1 plus AD-8 and AD-11 in some approved form. Its own exit
needs official criterion 5 for the exposed pilot, which **Gate 4** governs, and Gate 4 needs the
**external security review that cannot be self-approved** (D-26 §1.1) and **TLS** (AD10-D8, still
unapproved, still a precondition of any non-loopback use). **All four capability gates remain CLOSED.**

Not in the minimum set, because they block other milestones: **AD-2 and AD-3** (3.4 — and AD-2 also
governs AD11-D14), **AD-6 Part 2 to AD-9** (3.5), **AD-12 Part B** (3.6), **AD-4 Part 2**, **AD-10** as a
document, **AD-13** (per-gate evidence templates for criterion 10), and a **Gate 3**-approved provider
(3.3-L).
