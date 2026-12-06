# Phase 3.6-L preparation — NOT AUTHORIZED, NOT STARTED

**Status: `[PREPARATION — 3.6-L is NOT authorized and no code exists]`. v1.0,
6 December 2026.** Branch `feature/phase3-target-b`. Prepared under **D-26**:
**no independent human review of this document exists, and D-20 is NOT
satisfied.**

**This is preparation, not an authorization.** It names what 3.6-L would be,
what blocks it, and which decisions are the owner's. **No code, test, schema,
privilege, migration, flag or document of 3.6-L's own is written**, and nothing
here starts a milestone. **All knowledge writes stay disabled: Gate 2 is
CLOSED** (`docs/PHASE3_GATE2_READINESS.md`).

> **Dated correction, 6 December 2026, after Gate 2 was decided.** **Gate 2 is
> APPROVED**, under **D-26**, on `docs/PHASE1_GATE2_DECISION_RECORD.md` v1.3
> (branch `feature/phase1-kp1-knowledge`, commit `5d8af33`), expressly accepting
> its limitations **L-1 to L-9**, including that **C-3.5 is PARTLY MET** and that
> **D-20 is NOT satisfied**. **Nothing else below changes, and no conclusion
> moves.** Gate 2's approval **authorizes no implementation** (its **O-2**), so
> **no knowledge write exists or may be built**, and a knowledge write still
> needs **its own authorization**. Where a line below reads "Gate 2 is CLOSED"
> as a reason, read "**no knowledge write is authorized**", which is still true.
> Historical exit and grant records are **not** rewritten: each was accurate
> when granted, and this correction applies to the forward-looking documents.

## 1. What 3.6-L is, per the approved scope

`docs/PHASE3_SCOPE.md` line 697, the 3.6 row, **L** column: *"reviewed, cited
updates carrying source, timestamp, confidence and validation status; nothing
unverified affects routing."*

So 3.6-L is the live counterpart of 3.6-S: a **real** announcement or bank
holiday, from an approved provider, held in quarantine, reviewed by a person,
and — **only if Gate 2 has passed** — written to the knowledge layer with its
citation. 3.6-S built and reached the whole flow on synthetic items, with the
knowledge write deliberately absent.

## 2. The three blockers, each measured

### B-1 — No approved source can supply an item the queue would accept

This is the blocker that matters most, and it is structural rather than a
matter of effort.

* **Gate 3 approves `fx_rate` only.** `docs/PHASE3_GATE3_APPROVAL.md` line 40:
  *"**`fx_rate` only.** `economic_indicator`, `announcement` and `bank_holiday`
  are **not approved** for this provider."*
* **The review intake accepts `announcement` and `bank_holiday` only**, and
  never `fx_rate` (`services/backend/src/review/validate.ts`, its header and
  §6.2 of AD-12, whose `fx_rate` release stays `[OPEN]`).

The two sets are **disjoint**. There is therefore **no real item in existence
that an approved provider may supply and this queue may admit.** 3.6-L needs a
**second Gate 3 decision**, for an announcement or holiday provider, with its
own licence, terms, rate-limit and retention analysis — and **ScrapeGraphAI,
the tool the scope names for that extraction, is still unapproved** along with
**C-13**.

### B-2 — The intake refuses a real envelope by construction

`services/backend/src/review/validate.ts`:

```
  if (body.provenance_class !== "synthetic") errors.push('provenance_class: must be "synthetic"');
```

with the two lines above it requiring `source.source_url === null` and
`source.gate3_decision_ref === null`. A real envelope fails all three. Admitting
one is an **authorized change to the trust boundary**, of exactly the kind
3.4-L's S1 was for the observation path, and it must be derived the same way:
one source, named in code, with every AD-4 §3.2 marker agreeing.

*(A note for whoever implements it: the comment on that line reads "Gate 3 is
CLOSED", which has been **stale since 5 December 2026** — Gate 3 is approved for
one source. The behaviour is still correct, because that source's event type is
not one this queue accepts. The comment should be corrected **in the change that
touches the file**, not before: no 3.6-L code is authorized today.)*

### B-3 — Gate 2 is CLOSED, and three of its four evidence items are unmet

`docs/PHASE3_GATE2_READINESS.md` measures them: the knowledge base holds **one
fact, `verified: false`, explicitly "Not a real regulation"**; there is **no
retrieval-quality measurement**; and **P5 is undecided**. The scope's own
ordering (line 726) is that **3.6 is last to reach its live exit**, because
Gate 2 needs Phase 1 knowledge population.

**Consequence for planning:** 3.6-L **cannot be completed** until Gate 2
passes. It *can*, in principle, be split so that everything up to the human
decision is done while the write stays absent — but that is a decision for the
owner (§4, D-3), not an assumption this document makes.

## 3. What 3.6-L would need, in order

| # | Prerequisite | State |
|---|---|---|
| **P-1** | A **second Gate 3 decision** for an announcement or bank-holiday provider, with licence, terms, rate limits, retention and redistribution analysed, and scraping permissibility decided **per site** | **NOT STARTED.** No candidate provider has been named |
| **P-2** | **ScrapeGraphAI approved**, or an alternative extraction method chosen, if extraction is needed at all | **UNAPPROVED** (and **C-13** with it) |
| **P-3** | **Gate 2 passed**, for the knowledge write — or an owner decision that 3.6-L stops short of it | **CLOSED**; see B-3 |
| **P-4** | An **authorization of its own**, slice by slice, before any code — as 3.3-L, 3.4-L and 3.5-L each had | **NOT WRITTEN** |
| **P-5** | **AD-12 §6.2's `fx_rate` release** resolved, or recorded as out of 3.6-L's scope | **`[OPEN]`** |
| **P-6** | An **approved AD-1 component view** for whatever components it adds | AD-1 Part 2 v0.7 covers 3.2–3.7; a new component would need its own |
| **P-7** | The **second-reviewer rule** and the quarantined-FX release workflow, both `[OPEN]` since 3.6-S (its **L-5**) | **`[OPEN]`** |

## 4. The decisions that are the owner's

None is taken here, and none is urgent except **D-4**, which costs nothing.

| Ref | Decision | Recommendation |
|---|---|---|
| **D-1** | Is 3.6-L pursued **now**, or deferred until Gate 2's E2-1 (real cited facts) is done as Phase 1 work? | **Defer.** B-1 and B-3 both need work outside Phase 3, and the scope already places 3.6 last |
| **D-2** | Which provider is the candidate for the second Gate 3 decision? | No recommendation: it is a licensing question, not a technical one |
| **D-3** | May 3.6-L be split — quarantine, review and decision on a **real** item, with **no knowledge write** — so it can proceed before Gate 2? | **Plausible and bounded**, and it mirrors how 3.3-L to 3.5-L were split. It still needs P-1, P-2 and P-4 |
| **D-4** | Will the owner write the **P5** decision now (does a live knowledge update ever affect feasibility)? | **Yes, and it is free.** The proposed default — **no** — matches every approved record, and it removes one of Gate 2's four unmet items |
| **D-5** | Does Gate 2 require AD-12 §6.2's `fx_rate` release clause to be closed first? | Recommend **no**: it concerns an FX value's release, not a knowledge write |

## 5. What stays true regardless

* **No automatic knowledge write exists or may be built. Gate 2 is CLOSED**, and
  a review decision writes a P-5 record and a superseding event — never
  knowledge (3.6-S **D-7**).
* **Gate 1 stays CLOSED and `ppoProjected` stays disabled.** Its **D-19
  technical review and D-20 second-reviewer rule are outstanding** — **G1-8** in
  `docs/PHASE3_GATE1_APPROVAL.md`, with the reviewer checklist prepared in
  `docs/PHASE3_GATE1_REVIEW_HANDOFF.md`. Under **D-26** the owner is the sole
  reviewer, so **D-20 is not satisfiable as the project stands and is not
  claimed**; satisfying it needs a person who is not the approver.
* **Gate 4 stays CLOSED**, so nothing is exposed beyond the private
  environment, and **Gate 3 covers one source and one event type**.
* **A-4 forbids knowledge as a PPO input**, whatever Gate 2 decides.
* **Real observed data must not be admitted** anywhere AD11-D5 privilege
  isolation is absent — which is every table but `ObservationEvent`.
