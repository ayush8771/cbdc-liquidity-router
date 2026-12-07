# Full 3.6-L — KP-1 integration path and the consolidated A-1–A-5 decisions

**Status: `[PLAN. Nothing here is authorized, no branch is merged, no code of
A-1–A-5 is written. The reviewer-visibility implementation (L-G1', D1-C) is the
only code landed for 3.6-L so far.]` v1.0, 7 December 2026.** Branch
`feature/phase3-target-b`. Prepared under **D-26**: **no independent human
review exists, and D-20 is NOT satisfied.**

This finalizes what the owner asked be settled before implementation: the safest
KP-1 integration path (§1) and the consolidated A-1–A-5 decisions for one
append-only GOV.UK bank-holiday knowledge writer (§2), with the exact owner
authorizations still required listed in §3. It **reopens nothing** and **merges
nothing**.

## 1. KP-1 integration with Target B — EXECUTED 7 December 2026 (owner D-A)

> **Status update.** D-A was granted and executed. PR #44 (KP-1-only, Phase-1
> paths, CI-green) was **merged to `main`** (merge `528878e`); the T-7 baseline
> in `e2e/p3_safeguards.py` was **advanced `28da68f` → `528878e`**; and KP-1 was
> integrated into Target B by **merging `origin/main`** (merge `80bb852`), which
> is not a rebase and not a blanket revert. The protected KP files are
> byte-identical to `main`, **T-7 PASSES** against the new baseline, and
> **Stage 1E 18/18 + 33/33** pass. The analysis below is retained as the record
> of why this path was chosen.


**Measured fact.** `git merge-base feature/phase3-target-b 5d8af33` is `935b0bb`
(KP-1 itself, once on this branch, reverted under Option B). The only delta
`5d8af33` carries into T-7 protected paths is KP-1's content:

```
data/knowledge/regulatory_facts.json, retrieval_eval_queries*.json, 20× retrieval_eval.json
src/memory/{knowledge,provider,cognee_adapter}.py
tests/test_stage1e*.py
```

Every path is inside a T-7 protected root (`src/`, `data/`, `tests/`;
`e2e/p3_safeguards.py` line 45). **Merging `5d8af33` into Target B re-introduces
exactly the changes T-7 failed on twice.**

**Three options, with the recommendation.**

| Option | What it does | Verdict |
|---|---|---|
| **(a) Per-file T-7 exception** on `src/memory/*`, `data/knowledge/*`, `tests/test_stage1e*` against baseline `28da68f` | Widens T-7 for `src`/`data`/`tests` | **Refuse.** This is precisely what Option B rejected; it weakens the gate that is the project's core control |
| **(b) Re-baseline — land KP-1 to `main` first** (its own Phase 1 PR), then rebase Target B onto the new `main`; T-7's baseline advances to a commit that already contains the knowledge content | KP-1 content stops being "a change"; T-7 is never disabled, whitelisted or widened — its baseline legitimately moves | **RECOMMENDED** |
| **(c) Cherry-pick KP-1 content onto Target B** | Same protected-path collision as a merge | **Refuse.** Identical T-7 failure |

**Preservation check for option (b):**
- **T-7 preserved** — baseline moves by a legitimate merge to `main`, no exception added. After rebase, `e2e/p3_safeguards.py protected --baseline <new>` sees the knowledge files as baseline, not as a diff.
- **Contracts preserved** — KP-1 is additive; `StaticMemoryProvider._decide` never reads the new `informational` rule type (P5 = No), so feasibility is unchanged. The generator ↔ knowledge-base cap equality test still holds.
- **Fixtures preserved** — KP-1 adds `tests/test_stage1e_knowledge_population.py`; it removes none of 1A–1F or the existing 1E tests.

**This is a branch-and-gating decision (D-A), not a coding task.** It is the
single prerequisite that unblocks W-4 (PPO-isolation re-proof) and the
"cite against a real base" problem — the base on *this* branch still holds one
`verified: false` fact.

### 1.1 Verification performed, 7 December 2026 (throwaway worktree, nothing pushed)

Measured facts about the integration, not assertions:

- **`target-b` carries no KP-1 content**: its `src/memory`, `data/knowledge` and
  `tests/test_stage1e*` are byte-identical to `main` (empty diff). History is
  `935b0bb` (KP-1 add) → `6b5408d` (**revert**, Option B); the tree holds only
  the one `verified: false` placeholder fact.
- **Naive rebase is UNSAFE.** Because `6b5408d` (the revert) is on `target-b`,
  rebasing `target-b` onto a `main` that already has KP-1 would **replay the
  revert and re-delete KP-1**. The re-baseline must not be a blind rebase.
- **The safe re-add is conflict-free.** In a throwaway worktree off `target-b`,
  `git revert --no-edit 6b5408d` applied with **zero conflicts** and restored
  KP-1's **three `verified: true` facts** (RBI LRS, 31 CFR 1010.410(e), EU
  2023/1113). On that integrated tree: **Stage 1E `test_stage1e.py` 18/18** and
  **`test_stage1e_knowledge_population.py` 9/9 passed**.
- **PPO isolation holds structurally** on the integrated tree:
  `StaticMemoryProvider._decide` reads only `rule_type ==
  "max_single_transfer_usd"` and `"restricted_corridor"`; it **never reads
  `informational`**, so an `informational`-only knowledge write cannot affect
  feasibility (W-4's property, confirmed in code; the 360-grid re-run is still
  owed once landed).
- **Caveat found — the re-add must be SURGICAL, not a blanket revert.**
  `6b5408d` also *added* explanatory docs (e.g. `PHASE3_K7_CALENDAR_SOURCE_RESEARCH.md`),
  so `git revert 6b5408d` wholesale also **removes those docs**. The real step
  must re-add only `src/memory/*`, `data/knowledge/*` and `tests/test_stage1e*`
  (and `scripts/eval_memory_retrieval.py`, `outputs/memory_eval/*`), not touch
  the docs. This is exactly why D-A is an owner branch decision, not a script.

**Mechanics the owner is being asked to authorize (D-A):** land KP-1's commits
to `main` (its own Phase 1 PR) → set that `main` as the new T-7 baseline → on
`target-b`, re-add KP-1 **surgically** (scoped revert or cherry-pick of the
KP-1 paths only). T-7 then passes because the baseline contains KP-1; no T-7
exception is added.

## 2. Consolidated A-1–A-5 decisions — one append-only GOV.UK bank-holiday writer

One bounded slice: **one source `govuk.bank_holidays`, one event type
`bank_holiday`, one writer, append-only, feasibility untouched.** `announcement`,
a second Gate 3 source and ScrapeGraphAI are **excluded** (A-6/A-7).

| Ref | Decision | Content, as recommended |
|---|---|---|
| **A-1 cited write** | The writer fires only on an **approved** review decision (the P-5 path already built), and writes the reviewed fact + citation carrying the scope's four fields — **source, timestamp, confidence, validation status** — append-only, **never** touching feasibility. It is the *only* code permitted to write knowledge, and it runs behind an off-by-default flag | Needs A-1 authorization (Gate 2 O-2 forbids a write; approval ≠ authorization) |
| **A-2 storage** | Write to a **new append-only store/seam**, not by editing `data/knowledge/regulatory_facts.json` in place. The file is a T-7 protected path and in-place edits collide; an append-only Phase-3 store (like the ledger/spool pattern) keeps provenance isolation and avoids widening the AD-1 §3.6 [P-6] one-volume exemption | Needs a storage decision + any file-write exemption/privilege it needs |
| **A-3 reviewer visibility** | **DONE** — L-G1' is implemented reviewer-only (`reviewerObservedPayload`), exact OGL attribution + licence link + non-endorsement, fail-closed, dashboard still blocked | Landed this session |
| **A-4 import boundaries** | **Narrow, not delete**, C-10 and the ingestion `test_boundary.py`: allow the *one named writer* to reach the knowledge seam, keep the prohibition for every other `src/review/` and ingestion path. A relaxed control is the owner's, never a silent refactor | Needs A-3-of-completion-plan approval to narrow the two boundaries |
| **A-5 PPO isolation** | Re-prove "nothing unverified affects routing" on the integrated branch (the 360-decision differential grid lives only on `feature/phase1-kp1-knowledge`). The `informational` rule type is the structural guarantee; the write adds only `informational` records, which `_decide` does not read | Depends on §1 landing first; then a re-run of the grid, no new decision |

## 2.1 Finalized A-1/A-2/A-4 — storage and minimum privileges

> **Status update, 7 December 2026 — IMPLEMENTED (default-off), owner-authorized
> under D-26.** The `KnowledgeUpdate` table (additive migration
> `20261207120000_phase36l_knowledge_update`), the `GRANT SELECT, INSERT` in
> `infra/scripts/db-roles.sql`, the in-transaction writer in
> `services/backend/src/review/{store,routes}.ts` behind `KNOWLEDGE_WRITER=on`,
> and the reviewer-authenticated read path `GET /api/rt/v1/review/knowledge` are
> all implemented. Backend typecheck clean; review + config suites green
> (66 + 160). The flag is **off by default**; migration apply, privilege and
> integration are CI/live-verified (no Postgres locally). The design below is
> what was built.

**A-2 storage — an append-only table, not a file edit, and not the feasibility KB.**
- The deterministic feasibility base `data/knowledge/regulatory_facts.json` stays a
  **read-only file** that `StaticMemoryProvider` loads; the Phase-3 writer **never**
  edits it. (Editing it at runtime would collide with T-7 and the ingestion
  no-file-write boundary, and could reach feasibility.)
- The writer appends to a **new append-only table `KnowledgeUpdate`** (one additive
  migration), mirroring the review tables. Minimum columns: `id`, `fact_id`,
  `payload_sha256`, `source` (the citation), `source_timestamp`, `confidence`,
  `validation_status`, `review_record_id` (the approving P-5 decision), `created_at`.
  **Append-only by privilege.**
- **It is a separate store the feasibility path never reads.** `_decide` reads the
  file KB's `max_single_transfer_usd` / `restricted_corridor` facts only; it does
  not query `KnowledgeUpdate`. That is the structural PPO-isolation guarantee for
  the write (W-4), the same shape as KP-1's `informational` rule type.

**Minimum privileges (exact grant, mirroring `infra/scripts/db-roles.sql`):**
```sql
GRANT SELECT, INSERT ON "KnowledgeUpdate" TO cbdc_app;   -- nothing else
-- NO UPDATE, NO DELETE, NO TRUNCATE; cbdc_retention granted nothing.
```
No new role, no change to any existing grant, no change to the feasibility file's
provenance. This is a **schema addition + one INSERT grant**, the same class the
owner ratified for 3.6-S's P-4/P-5 and 3.5-S's `ContextClaim`.

**A-1 writer — the only code permitted to write knowledge.** Fires solely inside
the existing approved-review-decision path (the P-5 write), in the same transaction,
behind an **off-by-default flag**. It writes one `KnowledgeUpdate` row carrying the
scope's four fields (source, timestamp, confidence, validation status). On any
write failure the review decision **rolls back** (no silent partial state). It
emits nothing onto a stream and touches no feasibility input.

**A-4 import boundary — narrow to one named writer.** `src/review/` and the
ingestion package currently must not name a knowledge/memory path (C-10,
`test_boundary.py`). Narrow both to permit **exactly one** new module (the writer)
to import the `KnowledgeUpdate` store seam; every other path keeps the prohibition,
asserted at source level. `src/envs`, `src/training`, `src/models` keep the total
ban (the pre-1E invariant).

## 3. Exact owner authorizations still required before any A-1/A-2/A-4 code

1. **D-A — Land KP-1 to `main`** and advance the T-7 baseline (option (b)). *Blocks A-5 and the real citation base.*
2. **A-1 — Knowledge-write authorization**, slice-structured as 3.3-L/3.4-L were.
3. **A-2 — Storage decision** + any file-write exemption or DB privilege (explicitly **not** a widened spool exemption).
4. **A-4 — Approval to narrow** C-10 and the ingestion import boundary to the one named writer.
5. **Scope confirmation** — 3.6-L stays `bank_holiday`-only, one source, one writer, append-only; `announcement`/second Gate 3/ScrapeGraphAI excluded.

**Already granted and done:** D1-A/B/C (licensing), A-3 (reviewer visibility).

## 4. What stays true regardless

**No knowledge write exists or may be built** until A-1. **No provider fetch**,
no PR, no `main` merge, no deployment are authorized here. **Dashboard display
stays blocked** (L-G1' is reviewer-only). **Gates 1, 2 and 4 stay CLOSED**; Gate
3 covers two sources and two event types. **`ppoProjected` stays disabled.**
**D-20 is NOT satisfied.**
