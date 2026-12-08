# Full 3.6-L — acceptance assessment and the D-26 approval decision, for the owner

**Status: `[GRANTED and CLOSED. On 7 December 2026 the owner formally granted the
full 3.6-L exit under D-26, on the completed Option B human-reviewed knowledge
write (§5), expressly accepting the documented limitations: one historical GOV.UK
fact, disposable database, default-off writer, Cognee unmeasured, and D-20 still
unsatisfied. This is a MILESTONE EXIT, not a gate — Gates 1/2/4 stay CLOSED, Gate 3
covers one source / one event type, no Target B (feature/phase3-target-b) merge to
main, no deployment. The disposable review database was torn down after the
committed evidence was verified preserved.]` v3.0, 7 December 2026.**
Branch `feature/phase3-target-b`.

> **Dated correction, 8 December 2026 — three statements in the status block
> above are superseded. The grant itself, its scope and its limitations are
> unchanged, and no milestone is reopened.**
>
> 1. **"Gates 1/2/4 stay CLOSED" → Gates 1 and 4 stay CLOSED; Gate 2 is
>    APPROVED.** Gate 2 was decided **APPROVED on 6 December 2026** by the
>    project owner under **D-26**, in `PHASE1_GATE2_DECISION_RECORD.md` **v1.3**,
>    expressly accepting its limitations **L-1 to L-9**, **C-3.5 PARTLY MET**
>    and **D-20 unsatisfied**, with outcomes **O-1 to O-5**. That record is the
>    only document that *decides* the gate; the line above was carried-forward
>    boilerplate written after it. The sequence is coherent: Gate 2 opened the
>    capability class on 6 December (**O-2**: the approval authorizes no
>    implementation), the 3.6-L authorization then authorized the
>    implementation, and the reviewer-triggered write happened on 7 December.
>    **Nothing here reapproves Gate 2 and no term of that decision changes.**
> 2. **"Gate 3 covers one source / one event type" → two sources, one event
>    type each**: `ecb.fx.reference` / `fx_rate` (5 December 2026) and
>    `govuk.bank_holidays` / `bank_holiday` (6 December 2026).
> 3. **"no Target B merge to main" → merged.** PR **#47** merged on
>    7 December 2026; `main` advanced to `5e243ac` and has since advanced
>    further. The statement was true when written. **No deployment follows from
>    the merge**, and no gated feature was activated by it.
>
> Also reconciled: **D-1 is RESOLVED** and **L-G8 is CLOSED** — the official OGL
> v3.0 and GOV.UK terms PDFs were supplied by the owner on 7 December 2026 and
> are archived in-repo under `docs/phase3-evidence/d1_ogl/`, so the attribution
> wording is **retrieved and recorded, not hearsay**
> (`PHASE3_36L_D1_LICENSING_EVIDENCE.md` v1.1, **D1-A/B/C** approved under
> D-26). **L-G1 is lifted to L-G1′**, implemented **reviewer-only** in code
> (`reviewerObservedPayload`). **GOV.UK dashboard display remains BLOCKED** —
> L-G1′ condition 1, the attribution rendered beside the value, is not
> implemented on the dashboard path, and nothing here lifts that restriction.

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

## 5. Option B executed — the genuine human-reviewed knowledge write

On 7 December 2026 the owner, under the Option B grant, ran the paused review
workflow (`CBDC_REVIEW_PAUSE=1`, `infra/scripts/review_stack.sh`), inspected one
genuine GOV.UK `bank_holiday` record through the authenticated reviewer path, and
**approved it with their own authenticated decision**. No provider fetch was made:
the record was reconstructed from the **already-recorded Z-6 response body** held
in local secure storage, verified byte-for-byte against its committed digests
(file SHA-256 `252acdb2…58db8`, body SHA-256 `d699abfa…46dd2c`) before use.

**What was reviewed and written (live, verified read-only against the DB):**

| Property | Value |
|---|---|
| event_id | `b3558ae7-b56e-58db-9a54-50c467518f6e` |
| fact | **New Year's Day**, date **2021-01-01**, country **GBR**, subdivision **GB-EAW** (England & Wales) |
| factId | `govuk.bank_holidays:bank_holiday.GBR.GB-EAW` |
| payloadHash | `e88dbe7c…68df` — identical in the raw Z-6 body (via the project adapter), the `QuarantinedEvent`, and the `KnowledgeUpdate` |
| source / citation | `govuk.bank_holidays; Contains public sector information licensed under the Open Government Licence v3.0.` |
| sourceTimestamp | `2026-12-06T14:51:43.193Z` (the Z-6 retrieval instant) |
| confidence | `reviewer_approved` |
| validationStatus | `quarantined` (carried through, not recomputed) |
| ReviewRecord | outcome `approved`, `reviewerRef` `2ad4a40c-…` (opaque, no user id), `decidedAt` `2026-12-07T14:22:20.44Z`, human reason recorded |
| evidenceDigest | `b34ffd37…d553` — the digest the owner's approve response returned, stored on the `ReviewRecord` |
| atomicity | `KnowledgeUpdate.createdAt` `…20.451Z` vs decision `…20.44Z` — same transaction |
| exactly one write | `KnowledgeUpdate` holds **1** row, joined to the `ReviewRecord` on `quarantineEventId` |
| PPO isolation | `ObservationEvent` **0**, `AuditLog` **0** (D-7); no `src/` file changed by this work; feasibility reads only the file KB, never Postgres (W-4) |

Preserved before any teardown in
`infra/govuk_fetch/evidence/review_knowledge_write_20261207T142220Z.json` (IDs,
hashes, citation, timestamps and the owner's decision — **no raw provider title**,
which stays pinned by `payloadHash`).

**Honest bounds that remain:** this is **one** fact, a **historical** (2021)
New Year's Day for England & Wales — deliberately the one entry carrying the
provider's U+2019, the B-9 edge case. It does not cover GBR→PHL or ARE→MEX. The
write lives only in the **disposable** review database; the writer is **off by
default** and nothing is persistently activated. **Cognee was not measured.**
`validationStatus` stays `quarantined` by design (the value is not released to the
observation path). D-20 independent review is still **not** satisfied.

## 6. Acceptance against Option B, and the exit grant the owner must make

**Option B was chosen and executed.** A real "reviewed, cited update" is now on
the record (§5). Acceptance against `PHASE3_SCOPE.md`'s 3.6-L line:

| Acceptance clause | Status |
|---|---|
| "reviewed … update" | **MET** — authenticated human review, owner's own decision, §5 |
| "cited … carrying source" | **MET** — `source` carries `govuk.bank_holidays` + OGL v3.0 attribution |
| "timestamp" | **MET** — `sourceTimestamp` is the Z-6 retrieval instant |
| "confidence" | **MET** — `reviewer_approved` |
| "validation status" | **MET** — `quarantined`, carried through unaltered |
| "nothing unverified affects routing" | **MET (structural)** — W-4: feasibility reads only the file KB; `ObservationEvent`/`AuditLog` both 0; no `src/` change; PPO untouched |

**All Option B acceptance criteria are met as evidence, and the owner GRANTED the
exit.** Under D-26 the grant was the owner's alone; it was given on 7 December 2026.

**The decisions the owner made (both executed):**
1. **Granted the full 3.6-L exit under D-26**, on the §5 evidence, expressly
   accepting the §5 bounds (one historical fact; disposable DB; writer off by
   default; Cognee unmeasured; D-20 not satisfied). This is a **milestone exit,
   not a gate** — Gates 1/2/4 stay CLOSED, Gate 3 covers one source / one event
   type, no `main` merge, no deployment.
2. **Disposable DB torn down.** The stack (`cbdc-review-36l-observed`) was kept up
   only until the committed evidence was verified preserved in git and on the
   remote, then torn down with its volume. The `KnowledgeUpdate` row did not
   survive teardown — the committed evidence JSON is the durable record.

**Not decided here, and not self-approved.** D-20 (independent Dev A + Dev C
review) is **not satisfied**; `docs/PHASE3_GATE1_REVIEW_HANDOFF.md`'s standard
applies — a mechanical check is not human review. No gate passes. No `main` merge
or deployment is authorized by this document.
