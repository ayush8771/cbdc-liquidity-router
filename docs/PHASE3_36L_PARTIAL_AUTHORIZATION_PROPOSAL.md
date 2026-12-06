# Proposed bounded authorization — Phase 3.6-L-partial, S1 to S6

**Status: `[GRANTED except Z-2's successor work. Z-1, Z-3, Z-4, Z-5, Z-6, Z-7,
Z-8, Z-9 and Z-10 are all DECIDED; S1, S2 and S5 are IMPLEMENTED; S4 is
DEFERRED under F-2(c); S3 stays BLOCKED until S2 is applied and verified in its
target environment. 3.6-L-partial is NOT reached. v1.1 adds §2.1's start-now split, folds
G-E8 into the specification, and makes M-6's live capture and M-8's atomicity
preconditions rather than follow-ups. No code, migration, Compose file, flag,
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
| `docs/PHASE3_36L_AD10_EGRESS_AMENDMENT_PROPOSAL.md` **v1.1** | **A-1, A-3, A-4 adopted**; **A-2 verified**; **§3.5.2 text still unapproved**; **G-E8 is now a control in §3.5.2**, with cross-host tests both ways |
| `docs/PHASE3_36L_S2_MIGRATION_PROPOSAL.md` **v1.1** | **S2-1/2/4/5 accepted as design**; **S2-3 resolved**; **M-6 PROVISIONAL** with **V-M6-1 to V-M6-4** gating M-4; **M-8** with atomicity requirements **A-M8-1 to A-M8-3** |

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

### 2.1 What can start now, and what cannot

**Three slices are startable the moment Z-5 is granted. Three are not, and each
is blocked by a named thing rather than by caution.**

| Slice | Startable on Z-5 alone? | Blocked by |
|---|---|---|
| **S1** registry record | **YES** | nothing. Inert by default, no network, no database |
| **S4** adapter | **YES** | nothing — **provided no real request is made.** Its faults are a **local in-process injector**, and **Z-6**'s named fetch permission is what stands between it and the provider. **S4's code may exist and be tested before S5 exists**, because with no second network there is no path out at all |
| **S2** isolation | **NO** | **Z-2 / V-M6-1 to V-M6-4** (the live statement capture, which needs a database and **Docker, unavailable on the machine this was prepared on**) and **Z-3 / M-8** |
| **S3** intake boundary | **NO** | **S2 complete, applied, roles applied and verified live** (**A-M8-3**) |
| **S5** egress | **NO** | **Z-1** — the AD-10 §3.5.2 amendment including **G-E8** |
| **S6** end to end | **NO** | S1 to S5, and **Z-6**'s named first-fetch permission |
| **The first real fetch** | **NO** | **Z-6**, a **separate named permission**, as 3.3-L's **G-9** was |
| **Any display** | **NEVER, in this slice** | **D-1** unresolved, **L-G1**. Not a sequencing matter — out of scope |

**So the practical answer: S1 and S4 can begin on Z-5; S2 cannot begin until a
database is available and M-8 is approved; and nothing touches the provider
until Z-1, S5 and Z-6 all exist.**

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
| **C-3** | **V-M6-1 to V-M6-4**: the **shipped** `quarantine()` path run with `log: ["query"]` against a live PostgreSQL, the statement **asserted** to carry `ON CONFLICT DO NOTHING`, **no conflict target** and **no `RETURNING`**, **before M-4 is applied**. A printed statement nobody asserts is not evidence |
| **C-3a** | **A-M8-1 to A-M8-3**: M-8's reads and the migration in **one change**; `db-roles.sql` applied after it and **`verify-db-roles.mjs` green before the services restart** (**AD-8 §8.3.1**); **S2 verified live before any S3 code lands** |
| **C-4** | Fault set **T-1 to T-6** against a **local in-process injector**, classification read from the adapter's own report |
| **C-5** | **≤1 fetch/day** asserted in code, as 3.3-L's **D-G3-7** ceiling is |
| **C-6** | An unrecognised key, division, date format or shape is a **reported fault**, never coerced, never silently dropped (**L-G3**) |
| **C-7** | **No HTML parser and no ScrapeGraphAI** present on the path, asserted at source level (**L-G5**) |
| **C-8** | A new egress check in the shape of the existing **22/22**: direct outbound impossible including to `www.gov.uk` itself, `CONNECT` refused off-list, ports 80 and 22 refused, no proxy variable, no credential |
| **C-8a** | **G-E8 both ways, six assertions**: each instance proves **direct outbound to the other provider is impossible**, **`CONNECT` to it is refused `403`**, and **its own host is still admitted through its own proxy**. Counts move **22 → 25** and **23 → 26**; the existing records stay valid for the configuration they were taken on, and each check names the instance it ran in |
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
| **Z-1** | **[GRANTED, 6 December 2026]** Approve **AD-10 §3.5.2** as an amendment, including **G-E8** and the re-run it forces | **GRANTED.** §3.5.2 is written into `PHASE3_AD10_THREAT_MODEL.md` and **S5 is implemented**; the live evidence run needs Docker and has **not** been taken |
| **Z-2** | **[GRANTED — MET 6 December 2026]** Require **V-M6-1 to V-M6-4** — the shipped path's generated statement captured live and **asserted** — before **M-4** is applied, **M-6 staying PROVISIONAL until then** | **REQUIRE IT.** Docker was unavailable here, so this is the one step that turns inference into evidence. **No privilege is granted "just in case" while it is open** |
| **Z-3** | **[GRANTED, 6 December 2026 — IMPLEMENTED]** Approve **M-8** — the two `quarantinedEvent` reads rewritten as **raw SQL against the views**, no Prisma `views` preview — with **A-M8-1 to A-M8-3**: one change, `verify-db-roles.mjs` green before restart, and **S2 verified live before any S3 code** | **APPROVE.** Without it the migration breaks the running queue, and without A-M8-3 the intake could open onto a half-built isolation |
| **Z-4** | **[GRANTED — IMPLEMENTED]** Approve the **S2 migration proposal v1.1** as the statement list (**M-1 to M-7**) | **APPROVE**, subject to **Z-2** |
| **Z-5** | **[GRANTED, 6 December 2026 — implementation authorized for S1, S4 and, under Z-1, S5]** Grant **S1 to S6** on §1's five bounds, in §2's order, with **§2.1's split**: **S1 and S4 may start immediately**, the rest on their named prerequisites | **GRANT**, slice by slice, as 3.3-L and 3.4-L were |
| **Z-6** | **[GRANTED — a separate permission]** Is **S4's first real fetch** inside this authorization, or does it need a named, separate permission as 3.3-L's **G-9** did? | **A SEPARATE PERMISSION.** 3.3-L authorized **one** fetch explicitly, and that is the precedent worth keeping: a provider contact should be a thing the owner says yes to by name |
| **Z-7** | **[GRANTED — YES, IMPLEMENTED]** Does the **observed review connection** need its own credential in `infra/env`? | **YES** (**S2-4**). No secret appears in any document |
| **Z-8** | **[DECIDED — YES]** Is **C-12's backend integration suite** required with a live `DATABASE_URL`? | **YES.** The project's own pre-push rule exists because that suite is skipped without one and has caught regressions `npm test` could not |
| **Z-9** | **[DECIDED — unit and privilege checks in CI]** Does this slice run in **CI**? | **PARTLY, and say which.** The unit and privilege-shape tests yes; the egress check and the live end-to-end **no** — a developer-machine limitation, as 3.7-L's **L-13** records |
| **F-2** | **[DECIDED, 6 December 2026 — option (c)]** A real source must declare `timestamp_basis: published`, and the provider documents none | **DEFER S4** until the actual response schema is verified. **No invented timestamp and no relaxed control.** So S4 now waits on **Z-6**'s named fetch permission, and **S4's order moves after S5** |
| **Z-10** | **[DECIDED — NO]** Does reaching **S6** count as **3.6-L**? | **NO** (**D-11**). A distinct bounded exit; full 3.6-L includes the cited knowledge update, for which **no authorization exists** |

**Nothing is authorized by this document.** No code, migration, Compose file,
flag, allowlist or test changed; **no request has been made to `www.gov.uk`**
and none may be before **Z-5** and, on **Z-6**'s recommendation, a named fetch
permission. **Gates 1 and 4 stay CLOSED**, Gate 3 covers **two sources and two
event types**, **Gate 2 authorizes no knowledge write**, **`ppoProjected` stays
disabled**, **display stays blocked by L-G1**, and **D-20 is NOT satisfied**.
