# ContextClaim under the real `cbdc_app` role, and browser T-9 — 4 December 2026

Evidence for `docs/PHASE3_35S2_AUTHORIZATION.md` §9.3 exit requirements **6, 7 and 8**, which were
all open. Synthetic-only, private environment, **all four capability gates remain CLOSED**.

## Command

```
python e2e/p3_context_claim_role.py
```

One disposable stack, built `VITE_OBSERVATIONS=on VITE_CONTEXT_CLAIMS=on`, removed afterwards.
Exit status **0**. Results: `role-checks.txt` and `t9-capture.json` beside this file.

## Result — 8 checks, 0 failed

| # | Check | Evidence |
|---|---|---|
| 1 | The **real** `infra/scripts/db-roles.sql` applied, `:NAME` placeholders substituted exactly as `apply-db-roles.mjs` does | no copy or edit of the file; a leftover placeholder is an error |
| 2 | **req 7** — `cbdc_app` **can INSERT** into `ContextClaim` | `INSERT 0 1` |
| 3 | **req 7** — a second claim for the same record is refused by the P-6 constraint | `duplicate key value violates unique constraint "ContextClaim_requestKind_recordId_key"` |
| 4 | **AD11-D13** — `cbdc_app` is **REFUSED SELECT** | `permission denied for table ContextClaim` |
| 5 | **AD11-D13** — **REFUSED UPDATE** | `permission denied for table ContextClaim` |
| 6 | **AD11-D13** — **REFUSED DELETE** | `permission denied for table ContextClaim` |
| 7 | The backend runs **healthy as `cbdc_app`** with `CONTEXT_CLAIMS=on` and `OBSERVATIONS_ROUTE_STATUS=on` | `migrate` is a separate, already-completed service, so no DDL is needed at start-up |
| 8 | **reqs 6 and 8** — the browser capture test passes against that server | `e2e/p3/contextClaim.spec.ts @t9` |

Append-only is therefore **enforced by the database**, not merely intended: the application holds
INSERT and nothing else, so a stored claim can never be read back, altered or erased by it.

### What the browser test showed

```
claims_sent 1, status 204, items 4, duplicate 409,
routing identical with the claim failing: true
posted paths: ["/api/rt/v1/context-claims"] only
```

- **204**, not 201: a claim is write-only and is never read back.
- The body carried **exactly** AD-7 §8's closed schema and nothing else; asserted field by field,
  and asserted **not** to contain the amount, the corridor, the token, an `Authorization` header or
  a rate (§5 "Never accepted").
- The **409** came through the endpoint, from the P-6 unique constraint.
- **AD-6 T-9**: with the claim path aborted, a second identical transaction produced the **same
  result region** apart from its own id, no claim reached the server, and no error surfaced.

## Two real defects this run found, which unit tests had not

**1. A genuine duplicate returned 500 instead of 409.** Granting `cbdc_app` INSERT only forced the
store from `create` to `createMany`, and `createMany` does **not** report the unique violation in
the `P2002` shape `create` does — so `isClaimConflict`, which decided the duplicate from the error
metadata, did not recognise it. The fix removes the error sniffing entirely: the insert now uses
`skipDuplicates: true` and reads the returned **count**, so the duplicate is a number rather than a
guess at an error shape. `isClaimConflict` is deleted with its tests, which were testing a path
that no longer exists; four tests covering the count behaviour replace them.

**2. Two test fixtures were clock-dependent.** `fakeStore`'s default record and the AD-6 T-9 test's
record both used the fixed instant `2026-12-04T09:00:00.000Z`, while AD-7 §8.1 step 6 refuses a
record older than five minutes. Six tests therefore passed only during the five minutes after that
timestamp and returned **422** at every other time of day — CI would have failed on the same commit
at a different hour. Both now use a time relative to `now`.

## Limitations, and they are part of this evidence

- **Capture needs a dashboard open.** `ObservationsSection` is mounted only on the dashboard, so
  the panel, its stream, the route-status store and the capture hook exist only while a dashboard
  is open. Routing from the form page with no dashboard open records **nothing**. This is held to
  be correct rather than a gap — the claim is about what was *displayed*, and the form page displays
  no observation, so a claim there would name rows the user never saw — but it does mean displayed
  context is **not** recorded for every routed transaction. The test uses two tabs, which is the
  case AD-7 §5.2 names ("possibly in another tab").
- **The rows claimed are those on screen at completion, not at submission** (authorization §9.1).
- **`OBSERVATIONS_ROUTE_STATUS=on` is required** as well as `CONTEXT_CLAIMS=on`, or no
  `route_status` frame is published and nothing is ever claimed. Both are set in the disposable
  stack's own env file only: **no default and no committed configuration changed (D-24)**.
- The duplicate replay is sent from the test, not the page, because dev auth keeps the bearer token
  inside the auth module where `page.evaluate` cannot reach it. It is still the real route with the
  real token, Origin and CSRF headers.
- **No provider, no egress, no real network fault, no capacity or latency claim.** This run says
  nothing about exit criterion 9, which stays **UNMET**.
