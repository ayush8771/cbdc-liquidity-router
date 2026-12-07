# K-5 — the ECB TARGET calendar host, its terms, and the minimal A-7 allowlist change

**Status: `[ANALYSIS — K-5 REFUSED by the owner, 6 December 2026. The
recommendation below was adopted]`. v1.1, 6 December 2026.** The A-7 allowlist
stays at **one host**, `data-api.ecb.europa.eu`; no second ECB host is
admitted. **K-7 was approved** and its outcome — **no machine-readable TARGET
calendar found**, and the ECB candidate withdrawn — is
`docs/PHASE3_K7_CALENDAR_SOURCE_RESEARCH.md`. Branch `feature/phase3-target-b`.
Prepared under **D-26**: **no independent human review exists, and D-20 is NOT
satisfied.**

**Existing evidence only.** Every finding below was read from this repository.
**No ECB request was made and none is possible from this document**: no fetch,
no probe, no DNS lookup, no code, no configuration change, no test. **Gate 2
stays CLOSED, Gates 1 and 4 stay CLOSED**, Gate 3 stays approved for **one
source and one event type**, **`ppoProjected` stays disabled**, and **3.6-L
stays unauthorized and not started**.

Predecessors: `docs/PHASE1_KNOWLEDGE_POPULATION_PROPOSAL.md` §Part D (the K-4
candidate), `docs/PHASE1_KP1_RESULTS.md` §8.

## 1. The host, determined exactly

**`www.ecb.europa.eu`** — and that is a **second** host, not the approved one.

The project already recorded where the calendar was read, in the `note` field of
`services/ingestion/cbdc_ingestion/registry/target_closing_days.json`:

> *"Source: the ECB's own working-hours page
> (`www.ecb.europa.eu/ecb/contacts/working-hours`), read as documentation on
> 5 December 2026, cross-checked against the Deutsche Bundesbank's published
> holiday list. … Gate 3 V-4 recorded the rule but explicitly did NOT read
> these dates; this file is where they were read, and no date here is inferred
> or invented."*

So three hosts are now in play and must not be conflated:

| Host | Status | Evidence |
|---|---|---|
| **`data-api.ecb.europa.eu`** | **The one allowlisted host.** SDMX/REST, keyless, carries the `EXR` dataset | `sources.json` `endpoint` and `egress_allowlist`; `compose.ecb-egress.yaml` `ECB_EGRESS_ALLOW` |
| **`data.ecb.europa.eu`** | **Deliberately excluded.** The Data Portal front end; `compose.ecb-egress.yaml` says admitting it *"would weaken T-5 for no purpose"* | 3.3-L authorization §10 |
| **`www.ecb.europa.eu`** | **Not allowlisted.** The ECB's main website: the working-hours page, the FX reference-rates page, the usage policy, the disclaimer and the framework PDF all live here | `target_closing_days.json` note; Gate 3 O-3 **V-1, V-2, V-3** |

**The first material finding: the TARGET calendar does not live on the approved
API host at all.** Everything the project has ever read about the calendar came
from the **website**, as documentation, by a person.

## 2. Source-specific terms, from the evidence already recorded

Gate 3's O-3 package verified the governing documents — and verified them **on
`www.ecb.europa.eu`**, which means the terms for this host are already in the
record rather than unexamined:

| Item | What the record says | Where |
|---|---|---|
| **ESCB statistics usage policy** | **VERIFIED.** Free access and free reuse, subject to conditions; the **source must be credited**; **data and metadata unchanged**; no right to confidential data; **third-party data excluded without the originator's prior permission**; access restrictable in exceptional circumstances | O-3 **V-2** |
| **Website disclaimer** | **VERIFIED.** *"The website's content is copyright ECB, Frankfurt am Main."* | O-3 **V-2**, §3.1 |
| **The binding conditions** | **L-C1 to L-C5** already apply to this provider. **L-C5** — the unresolved third-party-data condition — is the one the record calls *"the one condition that could not be resolved from the published terms"* | Decision record §2, **N-4** |
| **Licence reading** | **D-G3-2** was resolved for the FX rate. It is **not** a blanket permission: AD-13 §3.2 reserves the licence decision to the owner, **per source** | O-3 §3.2, G3-P4 |

**The second material finding, and it is a genuine distinction rather than a
formality.** The verified usage policy is the **ESCB *statistics*** usage
policy. The TARGET closing-day list on a working-hours page is **website
content, not a statistical dataset** — so the instrument that governs it is the
**website copyright and disclaimer**, which the record quotes but under which
**no reuse analysis was ever done**. The free-reuse analysis the project relies
on was performed for a statistic. **It has not been shown to cover this page**,
and a calendar of public holidays is in any case the kind of plain fact where a
copyright claim is weak — but *weak* is not *analysed*. **D-G3-2's equivalent
for this source is open.**

Also unchanged and inherited: **no documented rate limit, quota, cost, SLA or
machine-readable status page was found** (**V-5, [unverified]**), and **no
retention ceiling** appears in the published terms (**[unverified]**;
**D-G3-6** open). None of that improves for a second source.

## 3. The minimal A-7 allowlist change, costed exactly

If the owner wanted it, this is the whole change — it is **small, and its size
is not the objection**:

| # | File | Change |
|---|---|---|
| 1 | `infra/compose.ecb-egress.yaml` | A **second** `--allow` pair in the proxy's `command` array. `egress_proxy.py`'s `--allow` is already `action="append"` and `Proxy.allowlist` is already a tuple, so **no proxy code changes**. `ECB_EGRESS_ALLOW` is a single-value variable and would need a second variable or a split — the one place a careless edit could silently widen the policy |
| 2 | `.../registry/sources.json` | A new source record with `egress_allowlist: ["www.ecb.europa.eu"]`, its own `gate3_decision_ref`, **inert by default** behind its own flag, exactly as `ecb.fx.reference` is |
| 3 | `infra/.../egress-check` evidence | **Both** checks re-run and re-recorded: the container check (**22/22**) and the service-container check (**23/23**), because each asserts *"direct outbound is impossible even to the allowlisted host"* and the **count of allowlisted hosts is part of what they assert** |

**What stays untouched, and this is the reassuring half:** `internal: true`
keeps the fetcher with **no gateway**, so control 1 — the one that *"survives a
bug, a dependency or a deliberate change in the adapter"* — is unaffected;
CONNECT-only and **port 443 only** are unaffected; TLS verification stays the
client's (**T-7**); and the proxy still cannot read bytes.

**What it would nonetheless cost, honestly stated.** A-7's evidence sentence is
*"one host on port 443"*. Two hosts is **a weaker statement of the same
control**, and `www.ecb.europa.eu` is a **large general-purpose website**, not a
single-purpose API host — admitting it admits every path on it to a CONNECT
tunnel. The port and method limits still hold; the destination limit is
materially looser than today's.

## 4. The blocker that decides it

**A working-hours page is an HTML page for people. Reading a date out of it is
extraction.**

* **ScrapeGraphAI and C-13 are unapproved**, and the scope names ScrapeGraphAI
  as the tool for exactly this.
* The KP-1 work measured what automated fetching of such pages is worth: of five
  primary-source pages attempted, **four were unreadable** — 403, an empty 202,
  and a 93-page PDF that returned binary with no extractable text. A
  hand-maintained list of six dates a year is **better evidence than a parser**
  for this content, and `D-G3-8` already decided the calendar is
  **configuration, not code**.
* **An uncovered year is already a refusal, not an assumption** (`ecb_fx.py`),
  so the failure mode a live calendar feed would protect against is **already
  handled safely** — the adapter refuses rather than guesses.

**So the allowlist change buys an extraction capability the project may not
build, to replace a control that already works correctly.**

## 5. Recommendation

| Ref | Question | Recommendation |
|---|---|---|
| **K-5** | May the A-7 allowlist carry a second ECB host? | **REFUSE, for `www.ecb.europa.eu`.** Not because the edit is large — it is three small changes — but because it loosens A-7's destination control to a whole general-purpose website in order to enable an **HTML extraction** that **C-13 and ScrapeGraphAI do not permit**, replacing a hand-verified configuration that is already correct and already refuses on an uncovered year |
| **K-4** | Does the candidate survive? | **As a candidate, yes; as the next Gate 3 decision, not yet.** Its blocker is now **specific**: no machine-readable TARGET calendar endpoint is known on the **already-approved** `data-api.ecb.europa.eu` |
| **K-7** *(new)* | The one cheap next step | **Permit a documentation-only read of the ECB Data Portal's own catalogue/developer documentation**, on the already-allowlisted API host, to settle whether a calendar or closing-day dataset exists there. The decision record §137 already treats a documentation read as *"correspondence about terms, not a data request"*. **If such a dataset exists, the whole of §3 becomes unnecessary** and the second Gate 3 decision needs **no allowlist change at all** |

**The outcome worth aiming at:** a second Gate 3 decision whose egress footprint
is **zero new hosts**. That is reachable only if K-7 finds a dataset on the API
host; if it does not, 3.6-L should take a different provider rather than widen
A-7.

## 6. Remaining blockers for a second Gate 3 decision

| # | Blocker | State |
|---|---|---|
| **B-1** | **No machine-readable endpoint is known** on the approved host for this content | **Open.** K-7 would settle it. Unanswerable from existing evidence |
| **B-2** | **A licence reading for website content**, distinct from the ESCB *statistics* usage policy that was verified (§2) | **Open.** AD-13 §3.2 reserves it to the owner, per source |
| **B-3** | **Extraction**: an HTML page needs a parser; **ScrapeGraphAI and C-13 are unapproved** | **Open and gating** if the source stays the website |
| **B-4** | **A-7's destination control weakens** from one API host to one general-purpose website, and both egress checks' assertions change | **Open.** Avoided entirely if K-7 succeeds |
| **B-5** | **L-C5** (third-party data) and **D-G3-6** (retention and redistribution) are inherited **unresolved**; **AD-11 retention is unenforced** | **Open**, as for the first source |
| **B-6** | **The intake refuses a real envelope by construction** — `provenance_class` must be `"synthetic"`, with `source_url` and `gate3_decision_ref` both `null` | **Open.** 3.6-L **B-2**; an authorized trust-boundary change, derived as 3.4-L's S1 was |
| **B-7** | **Gate 2 is CLOSED**, so the knowledge write at the end of 3.6-L cannot happen | **CLOSED.** KP-1 met all four evidence items **as evidence**; opening the gate is the owner's own record and **D-20 stays unsatisfiable under D-26** |
| **B-8** | **AD-12 §6.2's `fx_rate` release** stays `[OPEN]`; **K-6** says Gate 2 does not require it | **Open**, not gating |
| **B-9** | **A 3.6-L authorization of its own**, slice by slice, before any code | **NOT WRITTEN** |

**Nothing here authorizes anything.** The first implementation step for any of
it remains a written authorization, and no ECB request may be made before both
a Gate 3 decision for the new source and that authorization exist.
