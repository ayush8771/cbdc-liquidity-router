# The GOV.UK first fetch — an evidence-only procedure under F-2(c)

**Status (updated 6 December 2026): `[GRANTED as Z-6 and EXECUTED.** One request
was made, at 14:51:43 UTC: HTTP 200, 20 070 bytes, not truncated, SHA-256
`d699abfa…dd2c`. The grant amended **X-9**: the raw response is held in local
secure storage **outside Git**, and only its metadata and SHA-256 are committed
(`infra/govuk_fetch/evidence/govuk_single_fetch_20261206T145143Z.metadata.json`).
The result, including the finding that **the body carries no publication
timestamp at all**, is recorded in `PHASE3_36L_PARTIAL_PROGRESS.md` §9. **This
permission is spent: it covered one request on one day, and a second request
needs a second permission.**`**

**Earlier status: `[FINAL for owner decision — NOT AUTHORIZED. v1.1 fixes the date, the
byte ceiling and the restrictions, so the permission is a yes or no rather than
a negotiation. No request has been made to
`www.gov.uk` and none may be made on the strength of this document. It needs a
separate named permission under Z-6.]` v1.0, 6 December 2026.** Branch
`feature/phase3-target-b`. Prepared under **D-26**: **no independent human
review exists, and D-20 is NOT satisfied.**

**Why this document exists.** The owner decided **F-2 as option (c)**: S4 is
deferred until the **actual response schema is verified**. That inverts the
assumed order — **the fetch now comes before the adapter**, so there is no
adapter to validate, normalize or classify what comes back. The fetch is
therefore **evidence-gathering and nothing else** (**D-9**), and it needs a
procedure that is safe **without** an adapter standing behind it.

Precedent: 3.3-L's **G-9**, the single authorized ECB fetch, whose record is
`infra/ecb_fetch/evidence/ecb_single_fetch_20261205T105430Z.json`. **This
mirrors it, minus the adapter.**

## 1. Preconditions — every one of them, before any request

| # | Precondition | State today |
|---|---|---|
| **P-1** | **A separate named permission** from the owner, naming the host, the path, the date and the one request (**Z-6**) | **ABSENT** |
| **P-2** | **S5's live egress evidence taken and recorded** — the GOV.UK `egress-check` green inside `govuk_private`, and the ECB re-run **G-E8** forces | **MET, 6 December 2026**: **26/26**, **26/26** and **27/27**, all `RESULT: OK` (progress record §2.2) |
| **P-3** | Gate 3 approved for this source | **MET** — the pack v1.2, **D-2** |
| **P-4** | The registry record present and **inert by default** | **MET** — S1 |
| **P-5** | **No display path exists for the result** | **MET by L-G1**, and **D-1 unresolved** keeps it so |
| **P-6** | **No store, no quarantine, no observation path** receives the result | **MET**: S2 and S3 are not started, and the intake refuses a real envelope by construction |

**P-1 is now the only one missing** (updated 6 December 2026): **P-2 was met**
when S5's live evidence was taken. So the procedure is **executable**, and the
**single remaining bar is the owner's named permission**. It may not be
waived.

## 2. The procedure

**One request. One day. One host. One path.**

| # | Step |
|---|---|
| **1** | Run **only** inside the `govuk_private` network of `infra/compose.govuk-egress.yaml`, through the CONNECT-only proxy. **No host process, no `curl`, no browser.** The network has **no gateway**, so there is no second path to take by accident |
| **2** | `GET https://www.gov.uk/bank-holidays.json`, **exactly that URL**. No other path, no query, no fragment |
| **3** | **No credential**, and none exists: the interface is keyless (**V-6**) |
| **4** | **Verify TLS** against the system trust store (**T-7**), never disabled |
| **5** | **Follow no redirect.** A 3xx is recorded as a status and the run stops. Nothing reads `Location` |
| **6** | **Bound the read.** A fixed byte ceiling, and a body that exceeds it is recorded as **truncated** and **not parsed**. The size is unknown ahead of time (**V-10**), so the ceiling is a decision the permission should name |
| **7** | **Write the body to the evidence file verbatim, with its SHA-256**, and **do not interpret it**. No schema inference in code, no normalization, no envelope, no hash of a payload that has no agreed shape |
| **8** | **Stop.** One request, recorded; the process exits |

## 3. What the record must contain

In the shape of the ECB evidence file, which is the template:

`source_id`, `host`, `path`, `run_at`, `via_proxy: true`,
`response_status`, `response_content_type`, `response_body_bytes`,
`response_body_sha256`, `response_truncated`, `transport_calls`,
`requests_today`, `credential: "none: keyless (Gate 3 V-6)"`, `fault`,
the **grant reference**, and the **verbatim body**.

**Three fields the ECB record has that this one must NOT have:**
`observations`, `source_timestamp` and `source_timestamp_basis`. **There is no
adapter, no agreed shape and no documented publication timestamp
(V-10, V-11)** — writing any of the three would be the invented timestamp
**F-2(c) exists to refuse**.

## 4. What is still needed (updated 6 December 2026)

**Docker is running** — `docker info` answers **server 29.9.3**, `OSType`
linux — and **P-2 is met**: the confinement is demonstrated in both directions
(**G-E8**), including that **direct outbound to `www.gov.uk` is impossible from
the GOV.UK instance itself**, so the proxy is the only path.

**What is missing is P-1 alone.** The three values it needed are now fixed
below, so the permission is a yes or no.

### 4.1 The fixed terms (v1.1)

| # | Term | Value, and why this value |
|---|---|---|
| **T-1** | **Date** | **The calendar day on which the owner grants the permission, UTC**, and that day only. A permission naming no day cannot be audited against "one request, one day"; one naming a **future** day is a standing licence. If the day passes ungranted, the permission **lapses** and is asked for again |
| **T-2** | **Byte ceiling** | **1 MiB (1 048 576 bytes)**, hard. The size is undocumented (**V-10**); the repository data file shows **three or four divisions** with a few dozen events each, so the plausible response is **tens of kilobytes**, and 1 MiB is two orders of magnitude of headroom while still bounded. **A body that reaches the ceiling is recorded `truncated: true` and is NOT parsed, NOT treated as the schema and NOT treated as evidence** — a truncated prefix that happens to parse is the defect 3.7-L found in `EcbHttpsTransport._read`, and it must not be repeated |
| **T-3** | **Request count** | **Exactly one transport call.** No retry, no backoff, no second attempt on any status. A failure is **recorded and the run ends**; a second attempt needs a second permission |
| **T-4** | **Timeout** | **30 seconds**, connect and read. A timeout is a recorded fault, never a retry |

### 4.2 The restrictions, as terms of the permission

| # | Restriction |
|---|---|
| **X-1** | **Inside `govuk_private` only**, through the CONNECT-only proxy of `infra/compose.govuk-egress.yaml`. **No host process, no `curl`, no browser.** That network has no gateway, so there is no second path to take by accident |
| **X-2** | **`https://www.gov.uk/bank-holidays.json` exactly.** No other path, host, query or fragment |
| **X-3** | **TLS verified** against the system trust store (**T-7**). Never disabled, never a custom CA |
| **X-4** | **No redirect followed.** Nothing reads `Location`; a 3xx is a recorded status and the run ends |
| **X-5** | **No credential**, and none exists (**V-6**) |
| **X-6** | **The body is recorded verbatim with its SHA-256 and NOT interpreted.** No schema inference in code, no normalization, no envelope, no `payload_sha256`, no plausibility check, no store, no quarantine, no observation path, no display |
| **X-7** | **The record omits `observations`, `source_timestamp` and `source_timestamp_basis`** (§3). With no adapter and no documented publication timestamp, writing any of them is the invented timestamp **F-2(c)** refuses |
| **X-8** | **No knowledge write** on any path (**Gate 2 authorizes none**), and **no display** (**L-G1**, **D-1** unresolved, **L-G8** open) |
| **X-9** | **The evidence file is the only output.** It is committed; no row reaches any database |

### 4.3 What still has to be written, and by whom

**No fetch script exists for this source.** Writing one is **part of the
permission**, not of this document: roughly forty lines — a `CONNECT`, a `GET`,
a bounded read, a JSON dump of §3's fields. It may reuse
`infra/ecb_fetch/ecb_https_transport.py` **only if** that reuse carries the
`Content-Length` whole-response rejection 3.7-L added, since the short-body
defect is exactly what **T-2** guards against.

## 5. What the fetch would resolve, and what it would not

**Resolves:** the response's actual shape — field names, nesting, the division
keys, the date format, and **whether anything in it can serve as a published
timestamp**. That last one is the question **F-2** turns on, and it decides
whether **option (a)** (a narrowly scoped control change) is needed at all.

**Does not resolve:** **D-1**, the OGL v3.0 attribution wording (**L-G8** —
seven failed routes, latest HTTP 403), so **display stays blocked by L-G1**
whatever the body contains. Nor the **rate limit, support status, versioning,
caching or publication horizon**, none of which is documented (**V-7 to V-9**,
**V-11**) and none of which one response reveals.

## 6. What this document does not do

**It authorizes nothing.** No request has been made to `www.gov.uk`. **No code
is written** — no fetch script exists for this source, and writing one is part
of the permission, not of this document. **No allowlist changed**, **no
migration**, **no S3**, **no knowledge write** (**Gate 2 is APPROVED and
authorizes none** — its **O-2**), **no PR, no merge, no deployment**. **Gates 1
and 4 stay CLOSED**, Gate 3 covers two sources and two event types, and **D-20
is NOT satisfied**.
