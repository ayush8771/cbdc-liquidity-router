# Phase 3.7-L authorization — GRANTED

**Status: `[GRANTED]`. v1.1, 6 December 2026.** Branch
`feature/phase3-target-b`. Granted under **D-26**: **no independent human
review of this document exists, and D-20 is NOT satisfied.**

**On 6 December 2026 the owner approved Q-1 to Q-8 as recommended** (§7), so
every slice's governing decision is recorded and S1 to S6 are authorized, each
**strictly within §2's scope, §2.1's acceptance criteria, §3's exclusions and
§4's disclosed blockers**. The grant adds nothing to that scope: it approves
the recommendations in §7 and no other thing. What was implemented, what each
check measured and every limitation are recorded in
**`docs/PHASE3_37L_PROGRESS.md`**; 3.7-L is **NOT reached** on this document,
which is an authorization and not an exit.

The blockers stand as disclosed and are **part of the grant**: **BL-5**'s three
untestable alert windows remain a limitation, and **BL-6** means **official
exit criterion 5 is NOT completed** — its exposed half is **Gate 4** and
**E-8**, which **D-26 §1.1** says solo approval cannot substitute for.

**This is a milestone authorization, not a gate.** **Gates 1, 2 and 4 remain
CLOSED.** Gate 3 stays approved for **one source and one event type**.

## 1. Why 3.7-L is the right next milestone, and what it is not

3.7-S reached its synthetic exit on 5 December 2026 and **met official exit
criterion 9** on the first dispatch of `phase3-load.yml`. What it could not do
is anything involving a **real transport**: every fault it injected was
in-process and simulated.

**The Gate 4 boundary, as corrected in `PHASE3_37S_EXIT.md` §7.1, is what makes
this milestone possible at all.** **D-6** and **D-16** put **exposure** behind
Gate 4 — shared staging, LAN, tunnels, public URLs, publishing the metrics
surface — **not** private work on a developer's machine or a private Compose
network. So exercising a real TLS handshake, a real DNS failure, a real socket
reset and redirect following **against local endpoints** needs **this
authorization**, not Gate 4.

3.7-L is therefore: **private operational monitoring, recovery and
verification, on real transport, inside the private environment.** It is **not**
the exposed pilot, and it **cannot** complete official exit criterion 5, whose
exposed half stays behind **Gate 4** and its **E-8 external security review**,
which **D-26 §1.1** says solo approval cannot substitute for.

## 2. Proposed scope — six slices

| Slice | What it would deliver | Opens |
|---|---|---|
| **S1** | **TLS and HSTS, privately** (3.7-S's **S6**, deferred by its **Q-3**). TLS terminated at the private Nginx with a locally generated certificate, HSTS set on it, the backend reached over TLS inside the Compose network, and the existing suites re-run against the TLS endpoint | **E-7**, **M-7** |
| **S2** | **The live-transport fault set, against local endpoints only**: a real TLS handshake failure (expired, wrong-host and untrusted-CA certificates), a real DNS failure, a real socket reset mid-body, and redirect following on the wire — each driven by a local stand-in, each asserted to produce the same classified outcome the in-process injector produced in 3.3-L S5 | **3.3-L N-1**, 3.4-L/3.5-L's "no real network fault" |
| **S3** | **A-9 T-5 egress confinement, from inside the service container** — that the application container cannot open an outbound connection except through the CONNECT-only proxy, asserted from within the container rather than by an external probe | the last item of the live-transport set |
| **S4** | **The five unexercised alerts fired for real** (**L-A2**): **Q-1** (an envelope whose own `validation.status` is quarantined), **Q-2** (an `event_id` conflict), and **S-2**, **S-3**, **B-1** (which need an adapter path running). Each must **fire**, not merely be asserted silent | **L-A2** |
| **S5** | **Recovery and verification on the TLS configuration**: the 3.7-S drills **R-1 to R-7** and the PostgreSQL-consistent backup and restore **re-run with S1 in place**, so recovery is evidenced on the configuration that would be deployed, not only on the plaintext one | — |
| **S6** | **Authentication on the metrics surface** (**P-4**). Today it has none and is container-loopback only. Adding authentication is private hardening; **publishing it stays Gate 4** | **P-4** |

### 2.1 Proposed acceptance criteria

1. Every existing suite passes against the TLS endpoint, and the plaintext path
   still works when TLS is off — the D-24 default must be **unchanged**.
2. Each S2 fault produces the **same classified outcome** as its simulated
   counterpart, named in the 3.3-L fault table, with the classification read
   from the adapter's own report rather than from the test's expectation.
3. S3's confinement is asserted **from inside the container**, and a **negative
   result is a failure** — an unreachable network is not evidence of
   confinement if everything is unreachable, so a permitted path must work in
   the same run (see **Q-4**).
4. Each of the five alerts **fires once**, with its own condition, and the
   defect counters stay zero; an alert asserted silent does not count.
5. The drills and the restore are re-run **on the TLS configuration**, and the
   restored database passes the same live privilege assertions
   (`verify-db-roles.mjs`) as before.
6. **No privilege, role, trigger or schema change**, and **no new database
   grant** — if any slice appears to need one, it stops and becomes its own
   proposal, as 3.4-L's and 3.7-S's grants each did.

## 3. Exclusions — not authorized even if §7 is granted

1. **No exposure of any kind.** Host loopback and the private Compose network
   only: no LAN bind, no tunnel, no public URL, no shared host, and **the
   metrics surface is not published** (**D-16**, Gate 4).
2. **No provider request.** See **Q-4**: the S3 positive control must be a
   **local** endpoint, not `data-api.ecb.europa.eu`.
3. **No real certificate authority and no purchased certificate.** Locally
   generated only, and **no certificate or private key in source control** —
   generated outside the checkout at run time, as the stack scripts already do
   with passwords.
4. **No knowledge write. Gate 2 stays CLOSED.**
5. **No PPO activation.** Gate 1 stays CLOSED and `ppoProjected` stays
   **disabled**.
6. **No deployment, orchestration change, PR or `main` merge.**
7. **No 3.6-L work.** It stays deferred (§5).
8. **No change to the D-24 defaults**, and every new flag **off by default**.

## 4. Blockers and risks, identified before implementation

| # | Blocker | Why it matters now |
|---|---|---|
| **BL-1** | **A TLS certificate and key are secrets.** They must be generated outside the checkout at run time and never committed. The project has a working pattern for this (`infra/scripts/*_stack.sh` generate passwords into a temp dir removed on exit), so the risk is low — but a committed `.key` would be unrecoverable from history | Decide **Q-1** |
| **BL-2** | **S3's positive control is the one place a provider request could creep in.** Proving "the allowlisted host is reachable **only** through the proxy" positively means connecting to the real host. The allowlist is **one real host** (`data-api.ecb.europa.eu`). Either the positive control uses a **local** stand-in with a test allowlist, or 3.7-L makes a second real provider request — which Gate 3's **G-9** authorized **once**, for one fetch, and which this document does **not** propose | Decide **Q-4** |
| **BL-3** | **Three alerts need an adapter path running** (**S-2**, **S-3**, **B-1**), and the only real adapter is the ECB one. Running it against the **local in-process injector** 3.3-L S5 already built avoids a provider request; running it against the provider would not | Decide **Q-5** |
| **BL-4** | **Q-1's alert needs an envelope no fx scenario emits** — one whose own `validation.status` is `quarantined`. That means a **test-only** envelope source. It must not become a second way to admit data | Decide **Q-6** |
| **BL-5** | **Three alert windows cannot be covered by any test** (Q-1's 15 minutes, F-1's 24 hours, L-1/L-2's 5 minutes), as **L-A2** records. 3.7-L can fire the **conditions**; the **window semantics** will still rest on `metricsAlerts.test.ts`. This limitation does not go away and should be restated in the exit record rather than quietly dropped | No decision; disclose |
| **BL-6** | **Official exit criterion 5 cannot be completed.** Its exposed-pilot half is **Gate 4**, needing **E-8**, an external security review that **solo approval cannot substitute for** (**D-26 §1.1**). 3.7-L must not be written up as completing criterion 5 | No decision; disclose |
| **BL-7** | **HSTS on a private endpoint is a browser-state change.** `Strict-Transport-Security` makes a browser refuse plaintext for that host **for the max-age**, and `127.0.0.1` is shared by every local project. A long max-age on a developer's machine is a self-inflicted outage for unrelated work | Decide **Q-2** |
| **BL-8** | **TLS changes the e2e harnesses.** `p3_browser_acceptance.py`, `p3_load.py` and the observed-dashboard script all address `http://127.0.0.1:<port>`. Each needs a scheme switch, and a certificate the browser and Node will accept — Playwright needs `ignoreHTTPSErrors` or the local CA trusted | Decide **Q-3** |

**Not a blocker, and worth correcting:** the scope's 3.7 row still carries
"the **OIDC review-session path is untested** … exercising it belongs to 3.7".
**3.7-S already closed it** — `PHASE3_37S_EXIT.md` §1.7 records **A-9: 33 of 33
on the OIDC session-cookie path, 3.6-S L-4 closed**. It is therefore **not** a
3.7-L deliverable, and the scope row is one version behind.

## 5. What stays deferred or closed, unchanged by this document

* **3.6-L stays deferred**, pending **Gate 2** and **a second Gate 3 source
  approval**. `docs/PHASE3_36L_PREPARATION.md` records the structural blocker:
  Gate 3 approves **`fx_rate` only**, the review intake accepts
  **`announcement` and `bank_holiday` only**, so **no approved provider can
  supply an item that queue would admit**. `docs/PHASE3_GATE2_READINESS.md`
  records that **three of Gate 2's four evidence items are unmet**, and that
  **E2-1 is Phase 1 work**.
* **Gate 1 stays CLOSED and `ppoProjected` stays disabled**, pending the
  **D-19 technical review** and the **D-20 second reviewer** — **G1-8**, with
  the checklist prepared in `docs/PHASE3_GATE1_REVIEW_HANDOFF.md`. Under
  **D-26** the owner is the sole reviewer, so **D-20 is not satisfiable as the
  project stands and is not claimed**; satisfying it needs a person who is not
  the approver. Activation would need **its own authorization even if Gate 1
  passed** (**G1-C**).
* **Gate 2 stays CLOSED**: no automatic knowledge write exists or may be built.
* **Gate 4 stays CLOSED**: nothing is exposed, and the metrics surface is not
  published.
* **A-4 forbids knowledge as a PPO input**, whatever any gate decides.

## 6. Proposed slice order

**S1 → S2 → S3 → S4 → S5 → S6.** TLS first because S5 must re-run the drills
*on it*; the fault set next, because it is the outstanding claim with the
longest history (3.3-L **N-1**); S3 with it, as the same transport work; S4
once a real adapter path is running; S6 last, being independent.

Each slice would be implemented, verified and recorded **before the next
begins**, as 3.4-S and 3.3-L were.

## 7. The owner's decisions — all GRANTED as recommended, 6 December 2026

| Ref | Decision | Recommendation |
|---|---|---|
**Decided 6 December 2026: every recommendation below was APPROVED as written.
They are no longer undecided, and each one is the authorization for its slice.**

| **Q-1** | Certificates: generated at run time **outside the checkout**, never committed, with a short validity? | **Yes** — it matches the existing secret-handling pattern (**BL-1**) |
| **Q-2** | HSTS `max-age`: a **short** one (for example 60 s) on the private endpoint, or `max-age=0`, rather than a production-length value? | **Short, and documented as deliberately short.** A long max-age on `127.0.0.1` breaks unrelated local work (**BL-7**) |
| **Q-3** | May the e2e harnesses be switched to `https://` with the local certificate trusted (or `ignoreHTTPSErrors` in Playwright), as a **test-only** change? | **Yes** — otherwise S1 cannot be verified end to end (**BL-8**) |
| **Q-4** | S3's positive control: a **local** stand-in host with a test allowlist, and **no provider request**? | **Yes.** The alternative is a second real request, which this document does not propose (**BL-2**) |
| **Q-5** | May the real adapter be run against the **local in-process injector** to fire **S-2**, **S-3** and **B-1**? | **Yes** — it is the only way to fire them without a provider request (**BL-3**) |
| **Q-6** | May a **test-only** envelope source produce Q-1's self-quarantined envelope and Q-2's `event_id` conflict, with no path from it into the service? | **Yes**, bounded to the test harness (**BL-4**) |
| **Q-7** | Is the metrics-surface authentication (**S6**) in scope, or deferred with **P-4** until exposure is actually contemplated? | **In scope.** It is small, and it removes an unauthenticated surface from the configuration recovery is being evidenced on |
| **Q-8** | Does 3.7-L proceed **now**, or wait until Gate 1's human review and Gate 2's E2-1 are resolved? | **Proceed.** It depends on neither, and it closes the oldest outstanding claim in Phase 3 — that **no real network fault has ever been exercised** |

**No slice may begin before the decision that governs it is recorded.** Every
one is now recorded above.
