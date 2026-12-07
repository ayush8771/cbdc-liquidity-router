# Phase 3.7-L progress and evidence — S1 to S6 IMPLEMENTED, 3.7-L NOT REACHED

**Status: `[IMPLEMENTED AND VERIFIED LOCALLY. 3.7-L is NOT reached: no exit has
been granted]`. v1.2, 6 December 2026.** **L-3 and L-10 below are now CLOSED**;
the evidence is in `docs/PHASE3_37L_EXIT.md`, which the owner **GRANTED** on
6 December 2026: **3.7-L is REACHED**, within that record's §4 non-claims and
§5 limitations. Branch `feature/phase3-target-b`.
Authorization: `docs/PHASE3_37L_AUTHORIZATION.md` **v1.1 GRANTED**, owner
decisions **Q-1 to Q-8 approved as recommended** on 6 December 2026.

**The one thing any later reader should take from this milestone: a real
network fault has now been exercised.** Every fault this project had ever
produced was raised in process by `infra/testing/fake_ecb/`. 3.3-L's **N-1**,
3.4-L and 3.5-L each had to record that no real connection had been made to
fail. **S2 closes that**: a real TLS handshake against three certificates the
trust store rejects, a real resolver failure, a real TCP reset mid-body, a real
302 on the wire and a real CONNECT refusal, each driven against a **loopback
endpoint started by the check itself**, with the classification read from the
shipped adapter's own report — **32/32, `RESULT: OK`**, and **no provider
request was made or is possible on that path**.

**It is not an exit and not a gate.** **Gates 1, 2 and 4 stay CLOSED**, Gate 3
stays approved for one source and one event type, every new flag is **off by
default**, and there is **no PR, no `main` merge and no deployment**.

## 1. What each slice delivered, and what it measured

### S1 — TLS and HSTS, privately (3.7-S's deferred S6; E-7, M-7)

* `services/web/tls.conf.template` — **not in the image**. It is bind-mounted
  into `/etc/nginx/templates/` by `infra/compose.tls.yaml` and by nothing else,
  so **a default build has no TLS listener at all**. Acceptance criterion 1 is
  structural rather than asserted: without the overlay the server block does
  not exist.
* It is a **thin TLS front for the plaintext listener in the same container**,
  not a second copy of the routing. Duplicating every `location` would leave
  two places to keep in step, and the one that drifted would be the one serving
  TLS. Every header the plaintext server sets is **restated** on the TLS hop,
  because nginx *replaces* rather than merges `add_header` — a hop that forgot
  would silently serve none.
* `HSTS max-age=60`, **deliberately short** (Q-2, BL-7), with no
  `includeSubDomains` and no `preload`.
* `infra/scripts/gen_tls_cert.sh` generates the material **at run time, outside
  the checkout**, refuses a directory inside the repository, and issues
  certificates valid for **one day** in four kinds: `good`, `expired`,
  `wronghost`, `untrusted` (Q-1, BL-1). **Nothing is committed.**
* `p3_stack.py --tls` and `e2e/p3_tls.py` (Q-3).

**Measured: `python e2e/p3_tls.py --up` — 24/24, `RESULT: OK`.** The API answers
over TLS (`/api/v1/meta` 200 with a real session), HSTS is `max-age=60`, each
of the six headers appears **exactly once**, the CSP is **byte-identical** to
the plaintext server's, a client that does not trust the run's CA is **refused
on verification**, the negotiated protocol read from the live socket is
**TLSv1.3**, a pinned TLS 1.1 ClientHello is refused **by the server**
(`TLSV1_ALERT_PROTOCOL_VERSION`), **two distinct stream events arrive over
TLS**, the rendered in-container configuration forwards the **client's**
scheme on all five proxied locations, the **plaintext listener still answers
and carries no HSTS**, and Docker reports the TLS binding as
**`127.0.0.1:` only**.

**Two defects in S1 were found by this milestone's own review and fixed before
anything was claimed.** Both were created by adding TLS, and neither was
visible in any passing check:

1. **A session cookie minted over TLS carried no `Secure`.** The TLS front sets
   `X-Forwarded-Proto: https`, but every proxied location on the inner server
   then **overwrote it** with its own `$scheme`, which is `http` on the
   container's loopback. `isSecureRequest` therefore returned false and
   `oidc.ts` built the session, flow and cleared cookies without `Secure` —
   and because cookies ignore port, the still-published plaintext listener
   would have received that cookie in clear text. `nginx.conf.template` now
   carries a two-stage `map` that forwards the client's scheme and trusts the
   header **only from the container's own loopback**, which nothing but the TLS
   front can be: a request on the published port arrives as Docker's gateway
   address and still gets `$scheme`.
2. **A stream over TLS sat in a proxy buffer.** The backend sends
   `X-Accel-Buffering: no`, but nginx holds that header in its built-in hidden
   list, so the **inner** hop consumed it and the outer one never saw it. Only
   one hop honoured it. `proxy_buffering off` is now set on the TLS hop, and
   `p3_tls.py` asserts **two distinct events arrive**, so `/healthz` and
   `/latest` passing can no longer hide a stalled stream.

### S2 — the live-transport fault set, local endpoints only (3.3-L N-1)

`infra/ecb_fetch/live_fault_check.py`. Each case runs the **shipped**
`EcbFxAdapter` with the **shipped** `EcbHttpsTransport` and reads
`adapter.last_fault` and `adapter.state`, comparing them with what the
in-process injector produced for the same fault — the classification comes from
the adapter, not from the check's expectation (criterion 2).

**Measured: `python infra/ecb_fetch/live_fault_check.py` — 32/32,
`RESULT: OK`.**

| Case | Real event | Adapter reported |
|---|---|---|
| **positive control** | a real handshake to a CA this process trusts, through `SSL_CERT_FILE` — **verification is never disabled** | one observation, EUR/USD `1.0734`, no fault |
| **T-1** ×3 | expired, wrong-host and untrusted-CA certificates, **each refused for its own defect** (see below) | `certificate_verification_failed`, `contract_violation`, `failed_permanent` |
| **T-2** | a name that does not resolve (`.invalid`, RFC 2606) | `dns_resolution_failed`, `transient_network`, `degraded` |
| **T-3** | a real **RST** with **nothing buffered**, so only a transport error can end the exchange | `connection_reset_mid_response`, `transient_network`, `degraded` |
| **T-3b** | an **orderly** close after a body shorter than its `Content-Length` — a different cause, caught by the new guard | `connection_reset_mid_response`, `transient_network`, `degraded` |
| **T-4** | a real `302` with a `Location`, on the wire | `redirect_not_allowed`, `contract_violation`, `failed_permanent` |
| **T-5** | the **shipped** A-7 CONNECT proxy, with a test allowlist (Q-4) | `egress_host_not_allowed`, `contract_violation`, `failed_permanent` |

The positive control is not decoration: without it, "every fault failed" would
be equally consistent with a harness that cannot connect at all.

**Three of S2's own checks were vacuous on the first pass, and the review
caught each.** They are recorded because the correction is the evidence:

* **T-1 proved one thing three times.** With no CA trusted, all three
  certificates failed identically on *unable to get local issuer certificate*;
  OpenSSL never reached the expiry or the hostname, so the checks would have
  passed just as well against a **valid** certificate. Each kind is now run
  with **its own CA trusted**, and a direct probe asserts which defect actually
  fired — measured: `certificate has expired`, `Hostname mismatch, certificate
  is not valid for 'localhost'`, and `self signed certificate`.
* **T-3 never proved a reset.** The response promised a `Content-Length`, so
  when the abortive close arrived as a plain end of stream the **short-body
  guard** classified it and the check passed with no RST having happened. Run
  with no promised length it **failed honestly** — reason `no_data_row` — which
  is how the defect was confirmed rather than argued. The case now aborts with
  **nothing buffered**, so only a transport error can end the exchange, and it
  passes on a real RST; the length path became **T-3b**, its own case.
* **"Generated outside the checkout" asserted its title, not its control.** The
  refusal is what keeps a private key out of git history, so it is now **run**:
  the generator is invoked against a path inside the repository and must exit 2
  leaving nothing behind. That check **failed first time** — a Windows-style
  path slipped past the string comparison and an empty directory was created
  before the resolved check caught it. The generator now resolves the path by
  walking up to its first existing ancestor, so nothing is created before the
  refusal.

**S2 found and fixed a real defect.** On the first run T-3 reported
`no_data_row` and `failed_permanent`: `EcbHttpsTransport._read` treated only an
**error** on `recv` as a reset, so a connection that ended part-way through the
body came back as a **complete 200 with a short body**. A truncated prefix that
happened to parse as one full CSV row would have been **accepted as a value** —
the partial response AD-5 §7.3 forbids. The fix is at the root: a
`Content-Length` that did not arrive is now the same whole-response rejection
as a reset. The harness was corrected in the same pass (the TLS object is
detached before an abortive close, so the client sees a RST and not a
`close_notify`), and the case then classified correctly **for the right
reason**. **No threshold was relaxed and no expectation was changed.**

The only production change S2 needed is an optional `port` on
`EcbHttpsTransport`, defaulting to **443**: no default, provider path or
verification rule changed.

### S3 — A-9 T-5 egress confinement, from inside the service container

`egress_check.py` already ran **inside** a container on the `internal: true`
network, by the process itself; what was missing was that it ran in the
`egress-check` container rather than the one the adapter runs in. A new
`egress-check-service` service in `infra/compose.ecb-egress.yaml` carries
`ecb-fetch`'s mounts (minus the evidence volume — it writes nothing), and the
check now **reports which container it ran in** instead of leaving it to the
reader. The positive control stays **local** (Q-4): a second proxy with a
neutral allowlist and a host inside Compose.

**Measured:
`docker compose -f infra/compose.ecb-egress.yaml run --rm egress-check-service`
— 23/23, `RESULT: OK`**, including that **direct outbound is impossible even to
the allowlisted host** and that the adapter package is mounted, so this is the
service container. The pre-existing `egress-check` service still passes
unchanged, **22/22**. **No provider request.**

The first version of the S3 line was a `record(..., True)` — a check that
cannot fail, which the file's own comment forbids. It now asserts
`adapter_present`, and the service sets `CBDC_S3_SERVICE_CONTAINER=1` so that
in **that** container a missing mount is a **FAIL** rather than a line quietly
not printed; outside it, the generic statement is an `INFO` and is not counted.

### S4 — the five L-A2 alerts fired for real

3.7-S could only assert Q-1, Q-2, S-2, S-3 and B-1 **silent**: three read
counters nothing in the backend wrote, and `down` was a status the backend could
not reach. `services/backend/test/unit/metricsAlertsLive.test.ts` fires all five
from the **real** producers — the real instruments on the real registry, the
real store and the real poller recording into them, the real gauge collector,
and the exposition text rendered by the **real metrics surface** and parsed back
the way a scrape would. Each has its **negative control**, and `G-1` and `G-2`
are asserted not to fire with both defect counters at **zero** (criterion 4).

| Alert | Real condition |
|---|---|
| **Q-1** | one quarantined envelope in eleven through the real store: 9.1% > 5% |
| **Q-2** | two `event_id` conflicts between consecutive scrapes — the C-1 failure mode |
| **S-3** | the real poller against a source answering `429`, raising `rate_limited` on every poll |
| **B-1** | `not_synthetic`: real data offered where only synthetic is admitted |
| **S-2** | a **real poller** driven to a 403, whose own `permanentFault()` the collector reads, reported as `down` |

**Two of S4's claims did not hold on the first pass, and both are corrected:**

* **S-2 was driven by a stub.** `GaugeSources.status` and `permanentFault` were
  hand-written lambdas, so `Poller.permanentFault()` had **no coverage at all**
  — it could have been deleted and the suite would have stayed green while
  `down` became unreachable in production. It is now driven by a **real
  poller** answering a real 403, with the collector reading the poller's own
  `permanentFault()`. Mutation-checked: emptying `PERMANENT_FAULT_REASONS`
  makes the case **fail**.
* **`down` would have paged for faults that self-heal.** Permanence was keyed
  on the fault *class*, and most of what `faultClassFor` labels
  `contract_violation` recovers on the next poll — `invalid_json`,
  `content_type`, `bad_response` and `too_large` are exactly what a restarting
  ingestion container emits for a moment. S-2 is `error_paged` with **no
  debounce**, so that would have paged "it never self-heals" for something that
  does. Permanence is now keyed on the **reason**, and
  `PERMANENT_FAULT_REASONS` holds **`contract_fault` alone**: a 3xx, 401, 403
  or other 4xx, which retrying does not make allowed.

Production wiring S4 needed, all of it small:

* `ObservationInstruments.adapterFault(cls)`, written by the poller (classes are
  the adapter's own AD-5 §7.1 set) and by the store on a **provenance**
  refusal — `not_synthetic` and `observed_source_not_approved`, exported as
  `BOUNDARY_REJECT_REASONS`. A schema slip is **not** a boundary violation, and
  a test asserts that. `unsupported_event_type` was in that set and was
  **removed** on review: B-1 is `error_paged` with no debounce, and 3.6-S
  admits `announcement` and `bank_holiday` at the review intake, so the day
  ingestion offers one on `GET /v1/latest` every poll would have paged a safety
  alert for a refusal that means only "not this slice's event type".
* `Poller.permanentFault()`, keyed on `PERMANENT_FAULT_REASONS`, and an
  optional `GaugeSources.permanentFault()`.
  `down` is derived **only** in the collector. **`SourceStatus` is unchanged**,
  so no wire message, response or displayed state changes — which is exactly
  AD-8 §7.3's own reasoning: a permanent fault is indistinguishable from an
  outage on the wire, so the metric is the only place the difference is
  actionable.

**Measured: 5 of 5 suites pass** (`npx tsx --test test/unit/metricsAlertsLive.test.ts`).

### S5 — recovery and verification on the TLS configuration

`e2e/p3_drills.py --tls` starts the drill stack **with the TLS overlay**, so
recovery is evidenced on the configuration that would be deployed.

**Measured: `python e2e/p3_drills.py --tls` — 57 passed, 0 failed, 0 skipped**,
covering **R-1 to R-7** and the PostgreSQL-consistent backup and restore
(47 960-byte dump, every Phase 2 record back row for row, R-7 non-interference
after **every** drill with an identical `decision_id`), plus the two new checks
that the TLS endpoint answers and carries `max-age=60` on that same run.

### S6 — authentication on the metrics surface (P-4)

`OBSERVABILITY_TOKEN`, **absent by default**, so without it the surface behaves
exactly as 3.7-S approved it. Set, it is **required** on `/metrics` as
`Authorization: Bearer <token>`, compared in constant time, with a 32-character
floor refused at configuration time. `/ready` **stays open** deliberately: it is
a liveness answer carrying one boolean and the service's own state, and gating
it would make the token a dependency of restarting.

**Measured: the S6 suite in `metricsSurface.test.ts` passes** — a wrong token, a
wrong scheme, a bare token, a prefix and an extended token are all `401` with
**no counter in the body**; the scheme is case-insensitive; the comparison does
not throw on a length mismatch, which would itself leak the length.

Read with **`readSecret`, not `read`**, on review: a plain environment variable
lands in `docker inspect`, `docker compose config` and `/proc/<pid>/environ`,
and the `_FILE` form is how every other credential here is passed (AD10-D9).
The `401` also carries `WWW-Authenticate: Bearer`.

## 2. Full suites run on this machine, 6 December 2026

| Suite | Result |
|---|---|
| `services/backend` → `node scripts/run-tests.mjs` | **2 405 pass, 0 fail, 0 skipped** (integration suites skipped: no `DATABASE_URL`) |
| `services/ingestion` → `python -m pytest -q` | **1 695 passed** |
| `python -m pytest tests/` (Phase 1) | **193 passed, 9 warnings** — the known `pct_change` warnings |
| `python -m pytest infra/scripts/tests -q` | **683 passed** |
| `python infra/scripts/check_import_boundaries.py` | **AD-6 B-3 import rules hold** |
| `services/web` → `npm test` | **1 832 pass, 10 fail** — see §4 **L-8**: timeouts under load, each green when run alone, and no web source or test file was changed |
| `python e2e/p3_tls.py --up` | **24/24, `RESULT: OK`** |
| `python infra/ecb_fetch/live_fault_check.py` | **32/32, `RESULT: OK`** |
| `python e2e/p3_drills.py --tls` | **57 passed, 0 failed, 0 skipped** |
| `egress-check-service` / `egress-check` | **23/23** and **22/22**, both `RESULT: OK` |

## 2.1 The review this milestone ran on itself

A six-pass review (security, backend correctness, infrastructure, the Python
harness, a red team and an adversarial pass) was run over the finished change.
**It found eight blocking defects, every one of them fixed before any figure in
this document was written**, and they are worth naming because five were
**evidence-integrity** failures — checks that printed PASS while proving
nothing:

| # | Defect | Where it is recorded |
|---|---|---|
| 1 | A session cookie minted over TLS carried no `Secure` | §1 S1 |
| 2 | A stream over TLS sat in a proxy buffer | §1 S1 |
| 3 | T-1 proved one thing three times | §1 S2 |
| 4 | T-3 never proved a reset | §1 S2 |
| 5 | The S3 line was a `record(..., True)` | §1 S3 |
| 6 | S-2 was driven by a stub, leaving `permanentFault()` uncovered | §1 S4 |
| 7 | `down` would have paged for faults that self-heal | §1 S4 |
| 8 | The CONNECT proxy bound `0.0.0.0` when run as a host process | below |

**Defect 8 broke a hard rule.** `egress_proxy.py` binds every interface, which
is right inside the gateway-less `ecb_private` network and wrong when S2 runs
the same proxy as a **host** process: for the length of the run a CONNECT proxy
was reachable from the LAN. Its allowlist was a name that cannot resolve, so it
could relay nothing — but "nothing is exposed beyond host loopback" was false
as written. The proxy now takes `--bind`, defaulting to today's behaviour so
the container is untouched, and the harness passes `127.0.0.1`.

Three more were fixed in the same pass: the TLS 1.1 check asserted the
**client** (both bounds are now pinned and the security level lowered, so a
real old ClientHello goes out and the refusal is the server's — measured
`TLSV1_ALERT_PROTOCOL_VERSION`); the stream check counted **one** event twice
(lines are consumed, not re-scanned — measured `snapshot, update`); and the
D-16 check inferred the binding from a hostname that can resolve to loopback
(Docker's reported binding is now the authority). The `Content-Length` guard
also gained the surplus, duplicate and negative cases.

## 3. What this milestone does NOT claim (§6 non-claims)

* **N-1 — official exit criterion 5 is NOT completed.** Its exposed-pilot half
  is **Gate 4** and needs **E-8**, an external security review that
  **D-26 §1.1** says solo approval cannot substitute for (**BL-6**).
* **N-2 — nothing is exposed.** Host loopback and the private Compose network
  only; the metrics surface is **not published** (D-16, Gate 4).
* **N-3 — no provider request was made**, and none is possible on S2's or S3's
  paths: every endpoint is a loopback listener the check starts, and the real
  host is never named (Q-4).
* **N-4 — the certificates are locally generated.** No certificate authority,
  no purchased certificate, nothing in source control.
* **N-5 — no privilege, role, trigger, schema or migration change**, and no new
  database grant (criterion 6).
* **N-6 — the D-24 defaults are unchanged.** `OBSERVABILITY`,
  `OBSERVABILITY_TOKEN`, `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`,
  `OBSERVATIONS_ROUTE_STATUS`, `REVIEW_QUEUE`, `OBSERVED_INGEST`,
  `ECB_FX_ADAPTER`, `OBSERVED_DASHBOARD` and `CBDC_INGESTION_LOAD_MODE` are all
  off by default, `VITE_T6_PROBE` is harness-only, `ppoProjected` stays
  **disabled**, and the OpenAPI files stay **DRAFT**.
* **N-7 — no knowledge write. Gate 2 stays CLOSED.** **No PPO activation.
  Gate 1 stays CLOSED** with **D-19** and **D-20** outstanding.
* **N-8 — 3.6-L stays deferred**, pending **Gate 2** and a **second Gate 3
  source approval** (`docs/PHASE3_36L_PREPARATION.md`).
* **N-9 — no capacity or latency evidence** for anything added here. TLS
  termination was not load-tested; official exit criterion 9's figures remain
  3.7-S's, measured without TLS.

## 4. Limitations — part of any later exit grant

* **L-1 — BL-5 stands: three alert windows cannot be covered by any test**
  (Q-1's 15 minutes, F-1's 24 hours, L-1/L-2's 5 minutes). S4 fires the
  **conditions**; the **window semantics** still rest on `metricsAlerts.test.ts`.
  This does not go away.
* **L-2 — the drills drive the plaintext loopback port**, which the TLS
  configuration publishes too (criterion 1 requires it to keep working). So S5
  is recovery evidenced **on** the deployable configuration, not every drill
  step re-driven over TLS; `e2e/p3_tls.py` is the TLS endpoint's own evidence.
* **L-3 — CLOSED on 6 December 2026**, by `infra/scripts/restore_privileges_check.py`
  (**8/8, `RESULT: OK`**) under the owner's authorization to apply the existing,
  unchanged `db-roles.sql` in the disposable test stack. It found that **R-5's
  restore loses all 32 of `cbdc_app`'s table grants** — `DUMP_ARGS` and
  `RESTORE_ARGS` both carry `--no-privileges` — and that re-applying the
  unchanged file restores exactly 32 with `verify-db-roles.mjs` green again. See
  `docs/PHASE3_37L_EXIT.md` §2.1 and its **L-14**.
* **L-4 — the TLS hop collapses the per-IP rate-limit zones.** Every request
  reaches the inner server as `127.0.0.1`, so AD10-D7's `limit_req` zones become
  one bucket on the TLS path. They were already a shared bucket behind Docker's
  published ports and are documented as a **WEAK** control; the real per-client
  control is the backend's per-user limit. Recorded as a `shortcut:` in the
  template, to be upgraded when a real edge terminates TLS (Gate 4).
* **L-5 — S4's `boundary` class is the backend's, not AD-5 §7.1's.** §7.1 has no
  `boundary` class; AD-8 §7.3's B-1 reads one. The two reasons it counts are
  named in `BOUNDARY_REJECT_REASONS`, and **AD-10's catalogue gap stays open**.
  `auth_failure` also appears in no path: nothing in the backend produces it.
* **L-10 — CLOSED on 6 December 2026**, by `infra/scripts/oidc_tls_stack.sh` and
  `run_tls_cookie_checks.py` (**10/10, `RESULT: OK`**): a real Keycloak login
  over the private TLS listener mints `path=/; Secure; HttpOnly; SameSite=Lax`,
  with the same stack's plaintext listener as the paired control. See
  `docs/PHASE3_37L_EXIT.md` §2.2 and its **L-15**.
* **L-11 — the TLS 1.1 refusal needed the local security level lowered** for a
  pre-1.2 ClientHello to leave the process at all. Verification is untouched
  and the alert is the server's, but the check depends on a client-side
  setting, which is worth knowing if it is ever ported.
* **L-12 — `gen_tls_cert.sh` needs OpenSSL ≥ 3.5** for the `expired` kind's
  `-not_before`/`-not_after`. This machine has 3.5.5. On 3.0–3.4 the generator
  fails and the stack does not start: loud, but not handled.
* **L-13 — none of this runs in CI.** No workflow dispatches `--tls`,
  `live_fault_check.py` or `egress-check-service`, so every figure here is
  developer-machine evidence. A CI job is not in this milestone's authorized
  scope and should be its own slice.
* **L-6 — `/ready` is unauthenticated** by deliberate choice (§1, S6). The
  metrics surface is no longer wholly unauthenticated, but it is not wholly
  authenticated either, and it stays container-loopback only.
* **L-7 — `SSL_CERT_FILE` is how S2's positive control trusts its local CA.**
  Verification is never disabled and no flag exists to disable it (T-7), but the
  control does depend on a process-level environment variable, set and restored
  around the two cases that need it.
* **L-8 — 10 of the web suite's 1 842 tests failed in the full parallel run**
  and each passes when its file is run alone (`test/observations/isolation.test.ts`
  verified: 19/19). They are 5 s timeouts on a machine that had just built and
  torn down three Docker stacks. **No file under `services/web/src` or
  `services/web/test` was changed by this milestone** — the only addition there
  is a new nginx template, which no test reads. Treated as load flakes, and
  recorded rather than dismissed.
* **L-9 — the HSTS `max-age` is 60 s because this is a developer's machine.** A
  deployed value would be a different decision, and this is not evidence for one.

## 5. What is still outstanding after 3.7-L

* **Official exit criterion 5** — Gate 4 and **E-8** (**BL-6**).
* **Gate 4's own closure**, and everything behind it: shared staging, LAN,
  tunnels, public URLs, publishing the metrics surface.
* **Gate 1** — `ppoProjected` disabled, **D-19** and **D-20** outstanding
  (`docs/PHASE3_GATE1_REVIEW_HANDOFF.md`).
* **Gate 2** — three of four evidence items unmet
  (`docs/PHASE3_GATE2_READINESS.md`), so **3.6-L** stays last.
* **L-3's privilege verification after a restore**, as its own proposal.
* **A second Gate 3 source approval**, which **3.6-L** needs structurally.
