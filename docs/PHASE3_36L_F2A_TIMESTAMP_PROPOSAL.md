# F-2(a): the narrowest source-specific timestamp adjustment for `govuk.bank_holidays`

**Status: `[APPROVED. The owner granted F-2A-1 as option (i) on 6 December 2026
and authorized S4 implementation. The permission is for the single `source_id`
`govuk.bank_holidays` and nothing else; ECB controls are unchanged. What was
built, and every limitation of it, is recorded in
`PHASE3_36L_PARTIAL_PROGRESS.md` §11.]` v1.1, 6 December 2026.** Branch `feature/phase3-target-b`. Prepared
under **D-26**: **no independent human review exists, and D-20 is NOT
satisfied.**

## 1. The measured fact this rests on

**Two requests, both authorized, both recorded** (metadata in
`infra/govuk_fetch/evidence/`, raw records outside Git):

| | |
|---|---|
| **Z-6**, one GET, 6 Dec 2026 14:51:43 UTC | HTTP 200, 20 070 bytes, SHA-256 `d699abfa…dd2c`. **No publication timestamp anywhere in the body**: the field union over all 253 events is `{bunting, date, notes, title}` |
| **G-TS1**, one HEAD, 6 Dec 2026 15:00:11 UTC | HTTP 200. **`Last-Modified` is ABSENT.** The headers present are `Date`, `Age: 508`, `ETag: W/"d699abfad684b428392302cd9f3fd32f"`, `Cache-Control: max-age=3600, public`, `X-Cache: HIT`, `Via: 1.1 router, 1.1 varnish`, plus security and CDN headers |

**So the provider publishes no publication instant at all** — not in the body
and not in the headers. **G-TS1 is answered: there is nothing to adopt.**

### 1.1 Why the headers that exist are not a publication time

| Header | Why it is not a publication instant |
|---|---|
| **`Date`** | The **CDN's response time**, 15:00:10 GMT — eight minutes after our own GET. It moves on every request and is unrelated to when the data changed |
| **`Age: 508`** | Seconds the object has sat in **this one Fastly node's** cache. It dates a **cache entry**, not the publication, and a different node would answer differently |
| **`ETag`** | **A content identity, not a time.** `W/"d699abfad684b428392302cd9f3fd32f"` is exactly the **first 32 hex characters of the body's SHA-256** — measured, not assumed. It tells you **whether** the content changed, never **when** |
| **`Cache-Control: max-age=3600`** | A freshness **policy**. It bounds staleness to an hour, which is a useful fact about the pipeline and is still **not a timestamp** |

**`Last-Modified` was never there to be equated with publication** — the
question the grant asked us not to answer automatically does not even arise.
Had it been present it would still have described the **origin's object**, via a
Varnish/Fastly cache, not the Government's decision to publish; this record says
so explicitly so that a future reader does not adopt it on sight.

## 2. The decision requested — F-2A-1, one choice of four

A real source must declare `timestamp_basis: published` (the shipped validation,
and 3.3-L's own record for ECB). **`govuk.bank_holidays` cannot.** The options,
narrowest first:

| # | Option | What it means |
|---|---|---|
| **(i) RECOMMENDED** | **A source-scoped `retrieved` basis, for this one `source_id` and nothing else** | `govuk.bank_holidays` alone may declare `timestamp_basis: retrieved`, with `source_timestamp` = the instant of our own successful fetch, and the **`ETag` recorded alongside as the content identity** that makes change detection real. One literal in one allowlist, in the shape S3's `REAL_SOURCE` already uses: **no pattern, no prefix, no second source** |
| **(ii)** | A new basis name, e.g. `content_identity` | Honest, but it adds a value to the contract, the envelope, the metrics and the display vocabulary — a wider change for the same information |
| **(iii)** | **Refuse the source** | Defensible: a source with no publication instant is dropped, as FATF, BSP and legislation.gov.uk were. The cost is that **GBR**, the corridor of every diagnosed PPO failure, keeps no calendar source |
| **(iv)** | Derive a timestamp from `Date` or `Age` | **Rejected, and recorded as rejected**: both are CDN artefacts (§1.1). This would be the invented timestamp F-2(c) exists to refuse |

### 2.1 Why (i) is the narrowest that works

- **It changes no ECB control.** `ecb.fx.reference` keeps `timestamp_basis:
  published`, its `published` derivation, its calendar refusal, its D-G3-7
  ceiling and its A-7 allowlist of one host. The adjustment is keyed on **one
  literal `source_id`**, so no other record — present or future — inherits it;
  a second source needs its own Gate 3 decision and its own entry. *(This is
  the same single-literal keying 3.4-L's F-1 fix used for the late horizon, and
  the same limitation applies: it is deliberately not general.)*
- **It cannot widen by configuration.** The allowlist is a literal in source,
  not an environment variable, not a registry field the record itself can set.
- **It is honest in what it stores.** `retrieved` says exactly what is known: we
  saw this content at this instant. The `ETag` says which content. Nothing
  claims to know when the Government published it.
- **It does not touch freshness or display.** The source's profile stays
  `live_max_age_ms: null` (**never Live**), and **display stays blocked** by
  **L-G1**, **D-1** and the unresolved OGL attribution wording (**L-G8**),
  whatever the basis is called.

### 2.2 What option (i) would still NOT authorize

**No part of this proposal starts S4.** If F-2A-1 is granted as (i), S4 still
needs **its own authorization** for the adapter, its calendar-coverage refusal,
its request ceiling and its fault set. And it would still carry these:

- **A `retrieved` basis is weaker evidence than `published`.** A value's age is
  measured from **our** fetch, so a stale object served from cache looks as
  fresh as a new one. `Cache-Control: max-age=3600` bounds that error to about
  an hour, **as a provider policy we do not control and have measured once**.
- **Change detection via `ETag` is unimplemented and unauthorized**; it is named
  here as the thing that makes (i) defensible, not as something that exists.
- **One observation of the headers.** A single HEAD on one CDN node on one day.
  The absence of `Last-Modified` is **not proven permanent**.
- **No capacity, latency, rate-limit, support-status or versioning evidence**,
  and GOV.UK still calls this an **unsupported API that may change without
  notice**; the licence wording is still unverified from GOV.UK itself (**L-G8**).

## 3. What is unchanged by this document

**It authorizes nothing.** **Gates 1, 2 and 4 stay CLOSED**; Gate 3 covers two
sources and two event types; **S3 stays disabled** (`REVIEW_REAL_INTAKE` off);
**no display, no knowledge write, no ingestion, no database write, no migration,
no privilege change, no new grant**; the **D-24 defaults are unchanged**; and
**no further provider request is authorized** — Z-6 and G-TS1 are both spent.
