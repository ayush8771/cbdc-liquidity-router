# Proposed bounded authorization — Phase 3.6-L-partial, S1 to S6

**Status: `[AUTHORIZATION PROPOSAL — NOT GRANTED. Decisions Z-1 to Z-10 are
undecided and await the owner. No code, migration, Compose file, flag,
allowlist or test changed. No request has been made to `www.gov.uk`.]` v1.0,
6 December 2026.** Branch `feature/phase3-target-b`. Prepared under **D-26**:
**no independent human review exists, and D-20 is NOT satisfied.**

Prepared under the owner's **D-6** of 6 December 2026, which approved the
**S1 to S6 scope, S2 before S3, with no implementation authorized**. This is the
**single consolidated authorization** that D-6 requires before any code exists.

**Inputs, all of which bind this document:**

| Record | What it fixes |
|---|---|
| `docs/PHASE3_GATE3_GOVUK_DECISION_PACK.md` **v1.2** | Gate 3 **APPROVED** for `govuk.bank_holidays`; **L-G1 to L-G8**; **D-1 UNRESOLVED**, display **BLOCKED** |
| `docs/PHASE3_36L_AD10_EGRESS_AMENDMENT_PROPOSAL.md` **v1.1** | **A-1, A-3, A-4 adopted**; **A-2 verified**; **§3.5.2 text still unapproved**; **G-E8** proposed |
| `docs/PHASE3_36L_S2_MIGRATION_PROPOSAL.md` **v1.1** | **S2-1/2/4/5 accepted as design**; **M-6 and S2-3 resolved**; **M-8 found** |

## 1. What this would authorize, and the bound on all of it

**Scope:** `govuk.bank_holidays`, the single URL
`https://www.gov.uk/bank-holidays.json`, event type **`bank_holiday` only**,
`provenance_class: real`, `scheduled`, **at most one fetch per day**, in the
**private development environment only**.

**Five bounds, each a term of the authorization:**

1. **No display.** **D-1 is unresolved**, so **L-G1 blocks every displayed
   value** and **L-G8** must be disclosed. S4's panel work from 3.3-L is **not**
   extended to this source, and no GOV.UK value reaches a dashboard.
2. **No knowledge write.** None exists in the code path, none may be added.
   **Gate 2 is approved but authorizes none** (its **O-2**).
3. **Inert by default.** `GOVUK_BANK_HOLIDAYS_ADAPTER` **off**, and
   `selected_records(allow_real=False)` **failing closed**. The **D-24 defaults
   are unchanged**: the generator and `GET /v1/latest` stay the service default.
4. **Nothing exposed.** **D-16.** No port published beyond host loopback.
   **Gate 4 stays CLOSED.**
5. **No new privilege beyond M-1 to M-7**, no trigger, no row-level security,
   and **`cbdc_retention` granted nothing**.

## 2. The slices, in the only order they may be done

| # | Slice | Content | Preconditions |
|---|---|---|---|
| **S1** | **Registry record** | `govuk.bank_holidays`, inert behind its flag plus `CBDC_INGESTION_SOURCES`, `egress_allowlist` naming one host, its own `gate3_decision_ref` (**L-G7**) | Gate 3 approved — **met** |
| **S2** | **Isolation** | **M-1 to M-7** in one migration, **plus M-8's read rewrite in the same change**, plus live privilege checks in the shape of 3.3-L's **101/101** | **Z-2** (statement capture), **Z-3** (M-8), **S2 proposal approved** |
| **S3** | **Intake boundary** | Admit a real envelope **from this one named source only**, every AD-4 §3.2 marker agreeing, derived as 3.4-L's S1 was. The stale *"Gate 3 is CLOSED"* comment in `validate.ts` is corrected **in this change** | **S2 applied and asserted live** |
| **S4** | **Adapter** | One URL, **≤1 fetch/day** (**L-G4**), strict validation with a **reported refusal** (**L-G3**), **no HTML parser** (**L-G5**), faults **T-1 to T-6** against a **local in-process injector** | S1 |
| **S5** | **Egress** | The second `internal` network and second unmodified `egress_proxy.py` instance, its own evidence run, **plus G-E8** | **AD-10 §3.5.2 approved** (**Z-1**) |
| **S6** | **End to end** | fetch → quarantine → human review → decision, through real Nginx, backend as `cbdc_app`, observed family on `cbdc_review_reader_observed`. Effect = **a P-5 record plus a `SecurityEvent` in one transaction** (3.6-S **D-6** option (i)) **and nothing else** | S1 to S5 |

**S2 before S3 is non-negotiable.** The isolation must exist before the intake
opens, or a real row lands in an unisolated table — the failure every exit
record since 3.4-S has refused. **S5 before any real fetch**: with no second
network there is no confined path, and an unconfined fetch is not permitted at
all.

## 3. What is resolved going in, so it is not rediscovered

* **M-6: grant nothing.** The writer uses `createMany`, needs no `RETURNING`
  and no conflict target. Subject to **Z-2**.
* **S2-3: a stale queue row is a stale display, not a defect.** `ReviewRecord`'s
  `@@unique([quarantineEventId])` refuses a second decision with a **409**. Read
  the decided set **after** the items; filter in application code.
* **A-2: the ECB egress records stay valid** — both checks are instance-scoped.
  **G-E8 changes that**, by design, and re-runs them.
* **D-10: a service-submitted item is reviewable.** The intake refuses the
  `reviewer` role outright, so no reviewer can decide their own submission. The
  limit is that separation is **principal-level, not person-level**.

## 4. Acceptance criteria

| # | Criterion |
|---|---|
| **C-1** | A default build mounts no GOV.UK path: the flag off, `selected_records(allow_real=False)` failing closed, asserted |
| **C-2** | **Live privilege checks**: `cbdc_app` cannot read `QuarantinedEventObserved` or the base table; `cbdc_review_reader_observed` cannot read the synthetic view and cannot `INSERT`, `UPDATE` or `DELETE` anywhere; `cbdc_retention` granted nothing; every 3.6-S behaviour unchanged, its **43/43** append-only checks included |
| **C-3** | The **generated insert statement** captured with `log: ["query"]` and asserted to carry **no conflict target** (**Z-2**) |
| **C-4** | Fault set **T-1 to T-6** against a **local in-process injector**, classification read from the adapter's own report |
| **C-5** | **≤1 fetch/day** asserted in code, as 3.3-L's **D-G3-7** ceiling is |
| **C-6** | An unrecognised key, division, date format or shape is a **reported fault**, never coerced, never silently dropped (**L-G3**) |
| **C-7** | **No HTML parser and no ScrapeGraphAI** present on the path, asserted at source level (**L-G5**) |
| **C-8** | A new egress check in the shape of the existing **22/22**: direct outbound impossible including to `www.gov.uk` itself, `CONNECT` refused off-list, ports 80 and 22 refused, no proxy variable, no credential — **plus G-E8 both ways** |
| **C-9** | **No displayed value anywhere**, asserted (**L-G1**, **D-1** unresolved) |
| **C-10** | **No knowledge write on the path**, asserted at source level |
| **C-11** | End to end on a real item, through real Nginx, with the approval's effect being a P-5 row and a `SecurityEvent` in one transaction and nothing else |
| **C-12** | Suites unchanged and green: backend `run-tests.mjs` **with `DATABASE_URL` set**, ingestion, Phase 1's **193**, `infra/scripts/tests`, import boundaries. Per the project's December 2026 pre-push rules, the backend integration suite is **SKIPPED without a database** and must not be reported as passing |

## 5. Explicit exclusions

**No** display of any GOV.UK value; **no** knowledge write; **no** second event
type (**D-8**); **no** `announcement` or `fx_rate` from this source; **no**
`ReviewRecord`/`ReviewerIdentity` split (**D-5**); **no** row-level security;
**no** retention enforcement; **no** second GOV.UK host or path; **no**
ScrapeGraphAI; **no** change to `SourceStatus`, the OpenAPI files, `ppoProjected`
or any D-24 default; **no** PR, merge or deployment; **no** exposure (**Gate 4**);
**no** load or latency work — **official exit criterion 9's figures stay
3.7-S's**.

## 6. Carried limitations, to be restated in the exit record

**L-G8** (attribution never retrieved, provenance external, Crown-copyright
requirement unknown); **D-1 unresolved**; principal-level separation only and
the **second-reviewer rule `[OPEN]`**; `ReviewRecord` and `ReviewerIdentity`
**unisolated**; **AD11-D5 closed for `ObservationEvent` and now
`QuarantinedEvent` only**; **retention unenforced**; **no capacity or latency
evidence** for these routes; a **deactivated reviewer cannot be re-enrolled**;
**AD-12 §6.2's `fx_rate` release stays `[OPEN]`** (irrelevant here — **K-6**);
**AD-10's catalogue gap**; the **stale-row-then-409** behaviour of §3; **the
response schema is unknown and the first fetch is evidence-gathering** (**D-9**);
and **D-20 is NOT satisfied**, the owner being the sole reviewer throughout.

## 7. Decisions needed

| Ref | Decision | Recommendation |
|---|---|---|
| **Z-1** | Approve **AD-10 §3.5.2** as an amendment, including **G-E8** and the re-run it forces | **APPROVE.** **S5 is blocked without it** |
| **Z-2** | Require the **generated statement captured live** (`log: ["query"]`) before **M-4** is applied, M-6's resolution being inferred and not observed | **REQUIRE IT.** Docker was unavailable here; this is the one step that turns §3's resolution into evidence |
| **Z-3** | Approve **M-8** — the two `quarantinedEvent` reads rewritten as **raw SQL against the views**, no Prisma `views` preview, shipping **in the same change** as the migration | **APPROVE.** Without it the migration breaks the running queue |
| **Z-4** | Approve the **S2 migration proposal v1.1** as the statement list (**M-1 to M-7**) | **APPROVE**, subject to **Z-2** |
| **Z-5** | Grant **S1 to S6** on §1's five bounds, in §2's order | **GRANT**, slice by slice, as 3.3-L and 3.4-L were |
| **Z-6** | Is **S4's first real fetch** inside this authorization, or does it need a named, separate permission as 3.3-L's **G-9** did? | **A SEPARATE PERMISSION.** 3.3-L authorized **one** fetch explicitly, and that is the precedent worth keeping: a provider contact should be a thing the owner says yes to by name |
| **Z-7** | Does the **observed review connection** need its own credential in `infra/env`? | **YES** (**S2-4**). No secret appears in any document |
| **Z-8** | Is **C-12's backend integration suite** required with a live `DATABASE_URL`? | **YES.** The project's own pre-push rule exists because that suite is skipped without one and has caught regressions `npm test` could not |
| **Z-9** | Does this slice run in **CI**? | **PARTLY, and say which.** The unit and privilege-shape tests yes; the egress check and the live end-to-end **no** — a developer-machine limitation, as 3.7-L's **L-13** records |
| **Z-10** | Does reaching **S6** count as **3.6-L**? | **NO** (**D-11**). A distinct bounded exit; full 3.6-L includes the cited knowledge update, for which **no authorization exists** |

**Nothing is authorized by this document.** No code, migration, Compose file,
flag, allowlist or test changed; **no request has been made to `www.gov.uk`**
and none may be before **Z-5** and, on **Z-6**'s recommendation, a named fetch
permission. **Gates 1 and 4 stay CLOSED**, Gate 3 covers **two sources and two
event types**, **Gate 2 authorizes no knowledge write**, **`ppoProjected` stays
disabled**, **display stays blocked by L-G1**, and **D-20 is NOT satisfied**.
