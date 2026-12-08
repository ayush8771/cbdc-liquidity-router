# OpenAPI formal approval pack — `app.v1.yaml` and `inference.v1.yaml`

**Status: `[DECIDED, 8 December 2026 — D-F7: the owner accepts both files as
the OWNER'S NORMATIVE CANDIDATES, subject to all mandatory independent
sign-offs. Those sign-offs (Dev A, Dev B, Dev C) have NOT occurred and are not
claimed, so Phase 2 M0 is NOT closed and the contract stays authoritative where
the two differ. No file under contracts/openapi/ was modified.]` v1.1,
8 December 2026.** Prepared under **D-26: no independent human review of
this document exists, and D-20 is NOT satisfied.**

This is the last open part of **Phase 2 M0**. Approval was assigned to **Dev A,
Dev B and Dev C** — three people who do not exist under **D-26** — so the only
decidable question is whether the owner adopts the files alone, with that
disclosure, or leaves them DRAFT.

**No file under `contracts/openapi/` is modified by this work.** That path is
protected by the AD-6 **T-7** gate, and nothing here needed a change to it: the
reconciliation below found **no** difference to fix.

---

## 1. What was reconciled, and the result

| # | Question | Method | Result |
|---|---|---|---|
| 1 | Do the fixtures still validate against the schemas? | `python infra/scripts/check_contracts.py` | **`89 fixtures, 2 OpenAPI documents: OK`**, exit 0, 8 December 2026 |
| 2 | Does `app.v1.yaml` declare **exactly** the paths the backend registers? | new test, `infra/scripts/tests/test_openapi_implementation.py`, against the implementation's own `API_ROUTES` and `AUTH_ROUTES` tables in `services/backend/src/app.ts` | **Exact match.** No path declared but unregistered; none registered but undeclared |
| 3 | Does each path declare **exactly** the methods the backend registers? | same test | **Exact match**, `:id` read as `{id}` |
| 4 | Is the Phase 3 `/api/rt/v1/*` surface absent from the Phase 2 specification? | same test | **Absent, and now asserted.** The five `/api/rt/v1/*` route groups are default-off and governed by the Phase 3 records, not by Phase 2's contract |
| 5 | Do both documents carry the same version? | same test | **0.4.0** in both |

**Why question 2 needed a test rather than a reading.** `check_contracts.py`
proves the fixtures match the schemas, which is a statement about *shapes*. A
route added without a specification entry has no fixture either, so it is
invisible to that checker — the one kind of drift a fixture cannot catch. The
new test closes it, in the suite that already runs in CI.

## 2. What makes the normative label defensible

The mechanical guarantee that a normative label implies **already exists**:
`infra/scripts/check_contracts.py` runs in CI and fails the build on
disagreement between the specification and the fixtures, and as of this work the
surface is checked against the implementation as well. What is missing is only
the label.

## 3. What stays open, and must be disclosed either way

| Open item | Where | Effect |
|---|---|---|
| The **response-size limit** on inference responses | `PHASE2_STATUS.md` | unspecified; no limit is declared in either document |
| **AD11-D8's provisional `AuditLog` `action` / `outcome` values** | AD-11; `PHASE3_AD10_THREAT_MODEL.md` §6.2 | the value sets are provisional, and AD-10's catalogue gap stays open |
| **Q20** — the fixture-backed mock mode is deferred | contract §10 | `INFERENCE_MODE=mock` returns **503** on every inference-backed route; the fixtures under `contracts/fixtures/inference/` are **not loaded** by the backend |
| **`ppoProjected` is disabled** | Gate 1 | the specification describes the policy; `GET /api/v1/meta` reports `enabled: false`, and an analyst receives **409 `POLICY_DISABLED`** |
| **D-20 unsatisfied** | D-26 | no independent reviewer approved either file, whichever option is taken |

## 4. The decision — DECIDED, 8 December 2026

> **D-F7, the owner's decision, recorded verbatim.**
>
> *"Accept the verified OpenAPI specifications as the owner's normative
> candidates, subject to all mandatory independent sign-offs. Do not claim those
> reviews occurred."*
>
> **What that means exactly.** `contracts/openapi/app.v1.yaml` and
> `contracts/openapi/inference.v1.yaml` (**0.4.0**) are the **owner's normative
> candidates** on §1's reconciliation. They are **not approved
> specifications**: the mandatory sign-offs by **Dev A, Dev B and Dev C**
> (arch §10) **have not occurred**, none is claimed anywhere, and **D-20 is not
> satisfied**. `docs/PHASE2_API_CONTRACT.md` **v0.4 remains authoritative where
> the two differ**, and any difference remains a bug in the OpenAPI file.
>
> **Conditions, all holding as of this decision:** `check_contracts.py` green
> (`89 fixtures, 2 OpenAPI documents: OK`); the surface test green; §3's open
> items disclosed. **Phase 2 M0 stays OPEN** — its remaining part is an
> **independent-review blocker**, not an owner decision.
>
> **Recorded in:** `contracts/README.md`, `docs/PHASE2_STATUS.md` (the contract
> authority note, the M0 row, §5's artefact list and the awaiting-sign-off
> line).

### 4.1 The options as they were put, for the record

> **D-F7 option (a) — adopt as normative.** `contracts/openapi/app.v1.yaml` and
> `contracts/openapi/inference.v1.yaml` (**0.4.0**) are **adopted as normative
> by the project owner**, with the disclosure that **no independent reviewer
> approved them (D-26; D-20 unsatisfied)**. `docs/PHASE2_API_CONTRACT.md` v0.4
> **remains authoritative where the two differ**, and any difference remains a
> bug in the OpenAPI file, enforced by `infra/scripts/check_contracts.py`.
> **Conditions:** `check_contracts.py` and
> `test_openapi_implementation.py` green on the release commit; §3's open items
> disclosed in the release notes. This closes **Phase 2 M0**.

> **D-F7 option (b) — stay DRAFT.** They stay **DRAFT** for the pilot;
> `PHASE2_API_CONTRACT.md` v0.4 remains the sole normative definition, and this
> is disclosed in the release notes. **Phase 2 M0 stays open.**

**Recommendation: (a).** A deployed pilot's consumers read the machine-readable
specification, and shipping one labelled *"DRAFT, not independently normative"*
while the real contract is a Markdown document is a defect the consumer
discovers at the worst moment. The reconciliation in §1 is the evidence that
the label would be true.

**The status notes have been updated to match the decision**, in
`contracts/README.md` and `PHASE2_STATUS.md`, and each says in terms that the
independent sign-offs have **not** occurred.

## 5. What this document does not claim

- It **changes no contract file**: nothing under `contracts/openapi/` was modified.
- It does **not** claim any independent review. **No Dev A, Dev B or Dev C
  sign-off exists**, and the owner's acceptance is explicitly **not** a
  substitute for one.
- It is **not an independent review**: **D-26**, **D-20 unsatisfied**.
- It **opens no gate** and activates no policy. Gate 1 stays CLOSED and
  `ppoProjected` stays disabled.
