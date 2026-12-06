# Gate 2 — the approval path, and what D-20 does and does not block

**Status: `[GOVERNANCE ANALYSIS — Gate 2 is NOT approved and this document does
not approve it]`. v1.0, 6 December 2026.** Branch
`feature/phase1-kp1-knowledge`. Prepared under **D-26**: **no independent human
review of this document exists, and D-20 is NOT satisfied.**

The question: **can Gate 2 be approved at all**, given that KP-2's blocker list
names D-20 as something no automated work can close? The answer is **yes, and
without waiving anything** — but only because of a distinction that is easy to
get wrong, so it is set out from the approved text rather than asserted.

## 1. What the approved text actually says

**D-20**, `PHASE3_SCOPE.md` line 124, verbatim:

> **Second-reviewer rule:** when the accountable approver is also the lead of
> the work under review, at least one other team member reviews it before the
> decision.

**D-26**, line 130, verbatim:

> **Solo development mode.** The project owner is the sole reviewer and
> approver; **D-20's second-reviewer rule is not satisfiable and is not
> claimed**, and D-23's reviewer assignments are superseded for future reviews
> and kept as history. Documents approved this way state that **no independent
> human review** exists.

**D-26 §1.1**, `PHASE3_D26_SOLO_GOVERNANCE.md`, verbatim:

> It does not pass a gate, lower an exit criterion, or authorize exposure
> beyond the private development environment (D-16). An **external security
> review remains a genuine precondition for Gate 4**; solo self-approval cannot
> substitute for it there.

**Gate 2's own evidence list**, `PHASE3_SCOPE.md` §5, verbatim and complete:

> **Evidence:** a knowledge base populated with real, cited facts (a Phase 1
> item); a retrieval-quality measurement, since none exists; the review-queue
> design (AD-12); and a written decision on P5.

## 2. The distinction that decides it

**Gate 4 has a named precondition that a second person must satisfy. Gate 2
does not.**

* D-26 §1.1 names **one** thing solo approval cannot substitute for: the
  **external security review**, and it names it **"for Gate 4"**.
* Gate 2's evidence list is **four items**, every one of them a document or a
  measurement. **"Independent review" is not among them.**
* D-20 is a **process rule about how an approval is taken**, not a Gate 2
  evidence item. Under **D-26** the project has **already decided, in writing
  and in advance**, that this rule is **not satisfiable and is not claimed**.

So approving Gate 2 under D-26 is **not a waiver**, and especially not a new
one invented for Gate 2: it is the project's **standing, recorded governance
mode**, applied to a gate whose evidence list that mode does not touch. Every
gate and milestone decision this project has taken since 3 December 2026 — 3.3-S
through 3.7-L, Gate 3 for the ECB — was taken exactly this way.

**What would be illegitimate**, and is not proposed: calling the test suite, the
adversarial pass or the GStack review "independent review"; recording D-20 as
*satisfied*; or omitting the statement that no independent human review exists.
**A mechanical check is not human review**, which D-26 says in terms.

## 3. The proposed path, in order

| # | Step | State |
|---|---|---|
| **1** | The four **evidence items** exist | **DONE.** `docs/PHASE1_KP2_RESULTS.md` §8 |
| **2** | A **Gate 2 decision record** is written, on AD-13 §3.1's template, stating the evidence, the non-claims, the limitations, and **in terms** that D-20 is not satisfied and that no independent human review exists | **NOT WRITTEN.** It is the owner's own record and the next step |
| **3** | The owner **decides** Gate 2, accepting the limitations as part of the grant | **AWAITING THE OWNER.** Nothing automated can do this step, and nothing here should be read as doing it |
| **4** | Scope §5's "no feasibility effect from dated or corridor-scoped facts without an approved environment change" is **asserted, not assumed** | **DONE and now mechanically enforced** — see §4 |

## 4. The one approved-text condition that was nearly missed

Gate 2's **`[APPROVED]`** line is not only the evidence list. It also requires:

> The A-4 rules, the cap-sync test, and **no feasibility effect from dated or
> corridor-scoped facts without an approved environment change**.

All three now hold, and two of them are newly provable:

* **A-4 — knowledge is never a PPO input:** enforced by an **AST walk** over
  `src/envs`, `src/training` and `src/models` (KP-2 C-2.3).
* **The cap-sync test:** the knowledge cap still equals the generator's
  `MAX_REGULATORY_TRANSFER_USD`, asserted directly (C-2.4).
* **No feasibility effect from dated or corridor-scoped facts:** the
  `legacy_constraints()` guard still **refuses** a dated or corridor-scoped
  **cap or restriction** — that is the approved condition, and KP-2's fix
  deliberately preserved it while stopping a dated *informational* fact from
  breaking the constructor.

## 5. What this does not do

It does not approve Gate 2, pass any gate, authorize 3.6-L, or lower any
criterion. **Gates 1, 2, 3 (beyond one source) and 4 stay as they were.** It
records a path and the text that path rests on, so the owner can take the
decision knowing exactly which rule is unsatisfied and why that is not an
obstacle **for this gate** while remaining one for **Gate 4**.
