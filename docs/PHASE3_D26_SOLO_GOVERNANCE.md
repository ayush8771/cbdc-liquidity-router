# D-26: Solo development mode, and the narrow AD-10 authorization for Phase 3.2-S1

**Status:** **APPROVED by the project owner, 2 December 2026.** Approved under solo development mode:
**no independent human review exists for this document or for the decisions it records.**

This document records two owner decisions. It changes no earlier decision's provenance: reviews already
given by Dev B, Dev C and Dev D on AD-1 to AD-13 stay valid as the records of those reviews and are not
re-attributed.

## 1. D-26 — solo development mode

Target B continues as a solo project. The reviewer roles of `docs/PHASE3_SCOPE.md` §5 and
`docs/PHASE3_MILESTONE_3_1_PLAN.md` §3 cannot be filled, so:

| Earlier decision | Status under D-26 |
|---|---|
| **D-19** (gate technical reviewers per gate) | The project owner is the **sole** technical reviewer and approver. Gate reviews still happen and are recorded as `review: owner (solo), no independent reviewer`. |
| **D-20** (second-reviewer rule when approver is also lead) | **Not satisfiable, and not claimed.** Replaced by a mechanical second check: a written self-review checklist in the pull request, plus CI — the Phase 1 suite, the ingestion suite, the A-4 demonstrations and `e2e/stack-security.py`. A mechanical check is **not** equivalent to human review. |
| **D-21** (milestone 3.1 deliverable leads) | The owner is the lead of all remaining deliverables. Past leads stay recorded as history. |
| **D-23** (adjusted AD-2, AD-5, AD-12 reviewers) | **Superseded by D-26** for future reviews. Kept verbatim in `docs/PHASE3_SCOPE.md` as the record of what was confirmed on 24 November 2026. |

Every document approved under D-26 carries the line **"Approved under D-26: no independent human
review."** D-18 is unchanged: the owner remains the accountable approver for all four gates, and
**none of the gates has passed.**

### 1.1 What D-26 does not do

It does not pass a gate, lower an exit criterion, or authorize exposure beyond the private development
environment (D-16). An **external security review remains a genuine precondition for Gate 4**; solo
self-approval cannot substitute for it there.

## 2. Narrow AD-10 authorization for Phase 3.2-S1

`docs/PHASE3_AD10_THREAT_MODEL.md` stays **DRAFT v0.2**, with Dev C's and Dev D's CHANGES_REQUESTED
rounds applied in v0.2 but **not re-reviewed**. The document as a whole is **not approved**.

**Approved, for the S1 slice only:**

| Decision | Approved scope |
|---|---|
| **AD10-D6** (CSP) | The §5.2 policy set at Nginx in **report-only** mode, **less** the unresolved `form-action` IdP origin: the slice ships `form-action 'self'` only. |
| Response headers (§5.2 tail) | `Referrer-Policy: no-referrer` and a restrictive, explicitly enumerated `Permissions-Policy`. Plus **`X-Frame-Options: DENY`**, enforced, because `frame-ancestors` is reported but **not enforced** under a report-only policy. |

**Still open, and not approved by this record:** AD10-D1, D-1a, D-2 (the `engine` network and B-4, which
stays open), D-3, D-4, D-13, D-17 (identity provider and sessions), D-5 (CSRF and origin), D-7 (rate
limits), D-8 (TLS), D-9 (secrets), D-10, D-11, D-12, D-14, D-18 (database roles, the security-event log
and record visibility), D-15, and D-16 (the authentication transition). **AD-11 remains an unapproved
draft**, so the audit and security-log half of milestone 3.2 is not approvable by anyone yet.

### 2.1 Bounds on the S1 slice

1. **No CSP reporting destination.** No `report-uri` and no `report-to`. A report-only policy with no
   collector reports to the browser console only; the acceptance evidence for AD10-D6 is therefore
   **browser-captured, not collector-captured**, gathered from the Playwright suites. Any off-host
   reporting endpoint would be egress and is excluded.
2. **No HSTS and no `upgrade-insecure-requests`.** AD10-D8 is unapproved, there is no TLS, and the stack
   is plain HTTP on loopback.
3. **Nginx only.** The slice changes `services/web/nginx.conf.template` and its tests. No port
   publishing, no network or Compose change, no provider, credential, transport or egress, no migration,
   no contract or OpenAPI change, and no change to `ppoProjected`.
4. **No gate passes.** All four capability gates remain **CLOSED**. S1 produces Gate 4 *evidence*; it
   assembles none and claims none.
5. Milestone 3.2 as a whole stays **not authorized**. Only the S1 slice is authorized.

## 3. Milestone 3.2-S1 — what was implemented

`services/web/nginx.conf.template`, server level, every header with `always` so error and 404 responses
carry them too:

- `X-Content-Type-Options: nosniff` (pre-existing, unchanged)
- `X-Frame-Options: DENY` — **enforced** framing protection
- `Referrer-Policy: no-referrer`
- `Permissions-Policy` — an explicit, short deny list
- `Content-Security-Policy-Report-Only` — the §5.2 policy with `form-action 'self'`

**Verification:** `services/web/test/nginxSecurityHeaders.test.ts` renders the template's `${…}`
placeholders and asserts each directive, that the report-only header carries no reporting destination
and no IdP origin, that no HSTS or `upgrade-insecure-requests` directive is present, and that no
`location` block sets `add_header` — because Nginx **replaces** rather than merges `add_header`, so a
location-level header would silently drop every server-level one. The test needs no Docker, no running
stack and no network.

**Not verified by this slice:** that the built bundle emits no inline script, and that React's `style`
prop on `services/web/src/features/dashboard/ActivityBars.tsx` survives `style-src 'self'`. Both are
reasoned, not measured; a browser run against the live stack is what confirms them, and until it runs
the report-only policy is the safeguard.
