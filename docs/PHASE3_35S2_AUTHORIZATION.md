# Phase 3.5-S2 — displayed-context capture (AD6-Q3 / T-9), bounded authorization

**Status: v1.0, 3 December 2026 — GRANTED by the project owner.** This record answers the single
open decision of `docs/PHASE3_35S_AUTHORIZATION.md` §8: the owner **authorized a bounded 3.5-S2
slice** for displayed context, **including the AD-11 P-6 storage migration and the AD-7 §8 context
endpoint**, with the instruction to **preserve the AD-10 security controls and the existing
database privileges**. The alternative offered in §8 — carrying T-9 past 3.5-S as a disclosed
departure — was **not** taken.

Prepared and granted under **D-26** (solo governance, no independent human review) on branch
`feature/phase3-target-b`. **All four capability gates remain CLOSED (D-18).** Nothing here passes
a gate, approves a provider, enables egress, admits real observed data or asserts deployment
readiness. Private development environment only (D-16).

---

## 1. What this slice exists to satisfy

`docs/PHASE3_35S_AUTHORIZATION.md` §4 S-6 and §8. **AD6-Q3 is already decided** in AD-6 §6.1 —
displayed context is recorded **separately** from engine inputs and decision ids — and its
per-slice exemption **expires at 3.5**. Without this slice, 3.5-S would exit with displayed context
unrecorded, a disclosed departure from **AD-6 Part 2 §4.2 item 2**. The blocking dependencies named
in §8 are cleared here, each by the authority given below.

| §8 dependency | How it is cleared |
|---|---|
| AD-7 §8's capture endpoint, name provisional | **Fixed** by this record as `POST /api/rt/v1/context-claims` |
| AD-11 P-6 storage with a uniqueness constraint on (`request_kind`, `record_id`) | **Authorized** as §4's additive migration, as a bounded **E-12** exception of the same shape as 3.4-S1's P-2 and 3.4-S4's Parts A/B |
| AD-10 v0.2 §5.1 Origin + CSRF on `/api/rt` state-changing requests, and a 30/min per-user limit | **Already in effect** for Origin/CSRF (§3); the per-user limit is added by §4 |
| AD-6 §6.1's proposed detail (what a context record holds) | **Confirmed** as AD-7 §8's closed schema, reproduced in §5 |
| The T-9 test itself | **Required** by §7 criterion 4 |

## 2. Authority relied on

- **Owner grant, 3 December 2026** (this record): the bounded 3.5-S2 scope of §4, the AD-11 P-6
  migration, and the AD-7 §8 endpoint, under the two standing conditions in §3.
- **AD-7 §8 and §8.1** — the closed schema, the bounds, the check order, the identifier rule and
  the evidence list. Approved document (3 December 2026, `16df16f`).
- **AD-11 v0.3 §3 P-6** — append-only; at most one claim per record, enforced by a database
  uniqueness constraint on (`request_kind`, `record_id`), **the persisted record `id`, never
  `X-Request-Id`**. Approved document, same grant.
- **AD-6 §6.1 / AD-6 Part 2 §4.2** — a claim points **to** a P-1 record and never the reverse; it
  is never an engine input; a failed claim never affects the routing record.
- **AD-10 v0.2 §5.1, §5.3** and **contract v0.5 §4, §6**, as implemented under **D-27**.

## 3. The owner's two standing conditions, and how they bind this slice

**Condition 1 — preserve the AD-10 security controls.** The existing `originGuard` applies **by
method and prefix** to every non-safe request under `/api/`, so `/api/rt/v1/context-claims` is
covered the moment it is mounted; a test already asserts that path is not exempt
(`requestGuards.test.ts`). This slice **adds no exemption, changes no guard, and relaxes nothing**.
The guards keep running **before** the body is read, so AD-7 §8.1's check order is preserved.

**Condition 2 — preserve the existing database privileges.** The migration is **additive only**:
one new table, its primary key and its unique constraint. It contains **no** `GRANT`, `REVOKE`,
`ALTER ROLE`, role creation, schema creation, trigger, view or definer function, and **alters no
existing table, column, constraint or index**. **AD-11 Part A stays the only database enforcement
in effect and is untouched**; **migration Part C stays unapplied**. The new table is owned by the
existing application user, exactly as the P-2 and P-4 tables of 3.4-S are, so **no privilege
changes and AD-11 §4's P-5/P-6/P-10 role column is not implemented** — that remains a proposal
under **E-12**.

## 4. Scope — exactly four changes

| # | Change | Bound |
|---|---|---|
| **1** | **AD-11 P-6 table** `ContextClaim`, Prisma model plus one additive migration: columns per §5, primary key, and `UNIQUE ("requestKind", "recordId")` | No FK to P-1 (AD-11 §4 item 3 permits P-6 → P-1; a FK is **deliberately omitted** so a claim can never block or cascade a P-1 write — AD-6 §6.1). No other table touched |
| **2** | **A separate context-claims module** `services/backend/src/contextClaims/`, mounted by `app.ts` under `POST /api/rt/v1/context-claims` | Imports **no** routing, mapper, inference-client or observation module (AD-7 §8.1, AD-6 B-3, T-16). Its only database access is the read-only ownership lookup and the P-6 insert |
| **3** | **The AD-10 §5.3 per-user limit**, 30/min, on `/api/rt/v1` state-changing requests, reusing the existing `rateLimit` | A second `rateLimit` instance with its own bucket map, mounted after authentication. The engine limit of 10/min is unchanged |
| **4** | **Off by default.** The endpoint is mounted only when `CONTEXT_CLAIMS=on` | A D-24 default build has no such route: an unmounted path falls through to the existing 404/405 handlers |

### Exclusions (explicit)

No provider, credential, transport, egress, DNS, TLS or internet route. **No real observed data**
is admitted (3.4-S exit S-5). No database role, privilege, trigger, view or schema change, and **no
migration Part C**. No change to any **T-7-protected** v0.4 route file, to contract v0.4, or to the
OpenAPI files, which stay **DRAFT**. `ppoProjected` stays **disabled**. The claim is **never**
read back by any endpoint — there is no `GET`, no list, no UI display of it, and no history view
(**AD9-C2**). No retention or erasure job (**AD11-D13**: never erase in the pilot). No
`session_ended`, no `X-Request-Id` correlation (**AD-7 §8.1's identifier rule**). No load test, no
capacity claim, **no gate movement**, no `main` merge, no deployment. **O-11** stays undecided.

## 5. The closed schema, as stored

AD-7 §8's table, reproduced so the implementation has one normative source. **Unknown fields → 422.**

| Wire field | Stored column | Rule |
|---|---|---|
| `request_kind` | `requestKind` | `transaction` or `comparison` only; selects the P-1 table |
| `record_id` | `recordId` | The **persisted record `id`** from the v0.4 `201`. A UUID. Never `X-Request-Id` |
| `captured_at` | `capturedAt` | Client clock, **informational only**; never used for ordering, freshness or authorization |
| `items[]` | `items` (JSON) | ≤ **50** items. Each: `event_id` (UUID or null), `subject`, `label`, `freshness` (`fresh`/`stale`/`unavailable`), `age_ms` (integer ≥ 0) |
| — | `receivedAt` | **Server** clock, added by the server |
| — | `userId` | The authenticated user, added by the server |
| — | `trustLevel` | Fixed `browser_claim`. The server does **not** correct or enrich the claim from its own state |

**Body ≤ 8 KiB.** **Never accepted:** tokens, cookies, session ids, form values, amounts, user
text, URLs, rates or any payload field. The schema is closed, so these are rejected rather than
ignored.

## 6. Check order (AD-7 §8.1, implemented in this order)

1. **Authentication** — 401 before anything else.
2. **Origin** — own origin only; absent or `null` on a state-changing request refused. *(existing guard)*
3. **CSRF** — the required custom header `X-Requested-With`. *(existing guard)*
4. **Rate limit** — 30/min per user.
5. **Body** — closed schema, ≤ 8 KiB, ≤ 50 items, else **422**.
6. **Ownership** — `request_kind` selects `TransactionRequest` or `Comparison`; the row with
   `id` = `record_id` is read (`id`, `createdById`, `createdAt` only). Unknown row → **404**;
   `createdById` ≠ the authenticated user → **403**; row older than **5 minutes** → **422**.
7. **One claim per record** — the P-6 unique constraint; a second claim → **409**.

Steps 2 and 3 run **before the body is read**, as AD-7 §8.1's evidence list requires.

## 7. Exit requirements for this slice (checked at the exit record)

1. The migration is additive and contains no privilege, role, trigger, view or schema change —
   verified by reading the applied SQL.
2. The module imports no routing, mapper, inference-client or observation module — asserted by the
   existing AD-6 B-3 import test, extended to the new directory.
3. Origin, CSRF, the rate limit, the non-owner 403, the unknown-record 404, the duplicate 409 and
   the 422 bodies each have a test (AD-7 §8.1 evidence).
4. **AD-6 T-9**: with the claim **recorded, absent and failing**, the engine request, the response
   body and the `decision_id` are **identical**.
5. D-24 defaults unchanged with `CONTEXT_CLAIMS` unset; `ppoProjected` disabled; OpenAPI DRAFT; no
   privilege or schema change.

## 8. Non-claims

Criterion 9 stays **UNMET** — no load test exists and this slice adds none. No capacity or latency
evidence is produced by this slice. No real network fault is exercised. No provider is approved.
**All four capability gates remain CLOSED.** 3.6, 3.7, 3.3-L, 3.4-L and 3.5-L are **not
authorized**. A browser claim remains **a claim, not proof** (AD-7 §8), stored at
`trust_level: browser_claim` and never treated as evidence of what was displayed.
