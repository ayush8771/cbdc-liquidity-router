# Phase 2 contracts

**Status: v0.4.0 — the project owner's NORMATIVE CANDIDATES since 8 December 2026 (D-F7), pending the mandatory independent sign-offs by Dev A, B and C** (arch §10), **which have NOT occurred and are not claimed**. Until they exist, `docs/PHASE2_API_CONTRACT.md` is normative where the two differ, and the difference is a bug here. Reconciliation evidence: `docs/PHASE3_OPENAPI_APPROVAL.md` §1 (`check_contracts.py` green; the declared surface equals the backend's own `API_ROUTES`/`AUTH_ROUTES`). Any difference between that document and these files is a bug here.
- Revised on 4 November 2026 after the team reviews. Ayush's owner decisions are applied; `docs/TEAM_REVIEW_RESOLUTION.md` lists what changed.
- Updated on 16 November 2026 (`feature/phase2-backend`, `5414275`) for owner decision Q18 (comparisons, contract §3.6): `app.v1.yaml`, `fixtures/app/comparisons/` and the checker. That revision preceded the owner's normative-candidate decision. Formal Dev A/B/C approval remains outstanding.
- Questions the contract still leaves open (contract §10) are left open here.
- **CI rule:** request schemas strict, response schemas closed, in both APIs. At run time, consumers ignore unknown response fields and enum values (contract §1).

Owner: Dev D. Changes need approval from every consumer (arch §4.1).

| Path | What |
|---|---|
| `openapi/inference.v1.yaml` | Inference API (`/v1`, snake_case). Producer A, consumer B. |
| `openapi/app.v1.yaml` | Application API (`/api/v1`, camelCase). Producer B, consumer C. |
| `fixtures/inference/` | `meta/ state/ route/ compare/ explain/ errors/`. Intended for the backend's mock mode and for Prism. The backend doesn't load them yet: its fixture-backed mock waits on the selection rule (contract §10, Q20). |
| `fixtures/app/` | `meta/ auth/ transactions/ comparisons/ dashboard/ errors/`. Used by MSW in the web app. |
| `test-vectors/decision_id.v1.json` | Exact `decision_id` canonical strings and IDs (contract §2.11). Dev A's implementation must reproduce them. |

## Fixture format

Each fixture is one request and its response:

```json
{
  "description": "what this case shows",
  "source": "illustrative | phase1_derived | engine_generated",
  "request_valid": false,
  "derived_from": {"kind": "transaction", "fixture": "inference/route/200_waterfall_replay.json"},
  "request":  {"method": "POST", "path": "/v1/route", "query": {}, "headers": {}, "body": {}},
  "response": {"status": 200, "headers": {"X-Request-Id": "..."}, "body": {}}
}
```

- `source`:
  - `illustrative`: hand-authored values, as in the contract's examples. They are not engine output. Dev A replaces the inference ones with `engine_generated` fixtures.
  - `phase1_derived`: copied exactly from Phase 1 files. The network comes from `bridge_network.csv`, the calendar from `split.py`, and the scenarios from `scenarios.py`.
- `request_valid: false` marks a request that must fail schema validation (a `VALIDATION_ERROR` case). `request.body_raw` holds a non-JSON body for `MALFORMED_REQUEST`.
- `derived_from` marks an app fixture that must equal the camelCase mapping of an inference fixture. The checker enforces this.
- Auth headers use only the MSW mock tokens `mock-viewer` and `mock-analyst`. The checker rejects any 64-hex token.
- The illustrative `ppo_projected` fixtures use the checkpoint ID `fixture-only-not-approved`. **No checkpoint is approved** (§7).

## Engine → app mapping (§3.2)

- Every key changes from snake_case to camelCase, for example `unrouted_amount_based_usd` → `unroutedAmountBasedUsd`.
- Only two kinds of value change:
  - policy names: `cheapest_feasible` → `cheapestFeasible`, `ppo_projected` → `ppoProjected`;
  - state modes: `historical_replay` → `historicalReplay`.
- No other value changes. That covers codes, IDs, tags, `bridgeUid`, `regime`, `valuesProvenance`, `scenarioId` and `split`.
- `decision` is the `RouteResponse` without `transaction`. The reference implementation is `to_app()` in `infra/scripts/check_contracts.py`.

## Validate

```bash
py -3.10 -m venv infra/.venv          # Linux: python3.10 -m venv infra/.venv
infra/.venv/Scripts/python -m pip install -r infra/scripts/requirements.txt   # Linux: infra/.venv/bin/python
infra/.venv/Scripts/python infra/scripts/check_contracts.py
infra/.venv/Scripts/python -m pytest infra/scripts/tests -q
```

The checker:
- validates both documents as OpenAPI 3.1;
- validates every fixture's request and response against its operation;
- checks that each error code uses its §4 HTTP status;
- applies the §2.8 field definitions:
  - execution, clipping and totals, including the allocation invariant `requested_usd = Σ amount_requested_usd`;
  - reward terms;
  - the Stage 1F `completed` rule and `bridges_used` above 1e-6;
  - regulatory rejections (`requested_usd = 0`, `allocations = []`);
  - the regime and warnings, including C14: no `PARTIAL_COMPLETION` on a rejection;
- checks `decision_id` stability across route, explain and compare;
- checks failed transaction records (§3.2–§3.4):
  - `decision` and `corridor` are null and `failure` is set;
  - the list's decision-derived fields are null;
  - `failure` repeats the code and message of the `POST` error that created it;
- checks comparison records (§3.6, owner decision Q18):
  - `results` and `skipped` together cover exactly the record's `policies`, in that order;
  - `transaction.corridor` is null exactly when every policy was skipped;
  - `transaction.simulationDate` and each result's provenance confirm the returned `state`;
  - an app request's `policies`, after the aliases `baseline` → `waterfall` and `ruleBased` → `cheapestFeasible`, or the mock token's role default when omitted, equal the list sent to the engine;
  - `skipped[].message` is the engine's text, unchanged;
- checks that a 405 sends an `Allow` header listing the path's methods;
- checks health readiness: `unavailable` exactly when the database is, otherwise `ok` or `degraded` by inference, including on the 503 body;
- checks the risk fallback: `RISK_FALLBACK_USED` is required where the Phase 1 lookup actually falls back. That is a recorded table of (corridor, month) pairs read from `macro_risk_proxy.parquet`, not an inference from risk 0.0. It also means risk 0.0, and never appears on a regulatory rejection. `/v1/state` never emits `STATE_OUTSIDE_TRAINING_RANGE`;
- verifies the `decision_id` test vectors in `test-vectors/decision_id.v1.json`: each RFC 8785 canonical string and ID is rebuilt from its inputs (contract §2.11). This needs `rfc8785`, pinned in `infra/scripts/requirements.txt`;
- gives the same result when `contracts/` files have CRLF line endings, as a Windows checkout may (tested);
- checks that the dashboard totals and `completionRate` follow from the stored transactions in the list fixture;
- checks the app ↔ engine mapping. Error messages are free text: a passthrough must keep the code and status only;
- checks coverage: every operation has a success fixture, and every error code has a fixture.

CI runs it in `.github/workflows/phase2-integration.yml`.

## Issues found while writing the contract: status in v0.4

| # | Issue | v0.4 outcome |
|---|---|---|
| C1 | App health `database` values | **Resolved:** `[ok, unavailable]`; mock mode reports `ok`; database down → 503 with the Health body and `status: "unavailable"` (Ayush). The liveness path was later approved (Q3a): `GET /api/v1/health/live` (contract §3.9). |
| C2 | `ENGINE_TIMEOUT` listed with the 503s in §3.2 | **Resolved:** 504 everywhere; §3.2 rewritten. |
| C3 | `POLICY_DISABLED` through the app | **Resolved:** passed through as 409, not persisted; a viewer gets 403 first. |
| C4 | `GET /transactions/:id` for a failed transaction | **Resolved:** `decision: null`, `corridor: null`, `failure: {code, message}`; `409 TRANSACTION_FAILED` for its explanation. |
| C5 | `decision_id` and CRLF checkouts | **Resolved (Ayush):** text artefacts are hashed after CRLF→LF; binaries raw; no `.gitattributes` for `data/`. A golden-hash test on Windows and Linux is required. |
| C6 | `semantic_context` inner shape | **Resolved (Ayush):** reserved, always null in v1. |
| C7 | `decision_id` canonical form | **Resolved (Ayush):** RFC 8785, `id_scheme: 1`, `engine_version` and every output-affecting artefact included; the checkpoint only for `ppo_projected`; `api_version` and `git_commit` excluded (contract §2.11). |
| C8 | Unknown fields outside `state` | **Resolved (Ayush):** requests strict at every level in both APIs, enforced in CI. |
| C9 | `details.errors[]` item shape | **Resolved:** `{field, message}` with camelCase app paths; a form-level error omits `field` (Ayush). |
| C10 | Non-ok values of three health checks | Open (Q12). Schema keeps `[ok, error]`. |
| C11 | Explain `outcome` values | **Resolved (Ayush):** `used`/`unused`; a rejection uses `unused` + `INFEASIBLE_REGULATORY`. |
| C12 | No fixture folder for metadata | **Resolved:** `meta/` added to arch §4. |
| C13 | §2.8 example `client_reference` not echoed | **Resolved:** examples fixed. |
| C14 | `PARTIAL_COMPLETION` on a regulatory rejection | **Resolved (Ayush):** omitted; fixtures and checker updated. |
| C15 | Gap-buffer length in arch §9.2 | **Resolved:** arch §9.2 states the 31-day ranges computed by Phase 1. |
| C16 | One Phase 1 exception for two date errors | **Resolved (Ayush):** no contract change; implementation note for Dev A. |

New questions raised in the v0.4 reviews are tracked in `docs/PHASE2_API_CONTRACT.md` §10.

## Phase 3 event contracts (`contracts/events/`)

Owner: Dev D (AD4-Q5). Checked by `python infra/scripts/check_event_contracts.py`, separate from `check_contracts.py`. Approved for the D-24 slice only (AD-1 v0.5, AD-4 v0.2).

| Path | What |
|---|---|
| `event-envelope.v1.schema.json` | AD-4 envelope (unchanged here) |
| `ingestion-latest.v1.schema.json` | AD-1 §3.1 (Dev A): `GET /v1/latest` 200 body and error body |
| `stream-message.v1.schema.json` | AD-1 §3.2: `snapshot`, `update`, `heartbeat` |
| `../test-vectors/event_payload_hash.v1.json` | P-9 (Dev A): RFC 8785 strings and SHA-256 digests; also checked |
| `fixtures/<kind>/valid_*.json`, `invalid_*.json` | `{description, valid, reason?, status?, instance}`. The same files serve the TypeScript validator, which must give the same verdict on each. |

Rules a schema cannot express (RFC 8785 hash, real dates, pair order, freshness against age) are in the checker.
