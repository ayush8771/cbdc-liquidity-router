# Phase 3.6-L-partial — bounded synthetic-plus-one-real-record exit, presented for decision

**Status: `[GRANTED. X-1 and X-2 both APPROVED by the owner on 7 December 2026,
under D-26, expressly accepting limitations L-1 to L-13. 3.6-L-partial is
REACHED and CLOSED. v1.1 records the grant and adds X-2's operating
prohibition at L-3; no evidence figure, scope line, non-claim or limitation
changed.]` v1.1, 7 December 2026.** Branch `feature/phase3-target-b`. Granted
under **D-26**: **no independent human review exists, and D-20 is NOT
satisfied** — solo approval, by the owner's own standing decision.

**3.6-L-partial is a milestone exit, not a gate.** It is **CLOSED TO NEW
FEATURES**. **Gates 1, 2 and 4 stay CLOSED** in the sense that matters here:
**no knowledge write is authorized**, nothing is exposed, and `ppoProjected`
stays disabled. **Full 3.6-L is NOT reached** — **Z-10 / D-11** settled that,
because full 3.6-L includes the cited knowledge update. The remaining work,
its authorizations and its dependencies are in
`docs/PHASE3_36L_COMPLETION_PLAN.md`.

> **The first thing a later milestone should know.** This slice carries the
> project's **first real GOV.UK content through its own review path**, and
> **nothing about that content is displayed**. `payload` is withheld from the
> observed review API under **L-G1**, so **a reviewer judges provenance, shape
> and content identity — never the content**. **No claim of content-level
> human review may be made from this slice**, and C-11 is a pipeline and
> authorization demonstration, nothing more. Lifting that needs **D-1 resolved**
> and **L-G1 lifted**, which this record does not do.

## 1. What is being presented

The **S1 to S6** work of `docs/PHASE3_36L_PARTIAL_AUTHORIZATION_PROPOSAL.md`
(**Z-1 to Z-10 granted**), as corrected by two rounds of review on 7 December
2026 — **four critical** and **thirteen informational** findings, plus **three**
defects found by running the evidence rather than reading it. Every finding,
with its status, is in `PHASE3_36L_PARTIAL_PROGRESS.md` §§15–17.

**Commits:** `56d4d82` (the four criticals), `d8db728` (the thirteen), and this
round's.

## 2. The five bounds of the authorization, each checked

| Bound | Held? |
|---|---|
| **1. No display** | **HELD, and now enforced in code.** The observed family's `payload` is withheld by `withholdRealPayload`; four checks through real Nginx, one scanning the whole served response for every stored payload value |
| **2. No knowledge write** | **HELD.** None exists on the path, asserted at source level, undefeatable by a dynamic import since finding 7 |
| **3. Inert by default** | **HELD.** `GOVUK_BANK_HOLIDAYS_ADAPTER` off, `selected_records(allow_real=False)` fails closed, `REVIEW_QUEUE`/`REVIEW_REAL_INTAKE`/`REVIEW_OBSERVED` all off, D-24 defaults unchanged |
| **4. Nothing exposed** | **HELD.** D-16. Loopback only; the disposable check stacks publish on their own loopback ports and are removed |
| **5. No new privilege beyond M-1 to M-7** | **HELD.** No grant, revoke, role, trigger, RLS, schema or migration change in either round. `cbdc_retention` granted nothing |

## 3. C-1 to C-12, final

| # | Verdict | Evidence |
|---|---|---|
| **C-1** | **MET** | default off asserted; fails closed |
| **C-2** | **MET, LIVE** | `verify-db-roles.mjs` **125/125 OK**; `smoke-m8-review-queue.mjs` **13/13 OK**; 3.6-S's append-only behaviour unchanged |
| **C-3** | **MET**, on the 6 December capture | the shipped `quarantine()` statement asserted to carry `ON CONFLICT DO NOTHING`, no target, no `RETURNING`, **before M-4**. Not re-takeable now: M-4 is applied |
| **C-3a** | **MET, and ENFORCED, with a discriminating control** | `assertObservedIsolation` refuses start-up unless **both** relations are denied. `isolation_guard_check.sh` **5/5 OK**: refuses naming the base table with no grants, **STARTS** with them, refuses naming the observed view when half-applied |
| **C-4** | **MET** | 17 fault tests, every classification read from the adapter's own report |
| **C-5** | **MET, and the gap is now closed by configuration** | ceiling in code; the rollback hole fixed; **durable with a ledger configured**, proved across a simulated restart. **Ledger-less it is process state** — see L-3 |
| **C-6** | **MET, stronger than written** | duplicate keys and nesting now refuse too |
| **C-7** | **MET, and now meaningful** | the scan was defeatable by a dynamic import; `__import__`, `importlib`, `exec(`, `eval(` are forbidden on the path |
| **C-8** | **MET, LIVE** | GOV.UK egress **26/26 OK** |
| **C-8a** | **MET, LIVE, both ways** | **26/26** and **26/26**, each naming its instance; `egress-check-service` **27/27** |
| **C-9** | **MET, LIVE** | **not met when first reported.** Three unit tests plus four checks through real Nginx |
| **C-10** | **MET** | source level, undefeatable by a dynamic import |
| **C-11** | **MET as a pipeline and authorization demonstration ONLY** | `review_stack.sh --observed` **84 passed, 0 failed, OK**, including §8g on the **genuine Z-6 record** |
| **C-12** | **MET, LIVE** | §4 |

**C-11's genuine record, precisely.** The Z-6 response was read **offline** from
local secure storage outside the repository, verified against its recorded
digests before use — file SHA-256 `252acdb2…58db8`, body SHA-256
`d699abfa…6dd2c`, 20 070 bytes, status 200, not truncated, `run_at`
**2026-12-06T14:51:43.193954+00:00**. **253 observations, 253 admissible, 0
refused.** One item was admitted end to end, its stored name **hashing to the
provider's own bytes** (compared as SHA-256s, so no provider text was printed),
its subject carrying the subdivision, **still quarantined** afterwards, with
**no `ObservationEvent` and no `AuditLog` row**. **No provider request was made:
Z-6 and G-TS1 stay spent and the interlock refuses them by name.**

## 4. Evidence

| Check | Result |
|---|---|
| `verify-db-roles.mjs` (private-dev, all three roles) | **125/125, `RESULT: OK`** |
| `smoke-m8-review-queue.mjs` | **13/13, `RESULT: OK`** |
| `isolation_guard_check.sh` | **5/5, `RESULT: OK`** (own disposable database) |
| `review_stack.sh` synthetic | **49 passed, 0 failed, `RESULT: OK`** |
| `review_stack.sh` observed + §8g genuine record | **84 passed, 0 failed, `RESULT: OK`** |
| GOV.UK / ECB egress / `egress-check-service` | **26/26** / **26/26** / **27/27**, all `RESULT: OK` |
| backend `run-tests.mjs`, live `DATABASE_URL` | **2458 unit + 38 integration, 0 fail, 0 skipped** |
| `npx tsc --noEmit` | clean |
| ingestion / `infra/scripts` / Phase 1 | **1818** / **708** / **193 passed, 9 warnings** |
| `check_event_contracts.py` | conforms; **a generated envelope conforms**, which it did not before |

### 4.1 How the role connections were made

The five role secrets are held in files **outside the repository** and were not
available to this session, so on the **persistent** private-dev target each role
was driven as `?options=-c role=<role>` from the owner connection. PostgreSQL
evaluates privileges for the `SET ROLE` target and none of the three is a
superuser, so **every privilege result is the same result**. What it does **not**
exercise is each role's **password and login**; that half rests on the
6 December apply evidence, unchanged since. `isolation_guard_check.sh` **does**
use real role credentials, because it mints its own on a disposable database.

## 5. Non-claims — part of any grant

1. **No content-level human review is claimed.** The payload is withheld.
2. **No real value is displayed anywhere.**
3. **No provider request was made by any of this work.**
4. **No knowledge is written. Gate 2 stays CLOSED** and authorizes none.
5. **No real network fault was exercised** by this slice.
6. **No capacity or latency evidence** for these routes; official exit
   criterion 9's figures remain 3.7-S's.
7. **Nothing is exposed.** Gate 4 stays CLOSED.
8. **D-20 is NOT satisfied** and **no independent review exists**.

## 6. Limitations — part of any grant

| # | Limitation |
|---|---|
| **L-1** | **Synthetic plus ONE real record.** Real observed data beyond the stored Z-6 response must not be admitted |
| **L-2** | **A reviewer cannot see the content.** L-G1 withholds it; the second-reviewer rule and `fx_rate` release stay `[OPEN]` |
| **L-3** | **The daily ceiling is durable ONLY with a ledger configured.** Ledger-less it is process state and a restart hands back the day's request. **Activation restriction: any configuration that can restart the adapter must inject a `CeilingLedger`.** **X-2's operating prohibition, a term of the grant (7 December 2026): the ledger carries 3.3-L's own recorded shortcut — no file lock — so CONCURRENT OR SCHEDULED FETCHING IS PROHIBITED until an exclusive lock exists, failing closed on a held lock.** One hand-run process at a time, as `run_single_fetch.py` is. Two processes sharing one ledger each load a snapshot and overwrite the other's counters, which is the restart bypass by another route; a scheduler is the same hazard repeated |
| **L-4** | **A suspended adapter still reports `running`** (finding 5), in **both** adapters. Bounded by `adapter.state` having no wire or display surface here, and by `suspended_reason` carrying the truth. **Activation restriction: `adapter.state` must not be used as a health signal for this source** until AD-9 gains a state for it |
| **L-5** | **B-9: the TypeScript canonicalizer is printable-ASCII only** while the Python one is RFC 8785 over full Unicode, and the **cross-language Unicode vectors are unwritten**. Bounded by three things, all asserted: the intake does **not** recompute `payload_sha256`, no review module reaches the canonicalizer, and the canonicalizer **throws** on the provider's own U+2019 rather than producing a different digest. **Activation restriction: nothing on the review path may recompute a payload hash until B-9 is resolved** |
| **L-6** | **Provenance separation is by privilege for `QuarantinedEvent` and `ObservationEvent` only.** `ReviewRecord` and `ReviewerIdentity` stay unisolated |
| **L-7** | **Retention is unenforced** |
| **L-8** | **Redistribution is not permitted** by the registry record. The intake CLI prints real provider text to stdout; its output must not be committed, pasted into a document or logged |
| **L-9** | **C-3 cannot be re-taken** on this target: M-4 is applied |
| **L-10** | **The role password/login path is unexercised** on the persistent target (§4.1) |
| **L-11** | **`AD-10`'s catalogue gap** stays open; the **stale-row-then-409** queue behaviour stands; a **deactivated reviewer cannot be re-enrolled** |
| **L-12** | **None of this runs in CI.** Z-9 settled that: unit and privilege-shape tests yes, the egress checks and the live end-to-end no. Every live figure here is **developer-machine evidence** |
| **L-13** | **L-G8** stands: attribution never retrieved, provenance external, Crown-copyright requirement unknown |

## 7. The decision

| Ref | Decision | Status |
|---|---|---|
| **X-1** | Grant the **bounded 3.6-L-partial exit**, strictly within §1's scope, §5's non-claims and §6's limitations L-1 to L-13, on the evidence of §3 and §4 — **and on the standing constraint that no content-level human review may be claimed while L-G1 withholds the content** | **GRANTED**, 7 December 2026, under **D-26**, limitations **L-1 to L-13 expressly accepted** |
| **X-2** | Ratify the one change that could be read as exceeding the authorization: the **durable ceiling ledger**. It reuses the already-approved `infra/ecb_fetch/ceiling_ledger.py` and makes C-5's *"as 3.3-L's D-G3-7 ceiling is"* literally true, adds **no** default (`ledger=None` keeps today's behaviour) and **no** new mechanism, and the only change to the shared module is an **optional `label`** whose default leaves every existing message byte-for-byte unchanged. **If the owner reads this as scope expansion, revert it and restore L-3 as an open gap** | **GRANTED — the ledger is RETAINED**, 7 December 2026, with the **operating prohibition** now recorded at **L-3**: no concurrent and no scheduled fetching without locking |

**What this exit would NOT be.** It is a **milestone exit, not a gate**.
**Gates 1, 2 and 4 stay CLOSED**; **Gate 3** stays approved for **two sources
and two event types**; **full 3.6-L is NOT reached** — **Z-10/D-11** settled
that, because full 3.6-L includes the cited knowledge update, for which **no
authorization exists**. **No PR, no `main` merge, no deployment.**

**Still open and not for this record:** **D-1** (so **L-G1** stays), **D-20**,
finding 5's state machine, **B-9**, the second-reviewer rule, `fx_rate`
release, retention, and the `ReviewRecord`/`ReviewerIdentity` isolation.
