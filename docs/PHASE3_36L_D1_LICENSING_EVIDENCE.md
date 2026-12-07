# D-1 — OGL v3.0 licensing evidence, presented for owner decision

**Status: `[GRANTED. D1-A, D1-B and D1-C all APPROVED by the owner on 7 December
2026 under D-26. L-G8 is CLOSED, D-1 is RESOLVED, and L-G1 is lifted to L-G1'
(the §6 conditions). L-G1' is implemented reviewer-only in code
(`reviewerObservedPayload`); dashboard display stays BLOCKED.]` v1.1, 7 December
2026.** Branch `feature/phase3-target-b`. Granted under **D-26**: **no
independent human review exists, and D-20 is NOT satisfied** — solo approval, by
the owner's own standing decision.

**This document writes no knowledge, displays no value, merges nothing and
deploys nothing.** It records the licence evidence the owner supplied, reads it,
and defines the precise conditions under which L-G1 could be lifted. It
**reopens nothing**: 3.6-L-partial stays CLOSED, every gate stays as it was.

## 1. Provenance of the evidence — this is the thing that was missing

Until now the OGL v3.0 attribution wording had **never been retrieved by this
project's tooling**: `PHASE3_GATE3_GOVUK_DECISION_PACK.md` §6.1 records seven
failed routes (HTTP 403 from The National Archives, HTTP 202/empty from
legislation.gov.uk), and an eighth automated attempt on 7 December 2026
reproduced them exactly. **L-G8** therefore held: the only candidate wording was
hearsay from another AI assistant, unverified against the licence text.

**On 7 December 2026 the owner supplied the official licence text directly**, as
two PDFs, now archived in-repo as durable artefacts:

| Artefact | SHA-256 |
|---|---|
| `docs/phase3-evidence/d1_ogl/open_government_licence_v3.pdf` | `d4ad33eec81dc91d62c269a3e8b8ef82636f894a4410adccf9a59045e02fdd32` |
| `docs/phase3-evidence/d1_ogl/govuk_terms_and_conditions.pdf` | `91e264153484e37827989286212f1d74b22e3220502b50fae517f9d5d1954e0b` |

This is the closure route the Gate 3 pack's L-G8 itself named: *"Closed only by
the licence text being read and recorded, or the page archived into the
repository as an artefact."* **Both are now done.** The wording below is quoted
from the archived licence PDF, **not from memory**.

## 2. The attribution requirement, verbatim (resolves W-1 / D-1)

The OGL v3.0, under **"You must (where you do any of the above):"**, requires:

> acknowledge the source of the Information in your product or application by
> including or linking to any attribution statement specified by the Information
> Provider(s) and, where possible, provide a link to this licence;

And immediately after:

> If the Information Provider does not provide a specific attribution statement,
> you must use the following:
>
> **Contains public sector information licensed under the Open Government Licence v3.0.**

**V-5 already established that GOV.UK supplies no source-specific attribution
statement** for this feed. Therefore the **default statement applies**, and the
exact required attribution text is, character-for-character:

> **Contains public sector information licensed under the Open Government Licence v3.0.**

plus, *where possible*, a link to the licence:
`http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/`.

## 3. The Crown copyright question, resolved (resolves the open half of L-G8)

L-G8 recorded as **UNKNOWN** whether the attribution must also carry a Crown
copyright notice. The evidence answers it:

* The **OGL v3.0 text imposes no separate Crown-copyright-notice obligation**
  on a re-user. The "You must" block lists exactly one attribution obligation —
  the statement in §2 — and nothing more.
* **GOV.UK terms, "Using GOV.UK content"**: *"Most content on GOV.UK is subject
  to Crown copyright protection and is published under the Open Government
  Licence (OGL) … You can reproduce content published on GOV.UK under the OGL as
  long as you follow the licence's conditions."* So Crown copyright is the
  underlying status; **re-use is governed by the OGL conditions**, which are the
  single attribution statement.

**Conclusion:** the one attribution string in §2 is sufficient. **No additional
Crown copyright notice is required** for displaying bank-holiday data. (The
`© Crown copyright` mark in the GOV.UK page footer is the page's own marking, not
an obligation the OGL places on a re-user.)

## 4. Exemptions, checked against bank-holiday data (ask: applicable exemptions)

The OGL v3.0 "Exemptions" section says the licence **does not cover**: personal
data; information not published/disclosed under access legislation; departmental
or public-sector logos, crests and the Royal Arms except where integral to a
document or dataset; military insignia; third-party rights the provider cannot
license; other IP rights (patents, trade marks, design rights); identity
documents such as the British Passport.

**Applied to `govuk.bank_holidays` (dates, holiday titles, division names, a
`bunting` flag — JSON):**

| Exemption | Applies? |
|---|---|
| Personal data | **No** — no personal data in holiday dates/titles |
| Not published under access legislation | **No** — openly published feed |
| Logos / crests / Royal Arms | **No** — not present in the data payload |
| Military insignia | **No** |
| Third-party rights | **No** — Crown-owned public-sector information |
| Other IP (trade marks etc.) | **No** |
| Identity documents | **No** |

**No OGL exemption applies to the bank-holiday data payload.** The data is
cleanly re-usable under OGL v3.0 subject only to the §2 attribution.

## 5. Source-specific restrictions on GOV.UK bank-holiday data (ask #2)

From the GOV.UK terms:

* **Non-endorsement** (OGL "Non-endorsement" clause, echoed by GOV.UK's
  "Linking to GOV.UK"): the licence grants **no right to use the Information in a
  way that suggests official status or endorsement** by GOV.UK or a government
  body. **This is a binding display condition** — see L-G1' in §6.
* **No warranty / freshness**: *"We make most of the content on GOV.UK
  available through feeds … they might use versions of our content that have been
  edited and stored for later use ('cached'). We do not give any guarantees …
  about the accuracy or completeness … The most up to date version … will always
  be on GOV.UK."* Already handled by the adapter's provenance/freshness profile;
  no new obligation, but the display must not assert authority the feed does not
  carry (ties to non-endorsement).
* **Operational, not licensing** (from prior research, unchanged): GOV.UK calls
  the JSON an **unsupported API that may change without notice**. A stability
  caveat, not a re-use restriction.

**No source-specific licensing restriction beyond attribution + non-endorsement
was found.**

## 6. Precise conditions to lift L-G1 (ask #3)

L-G1 may be lifted **only when all of the following hold**, and each is testable
except where noted:

1. **L-G1' attribution rendered.** Every displayed GOV.UK value carries the
   exact string from §2 — `Contains public sector information licensed under the
   Open Government Licence v3.0.` — rendered beside the value (as L-C1 does for
   the ECB), with a link to the licence where possible. *Test:* a rendered-DOM
   assertion; a missing or non-matching attribution **withholds the value**
   (same mechanism L-G1 already specifies).
2. **No endorsement implied.** The display must not present the value as
   official status or GOV.UK endorsement. *Test:* copy review of the panel
   label/wording; no "official", "endorsed by GOV.UK" or equivalent.
3. **Authenticated reviewer visibility first.** Before any dashboard display,
   `payload` is released from `withholdRealPayload` **only to an authenticated
   reviewer on the observed review API**, so a human reads the content they
   cite. *Test:* the existing review-API auth path, plus a check that the
   observed `payload` is served to a reviewer and still withheld from the
   unauthenticated/served dashboard response until condition 1 is met.
4. **Crown-copyright finding recorded** (§3) — satisfied by this document; no
   separate notice required.

**Lifting L-G1 is an owner decision (D1-B / D1-C), not this document's act.**

## 7. Exact owner decisions

* **D1-A — Accept the evidence.** Confirm the archived PDFs (§1 hashes) are the
  authoritative OGL v3.0 / GOV.UK terms evidence, closing **L-G8** (wording now
  retrieved and recorded; Crown-copyright question answered, §3).
* **D1-B — Resolve D-1.** Record **D-1 = RESOLVED**: the required attribution
  wording is §2's verbatim string, no exemption applies to the data (§4), and
  the only display conditions are attribution + non-endorsement (§5).
* **D1-C — Lift L-G1, conditionally.** Replace L-G1 with **L-G1'** (§6
  conditions 1–3). This authorizes *display* of GOV.UK bank-holiday values once
  those conditions are implemented and tested; it does **not** authorize a
  knowledge write (still A-1) or any provider fetch.

## 8. What stays true regardless

**No knowledge write exists or may be built** (A-1 still required). **No
provider fetch** is authorized. **No value is displayed** until L-G1' is
implemented *and* the owner lifts L-G1. **Gates 1, 2 and 4 stay CLOSED**; Gate 3
covers two sources and two event types. **`ppoProjected` stays disabled.**
**D-20 is NOT satisfied.** **No PR, no `main` merge, no deployment.**
