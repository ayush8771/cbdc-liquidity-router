# Full 3.6-L — what remains, presented for planning

**Status: `[PLAN. Nothing is authorized by this document, no milestone is
started, and no gate passes.]` v1.0, 7 December 2026.** Branch
`feature/phase3-target-b`. Prepared under **D-26**: **no independent human
review exists, and D-20 is NOT satisfied.**

**This document reopens nothing.** 3.6-L-partial is **GRANTED and CLOSED**
(`PHASE3_36L_PARTIAL_EXIT.md` v1.1, **X-1** and **X-2**), and 3.3-L, 3.4-L,
3.5-L, 3.7-L and every synthetic exit stay reached on the records that granted
them. Nothing below revisits a figure, a limitation or a decision already
accepted.

## 1. The gap, in one paragraph

`PHASE3_SCOPE.md`'s 3.6 **L** column is *"reviewed, cited updates carrying
source, timestamp, confidence and validation status; nothing unverified affects
routing."* 3.6-L-partial delivers **everything but the update**: a real
GOV.UK item is fetched under a named permission, confined by A-7 egress,
validated, quarantined in a privilege-isolated family, listed to an
authenticated reviewer and decided, with the decision written as a P-5 record
and a `SecurityEvent` in one transaction — **and nothing written to the
knowledge layer, and nothing displayed**. **Full 3.6-L is exactly that one
missing step: the cited knowledge write.** Everything in §2 exists because of
it.

## 2. Remaining implementation work

| # | Work | Depends on |
|---|---|---|
| **W-1** | **The knowledge write itself**: on an approved review decision, write the reviewed fact to the knowledge layer with its citation, carrying **source, timestamp, confidence and validation status** (the scope's own four), append-only, and **never** touching feasibility | **A-1, A-2, A-3** |
| **W-2** | **The import boundary moves.** `src/review/` currently must not name a knowledge path at all — asserted at source level as **C-10**, and the ingestion package's `test_boundary.py` forbids `knowledge` and `memory` imports on the GOV.UK path. A knowledge write **breaks both assertions by design**, so they must be *narrowed deliberately* to one named writer rather than deleted | **A-3**, and a decision on where the writer lives |
| **W-3** | **The write's own isolation and privileges.** `data/knowledge/regulatory_facts.json` is a **file**, and the ingestion package writes no file (`test_boundary.py`, one narrow AD-1 §3.6 [P-6] exemption). A Phase 3 knowledge write therefore needs either a seam like the ledger's, or a store, or an owner amendment — **and `L-G1`/L-8's redistribution limit means the written text is itself a licensing question** | **A-2**, **A-4** |
| **W-4** | **`nothing unverified affects routing`, proved.** KP-1 already decided **P5 = No** and enforced it structurally through the non-feasibility `informational` rule type, proved over a 360-decision differential grid — **on `feature/phase1-kp1-knowledge`**. On a Phase 3 branch that proof does not exist, so the property must be re-proved here or the Phase 1 work must land first | **D-1** below |
| **W-5** | **The reviewer must be able to see what they approve.** Full 3.6-L writes *reviewed, cited* content; a reviewer who cannot read the content cannot review it. **L-G1 withholds it**, so W-5 is the display decision, not a coding task | **A-5** |
| **W-6** | **A second real event type, if `announcement` is in scope.** Gate 3 approves `govuk.bank_holidays` for **`bank_holiday` only** (**D-8**), and a bank holiday is a thin thing to cite. An announcement needs a **new Gate 3 decision** and, if the source is a web page, an extraction method | **A-6**, **P-2** |

## 3. Authorizations required, and none of them exists

| Ref | Authorization | State |
|---|---|---|
| **A-1** | **A knowledge-write authorization.** Gate 2 is **APPROVED** (6 December 2026, under D-26, `PHASE1_GATE2_DECISION_RECORD.md` v1.3) — but its **O-2 authorizes no implementation**: *"no knowledge write exists or may be built"*, and a write needs its own authorization. **This is the single hard blocker.** Gate 2 being approved is necessary and **not** sufficient | **DOES NOT EXIST** |
| **A-2** | **A 3.6-L authorization of its own**, slice by slice, as 3.3-L, 3.4-L, 3.5-L, 3.7-L and 3.6-L-partial each had (**P-4** of `PHASE3_36L_PREPARATION.md`) | **NOT WRITTEN** |
| **A-3** | **Approval to narrow C-10 and the ingestion import boundary** to one named writer. Both are *controls that currently assert the write is impossible*; relaxing a control is the owner's, never a refactor | **NOT REQUESTED** |
| **A-4** | **A storage decision for the write**, with any file-write exemption or privilege change it needs. The AD-1 §3.6 [P-6] spool exemption is **one named volume** and is not ours to widen | **NOT REQUESTED** |
| **A-5** | **D-1 resolved and L-G1 lifted**, so a reviewer may see the content — or an explicit decision that 3.6-L writes knowledge from content **no human read**, which would be worse than the current state and should be refused | **D-1 UNRESOLVED** |
| **A-6** | **A second Gate 3 decision**, if `announcement` is in scope: licence, terms, rate limits, retention, redistribution and scraping permissibility **per site** | **NOT STARTED** |
| **A-7** | **ScrapeGraphAI, or an alternative extraction method** — **C-13** with it — only if extraction is needed | **UNAPPROVED** |

## 4. Dependencies that are not Phase 3's to resolve

1. **E2-1 and E2-2 live on another branch.** KP-1 populated the knowledge base
   with **three** real, cited, `verified: true` facts and built a
   retrieval-quality measurement (precision@1 1.0, recall@3 1.0, groundedness
   1.0, **abstention accuracy 0.6**, recorded as a finding) — on
   **`feature/phase1-kp1-knowledge`**, commit `935b0bb`, **not here**.
2. **And the T-7 gate is why.** KP-1 was **reverted** from the Phase 3 branch
   under the owner's **Option B**: the **AD-6 T-7** protected-paths gate guards
   `src/`, `data/`, `outputs/` and `tests/` against the Phase 2 baseline and
   **failed correctly on both attempts** when Phase 1 work was pushed to a
   Phase 3 branch. **No T-7 exception was widened.** So a knowledge write on
   this branch touching `data/knowledge/` collides with T-7 **by design**.
   **That is a branching and gating decision before it is a coding one.**
3. **The knowledge base on *this* branch holds one fact, `verified: false`,
   whose own source field says "Not a real regulation."** A citation written
   against that base would cite nothing.
4. **AD-12 §6.2's `fx_rate` release** and the **second-reviewer rule** stay
   `[OPEN]` since 3.6-S. Recommend recording both as **out of 3.6-L's scope**
   rather than closing them for it — `K-6` already found the first irrelevant
   here.
5. **Retention stays unenforced**, and a knowledge record is the first thing in
   this project that would plausibly need it.

## 5. The shortest honest path

**Phase 1 first, then one Phase 3 slice.** In order:

1. **Land KP-1's knowledge content and measurement on a branch where a Phase 3
   write can see it**, which is a **branch and T-7 decision** (§4.2), not code.
2. **Write A-1**, the knowledge-write authorization, against that base.
3. **Resolve D-1 / W-5**: a reviewer must be able to read what they cite.
4. **Then A-2**, a bounded 3.6-L authorization: one event type, one source, one
   writer, append-only, feasibility untouched and re-proved (**W-4**).

**Not recommended:** pursuing `announcement` (**W-6**, **A-6**, **A-7**) in the
same slice. It multiplies the licensing and extraction questions and none of
them is needed to write one cited fact.

## 6. What stays true regardless

**No knowledge write exists or may be built.** **L-G1 stands**, so no GOV.UK
value is displayed. **Gates 1 and 4 stay CLOSED**; **Gate 3** covers **two
sources and two event types**; **Gate 2 is approved and authorizes nothing**.
**`ppoProjected` stays disabled.** **D-20 is NOT satisfied.** **No provider
request** is authorized — Z-6 and G-TS1 are spent and the interlock refuses
them by name. **Concurrent and scheduled fetching are PROHIBITED** until an
exclusive lock exists (**X-2**, exit record **L-3**). **No PR, no `main`
merge, no deployment.**
