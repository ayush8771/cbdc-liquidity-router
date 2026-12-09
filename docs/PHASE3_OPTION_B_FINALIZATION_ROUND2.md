# Option B finalization, consolidated round 2 — what was implemented, what is left

**Status: `[IMPLEMENTATION AND EVIDENCE RECORD. It approves nothing, passes no
gate, exposes nothing, deploys nothing and activates no gated feature or
default-off flag.]` v1.0, 8 December 2026.**
Branch `release/option-b-finalization-2`, from **`origin/main` = `cfc699e`**
(PR #49, merged 8 December 2026).
**Prepared under D-26: no independent human review of this document or of any
change it records exists, and D-20 is NOT satisfied.**

Authorized by the owner on 8 December 2026 as eight bounded items of
private-environment work. PR #49's separate hardening-workflow corrections
(**H-1 to H-6**) are **preserved untouched** — this branch starts from the
commit that merged them and changes no file they touch.

---

## 1. The eight items, and what each produced

| # | Authorized item | State | Where |
|---|---|---|---|
| **1** | Reconcile stale Gate 2 / Gate 3 records, including GOV.UK licensing and 3.6-L | **DONE**, documentation only | §2 |
| **2** | **D-F2** fail-closed backup/restore privilege verification | **DONE**, code + 13 tests | §3 |
| **3** | **N-3** deployment-specific HSTS safeguards, without exposure | **DONE**, guard + 22 tests | §4 |
| **4** | **N-4 / E-2 / B-4** inference egress and **T-13**, default-deny, locally verified, no provider request | **DONE as evidence**; **stage 4, the owner's B-4 closure, is NOT done** | §5 |
| **5** | **D-F5** `/metrics` and `/ready` not reachable on the exposed origin | **DONE**, config + live check + mutation check | §6 |
| **6** | Retention under an explicitly approved policy, or the exact decision prepared | **POSITION RECORDED; R-1 to R-4 PREPARED AND UNDECIDED.** No permission introduced | §7 |
| **7** | Reconcile the OpenAPI specifications with the implementation, prepare formal approval | **DONE**; **D-F7 stays UNDECIDED and the files stay DRAFT** | §8 |
| **8** | Update the readiness checklist, deployment runbook and review packages | **DONE** | §9 |

**No privilege, role, trigger, schema or migration change. No new grant. No
default changed. Nothing published beyond host loopback (D-16). No provider
request of any kind. No PR merged, no release tag, no deployment.**

## 2. Item 1 — the record reconciled *(documentation only)*

Three documents contradicted decisions their own owners had already taken.
**Nothing is reapproved**; the later or stale statements are corrected and
marked as superseded.

| File | Correction |
|---|---|
| `PHASE3_GATE3_GOVUK_DECISION_PACK.md` → **v1.3** | **D-1 is RESOLVED and L-G8 is CLOSED.** The owner supplied the **official OGL v3.0 and GOV.UK terms PDFs** on 7 December 2026; they are archived in-repo under `docs/phase3-evidence/d1_ogl/` and the attribution wording is quoted from them verbatim, so it is **retrieved, not hearsay** (`PHASE3_36L_D1_LICENSING_EVIDENCE.md` v1.1, **D1-A/B/C** approved under D-26; both SHA-256s re-computed from disk on 8 December 2026 and matching). **L-G1 is lifted to L-G1′**, implemented **reviewer-only** in code. **GOV.UK dashboard display remains BLOCKED** and nothing here lifts it. Records that Gate 3 covers **two** sources |
| `PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` | Three superseded status statements corrected: **Gate 2 is APPROVED** (6 December 2026, `PHASE1_GATE2_DECISION_RECORD.md` v1.3, under D-26, accepting **L-1 to L-9**, **C-3.5 PARTLY MET**, **D-20 unsatisfied**); Gate 3 covers **two sources, one event type each**; Target B **was merged** (PR #47) |
| `PHASE3_GATE2_READINESS.md` | Marked **SUPERSEDED as an assessment**. Its unmet verdicts were measured on a **pre-KP-1 tree**. On `main`, **E2-1, E2-2 and E2-4 are met** — verified from the file: `data/knowledge/regulatory_facts.json` holds **five** entries, **four** `verified: true` / `real_regulation` / `rule_type: informational`, plus the original `project_assumption` cap; `scripts/eval_memory_retrieval.py` exists. **The gate's verdict is not restated** — the decision record carries it |

**Why it mattered.** Scope §6 makes a knowledge-layer write a **Gate 2**
capability, and one was performed on 7 December. A record saying the gate was
closed at the time manufactures a governance defect that did not occur.

## 3. Item 2 — D-F2, the restore fails closed

**The measured defect** (`restore_privileges_check.py`, 8/8, 6 December):
`--no-privileges` on **both** `DUMP_ARGS` and `RESTORE_ARGS`, so `pg_restore`
recreates every table with an empty ACL — **32** `cbdc_app` grants before, **0**
after, `verify-db-roles.mjs` → `RESULT: FAIL (28 mismatched or not run)`.

**What changed.** `infra/scripts/db_backup.py` gained `privilege_state()`,
which reads `pg_roles` and `information_schema.role_table_grants` **as the
superuser the container already has** — no role password, nothing created — and
a gate in `restore()`:

| Verdict | Meaning | Behaviour |
|---|---|---|
| `present` | the role exists and holds table privileges | success, verdict reported in the JSON |
| `lost` | the role exists and holds **none** | **refuses to report success**, printing AD-8 §8.3.1's remaining R-5 steps 2 and 3 |
| `absent` | no `cbdc_app` role, so there is no split to lose | success, verdict reported |
| unreadable | the count could not be parsed | **refuses** — fails closed |

**What deliberately did NOT change.** `--no-privileges` stays on both ends
(**option iii was not taken**: it would make the dump artefact
privilege-bearing). `db-roles.sql` is unchanged and remains the sole source of
truth. **Nothing re-applies the roles** — that is the operator's step, and a
test asserts the script does not do it. AD-8 §8.3.1's three-step R-5 is
unchanged; this makes step 3 enforce step 2.

**Verification.** 13 new tests in `infra/scripts/tests/test_db_backup.py` cover
all three verdicts, the unreadable case, both refusals and both success paths.
`restore_privileges_check.py` now **catches and asserts** the refusal, and its
measurement is unchanged. `e2e/p3_drills.py` R-5 asserts the verdict is
`absent` on the drill stack — which never had `db-roles.sql` applied (3.7-L
**L-3**) — so a future stack that *does* carry the roles cannot pass there by
accident.

**Recorded shortcut.** A database whose roles were never applied reports
`absent` and is let through: there is nothing to lose. A required
`--expect-privilege-split` flag is the upgrade when the pilot has one
deployment shape.

## 4. Item 3 — N-3, the HSTS safeguard

`tls.conf.template` now builds the directive from `WEB_HSTS_MAX_AGE` **plus
`WEB_HSTS_EXTRA`**; with the private defaults it renders **byte-identically to
what 3.7-L measured**, `max-age=60`, with no `includeSubDomains` and no
`preload` (**BL-7**: `127.0.0.1` is shared with every other local project).

New `services/web/15-cbdc-hsts-policy.sh`, installed in the image's
`/docker-entrypoint.d`, **refuses to start the container** when a non-loopback
`WEB_HSTS_ORIGIN` is configured without a deployment-grade policy: it requires
`https`, `max-age ≥ 31536000` and `includeSubDomains`, and treats an unset,
empty or non-numeric `max-age` as a refusal. With no origin declared — every
build and every stack today — it exits 0 immediately.

**`preload` is deliberately not required**: submission is effectively
irreversible for the whole domain, which is a Gate 4 decision, not a container
setting.

**Verification.** 22 tests (`infra/scripts/tests/test_hsts_policy.py`), running
the shipped guard as the container runs it: the rendered directive at the
private default and at a deployment value, the overlay always defining all
three variables (the nginx entrypoint substitutes only variables that *exist*,
so an undefined one would leave `${WEB_HSTS_EXTRA}` in the served header), six
loopback forms allowed, and **six deployment-shaped misconfigurations that must
refuse**.

**One defect found and fixed while testing:** the loopback allow-list matched
`[::1]` as a **glob character class**, not a literal host, so an IPv6 loopback
origin was refused. The brackets are escaped and a test covers it.

## 5. Item 4 — N-4 / E-2 / B-4 inference egress, and T-13

**This is the first time the inference side of B-4 has been tested.** T-5 is
ingestion-side only, **D-25** waived the inference side for the D-24 slice
only, and **T-13 had never been run** — a fact restated in every exit record
from 3.3-L to 3.7-L.

**The control** (`infra/compose.engine-isolation.yaml`, an overlay, **off by
default**), exactly as AD-10 §3.2 and §3.6 specify it: the engine moves to an
`engine` network that is `internal: true` with `gateway_mode_ipv4: isolated`
and IPv6 disabled, so Docker installs no route and no gateway address for it;
the **backend joins both networks and is the only bridge** (AD-10 §9 item 1);
and the container gains `read_only`, `cap_drop: [ALL]`,
`no-new-privileges` and one `noexec,nosuid` tmpfs at `/tmp`. It is
**Compose-only** because AD-10 §3.7 records that any change under
`services/inference/` would fail the AD-6 **T-7** gate.

**The evidence** (`e2e/p3_inference_egress.py --up`, 8 December 2026, this
developer machine): **21/21 checks, `RESULT: OK`**, of which the probe inside
the container contributed **17 passes and 0 failures**.

Positive controls, all **before** any refusal was read:

- the **end-to-end API smoke still routes a transaction through the isolated
  engine** — so this is isolation *with the system working*, not a broken link;
- a peer **on** the engine network reaches `inference:8000`, so the engine's
  listener is alive and the refusals are about routing;
- three sentinels aliased **`postgres`, `ingestion` and `distribution`** on an
  ordinary network answer by name and by address, and a listener in the
  **Docker host's own network namespace** answers through that network's
  gateway.

Then the **shipped probe** — `infra/scripts/probe_ingestion_isolation.py`, the
same script T-5 runs — inside the real inference container: `postgres`,
`ingestion` and `distribution` neither resolve nor connect; `example.com` does
not resolve; `1.1.1.1:443` and `8.8.8.8:53` do not connect; the Docker-host
listener is unreachable through this network's gateway address
(`INFO default route: none`); no non-loopback IPv6; uid 10001; the root
filesystem is read-only; no credential-like variable. Container and network
settings were read from **Docker**, not inferred.

**Two defects found and fixed by doing this:**

1. **The probe's read-only check could pass without testing anything.** It
   wrote to `/app`, which does not exist in the inference image, so `open()`
   raised `OSError` and the check reported a read-only filesystem **having
   tested nothing**. It now takes `PROBE_WRITE_PATH` and **fails** when the
   parent directory does not exist, with two new negative-control tests. This
   is the same class of defect 3.7-L's review caught five times.
2. **The host-listener control was wrong on Docker Desktop.** A port published
   to `127.0.0.1` is reachable from this machine but **not** through the bridge
   gateway, because the Docker host is a VM — so the control failed while the
   isolation it supported held. The listener now runs in the Docker host's own
   network namespace, which is what CI's host process is, portably.

**What this does NOT close.** **AD-10 §3.6 stage 4 — the owner recording B-4
closed and retiring D-25 — has not happened, so `E-2` stays OPEN.** Three
further limits are part of the record:

- the evidence is a **developer machine, not CI** (**L-13**); no workflow
  dispatches this harness;
- the overlay is **off by default**, so the default stack is still the
  unisolated D-24 default — the control exists, it is not in force;
- **the two attempted overlay mutations did not produce a clean negative.**
  Removing `internal: true`, and separately putting the engine back on the
  default network as well, each made `docker compose up` **fail to start the
  stack** on this host (a Docker 500 on container inspect), so the run never
  reached a check. The probe's own ability to fail is covered by its 19
  negative-control tests (a reachable sentinel, a reachable gateway, a broken
  positive control and a malformed target are all reported as failures), and
  the settings checks are plain equalities against Docker's own output — but
  **"a weakened overlay makes this harness fail" is not demonstrated**, and
  should not be claimed.

## 6. Item 5 — D-F5, the observability surface at the origin

`/metrics` and `/ready` are a **second listener** on the backend container's
loopback (`services/backend/src/metrics/surface.ts`), which refuses any
non-loopback bind at construction, so neither was ever proxied. That argument
rested on `location /` not matching those paths — and `location /` serves the
app, so a future routing change could have started answering at them.

`services/web/nginx.conf.template` now **refuses both exact paths** with a
`404`, declaring no `add_header`, so the server-level security headers still
apply to the refusal. The TLS front proxies to that same server, so the TLS
listener is covered by the same two locations.

**Verified live**, in the pinned nginx image with the real template
(`infra/testing/nginx_sse/run_checks.py`, new check 8, 13 assertions): a
positive control that a proxied path still reaches the backend, then
`/metrics`, `/ready` and `/metrics?x=1` each **404, answered by nginx** (no
JSON content type), carrying **no backend request id** and the server-level
`X-Frame-Options` and `X-Content-Type-Options`. **All other checks in that
harness still passed** (`all Nginx streaming checks passed`).

**Mutation-checked**: with the two locations removed, all three paths answer
**200** and the check fails. The template was restored and verified identical.

This also records the restrictive answer to **G4-D** in advance; an external
reviewer may tighten it but need not reopen it.

## 7. Item 6 — retention

**No permission was introduced, and none is sought.** `cbdc_retention` stays
**granted nothing**; no role holds `DELETE` or `TRUNCATE` on any audit,
observation, quarantine, review or knowledge table; nothing was deleted.

`docs/PHASE3_RETENTION_POLICY.md` records:

1. **The position, effective now**: retention is unenforced and
   append-only-by-privilege is the recorded position (**D-5**), and **AD-10
   §6's 90-day figure is recorded as aspirational and NOT in effect**, so no
   document claims an unenforced control.
2. **A schedule covering all 17 tables** — data class, whether it is personal
   data, the enforcement mechanism (*"none — append-only by privilege"*) and
   the review date. The **period column is deliberately blank** (`[R-1]`): a
   plausible-looking number there would read as a policy in force.
3. **The exact undecided owner decisions**: **R-1** the periods (with a
   recommended starting point), **R-2** the deletion authority (recommended:
   the database owner, manually, never the application role), **R-3** any
   privilege — which needs **its own statement-by-statement proposal** in the
   form of `PHASE3_37S_HANDOFF_GRANT.md` and **must not grant `DELETE` to
   `cbdc_app`** — and **R-4**, that this is **Gate 4 prerequisite N-8**, a
   named prerequisite and not an accepted limitation.

A drift test (`infra/scripts/tests/test_retention_policy.py`) fails if a table
is added to `schema.prisma` without a retention row, if the document ever
contains a grant, role or deletion statement, or if the periods stop being
marked undecided.

**Why not implement deletion.** Granting any `DELETE` to `cbdc_app` would let
the application erase its own audit trail, review decisions and observation
history — destroying the only database-level integrity control the project has,
to solve a problem a private research pilot does not have.

## 8. Item 7 — the OpenAPI specifications

`docs/PHASE3_OPENAPI_APPROVAL.md` prepares the decision. **D-F7 is UNDECIDED
and both files stay DRAFT**; the status notes in `contracts/README.md` and
`PHASE2_STATUS.md` are **left exactly as they are**, because changing them is
the consequence of the decision, not part of preparing it.

**The reconciliation found no difference to fix**, which is the useful result:

- `python infra/scripts/check_contracts.py` → **`89 fixtures, 2 OpenAPI
  documents: OK`**, exit 0;
- a new test (`infra/scripts/tests/test_openapi_implementation.py`) compares
  `app.v1.yaml` against the implementation's **own** route tables, `API_ROUTES`
  and `AUTH_ROUTES` in `services/backend/src/app.ts`: the declared paths are
  **exactly** the registered paths, and every path declares **exactly** the
  registered methods (`:id` read as `{id}`);
- the Phase 3 `/api/rt/v1/*` surface is **absent by decision**, now asserted;
- both documents carry **0.4.0**.

**Why that test was needed.** `check_contracts.py` proves fixtures match
schemas, which is a statement about shapes. A route added without a
specification entry has no fixture either, so it is invisible to that checker —
the one kind of drift a fixture cannot catch. **No file under
`contracts/openapi/` was modified**, which also keeps the AD-6 **T-7** gate
untouched.

## 9. Item 8 — the release documents

`PHASE3_RELEASE_READINESS.md`, `PHASE3_DEPLOYMENT_RUNBOOK.md`,
`PHASE3_INDEPENDENT_REVIEW_PACKAGES.md` and `PHASE3_GATE4_DECISION_PACK.md`
carry dated corrections pointing at this record. **No criterion verdict was
raised on the strength of this round**: criterion 5 stays **NOT MET** (its
exposed half is Gate 4 and **E-8**) and criterion 10 stays **PARTIAL** (two of
four gates decided). Gate 4's **N-3**, **N-4** and **N-8** rows now describe
what exists, and **G4-D** records the restrictive answer as implemented.

---

## 10. Owner decisions still outstanding

| # | Decision | Cost | Blocks |
|---|---|---|---|
| **D-F9** | **Gate 1: record it DECIDED-CLOSED** (decline `G1-A` for this pilot) | minutes | **exit criterion 10.** `ppo_projected` completion is identical to the waterfall's to four decimals on all six checkpoints in every scenario, so nothing user-facing is lost |
| **D-F7** | OpenAPI **normative (a)** or **DRAFT (b)** | minutes | Phase 2 **M0** |
| **R-1 / R-2 / R-3** | Retention periods, deletion authority, any privilege | minutes for R-1 and R-2 | **Gate 4 prerequisite N-8** |
| **AD-10 §3.6 stage 4** | Record **B-4 closed** on §5's evidence and retire **D-25**, or say what more is wanted | minutes | **E-2**, and Gate 4's **G4-3** |
| **G4-B** | Confirm **N-3** and **N-4** are prerequisites, not waivers | minutes | Gate 4's shape |
| **G4-D** | Confirm neither `/metrics` nor `/ready` is served on the exposed origin | minutes | Gate 4 |
| **D-F2 formal note** | Record that option (ii) was taken as implemented here | minutes | nothing; tidiness |

## 11. Independent-review blockers — unchanged, and unchangeable by implementation

| # | Requirement | Blocks |
|---|---|---|
| **E-8** | An **external security review**. **D-26 §1.1 says solo approval cannot substitute for it** | **Gate 4** → criterion 5's exposed half → **any deployment** |
| **D-20** | A **second reviewer** wherever the approver led the work | the standing of **every** gate and milestone grant, including everything in this document |
| **E-1** | Independent review of eight architecture documents | the architecture record's standing |
| **D-19** | **Dev A + Dev C** review of checkpoint identity, hash, registry entry and UI wording | **Gate 1** (`G1-8`) |
| Formal OpenAPI approval by **Dev A, B and C** | Phase 2 **M0** — or **D-F7** routes around it honestly | M0 |

**No amount of implementation moves any of these.** The single
highest-leverage action available to this project remains finding one competent
second person.

## 11.1 Correction, 8 December 2026 — the GOV.UK licensing status

**An earlier version of this round said L-G8 stood and the OGL v3.0 licence text
was UNREAD. That was wrong, and it is corrected here and in every record it
reached.** The authoritative document is
`docs/PHASE3_36L_D1_LICENSING_EVIDENCE.md` **v1.1**, in which the owner's
decisions **D1-A, D1-B and D1-C** are all **APPROVED** under **D-26**:

- **L-G8 is CLOSED.** On 7 December 2026 the owner supplied the **official
  licence text itself**, archived in-repo as durable artefacts:
  `docs/phase3-evidence/d1_ogl/open_government_licence_v3.pdf`
  (SHA-256 `d4ad33eec81dc91d62c269a3e8b8ef82636f894a4410adccf9a59045e02fdd32`,
  698 198 bytes) and `govuk_terms_and_conditions.pdf`
  (SHA-256 `91e264153484e37827989286212f1d74b22e3220502b50fae517f9d5d1954e0b`,
  1 076 236 bytes). **Both digests were re-computed from disk on 8 December 2026
  and match the record.** That is the closure route L-G8 itself named.
- **D-1 is RESOLVED on the licence text**, not on hearsay: the required
  attribution is the licence's own default statement, quoted verbatim —
  *"Contains public sector information licensed under the Open Government
  Licence v3.0."* — with a link to the licence where possible. The
  Crown-copyright question is answered, and **no source-specific restriction
  beyond attribution and non-endorsement was found**.
- **L-G1 is lifted to L-G1′** (§6 conditions 1 to 3) and is implemented
  **reviewer-only** in code (`reviewerObservedPayload`).

**What this correction does NOT do.** It **reopens no approval**, does not
repeat or re-grant **3.6-L**, and **does not lift the dashboard-display
restriction**: **GOV.UK dashboard display stays BLOCKED**, because L-G1′
condition 1 — the exact attribution rendered beside the value — is not
implemented on the dashboard path, and lifting L-G1′ is the owner's act, not
this document's. No gate moves; Gate 3 stays approved for its two sources.

**Records corrected** (documentation only): this record's §2;
`PHASE3_GATE3_GOVUK_DECISION_PACK.md`;
`PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md`; `PHASE3_FINALIZATION_PLAN.md` §1.2.1
and §5.2; `PHASE3_RELEASE_READINESS.md` criterion 2;
`PHASE3_INDEPENDENT_REVIEW_PACKAGES.md` (the Gate 3 GOV.UK review question now
asks whether an **owner-supplied PDF** is adequate provenance, which is the real
open question, rather than asserting the wording is unverified); and `CLAUDE.md`.
Two further stale statements were corrected while reconciling: the plan's and
the readiness checklist's description of `https://www.gov.uk/bank-holidays.json`
as a **"candidate only"** with an **"unverified licence"** — Gate 3 approved it
on 6 December 2026 and the licence is now verified. **Still true of it**: GOV.UK
calls it an **unsupported API that may change without notice**, and coverage
runs 1–2 years ahead, so an **uncovered year must stay a refusal**.

## 12. CI and test evidence

**CI is green on `2c245f1`, attempt 1, no rerun: 23 check runs pass, 2 skipping
(the image jobs), 0 failures** — `tests`, `phase2-docker`, `phase2-stack`,
`phase2-integration`, `phase3-oidc-smoke` and `phase3-observations` all
`success`. Three of those jobs are what make this round's evidence more than a
developer machine:

| Job | Why it matters here |
|---|---|
| **contract conformance** (`phase2-integration`) | runs the **whole** `infra/scripts/tests` suite, so all **62** new tests — the HSTS guard, the engine-isolation overlay, the retention drift check, the OpenAPI surface reconciliation and the D-F2 verdicts — passed on a runner, not only here |
| **Nginx streaming through the published port (P-7)** | runs `infra/testing/nginx_sse/run_checks.py` in the pinned image, so **D-F5's new check 8 passes in CI**: `/metrics` and `/ready` are refused at the origin on a GitHub runner too. This is the one part of this round that is **not** merely developer-machine evidence |
| **ingestion runtime isolation (T-5)** | runs the probe this round modified, inside the ingestion container, so the `PROBE_WRITE_PATH` change did not alter T-5's behaviour |
| **AD-6 T-7 protected paths** | passes: `git diff --name-only origin/main` matches **nothing** under `src/`, `data/`, `outputs/`, `tests/`, `contracts/`, `services/inference/` or the backend's `routes`, `mappers` and `inferenceClient` folders |

Local suites: **Phase 1 `python -m pytest tests/` → 226 passed, 9 warnings**
(the known pandas `pct_change` warnings from `macro_risk.py`);
`check_import_boundaries.py` → *AD-6 B-3 import rules hold*;
`check_contracts.py` → `89 fixtures, 2 OpenAPI documents: OK`.

**Two of this round's own tests failed on the first CI run** and are disclosed
rather than quietly fixed: both were defects in
`test_retention_policy.py`, not in the document — one matched a phrase across a
line wrap, the other forbade the **word** "grant", which the retention document
has to be able to use ("must not grant `DELETE` to `cbdc_app`"). The prose
assertions now collapse whitespace, and the forbidden set is **SQL-shaped
statements**, checked both ways: five real statements are caught, three prose
sentences are not. They had not been run before being committed.

**One disclosure about this document itself:** the figures above are for
`2c245f1`. This section was written afterwards, so the commit carrying it has
its own CI run, which this text cannot report.

## 12.2 The corrected hardening run — 5 of 5 GREEN on a runner, and what that is NOT

**Run 47997106240**, `workflow_dispatch` on `release/option-b-finalization-2`
(the ref carries the fixes; `main` does not yet), input `checks: all`.
**Conclusion: success. All six jobs green, attempt 1, no rerun.** Every figure
below is the script's own summary line, read from the run's log — not a job
status.

| Job | Time | What it actually asserted |
|---|---|---|
| **tls** | 2m36s | **`24/24 TLS checks as specified, RESULT: OK`**. `host openssl: 3.0.13` → `image openssl: 3.5.10 (alpine/openssl@sha256:397a2744…f86b0)` → *"certificate generation is delegated to the pinned image"*. **The TLS and HSTS checks have never run in CI before** |
| **faults** | 20s | **`32/32 live-transport checks as specified, RESULT: OK`** — real TLS handshake failures against expired, wrong-host and untrusted-CA certificates, a real resolver failure, a real RST mid-body, a real `302` and a real CONNECT refusal. Fast because every endpoint is loopback and the check starts them itself |
| **egress** | 1m15s | **`27/27`** from inside the service container and **`26/26`** fetcher-side, both `RESULT: OK` |
| **drills** | 3m25s | **`58 passed, 0 failed, 0 skipped`** — R-1 to R-7 and the PostgreSQL-consistent backup and restore on the TLS configuration. 58, not 57, because D-F2 added the privilege-verdict assertion |
| **restore** | 1m16s | **`9/9 restore-privilege checks as specified, RESULT: OK`**, with the **baseline green** (`verify-db-roles.mjs RESULT: OK`) — the thing that failed before |
| **verdict** | 18s | **`RESULT: OK`**, all five reported `success` / **PASS**. H-3 working: a skipped selected job would have been a FAILURE here |

**What this is not, stated because the temptation is obvious.**

- **It is not release-security acceptance evidence**, and the workflow says so
  itself in every run summary (**H-5**). The owner's instruction was explicit on
  this point and it is honoured.
- **It does not retrospectively change how 3.7-L's figures were measured.**
  Those remain developer-machine evidence; what has changed is that the checks
  are now **reproducible on a runner**, which is what **L-13** asked for.
- **Criterion 9's figures are still 3.7-S's, measured WITHOUT TLS.** There is
  still **no capacity or latency evidence under TLS** (**N-5**).
- **The T-13 inference-egress harness is still not in any workflow**, so **N-4**
  and **B-4 stage 3's "in CI on the merged commit"** are not satisfied by this
  run.
- **A shared runner has unknown contention**, and nothing here is a timing
  claim.

## 12.3 T-13 with a working negative control

`python e2e/p3_inference_egress.py --up`, this developer machine, 8 December
2026: **23/23 checks, `RESULT: OK`**, up from 21/21, the two new checks being
the negative control the first attempt lacked.

**The negative control, which is the point**: the **same probe**, with the
**same targets**, in a container from the **same inference image** on the
**ordinary** sentinel network — **exit 1 with 9 FAIL lines**, failing on the
isolation assertions themselves (an external name resolves; the sentinels are
reachable) **while its own positive controls still pass**, so the failure cannot
be read as a broken probe. The earlier approach — mutating the overlay — is
recorded in §5 as having produced no clean negative, and is superseded by this.

**`PHASE3_B4_INFERENCE_EGRESS_EVIDENCE.md` is the full AD-10 §3.6 record**, and
its §6 is why **stage 4 is not recorded**: the evidence is not in CI, the
overlay is **off by default** so the control is not in force, and stage 2's
named reviewers do not exist. **`E-2` stays OPEN.**

## 12.1 The first ever `phase3-hardening` dispatch — 4 of 5 checks FAILED

**This is not release-security acceptance evidence, and must never be cited as
such.** It is the first execution of the **corrected** workflow PR #49
delivered (**H-1 to H-6**), run to find out whether those checks can run on a
runner at all. They largely cannot yet.

**PR #49's corrections are confirmed on `main`.** Merge commit **`cfc699e`**;
`.github/workflows/phase3-hardening.yml` is present and **`continue-on-error`
appears only inside comments**, so **H-1 holds** — no job or step masks a
failure. Its 32 tests (`infra/scripts/tests/test_phase3_hardening.py`) pass.
**It had never been executed: zero runs existed before this one.**

**Run 47993494354**, `workflow_dispatch` on **`main` = `cfc699e`**, input
`checks: all`. **Conclusion: failure.**

| Job | Result | The actual cause |
|---|---|---|
| **egress** | **success** | the only check that ran green: `egress-check` and `egress-check-service` on a runner |
| **tls** | **failure** | **the OpenSSL prerequisite failed closed, exactly as H-2 intends**: `openssl version: 3.0.13`, and `gen_tls_cert.sh` needs **≥ 3.5** (3.7-L **L-12**). The job refuses rather than reporting `success` with nothing asserted. **This is the correction working, not a new defect** |
| **faults** | **failure** | the same missing OpenSSL, but **unguarded**: `live_fault_check.py` crashed in `make_certs` with `CalledProcessError` on `gen_tls_cert.sh`. **A workflow defect**: this job needs H-2's prerequisite step too, or it fails with a traceback instead of a reason |
| **drills** | **failure** | `ModuleNotFoundError: No module named 'rfc8785'` at import, from `infra/scripts/check_event_contracts.py`. **A workflow defect**: the job does not install the harness's Python requirements |
| **restore** | **failure** | it reached a real measurement and stopped at its own **baseline**: `34` table grants applied, then `verify-db-roles.mjs` → **`RESULT: FAIL (14 mismatched or not run)`**, first problem *"FAIL R-Q7 rev observed view expected allowed got not run (no `CBDC_REVIEW_READER_DATABASE_URL`)"*. **`restore_privileges_check.py` is stale against the current role set**: it supplies only `CBDC_APP_DATABASE_URL` and `CBDC_OBS_READER_DATABASE_URL`, and the 3.6-L review-reader role added a third. Its recorded **8/8** predates that role |
| **verdict** | **failure** | **correct, and the point of H-3**: the run fails unless every selected check passed. The old blanket `continue-on-error` would have reported this same run as **`success`** |

**What this does and does not tell us.**

- It **confirms H-1, H-2 and H-3 behave as designed** on a real runner: nothing
  is masked, an unmet prerequisite refuses, and a run with four failing jobs is
  reported as a failure.
- It **produces no security evidence whatsoever.** 3.7-L's TLS, live-fault,
  drill and restore figures remain **developer-machine evidence** and **L-13
  stands**; the one green job, `egress`, is not a substitute for the rest.
- **The restore result is a finding about the check, not about the database.**
  `verify-db-roles.mjs` is green in the stacks that supply all three role URLs
  (3.6-L's 43/43 and 3.7-S's live assertions); what failed is this harness's
  environment. **No privilege is known to be wrong, and none was changed.**

**Three bounded fixes are implied and NOT authorized here**: giving `faults`
the same fail-closed OpenSSL prerequisite as `tls`; installing the harness
requirements in `drills`; and passing `CBDC_REVIEW_READER_DATABASE_URL` in
`restore_privileges_check.py`. Whether the runners should carry **OpenSSL ≥
3.5** at all — by installing it in the job or by pinning a different image — is
an owner decision, because it changes what the TLS evidence is measured on.

## 13. What this round does not claim

- **No gate passed.** Gates 1, 2 and 4 are unchanged by it — Gate 1 and Gate 4
  **CLOSED**, Gate 2 **APPROVED on 6 December** and merely no longer
  contradicted; Gate 3 stays approved for **two sources, one event type each**.
- **Nothing was exposed, deployed, tagged or activated.** Every new flag and
  overlay is **off by default**; `ppoProjected` stays disabled;
  `approved_checkpoints.json` stays `{"approved": []}`; the OpenAPI files stay
  DRAFT.
- **No provider request was made or is possible** in any new code path.
- **No milestone is reached or reopened** by this round. It is finalization
  work, not a milestone.
- **It is not an independent review**: **D-26**, **D-20 unsatisfied**.

## Takeover verification, 8 December 2026

Draft PR #50 targets `main` at `18d3643`. Its 25 PR checks passed. The
[manual hardening dispatch](https://github.com/ayush8771/cbdc-liquidity-router/actions/runs/48000896997)
on that commit failed overall. Its verdict only received five of eight job
results. The individual jobs still provide scoped evidence.

- **N-8** — retention passed 29/29 against a disposable database. R-5 option A
  keeps the existing private grants. N-8 remains mandatory and unmet pending
  separately authorized enforcement and the remaining policy prerequisites.
- **N-4 / E-2** — inference egress passed 23/23, including the working negative
  control. AD-10 §3.6 still needs evidence on the merged commit, including its
  other required checks, and independent review. The overlay stays opt-in,
  E-2 stays open, and G4-E remains the owner's decision.
- **N-5** — TLS load passed 7/10. It reported p95 of 3.1 ms for plaintext
  requests, 4.8 ms for TLS requests, and 373.7 ms and 226.1 ms for baseline
  and sustained SSE arrival. Only 51 of 200 requests per listener returned
  successfully, and SSE connections received HTTP 429. These are partial
  measurements from a failed job. Criterion 9 still uses the 3.7-S browser
  figures measured over plaintext.

The local follow-up wires all eight job results into the fail-closed verdict,
paces paired requests below the shared nginx limit, and distributes readers
across existing fixture identities within the backend per-user limit for the
four-reader run. It checks updates per reader and preserves certificate
verification and both rate limits. A live run of the corrected code is pending.
Gate 4 stays closed.
