# K-7 — is TARGET closing-day data available through `data-api.ecb.europa.eu`?

**Status: `[RESEARCH — documentation only. Answer: NOT FOUND, with one caveat
that matters]`. v1.0, 6 December 2026.** Branch `feature/phase3-target-b`.
Prepared under **D-26**: **no independent human review exists, and D-20 is NOT
satisfied.**

**Owner decisions of 6 December 2026, recorded here:**

* **K-5 — REFUSED for `www.ecb.europa.eu`.** The A-7 allowlist stays at **one
  host**, `data-api.ecb.europa.eu`. No second ECB host is admitted, and
  `docs/PHASE3_K5_EGRESS_ANALYSIS.md` §5's recommendation is adopted.
* **K-7 — APPROVED**: documentation-only research into whether TARGET
  closing-day data is available through the already-allowlisted API host.

**What was and was not done.** Human-readable documentation pages only. **No
URL under `data-api.ecb.europa.eu` was fetched**, **no SDMX data or structure
query was issued**, no provider data request of any kind was made, and **no
allowlist, code, registry, configuration or test changed**. **Gates 1, 2 and 4
stay CLOSED**, Gate 3 stays approved for one source and one event type,
**`ppoProjected` stays disabled**, and **3.6-L stays unauthorized and not
started**.

## 1. The answer

**NOT FOUND.** No documentation read in this work names a dataset, dataflow or
resource on the ECB Data Portal that provides TARGET closing days, bank
holidays, a settlement or business calendar, or non-publication dates.

**The caveat, stated first because it limits the finding.** The two pages that
would have been authoritative — the Data Portal's own API help —
**could not be read**: `data.ecb.europa.eu/help/api/data`,
`/help/api/overview`, `/help/api/metadata` and `/help/data-examples` each
returned **HTTP 503 Service Unavailable**, on repeated attempts across two
separate runs. So this is **"not found in the documentation that could be
read"**, not "proven absent from the portal". The distinction is the whole
difference between a negative finding and a verified absence, and nothing here
claims the latter.

| Page | Status | Calendar/holiday dataset named? |
|---|---|---|
| `data.ecb.europa.eu/help/api/data` | **HTTP 503** (twice) | Not determined |
| `data.ecb.europa.eu/help/api/overview` | **HTTP 503** (twice) | Not determined |
| `data.ecb.europa.eu/help/api/metadata` | **HTTP 503** | Not determined |
| `data.ecb.europa.eu/help/data-examples` | **HTTP 503** | Not determined |
| `www.ecb.europa.eu/stats/.../sdmx/html/index.en.html` | **HTTP 200**, read in part (39,894 of 54,080 characters verbatim) | **No.** The verbatim portion names **no dataflow code at all** — not `EXR`, not any other — and no calendar or holiday dataset |

Two incidental observations from the readable page, both recorded as **weak**
because they come from a model-extracted summary of the unread remainder rather
than verbatim text: a navigation label *"ECB public holidays"* under Contacts,
and a link *"TARGET professional use documents and links"*. Both are **menu
entries, not datasets**, neither was followed, and neither is evidence of a
machine-readable calendar.

## 2. What the wider search found, and why it supports the same conclusion

A web search for an ECB Data Portal holiday or calendar dataset returned **no
ECB endpoint**. The recurring account in third-party material — **not an ECB
publication, and recorded as such** — is that *the ECB publishes the closing-day
**rule** (six named days, applicable since 2002) but not a machine-readable list
of the resulting dates*, which is why third-party calendar sites state in terms
that their own 2026 and 2027 tables are **derived** from that rule.

**That is exactly what this project already does, and it did it correctly.**
`registry/target_closing_days.json` holds the dates **as configuration**
(**D-G3-8**), read by a person from the ECB's own working-hours page on
5 December 2026 and **cross-checked against the Deutsche Bundesbank's published
holiday list**, with an uncovered year a **refusal, not an assumption**. The
research therefore **confirms the existing design rather than displacing it**:
there is no feed to replace the hand-verified file with.

## 3. Consequence for the K-4 candidate

**ECB TARGET closing days is withdrawn as the next Gate 3 candidate.** Its
blockers are now all three closed against it:

* **No machine-readable endpoint** on the approved host (**K-5 §6 B-1**, this
  document).
* The only known ECB source is an **HTML page for people**, so ingesting it is
  **extraction** — and **ScrapeGraphAI and C-13 are unapproved** (**B-3**).
* Reaching that page needs a **second allowlisted host**, which **K-5 refuses**
  (**B-4**).

It remains a perfectly good *configuration* source. It is not a provider.

## 4. Recommended alternative

**`https://www.gov.uk/bank-holidays.json`** — the UK Government's Bank Holidays
API, as documented on GOV.UK's own API catalogue (`api.gov.uk/gds/bank-holidays/`).

| Why it is the better candidate | |
|---|---|
| **Machine-readable by design** | **JSON**, not a page for people. **No extraction, no parser to approve, so B-3 disappears** and ScrapeGraphAI stays unapproved and unneeded — which is the single biggest difference from the ECB candidate |
| **The right corridor** | It covers **GBR**, and **GBR→PHL is the corridor every diagnosed PPO failure sits in** — the gap KP-1's **L-1** had to record. It is also the corridor with no real regulatory fact |
| **The right event type** | A bank holiday is a **`bank_holiday`**, which the 3.6-S review intake **already accepts**. No new validation behaviour is needed — only the authorized admission of a real envelope (**B-6**) |
| **Keyless and public** | No credential, as `ecb.fx.reference` is keyless |
| **One new host** | `www.gov.uk`, a **single documented API path**, replacing the proposal to admit a whole general-purpose website |

**The three things to settle before it could be proposed for Gate 3, none of
them resolved here:**

1. **GOV.UK's own API page lists this as an unsupported API that may change
   without notice.** For a once-a-year calendar read behind a refusing adapter
   that is tolerable, but it must be **recorded as a term, not discovered
   later** — and it means the hand-verified configuration pattern should stay
   as the fallback rather than be retired.
2. **The licence must be read from GOV.UK itself.** Third-party pages say Open
   Government Licence; **that was not verified** in this work and a third-party
   claim about a licence is not a licence.
3. **Coverage is typically a year or two ahead**, so an uncovered year must stay
   a **refusal**, exactly as `ecb_fx.py` already does.

**It is a candidate, nothing more.** A Gate 3 decision needs its own O-2-style
provider evaluation, an owner licence decision (**AD-13 §3.2**, per source), a
rate-limit and retention analysis, an egress review for the new host, and a
3.6-L authorization of its own. **None exists, and no request may be made to
`www.gov.uk` before all of them do.**

## 5. Where KP-1 lives, and why it is not here

KP-1's implementation was **reverted from this branch** on 6 December 2026, under
the owner's **Option B**, and is preserved on **`feature/phase1-kp1-knowledge`**
at commit `935b0bb`. The reason is the **AD-6 T-7** protected-paths gate: it
guards `src/`, `data/`, `outputs/` and `tests/` against the Phase 2 baseline
`28da68f`, and KP-1 modified four such files and added three more. The gate
**failed correctly** on `935b0bb`, on **both attempts** — a deterministic
failure, not a flake — and **no T-7 exception was widened to make it pass**,
because that allowlist *is* the control. `python e2e/p3_safeguards.py protected`
passes on this branch again. The P5 decision, the three cited facts and the
retrieval measurement are **unaffected**: they are recorded in
`docs/PHASE1_KP1_RESULTS.md` and implemented on the Phase 1 branch.

## 6. Unchanged

**Gate 2 stays CLOSED**, Gates 1 and 4 stay CLOSED, Gate 3 covers one source
and one event type, the **A-7 allowlist stays at one host**, **`ppoProjected`
stays disabled**, **no automated knowledge write exists or may be built**, and
**3.6-L stays unauthorized and not started** with its blockers **B-1 to B-9**
as `docs/PHASE3_K5_EGRESS_ANALYSIS.md` §6 records them.
