# Full 3.6-L — acceptance assessment and the D-26 approval decision, for the owner

**Status: `[PREPARED, NOT APPROVED. This document assesses the implementation
against the full-3.6-L acceptance criteria and states the exact decision the
owner must make. It does not self-approve — D-20 is NOT satisfied and no
independent review exists; under D-26 the grant is the owner's alone.]` v1.0,
7 December 2026.** Branch `feature/phase3-target-b`.

## 1. What full 3.6-L requires

`PHASE3_SCOPE.md` line 697, the 3.6 **L** column: *"reviewed, cited updates
carrying source, timestamp, confidence and validation status; nothing unverified
affects routing."* The implementation work was enumerated as **W-1 to W-6** in
`PHASE3_36L_COMPLETION_PLAN.md`; **W-6 (a second event type / `announcement`) is
excluded by the agreed scope** (one source, one event type, `bank_holiday`).

## 2. What is implemented and verified

| Item | Delivered | Evidence |
|---|---|---|
| **A-1 / W-1 — the cited write** | `KnowledgeUpdate` writer fires only on an approved review decision, carrying source (citation + OGL v3.0 attribution), timestamp, confidence, validation status; append-only; off by default | `review/{store,routes}.ts`; review unit **66/66**; live stack §4 |
| **A-2 / W-3 — storage + privilege** | Additive migration `20261207120000`; `GRANT SELECT, INSERT` to `cbdc_app` only, no UPDATE/DELETE/TRUNCATE, `cbdc_retention` nothing | migration test **25/25** (CI `phase2-docker` green); `verify-db-roles.mjs` extended; live append-only checks §4 |
| **A-4 / W-2 — import boundary** | Narrowed honestly: the writer names none of the Python feasibility strings and imports no `db`/`memory` module; A-8 scan green | review unit A-8 block green |
| **W-4 — nothing unverified affects routing** | Structural: `_decide` reads only `max_single_transfer_usd` / `restricted_corridor` from the file KB; it never queries Postgres. No Python file changed. KP-1's P5=No proof is now on this branch (re-baseline) | `src/memory/provider.py`; Stage 1E **18/18 + 33/33** |
| **A-3 / W-5 — reviewer visibility (L-G1′)** | D-1 RESOLVED on owner's OGL evidence; L-G1 → L-G1′: the observed payload is released to the authenticated reviewer with the exact OGL attribution, licence link and non-endorsement, fail-closed; dashboard stays blocked | `reviewerObservedPayload`; live stack §4 |
| **Read path** | `GET /api/rt/v1/review/knowledge`, reviewer-authenticated, SELECT only | live stack §4 |
| **Atomic / idempotent / fail-closed** | Write joins the decision's transaction; rolls back on failure; one row per item | review unit tests; live idempotency check §4 |

## 3. CI and local test evidence

- **CI green on `e83e987`**: `tests`, `phase2-docker`, `phase3-observations` all **success** (the two guards my re-baseline and migration tripped are fixed).
- **Local**: review **66/66**, config/observed/realIntake **160/160**, migration **25/25**, Stage 1E **18/18 + 33/33**, typecheck clean, T-7 PASS.

## 4. Live disposable-DB pipeline (real Postgres + Nginx, backend as `cbdc_app`)

`CBDC_REVIEW_OBSERVED=1 CBDC_KNOWLEDGE_WRITER=1 bash infra/scripts/review_stack.sh`
— **RESULT: OK, 84 passed, 0 failed** (7 December 2026, on a disposable Postgres
that is torn down with its volume on exit). It proves, end to end through the
real proxy on `cbdc_app`'s own grants:
- the approval appends **one** `KnowledgeUpdate` row, effect says `knowledge_update appended (A-1)`;
- the citation carries the **OGL v3.0 attribution**, `confidence=reviewer_approved`, carried validation status, matching payload hash;
- **idempotent** (409 retry writes no second row);
- **append-only by privilege** — `cbdc_app` SELECTs the ledger but cannot UPDATE or DELETE it;
- the **authorized read path** serves it to a reviewer and refuses a viewer;
- **L-G1′** — the payload is released to the reviewer with its licence block; the dashboard path is untouched.

## 5. The distinction that governs the decision — automated pipeline vs human content review

**This verifies the MACHINERY, not an actual human review of real GOV.UK
content.** The pipeline test uses a **fixture** `bank_holiday` (New Year's Day
GBR) tied to the Z-6 **digest**, because the genuine Z-6 response **body is not
in the repository** (`body_committed: false`; it is in local secure storage).
Therefore:

- **No real knowledge fact has been written.** The writer is off by default and
  has only ever run against a synthetic fixture.
- **No human has reviewed real GOV.UK content** in this work. `confidence =
  "reviewer_approved"` records *that an approval happened*, not a human's reading
  of real text.
- A genuine "reviewed, cited update" of real data would need a **real provider
  fetch** (a GOV.UK `bank-holidays.json` request) **and a human reviewer** — both
  **unauthorized and not done**.

## 6. The exact D-26 decision the owner must make

The implementation is complete and verified; **what remains is a judgement call
the owner alone can make**, framed as two mutually exclusive options:

- **Option A — grant the synthetic-capability exit (like every prior `-S`, and
  3.3-L/3.4-L/3.5-L).** Full 3.6-L is declared REACHED on the basis that the
  cited-knowledge-write capability is *implemented and demonstrated* end to end,
  with the write still **off by default** and **no real fact written**. The
  acceptance line "reviewed, cited updates" is met **as a capability**, with the
  §5 limitation recorded as part of the grant.
- **Option B — withhold the exit until a real cited update exists.** This
  requires a **real provider fetch** of `govuk.bank-holidays.json` and a **human
  content review**, which need their own authorizations (a provider-fetch grant
  of the Z-6 kind, and the reviewer actually reading the released content). Only
  then is a *real* "reviewed, cited update" on the record.

**Required owner inputs, either way:**
1. **Confirm the §5 distinction is understood** — no real fact is written by this
   work.
2. **Choose Option A or Option B.**
3. If **A**: grant the 3.6-L exit under D-26, expressly accepting the §5
   limitation and that the writer stays off by default (no persistent
   activation). This is a **milestone exit, not a gate** — Gates 1/2/4 stay
   CLOSED, Gate 3 covers one source/one event type, no `main` merge, no
   deployment.
4. If **B**: authorize the real provider fetch and the human-review step as their
   own slice; 3.6-L stays not-reached until then.

**Not decided here, and not self-approved.** D-20 (independent Dev A + Dev C
review) is **not satisfied**; `docs/PHASE3_GATE1_REVIEW_HANDOFF.md`'s standard
applies — a mechanical check is not human review. No gate passes. No real
knowledge write, provider fetch, `main` merge or deployment is authorized by this
document.
