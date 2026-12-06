# Second Gate 3 candidate — GOV.UK Bank Holidays API: provider evaluation

**Status: `[EVALUATION — no Gate 3 decision is taken. Recommendation:
CONDITIONAL APPROVAL to proceed to a Gate 3 decision pack]`. v1.0,
6 December 2026.** Branch `feature/phase3-target-b`. Prepared under **D-26**:
**no independent human review exists, and D-20 is NOT satisfied.**

**Documentation research only.** Five documentation pages were read; **the data
endpoint `https://www.gov.uk/bank-holidays.json` was NOT fetched**, and no
provider data request of any kind was made. **No code, registry, configuration,
allowlist or test changed.** **Gates 1, 2 and 4 stay CLOSED**, Gate 3 stays
approved for **one source and one event type**, **`ppoProjected` stays
disabled**, and **3.6-L stays unauthorized and not started**.

Context: `docs/PHASE3_K7_CALENDAR_SOURCE_RESEARCH.md` §4 recommended this
candidate after the ECB calendar candidate was withdrawn.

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

## 0. A correction to the earlier recommendation, first

`PHASE3_K7_CALENDAR_SOURCE_RESEARCH.md` §4 said GOV.UK *"lists this as an
unsupported API that may change without notice"*. **That is wrong, and it was
the strongest objection raised against the candidate.** The page reads, under
its own heading: *"**Search API (unsupported)** … This is an unsupported API,
which means the API may change without notice."* The label belongs to the
**Search API**. The **Bank Holidays API carries no support label at all** —
neither "supported" nor "unsupported", and the catalogue entry makes **no
statement about support status, stability or versioning** either.

The true position is **worse in one way and better in another**: there is no
documented promise that it may change, and **no documented promise that it will
not**. Silence, not a warning. §4's **R-3** is written for that silence.

## 1. What the documentation actually says

| # | Item | Finding | Source read |
|---|---|---|---|
| **V-1** | **Endpoint** | **One URL, `https://www.gov.uk/bank-holidays.json`**, under the heading "Endpoint". **No per-division endpoint is documented** — an earlier third-party claim of `/england-and-wales`, `/scotland`, `/northern-ireland` paths is **not supported by any official page read** | `api.gov.uk/gds/bank-holidays/` (HTTP 200, read in full) |
| **V-2** | **Purpose** | *"provides access to data about when the next bank holidays are in England and Wales, Scotland and Northern Ireland"* | `www.gov.uk/api` (HTTP 200) |
| **V-3** | **Licence** | **VERIFIED from GOV.UK itself.** *"To reuse content published on GOV.UK you must meet the conditions of the Open Government Licence"*, linking **OGL version 3**; footer: *"All content is available under the Open Government Licence v3.0, except where otherwise stated"*, with **© Crown copyright** | `www.gov.uk/help/reuse-govuk-content` (HTTP 200, "Last updated: 9 December 2022") and `www.gov.uk/api` |
| **V-4** | **Licence exclusions** | **None named.** The page names **no** departmental logo, Royal Arms, third-party copyright or personal-data exclusion. The only stated exception is *"except where otherwise stated"* | `www.gov.uk/help/reuse-govuk-content` |
| **V-5** | **Attribution** | **NOT VERIFIED.** The GOV.UK page carries **no attribution wording and no required attribution link**, and the **OGL v3.0 text itself could not be read** — `nationalarchives.gov.uk/doc/open-government-licence/version/3/` returned **HTTP 403**. OGL is known to carry an attribution condition; its **exact required wording is unread** | Fetch log; **[unverified]** |
| **V-6** | **Authentication** | **None documented**, and none implied: no key, no token, no quota, no account. Consistent with `ecb.fx.reference` being keyless | `api.gov.uk/gds/bank-holidays/` |
| **V-7** | **Rate limits** | **No API rate limit, quota or cost is documented.** The only rate-limit statement is written about **scraping**: *"You can scrape GOV.UK as long as you respect our robots.txt policy. If you make too many requests, your access will be limited until your request rate drops. This is known as rate limiting."* | `www.gov.uk/api`, `www.gov.uk/help/reuse-govuk-content` |
| **V-8** | **Support, stability, versioning** | **No statement of any kind**, either way (§0) | `api.gov.uk/gds/bank-holidays/`, `www.gov.uk/api` |
| **V-9** | **Caching** | **Nothing documented** — no cache guidance, no cache headers, no conditional-request advice | All five pages |
| **V-10** | **Response schema** | **NOT DOCUMENTED for the endpoint.** The catalogue page gives **no response format and no field names**. The linked technical doc (`alphagov/frontend/docs/calendars.md`, HTTP 200, read in full) documents the **repository's source data file**, `lib/data/bank-holidays.json`, and **does not say whether the public endpoint returns the same shape**. That file's example shows top-level `"title"`, `"description"`, `"divisions"`, divisions `united-kingdom`, `england-and-wales`, `scotland`, `northern-ireland`, events with `"title"`, `"date"`, `"notes"` — with **`"title"` being a localisation path, not display text** (`"bank_holidays.new_year"`) and **`"date"` in `DD/MM/YYYY`** (`"02/01/2011"`), grouped under a **per-year key** | `raw.githubusercontent.com/alphagov/frontend/main/docs/calendars.md` |
| **V-11** | **Publication horizon** | **No statement anywhere read** about how far ahead dates are published, nor who maintains them | `api.gov.uk`, `calendars.md` |

## 2. The two findings that decide the shape of any adapter

**Finding 1 — the licence is materially stronger than the first source's, and
this is the candidate's real advantage.** **OGL v3.0, verified on the issuer's
own page**, with **no exclusion named**. Compare `ecb.fx.reference`, whose
**L-C5** the decision record calls *"the one condition that could not be
resolved from the published terms"* and whose **D-G3-2** licence reading needed
an owner decision under uncertainty. Here the licence question is close to
settled; only the **attribution wording** (**V-5**) is outstanding, and that is
a wording to copy, not a question to resolve.

**Finding 2 — the response contract is undocumented, and that is the real
risk.** What is documented is a **URL and a licence**. The field names, the
date format, the nesting and the division keys come from a **repository data
file**, which no official page says the endpoint mirrors — and that file's own
conventions (`DD/MM/YYYY`, localisation keys, per-year grouping) are **exactly
the kind of thing that differs between an internal file and a public
response**. Combined with **V-8**'s silence on versioning, the adapter must
treat the shape as **unknown until observed**, and must **refuse** anything it
does not recognise rather than coerce it. That is the same discipline
`ecb_fx.py` already applies to an uncovered calendar year.

## 3. Egress implications

| Item | Assessment |
|---|---|
| **New hosts** | **One: `www.gov.uk`.** A single documented endpoint path on it, not a dataset catalogue and not a site to browse |
| **Comparison with the refused K-5 change** | **K-5 was refused** for `www.ecb.europa.eu` partly because admitting a general-purpose website to the CONNECT tunnel buys an **HTML extraction** capability the project may not build. **This host is also a general-purpose website** — so the *host* objection is the same, and the honest difference is the **purpose**: a documented **JSON** endpoint, no parser to approve, **ScrapeGraphAI and C-13 stay unapproved and unneeded**. The owner should decide knowing the similarity, not be told the cases are unalike |
| **What stays intact** | `internal: true` with **no gateway**, **CONNECT only**, **port 443 only**, TLS verified by the client (**T-7**), the proxy unable to read bytes. **A-7's architecture does not change; only its allowlist length does** |
| **Cost of admitting it** | A second `--allow` pair (the flag is already `action="append"`, so **no proxy code**); a registry record, inert behind its own flag; and **both egress checks re-run and re-recorded** (**22/22** and **23/23**), since each asserts the allowlisted-host set |
| **Alternative worth considering** | **A separate proxy instance and a separate `internal` network for this source**, leaving the ECB tunnel's *"one host"* evidence sentence literally intact. More Compose, zero weakening of an existing control |

## 4. Recommendation: CONDITIONAL APPROVAL to proceed to a Gate 3 decision pack

**This is not a Gate 3 approval and does not pretend to be one.** It recommends
that the candidate be **taken forward** to an **O-2/O-3-style pack and an owner
Gate 3 decision**, subject to these conditions. Each is testable, and each is
meant to become an acceptance criterion of the implementing milestone, as
`L-C1 to L-C5` did for the ECB.

| Ref | Condition |
|---|---|
| **R-1** | **The OGL v3.0 attribution wording must be read from the licence text and recorded** before any display, and rendered beside any displayed value, as **L-C1** requires for the ECB. **V-5 is unverified** and `nationalarchives.gov.uk` returned **403** to the automated fetch, so this needs a person with a browser. **A displayed value without the required attribution is a breach of the only licence the data has** |
| **R-2** | **Scope the approval to `bank_holiday` only**, from this one endpoint, for the **UK divisions**. Not `announcement`, not `fx_rate`, not `economic_indicator`, and **no other GOV.UK content, API or path** |
| **R-3** | **Because no stability or versioning statement exists (V-8), the response is a contract the project does not hold.** The adapter must **validate strictly and refuse** on any unexpected shape, key, division or date format, and a refusal must be a **reported fault, never a silent default** — the `ecb_fx.py` pattern, where an uncovered year is a refusal |
| **R-4** | **A self-imposed fetch ceiling, written in code**, because **no documented limit exists (V-7)** and *"the absence of a documented limit is not permission"* — the phrase the ECB pack already used. **At most one fetch per day** is ample for a calendar that changes a few times a year; once per year per division would do |
| **R-5** | **`robots.txt` must be respected and no scraping may occur.** The JSON endpoint only. GOV.UK's rate-limit language is written about scraping, which this must not be |
| **R-6** | **Egress: one host, `www.gov.uk`, port 443, CONNECT only**, with **both egress checks re-run and re-recorded**. The owner should decide explicitly between **extending the existing allowlist** and **a separate proxy instance** (§3), the latter preserving the ECB tunnel's one-host evidence |
| **R-7** | **The hand-verified configuration pattern stays as the fallback, not retired.** `registry/target_closing_days.json` and **D-G3-8** remain the authority for **TARGET** days; this source is **UK bank holidays**, a different calendar, and must not be read as covering euro settlement days |
| **R-8** | **Provenance stays explicit**: `provenance_class: real`, its own `gate3_decision_ref`, **inert by default** behind its own flag, and **AD11-D5's privilege isolation is closed for `ObservationEvent` only** — so **real observed data must not be admitted** to any other table |
| **R-9** | **No display claim beyond the data.** A UK bank holiday is **not** CBDC bridge liquidity, congestion or venue capacity, and may not be displayed, stored or reasoned about as such — the ECB approval's hard boundary, restated |

**Why approval rather than rejection.** The candidate clears the two things that
killed the ECB calendar candidate: it is **machine-readable**, so **B-3
(extraction / ScrapeGraphAI) disappears**, and its **licence is verified on the
issuer's own page** with no exclusions, which the first source's never was. It
covers **GBR**, the corridor of every diagnosed PPO failure and the one KP-1's
**L-1** had to leave factless, and **`bank_holiday` is a type the 3.6-S intake
already accepts**, so no new validation behaviour is needed.

**What would make it a rejection instead.** If the owner is unwilling to admit a
**second general-purpose host** to the egress allowlist on the same reasoning
that **refused K-5**, this candidate dies there, and 3.6-L needs a provider on a
**dedicated API host**. That is a consistency question, and it is **R-6**.

## 5. Decisions needed

| Ref | Decision | Recommendation |
|---|---|---|
| **G-1** | Take GOV.UK Bank Holidays forward to a **Gate 3 decision pack** (O-2/O-3 evidence, licence decision, retention and redistribution), under **R-1 to R-9**? | **Yes.** Nothing is approved by saying yes except the preparation of the pack |
| **G-2** | **R-6**: extend the existing A-7 allowlist to two hosts, **or** stand up a **separate proxy and `internal` network** for this source? | **The separate instance.** It keeps the ECB tunnel's *"one host on port 443"* evidence literally true and costs only Compose. Decide this **before** any implementation, since it shapes the whole slice |
| **G-3** | Does admitting `www.gov.uk` conflict with the reasoning that **refused K-5**? | **It is the same host objection with a different purpose** (§3). The owner should answer this explicitly rather than let the two decisions drift apart |
| **G-4** | Who reads the **OGL v3.0 attribution wording** (**R-1**), given the 403? | **The owner, in a browser.** It is a five-minute read and it is a **binding condition**, not a detail |
| **G-5** | Is **3.6-L** to be authorized in a form that **stops short of the knowledge write**, since **no knowledge write is authorized** (Gate 2 is approved but authorizes none — its **O-2**)? | Unchanged from 3.6-L **D-3**: **plausible and bounded**, and it still needs its own authorization |

**Nothing is authorized.** No request may be made to `www.gov.uk` before a
Gate 3 decision for this source **and** an implementing authorization both
exist, and the **allowlist stays at one host** until then.
