# B-1: the `bank_holiday` payload — two amendments presented for approval

**Status: `[BOTH APPROVED AND IMPLEMENTED. The owner approved B1-A and B1-B
option (ii) on 7 December 2026. What was built, every figure and every residual
risk are in `PHASE3_36L_PARTIAL_PROGRESS.md` §14. The one difference from §2's
draft: the `subdivision` pattern is a CLOSED LIST of the three approved codes,
not `GB-[A-Z]{3}`.]` v1.1, 7 December 2026.** Branch `feature/phase3-target-b`. Prepared under **D-26**:
**no independent human review exists, and D-20 is NOT satisfied.**

## 1. What was reconciled without any amendment

The review intake requires a `bank_holiday` payload of **exactly
`{country, date, name}`**, with `country` ISO 3166-1 **alpha-3**
(`services/backend/src/review/validate.ts`). S4's adapter emits
`{division, date, title, notes, bunting, retrieved_at, content_identity}`.

`services/ingestion/cbdc_ingestion/govuk_intake.py` maps one to the other
**inside the existing contract**: `country: "GBR"`, `date` the holiday's own
date verbatim, `name` the title verbatim. **Nothing in the intake, the envelope
schema or the store changed.** 199 of the real response's 253 items map
successfully, offline, from the stored evidence.

## 2. B1-A — the division cannot be expressed, and is lost

**The finding.** ISO 3166-1 alpha-3 has **no code** for *England and Wales*,
*Scotland* or *Northern Ireland*: those are ISO 3166-**2** subdivisions
(`GB-EAW`, `GB-SCT`, `GB-NIR`). So `country: "GBR"` is **correct and
deliberately under-determined**, and the division **cannot** be carried in the
field the contract offers. `notes` (`""` or `"Substitute day"`) and `bunting`
have no field at all.

**What that costs.** A reviewer sees `GBR` and **cannot tell which division an
item came from**. Scotland's 2 January and Northern Ireland's St Patrick's Day
look like UK-wide holidays. The division survives **only** inside the
deterministic `event_id` — an identity, not a readable field — so the items stay
distinct and a redelivery is still a 409, but the distinction is **not visible
to the person deciding**.

**The exact change requested, if approved.** In
`services/backend/src/review/validate.ts`, for `bank_holiday` only:

```
-  if (!hasExactKeys(p, ["country", "date", "name"])) {
-    errors.push("payload: a bank_holiday carries exactly country, date and name");
+  if (!hasExactKeys(p, ["country", "date", "name", "subdivision"])
+      && !hasExactKeys(p, ["country", "date", "name"])) {
+    errors.push("payload: a bank_holiday carries country, date and name, with an optional subdivision");
     return undefined;
   }
+  // ISO 3166-2, which alpha-3 cannot express. Optional, so every existing
+  // synthetic payload stays valid byte for byte.
+  if (p.subdivision !== undefined
+      && (typeof p.subdivision !== "string" || !/^GB-[A-Z]{3}$/.test(p.subdivision))) {
+    errors.push("payload.subdivision: ISO 3166-2, e.g. GB-SCT");
+  }
```

and the subject becomes `bank_holiday.${country}` unchanged, or
`bank_holiday.${country}.${subdivision}` when present — **that second half is
itself a decision**, because the subject is a stored column.

**Why it is presented rather than taken:** the payload shape is an approved
contract (AD-4 §4, AD-12 Part B §6.1), the `hasExactKeys` refusal is the trust
boundary's own rule, and the `subdivision` pattern would be a **new** field in
the envelope schema as well. **B1-A is the decision: add the optional
`subdivision`, or accept the loss.** The recommendation is **to add it**: a
review decision made without knowing the jurisdiction is a weaker record than
the data supports.

## 3. B1-B — 54 of 253 real titles cannot be admitted at all

**The finding, measured.** **54 of the 253** titles in the stored Z-6 response
contain **U+2019** (RIGHT SINGLE QUOTATION MARK): `New Year's Day`,
`St Andrew's Day`, `St Patrick's Day`, `Battle of the Boyne (Orangemen's Day)`.

Two separate rules refuse them, and this matters:

1. the intake's **printable-ASCII** text rule; and
2. this package's own **P-9 canonicalizer**, which raises
   `CanonicalizationError` outside printable ASCII — so such an item **has no
   admissible `payload_sha256`**, and relaxing only the intake's text rule would
   not make it storable.

**What the pipeline does today:** refuses the item, **counts the refusal**, and
**never rewrites the provider's text**. Transliterating `'` to `'` would be
altering real data to fit our validator, which this work will not do silently.

**The options, narrowest first:**

| # | Option | Cost |
|---|---|---|
| **(i)** | **Accept the refusal.** 199 of 253 items are reviewable; the 54 are reported each run | A fifth of the calendar is unreachable, including **New Year's Day** |
| **(ii) RECOMMENDED** | **A full RFC 8785 canonicalizer**, then widen the intake's text rule to a defined Unicode subset | Real work: RFC 8785 requires UTF-16 code-unit ordering and precise escaping. It is the only option that keeps provider text intact **and** hashes it correctly |
| **(iii)** | **Normalize on intake** (U+2019 → `'`), recorded as a transformation | Alters provider data. If ever taken it must be **explicit, logged per item, and the original kept** — not a quiet `replace()` |

**B1-B is the decision: (i), (ii) or (iii).** Until it is taken, the pipeline
stays on **(i)**.

## 4. What neither amendment would change

**No release** (AD-12 §6.2 stays `[OPEN]`), **no display** (**D-1**, **L-G1**,
**L-G8**), **no knowledge write** (**Gate 2 authorizes none**, its O-2), **no
provider request** (Z-6 and G-TS1 are spent), **no privilege, role, migration or
schema change**, and `REVIEW_REAL_INTAKE` / `REVIEW_OBSERVED` stay **off by
default**.
