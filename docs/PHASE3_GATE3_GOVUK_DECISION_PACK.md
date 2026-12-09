# Gate 3 decision pack — GOV.UK Bank Holidays, and a 3.6-L slice with no knowledge write

**Status: `[DECIDED — Gate 3 is APPROVED for govuk.bank_holidays. D-2 to D-11
are decided; D-1 was RESOLVED on 7 December 2026 as L-G1′ — see the correction
below]`. v1.3, 8 December 2026.** Branch `main`. Decided under **D-26**: **no
independent human review exists, and D-20 is NOT satisfied.**

> **Dated correction, 8 December 2026 — D-1 is RESOLVED; nothing else below
> moves.** Every statement in this pack that reads *"D-1 is UNRESOLVED"* was
> true when written and is **superseded** by the owner's resolution of
> 7 December 2026, recorded in `PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` v3.0 §2,
> item **A-3 / W-5**, on the owner's own OGL evidence. The condition became
> **L-G1′**: the observed payload is released to an **authenticated reviewer**
> carrying the exact OGL v3.0 attribution, the licence link and the
> non-endorsement statement, **fail-closed** — and **dashboard display of a
> GOV.UK value remains BLOCKED**. The dashboard path is untouched.
>
> **L-G8 is CLOSED, and this corrects an earlier version of this note.** On
> 7 December 2026 the owner supplied the **official licence text itself**, now
> archived in-repo as durable artefacts and read by this project:
> `docs/phase3-evidence/d1_ogl/open_government_licence_v3.pdf`
> (SHA-256 `d4ad33ee…fdd32`) and `govuk_terms_and_conditions.pdf`
> (SHA-256 `91e26415…54e0b`) — both digests **re-computed from disk on
> 8 December 2026 and matching**. That is the closure route **L-G8 itself
> named**. The required attribution is the licence's own default statement,
> quoted verbatim — *"Contains public sector information licensed under the
> Open Government Licence v3.0."* — the Crown-copyright question is answered,
> and **no source-specific restriction beyond attribution and non-endorsement
> was found**. The authoritative record is
> `PHASE3_36L_D1_LICENSING_EVIDENCE.md` **v1.1**, decisions **D1-A, D1-B and
> D1-C** all approved under **D-26**. Any statement that the licence text is
> **UNREAD** predates that evidence and is superseded.
> **L-G2 to L-G7 and W-1 are unchanged.** Gate 3 remains approved for **this
> one source and the one event type `bank_holiday`**, in the **private
> development environment only**. No allowlist, privilege, schema or default
> changed, and **Gate 2's and Gate 4's status is not touched by this
> correction**.
>
> **Project-level reconciliation (same date).** Gate 3 is now approved for
> **two** sources, each with one event type: **`ecb.fx.reference` / `fx_rate`**
> (`PHASE3_GATE3_APPROVAL.md` v1.0, 5 December 2026) and
> **`govuk.bank_holidays` / `bank_holiday`** (this pack, 6 December 2026). Any
> record that says Gate 3 covers "one source and one event type" predates the
> second approval.

> **Owner decision, 6 December 2026 (v1.2).** The owner **approved D-2 and D-3**
> (Gate 3 for `govuk.bank_holidays` on §2's scope, under **L-G1 to L-G8** and
> **W-1**, with **D-1 UNRESOLVED and display BLOCKED**), **D-4** (the §4.2
> isolation design, **as a design only**), **D-5** (`ReviewRecord` and
> `ReviewerIdentity` stay **unsplit**, recorded as an accepted limitation),
> **D-6** (the **3.6-L-partial S1 to S6 scope**, **S2 before S3**, **with no
> implementation authorized**) and **D-7** (the **separate proxy design**, with
> the **AD-10 §3.5.1 amendment** and the **database migration proposal** to be
> prepared). **D-8 YES, D-9 YES, D-10 resolved in code, D-11 NO** stand as
> recommended.
>
> **What this approval does NOT authorize, in terms:** no code, no endpoint
> fetch, no request of any kind to `www.gov.uk`, no allowlist change, no
> migration applied, no privilege, role, schema or trigger change, no PR, no
> merge, no deployment, and **no 3.6-L implementation**. The implementing
> milestone needs **an authorization of its own**, and **S5 needs D-7's AD-10
> amendment and S2 needs its migration proposal, both approved, first**.
> **Gates 1 and 4 stay CLOSED**; **Gate 2 is approved but authorizes no
> knowledge write** (its **O-2**); **`ppoProjected` stays disabled**; and
> **D-20 is NOT satisfied** — the owner is the sole reviewer of every document
> in this pack.

**Owner decisions of 6 December 2026 that this pack is built on:** **G-1
approved** (take the candidate forward), **G-2: a separate proxy and `internal`
network**, **G-3 accepted** (admitting `www.gov.uk` does not contradict
refusing K-5, the purposes differing).

**No provider data request was made and none is possible from this document.**
`https://www.gov.uk/bank-holidays.json` has **never been fetched**. **No code,
migration, privilege, role, schema, flag, allowlist or test changed.** **Gates
1, 2 and 4 stay CLOSED**, Gate 3 stays approved for **one source and one event
type**, **`ppoProjected` stays disabled**, **no knowledge write exists or may be
built**, and **3.6-L stays unauthorized and not started**.

> **v1.1, 6 December 2026 — the OGL attribution wording, and what changed.**
> A candidate attribution string was supplied to this document from **external
> research by another AI assistant (ChatGPT)**, with the licence URL. It is
> recorded in §6.1 as **externally sourced and NOT independently retrieved**.
> **It is not an owner attestation and must not be read as one**; the owner has
> expressly declined to attest it. The licence text itself was **re-fetched on
> 6 December 2026 and returned HTTP 403 for a seventh time**, so **W-1 and D-1
> stand UNRESOLVED**. **L-G8 is added** and **L-G1 is amended** so that display
> stays **strictly blocked** until the wording is adequately verified from the
> licence itself. **V-5 is strengthened**: three GOV.UK pages were re-read at
> HTTP 200 and **none supplies attribution wording**. Nothing else in this pack
> changes; **every decision stays undecided**, and **no implementation,
> endpoint fetch, allowlist change, PR, merge or 3.6-L is authorized**.

Evidence base, not repeated: `docs/PHASE3_GATE3_CANDIDATE2_GOVUK_EVALUATION.md`
(**V-1 to V-11**, **R-1 to R-9**), `docs/PHASE3_K5_EGRESS_ANALYSIS.md`,
`docs/PHASE3_K7_CALENDAR_SOURCE_RESEARCH.md`.

> **Dated correction, 6 December 2026, added when these documents were committed.**
> Both were written **before Gate 2 was decided** and say "Gate 2 is CLOSED".
> **Gate 2 was APPROVED later that day** under **D-26**, on
> `docs/PHASE1_GATE2_DECISION_RECORD.md` v1.3 (branch
> `feature/phase1-kp1-knowledge`, commit `5d8af33`), expressly accepting its
> limitations **L-1 to L-9**, including that **C-3.5 is PARTLY MET** and that
> **D-20 is NOT satisfied**. **Nothing else here changes.** Gate 2's approval
> **authorizes no implementation** (its **O-2**), so every decision in this
> document stays **undecided**, **3.6-L stays unauthorized and not started**,
> and the knowledge write at the end of 3.6-L still needs **its own
> authorization**. Where a line below reasons "because Gate 2 is CLOSED", read
> "because no knowledge write is authorized", which is still true.

## 1. AD-13 §3.1 common template

| Field | Content |
|---|---|
| **Gate, capability** | **Gate 3**, per provider. Would unlock GOV.UK Bank Holidays data in the private development environment, recorded samples and fixtures included (D-5, D-17) |
| **Environment** | The **private development environment** only. Exposure beyond it is **Gate 4's, CLOSED** (D-6, D-16) |
| **Decision** | **APPROVED** for the §2 scope under **L-G1 to L-G8**, 6 December 2026, owner, under **D-26**. §7: **D-2 to D-11 decided**, **D-1 UNRESOLVED**, **display BLOCKED** by L-G1 |
| **Evidence list** | `PHASE3_GATE3_CANDIDATE2_GOVUK_EVALUATION.md` **V-1 to V-11**, from five documentation pages read 6 December 2026, plus §6.1.1's re-read of three of them and the seventh 403 on the licence |
| **Not shown** | §6 |
| **Reviews** | **`review: owner (solo), no independent reviewer`.** D-20 NOT satisfied |
| **Waivers** | §6.1: **one proposed** (the unread attribution wording). §6.1.1: **still unread**, and the candidate string is **externally sourced, not retrieved** (**L-G8**) |
| **Records kept** | `docs/`, in version control. **No secret, credential or token appears here, and the interface is keyless** |

## 2. Proposed approved scope

| Item | Value |
|---|---|
| **Provider** | **UK Government Digital Service / GOV.UK** (`provider_id: govuk`) |
| **Source** | `govuk.bank_holidays` — the Bank Holidays API |
| **Endpoint** | **`https://www.gov.uk/bank-holidays.json`, that one URL.** No other GOV.UK path, API or content |
| **Subject** | **UK bank holidays**, divisions `england-and-wales`, `scotland`, `northern-ireland` (and `united-kingdom` if the response carries it) |
| **Event type** | **`bank_holiday` only.** Not `announcement`, not `fx_rate`, not `economic_indicator` |
| **Transport** | **`scheduled`**, at most **one fetch per day** (**R-4**) |
| **Provenance class** | **`real`** |
| **Licence** | **Open Government Licence v3.0**, verified on GOV.UK's own pages (**V-3**, re-verified on three pages in v1.1), **no exclusion named** (**V-4**). **The licence text itself is UNREAD** (**L-G8**) |
| **Credential** | **None.** Keyless, like `ecb.fx.reference` (**V-6**) |
| **Purpose** | A **private, non-transactional university research pilot**. An observation is **never a PPO input** (AD-6's engine boundary) |

**Hard boundary, as a term of approval.** A UK bank holiday is a **calendar
fact**. It is **not** CBDC bridge liquidity, congestion, venue capacity or any
other bridge telemetry, and **no GOV.UK value may be displayed, stored,
labelled or reasoned about as such** (**R-9**). It is also **not a TARGET
closing day**: `registry/target_closing_days.json` and **D-G3-8** remain the
sole authority for euro settlement days, and this source **must not be read as
covering them** (**R-7**).

## 3. Binding conditions — L-G1 to L-G8

**Conditions of the approval, not recommendations.** A breach of any one
suspends the source under AD-5 §2.4. Each is an acceptance criterion of the
implementing milestone.

| Ref | Condition | Testable as |
|---|---|---|
| **L-G1** | **Attribution (amended v1.1).** Any displayed value carries the **OGL v3.0 attribution** the licence requires, rendered beside the value, as **L-C1** does for the ECB. **Display is strictly blocked until the wording is verified from the licence text itself** — §6.1's candidate string is **externally sourced, not retrieved, and not sufficient to unblock display**. **D-1 is UNRESOLVED** | A rendered-DOM assertion; a missing or unverified attribution **withholds the value** |
| **L-G2** | **One endpoint, one event type.** Only `https://www.gov.uk/bank-holidays.json`, only `bank_holiday` | The registry record and an allowlist assertion |
| **L-G3** | **Strict validation, refusal on anything unrecognised.** Because **no response schema and no versioning statement are documented** (**V-8**, **V-10**), an unexpected key, division, date format or shape is a **reported fault**, never a coerced default, never a silent drop | Fault-classification tests against a local injector, as 3.3-L's **T-1 to T-6** |
| **L-G4** | **A fetch ceiling in code: at most one request per day.** No documented limit exists, and *the absence of a documented limit is not permission* | An asserted ceiling, as 3.3-L's **D-G3-7** |
| **L-G5** | **No scraping, ever.** The JSON endpoint only; `robots.txt` respected. GOV.UK's rate-limit language is written about scraping (**V-7**), which this must not be | Source-level assertion: one URL, no HTML parser, **ScrapeGraphAI absent** |
| **L-G6** | **Egress: a separate proxy instance and a separate `internal` network** (**G-2**), admitting **`www.gov.uk` on port 443 by CONNECT only**. The ECB tunnel's *"one host on port 443"* evidence stays **literally true and unmodified** | A new egress check, mirroring the existing **22/22** and **23/23**, including that direct outbound is impossible even to the allowlisted host |
| **L-G7** | **Provenance stays explicit and isolated.** `provenance_class: real`, its own `gate3_decision_ref`, **inert by default** behind its own flag, and **§4's AD11-D5 isolation in place before any real row is stored** | §4's live privilege checks |
| **L-G8** | **The attribution wording has never been retrieved by this project's tooling** (§6.1: seven failed routes, HTTP 403 current). The candidate string is **externally sourced from another AI assistant's research** — hearsay about the text of a binding condition, and a close-but-wrong attribution is a licence breach that reads like compliance. **Whether the attribution must also carry a Crown copyright notice is UNKNOWN**, the OGL's own copyright-notice handling being in the unread text. **This limitation must be disclosed in any exit record and is not closed by Gate 3 approval** | Not testable in code. Closed only by the licence text being read and recorded, or the page archived into the repository as an artefact |

## 4. AD11-D5 isolation for real review-queue data

**This is the part that cannot be hand-waved, and the database currently
forbids the whole thing — which is the right starting point.**

### 4.1 What is in force today

* `GRANT SELECT, INSERT ON "QuarantinedEvent", "ReviewRecord", "ReviewerIdentity" TO cbdc_app;`
  — **no UPDATE, no DELETE**, so all three are **append-only by privilege**;
  **`cbdc_retention` is granted nothing**, so no role can erase a quarantined
  item or a decision.
* Migration `20261204160000` carries
  `CHECK ("provenanceClass" = 'synthetic')` on `QuarantinedEvent`. **A real row
  is refused by the database**, not merely by the validator — and the migration
  says why in terms: *"An unconstrained provenance class onto a table with no
  privilege-level provenance separation…"*
* `services/backend/src/review/validate.ts` independently requires **all four
  AD-4 §3.2 synthetic markers** and `provenance_class === "synthetic"`.
* **AD11-D5 is therefore NOT implemented here**: synthetic and observed are kept
  apart **by query and a CHECK constraint, not by privilege** — 3.6-S **L-2**,
  3.4-S **L-5**.

So admitting a real item needs **three** changes, each of which is a boundary
change: the CHECK, the validator, and the **privilege separation AD11-D5
demands**. **Doing the first two without the third is exactly what every exit
record since 3.4-S has refused to do.**

### 4.2 The proposal: reuse the 3.3-L S2 pattern verbatim

3.3-L already solved this for `ObservationEvent`, and the pattern transfers:

1. **Two views on `QuarantinedEvent`** — `QuarantinedEventSynthetic` and
   `QuarantinedEventObserved`, each a `WHERE "provenanceClass" = …` view.
2. **Replace the CHECK** `= 'synthetic'` with `IN ('synthetic','real')`. The
   CHECK stops being the isolation and becomes a domain constraint; the
   **isolation moves to privilege**, which is the point.
3. **Narrow `cbdc_app`** to `INSERT` plus `SELECT` on the **synthetic view**
   plus whatever minimal column-scoped `SELECT` the writer provably needs — as
   3.3-L narrowed it to `INSERT` + `SELECT ("seq")` + the synthetic view.
4. **A new read-only role, `cbdc_review_reader_observed`**, with `SELECT` on the
   **observed view and nothing else**, mirroring `cbdc_obs_reader_observed`.
5. **The backend reads the observed family on that second connection**, exactly
   as the 3.5-L observed dashboard already does.

**Two things learned the hard way that must be carried over, or this repeats a
known failure:**

* **`ON CONFLICT ("col")` will break.** PostgreSQL requires `SELECT` on a
  conflict-target column, which a narrowed writer no longer has. 3.3-L had to
  use **target-less `DO NOTHING`**, guarded by a live assertion that the table
  has exactly the expected unique indexes. The review intake inserts through
  `createMany` *"so a duplicate is a count rather than an exception"* — **that
  is the same mechanism and the same trap.**
* **The reader that may read is often the one that cannot write its own
  bookkeeping.** 3.4-L found the observed reader could not record its replay
  position (`permission denied for table ObservationConsumerPosition`). **Any
  per-reader state this path needs must be derived statement by statement
  before implementation, not discovered at run time.**

### 4.3 The open question the owner must answer

**`ReviewRecord` and `ReviewerIdentity` are NOT proposed for splitting**, and
this is a judgement, not a fact. The argument: a review record holds an
**outcome, a reason, an opaque reviewer reference and a superseding event id** —
decision metadata, not provider payload — and `ReviewerIdentity` holds no
provider data at all. The counter-argument: a decision row **points at** a real
item, so "which rows concern real data" becomes answerable from an unisolated
table. Splitting all three triples the migration and the role surface; **D-5
asks the owner to choose**, and whichever way it goes it must be **recorded as a
decision, not left implicit**.

## 5. The 3.6-L slice with no knowledge write (G-5)

**3.6-L-partial**: the whole flow on a **real** item, stopping **before** the
knowledge layer. **No knowledge write is authorized** — Gate 2 is **approved**
but authorizes none (its **O-2**) — **and nothing in the code path writes
knowledge** — which
3.6-S already established is consistent, because *a review decision writes a
P-5 record and a superseding event, never knowledge* (3.6-S **D-7**).

| Slice | Content | Gate / authorization it needs |
|---|---|---|
| **S1** | The **registry record** for `govuk.bank_holidays`, **inert by default** behind `GOVUK_BANK_HOLIDAYS_ADAPTER` plus `CBDC_INGESTION_SOURCES`, with `selected_records(allow_real=False)` **failing closed**, as 3.3-L S1 | Gate 3 decision + 3.6-L authorization |
| **S2** | The **AD11-D5 migration and roles** of §4.2, with live privilege checks in the style of 3.3-L's **101/101** and 3.4-L's **107/107**. **Additive**; `cbdc_retention` still granted nothing | A migration proposal of its own, derived statement by statement |
| **S3** | The **intake trust-boundary change**: admit a real envelope **from this one named source only**, every AD-4 §3.2 marker agreeing, derived as **3.4-L's S1** was. The stale *"Gate 3 is CLOSED"* comment in `validate.ts` is corrected **in this change**, not before | Its own authorization slice |
| **S4** | The **adapter**: one URL, **≤1 fetch/day** (**L-G4**), strict validation with a reported refusal (**L-G3**), no HTML parser (**L-G5**), and the fault set **T-1 to T-6** against a **local in-process injector** | — |
| **S5** | **Egress**: the **separate proxy and `internal` network** (**G-2**, **L-G6**), with its own evidence run | AD-10 §3.5.1 needs an amendment naming the second instance |
| **S6** | **End to end on a real item**: fetch → quarantine → human review → decision, through real Nginx with the backend as `cbdc_app` and the observed family on the new reader. **The approval's effect is a P-5 record and a `SecurityEvent` in the same transaction (3.6-S D-6 option (i)) and NOTHING ELSE.** **No knowledge write exists in the code path** | — |

**Order:** **S2 before S3.** The isolation must exist before the boundary opens,
or a real row lands in an unisolated table — the failure mode every exit record
since 3.4-S has refused.

**What 3.6-L-partial would NOT deliver, and must be stated in its exit record
rather than discovered:** no knowledge write (**none authorized; Gate 2's O-2**); **no live
display** unless **L-G1**'s attribution is in place; **AD-12 §6.2's `fx_rate`
release stays `[OPEN]`** — irrelevant here, since this is `bank_holiday`, and
**K-6** already said Gate 2 does not require it; the **second-reviewer rule**
stays `[OPEN]` (3.6-S **L-5**); **retention stays unenforced** (3.6-S **L-3**);
**no capacity or latency evidence** for these routes; and a **deactivated
reviewer still cannot be re-enrolled** (3.6-S **L-7**).

## 5.1 D-10 resolved: a service-submitted item IS reviewable

**Verified in the shipped code, not inferred.** `services/backend/src/review/routes.ts`
answers the question directly, and its own header says so:

> *"comparing a submitter to a reviewer after the fact. That is deliberate: … In
> the intended flow the submitter is the synthetic generator's harness account;
> **a human reviewer cannot submit at all**."*

The mechanism, line by line:

* **Intake refuses the `reviewer` role outright** — `if (user.role === "reviewer")`
  → **403**, *"A reviewer may not submit an item for review."*, with the comment
  *"D-2, enforced structurally: a reviewer may never submit, so no reviewer can
  ever decide an item they caused to be submitted."*
* **The two reviewer routes require the `reviewer` role** — `if (user.role !== "reviewer")`
  → **403**, logged as `authz_refused`.
* **Every quarantined row records `submittedBy: user.userId`**, so the submitter
  is attributable even though the rule is not enforced by comparison.

**Conclusion.** Separation is **prospective, at the principal level**: a
reviewer cannot submit, therefore no reviewer can ever decide an item of their
own submission. A **service-submitted** item — the adapter's own account, which
is **not** the `reviewer` role — is **reviewable by the human reviewer with no
violation, no waiver and no code change**. **D-10 is resolved, and it does not
block 3.6-L-partial.**

**The honest limit, which the design states itself.** The rule is **not** a
post-hoc submitter-versus-reviewer comparison, so it separates **principals,
not people**. One person holding both the service credential and a `reviewer`
account satisfies every check in the system while being, in fact, the only human
involved. That is AD11-D9's intended design and **3.6-S's `[OPEN]`
second-reviewer rule is exactly this gap**; it must be carried into any exit
record as a limitation, not presented as independence. **It is not D-20
independence and nothing here claims it is** — under **D-26** the owner remains
the sole reviewer of every document in this pack, **D-20 is NOT satisfied**, and
a role check in code is not a second person.

## 6. Not shown

* **The response schema.** The endpoint was never fetched. **V-10**: the only
  documented shape is a **repository data file**, which no official page says
  the endpoint mirrors, and whose conventions — `DD/MM/YYYY` dates,
  localisation keys for titles, per-year grouping — are **exactly what tends to
  differ**. **L-G3 exists because of this**, and the first real fetch is
  therefore **evidence-gathering, not confirmation**.
* **Rate limits, caching, support status, versioning, publication horizon.**
  **None documented** (**V-7 to V-9**, **V-11**). **L-G4** is self-imposed.
* **Any legal advice.** The OGL reading is a reading of published terms.

### 6.1 W-1 STANDS: the OGL attribution wording is still unread

**D-1 could not be resolved, and this is the pack's one open blocker.** The
owner asked that it be settled from the official OGL v3.0 wording. **Six
routes were attempted and none yielded licence text:**

| Route | Result |
|---|---|
| `https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/` | **HTTP 403** |
| `http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/` | **HTTP 403** |
| `https://www.nationalarchives.gov.uk/doc/open-government-licence/` | **HTTP 403** |
| `https://www.legislation.gov.uk/open-government-licence` | **HTTP 202, empty body** |
| `https://www.data.gov.uk/dataset/open-government-licence` | **HTTP 404** |
| A web-archive copy | **refused by this environment's own tooling policy**, before any request was made |

**Nothing is quoted from memory, and no specimen attribution statement appears
anywhere in this pack.** Writing the licence's own wording from recollection
would be inventing the text of a **binding condition**, which is the one place
a plausible-looking paraphrase does real harm: an attribution that is close but
not the licence's is a licence breach that reads like compliance.

What **is** established and needs no further reading: **OGL v3.0 is the
licence** (**V-3**, verified on GOV.UK's own pages), **no exclusion is named**
(**V-4**), and **GOV.UK itself supplies no attribution wording** (**V-5**).

**W-1 therefore stands, unchanged:** Gate 3 may be decided with the wording
unread, provided **L-G1 is unsatisfiable until the owner records it** and **no
value is displayed before then**. The gap stays in front of the display, where
it is inert.

#### 6.1.1 v1.1 — the externally sourced candidate wording, and a seventh 403

**Re-verification, 6 December 2026.** The licence was fetched again:
`https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/`
→ **HTTP 403**, body not retrieved. That is the **seventh** failed route. **No
licence text has been read.**

**The candidate wording, recorded as evidence of the weakest kind:**

> Contains public sector information licensed under the Open Government Licence v3.0.

**Provenance, stated plainly:** supplied to this document from **research by
another AI assistant (ChatGPT)**, together with the licence URL. It was **not
retrieved by this project's tooling**, **not read from the licence**, and the
owner has **expressly declined to attest it personally**. It is therefore
**externally sourced, unverified hearsay about the text of a binding
condition** — recorded so the eventual verification has something to check
against, and for **no other purpose**. **It does not satisfy L-G1, it does not
resolve D-1, and it must not be rendered beside any value.**

**V-5 strengthened, not weakened.** Three GOV.UK pages were re-read at
**HTTP 200** — `www.gov.uk/help/reuse-govuk-content`,
`www.api.gov.uk/gds/bank-holidays/` and `www.gov.uk/api`. All three carry only
*"All content is available under the Open Government Licence v3.0, except where
otherwise stated"* and *"© Crown copyright"*. **None supplies attribution
wording, a required attribution link, or any exclusion.** The same re-read
confirms **V-8**: no attribution, credit, terms-of-use, rate-limit, support or
versioning sentence appears for the Bank Holidays API, and the catalogue page
does not say which endpoint version is current. It also confirms **§0**: the
*"unsupported API, which means the API may change without notice"* sentence
sits under the **Search API** heading and does **not** describe Bank Holidays.

**What would close D-1 and L-G8:** the licence's attribution paragraph read from
the licence and recorded verbatim, or that page saved into the repository as an
artefact. Until then **display is blocked by L-G1**, which is where the gap is
harmless.

## 7. Decisions — final recommendations

**Open:** **D-1** only. **D-2 to D-9 and D-11 were APPROVED by the owner on
6 December 2026** as recommended; **D-10 is resolved in code** (§5.1).
**D-1 stays UNRESOLVED**, and **L-G1 blocks all display** until it closes.

| Ref | Decision | Final recommendation |
|---|---|---|
| **D-1** | **Record the OGL v3.0 attribution wording verbatim** | **UNRESOLVED (v1.1, unchanged in substance).** **Seven** routes have now failed, the latest a **403 on 6 December 2026** (§6.1.1). A candidate string is recorded as **externally sourced and not retrieved**; it is **not** an owner attestation and **does not** resolve this. **L-G8** carries the residual, and **L-G1 blocks all display** until the wording is verified from the licence itself. Everything else can proceed without it |
| **D-2** | **[APPROVED]** **Approve Gate 3** for `govuk.bank_holidays` on §2's scope, with **L-G1 to L-G8** | **APPROVE.** OGL v3.0 verified with no exclusions, keyless, one endpoint, machine-readable; every unknown is bounded by a condition rather than assumed away |
| **D-3** | **[APPROVED]** **Confirm W-1** — decide with the attribution wording unread, display blocked until **D-1** | **YES (v1.1, unchanged).** It gates only display, and amended **L-G1** makes that structural: **no value may be displayed until the attribution is adequately verified**, and §6.1.1's externally sourced candidate **does not count as verification**. Gate 3 may be decided on everything else |
| **D-4** | **[APPROVED — design only]** **Approve the §4.2 AD11-D5 design** — two views on `QuarantinedEvent`, the CHECK widened to a domain constraint, `cbdc_app` narrowed, a new read-only `cbdc_review_reader_observed`, the observed family on a second connection | **APPROVE AS A DESIGN ONLY.** Implementation needs its own migration proposal, derived statement by statement, carrying 3.3-L's `ON CONFLICT` finding and 3.4-L's reader-bookkeeping finding |
| **D-5** | **[APPROVED — NO]** **Are `ReviewRecord` and `ReviewerIdentity` split too?** | **NO — leave them unisolated, and record it as an accepted limitation.** They hold an outcome, a reason, an opaque reviewer reference and a superseding event id: decision metadata, not provider payload. Splitting all three triples the migration and role surface and protects no payload |
| **D-6** | **[APPROVED — scope only, no implementation]** **Authorize 3.6-L-partial** (**S1 to S6**), explicitly stopping before any knowledge write | **APPROVE THE SHAPE**, slice by slice, **S2 before S3** — the isolation must exist before the intake opens, or a real row lands in an unisolated table |
| **D-7** | **[APPROVED — design; amendment and migration proposal to be prepared]** **AD-10 §3.5.1 amendment** naming the second proxy instance and network (**G-2**) | **REQUIRED BEFORE S5.** An architecture-record change, not a code change |
| **D-8** | **[APPROVED — YES]** Does **`announcement`** stay out of scope? | **YES.** No approved provider supplies one; a second event type doubles the validation surface for nothing delivered |
| **D-9** | **[APPROVED — YES]** Is the **first real fetch** treated as **evidence-gathering**, with the schema recorded and **L-G3** tightened afterwards? | **YES**, and say so in the authorization. The response shape is genuinely unknown (**V-10**); calling the first fetch a confirmation would make its first fault a surprise |
| **D-10** | Can a **service-submitted** event be reviewed without violating submitter/reviewer separation? | **RESOLVED IN CODE: YES** (§5.1). The intake refuses the `reviewer` role, so a reviewer can never decide their own submission; a service account is not that role. **No waiver, no code change.** Separation is **principal-level, not person-level** — carry that as a limitation, and **it is not D-20 independence** |
| **D-11** | **[APPROVED — NO]** Does **3.6-L-partial** count as reaching **3.6-L**? | **NO — a distinct bounded exit.** 3.6-L as the scope defines it includes the cited knowledge update, for which **no authorization exists** (Gate 2's **O-2**) |

### 7.1 What the 3.6-L-partial authorization must say in terms

* **Isolation before intake:** **S2 precedes S3**, and no real row may be stored
  until the §4.2 privilege split is applied and asserted live.
* **No knowledge write:** none exists in the code path, none may be added, and
  **no knowledge write is authorized** (Gate 2's **O-2**). An approval's whole
  effect is a **P-5 record plus a
  `SecurityEvent` in the same transaction** (3.6-S **D-6** option (i)).
* **No display until D-1**, by amended **L-G1** — and **L-G8** disclosed in the
  exit record, the attribution wording never having been retrieved by this
  project's tooling.
* **Carried limitations**, to be restated in its exit record rather than
  discovered: principal-level separation only and the second-reviewer rule
  `[OPEN]` (§5.1); retention unenforced; no capacity or latency evidence; a
  deactivated reviewer cannot be re-enrolled; `ReviewRecord` and
  `ReviewerIdentity` unisolated (**D-5**); **L-G8** — the OGL attribution
  wording never retrieved, provenance external, Crown-copyright-notice
  requirement unknown; **D-20 NOT satisfied** and the owner the sole reviewer
  throughout.

**No implementation is authorized by this pack.** **D-2 is now approved**, so
the remaining bar on any request to `www.gov.uk` is **an implementing
authorization of its own**, which **does not exist**; the **egress allowlist
stays at one host** until **D-7's AD-10 amendment is approved and S5 is
authorized**; **no real row may be stored** until **S2's migration proposal is
approved, applied and asserted live**; and **Gates 1 and 4 stay CLOSED**, with
**Gate 2 approved but authorizing no knowledge write** (its **O-2**).

### 7.2 What remains to be approved after this pack

| # | Outstanding approval | Blocks |
|---|---|---|
| **1** | **D-1** — the OGL v3.0 attribution wording, read from the licence and recorded (**L-G8** open; seven routes failed, latest HTTP 403) | **All display** of any GOV.UK value, by **L-G1** |
| **2** | **The 3.6-L-partial implementing authorization** — **PREPARED, NOT GRANTED**: `docs/PHASE3_36L_PARTIAL_AUTHORIZATION_PROPOSAL.md` v1.0, decisions **Z-1 to Z-10** undecided | **All code**, and any request to `www.gov.uk` |
| **3** | **The AD-10 §3.5.1 amendment** naming the second proxy instance and its `internal` network — **PREPARED, NOT APPROVED**: `docs/PHASE3_36L_AD10_EGRESS_AMENDMENT_PROPOSAL.md` v1.0, decisions **A-1 to A-4** undecided | **S5**, and therefore the allowlist |
| **4** | **The S2 migration proposal** — the two `QuarantinedEvent` views, the widened CHECK, the narrowed `cbdc_app`, and `cbdc_review_reader_observed` — **PREPARED, NOT APPROVED**: `docs/PHASE3_36L_S2_MIGRATION_PROPOSAL.md` v1.0, decisions **S2-1 to S2-5** undecided, and **M-6 cannot be derived until the `createMany` SQL is captured** (its §3.1) | **S2**, and therefore **S3** and any real row |
| **5** | **A knowledge-write authorization**, if 3.6-L is ever to be reached in full | **D-11**'s distinction, and full 3.6-L |
| **6** | **Gate 4** and its **E-8** external security review | Any exposure beyond the private development environment |
| **7** | **D-20 independent review** — **NOT satisfied**; the owner is the sole reviewer throughout, under **D-26** | Nothing procedurally, but it is the standing disclosure every exit record must carry |
