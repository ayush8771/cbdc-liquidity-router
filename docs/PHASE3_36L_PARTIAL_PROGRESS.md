# Phase 3.6-L-partial — progress: S1 IMPLEMENTED, S4 BLOCKED

**Status: `[S1 implemented and verified. S4 NOT implemented — blocked by F-2,
which needs an owner decision. S2, S3, S5 and S6 on hold. 3.6-L-partial is NOT
reached: no exit has been granted.]` v1.0, 6 December 2026.** Branch
`feature/phase3-target-b`. Under **D-26**: **no independent human review
exists, and D-20 is NOT satisfied.**

**Owner grant of 6 December 2026:** **Z-5** (the bounded 3.6-L-partial scope)
and **Z-6** (the first real fetch needs its own named permission), with
implementation authorized for **S1 and S4 only**, S4 on local test data.

**No request has been made to `www.gov.uk`, and none is possible from this
work.** No migration, no allowlist change, no privilege, role, schema or
trigger change, no PR, no merge, no deployment. **T-7 is preserved**: nothing
under the root `src/`, `data/`, `outputs/` or `tests/` was touched.
**L-G1's display block holds** — no GOV.UK value is displayed anywhere.
**No knowledge write exists on the path.**

## 1. S1 — delivered

| # | Change | File |
|---|---|---|
| **1** | The **`govuk.bank_holidays` record**: one endpoint `https://www.gov.uk`, `egress_allowlist` **one host**, `event_types: ["bank_holiday"]`, divisions `england-and-wales`, `scotland`, `northern-ireland`, `provenance_class: real`, `transport: scheduled`, **no credential**, `gate3_decision_ref` → the Gate 3 pack, `live_max_age_ms: null` (**never Live**), `redistribution.permitted: false`, `self_imposed_ceiling` **one request per calendar day** (**L-G4**) | `services/ingestion/cbdc_ingestion/registry/sources.json` |
| **2** | `KNOWN_EVENT_TYPES` gains **`bank_holiday`**, with **`ECB_FX_SOURCE_ID`** and **`REAL_SOURCE_FLAGS`** named so a refusal tells the operator which flag is off | `.../adapters/registry.py` |
| **3** | **Per-source real gating.** `selected_records` gains `allow_real_source_ids`; `allow_real` keeps its 3.3-L meaning **but now applies to `ecb.fx.reference` only**, so **one real source's flag can never admit another's** (**L-G7**, **A-4**) | `.../adapters/registry.py` |
| **4** | **`GOVUK_BANK_HOLIDAYS_ADAPTER`**, **off by default**, gating that source only | `.../settings.py`, `.../service.py` |
| **5** | The service's real-record refusal made **source-agnostic** — it already refused every real record, and the message no longer names only the ECB | `.../service.py` |
| **6** | The registry **contract schema**'s `event_types` enum gains `bank_holiday`, with a note. **The envelope contract was NOT changed — it already lists the type** | `contracts/events/registry/source-record.v1.schema.json` |

**Inert by default, three independent ways:** the flag is off; `CBDC_INGESTION_SOURCES`
is empty, and either alone starts nothing; and **this service refuses every
real record outright**, so the record cannot start here even with both on.

### 1.1 Tests

`services/ingestion/tests/test_govuk_registry.py`, **11 tests**, including the
two that matter: **`ECB_FX_ADAPTER` does not admit the GOV.UK source**, and
**`GOVUK_BANK_HOLIDAYS_ADAPTER` does not admit the ECB source** — while the
3.3-L gate still behaves exactly as it did.

**Two pre-existing tests were updated, both with their intent preserved:**

* `test_registry.py::test_the_shipped_registry_loads_cleanly` asserted *exactly
  one* real record. It now asserts **exactly the two Gate 3-approved records**,
  and additionally that **every** real record carries an active
  `gate3_decision_ref` and **exactly one** allowlisted host. The intent — no
  ungated real record, one host each — is **stronger**, not weaker.
* `test_ecb_registry.py::test_naming_the_source_without_the_flag_is_a_refusal`
  matches `ECB_FX_ADAPTER` in the refusal text. Rather than change the test,
  **`REAL_SOURCE_FLAGS` puts the right flag name in the message per source**, so
  the test passes **unchanged** and an operator is told which flag is off.

## 2. S4 — NOT implemented. F-2 blocks it, and it needs an owner decision

**F-2.** `adapters/registry.py` requires, for **every** real source:

```
_require(raw["timestamp_basis"] == "published", source_id,
         "a real source in 3.3-L emits a published timestamp; 'none' would fall back to "
         "retrieved_at, which D-G3-10 forbids (3.3-L §3 A-3)")
```

So the record declares `published`, and `check_description` requires the
adapter's `emits_timestamp_basis` to **equal** it. But the provider documents
**no publication timestamp**: **V-10** (no response schema; the repository data
file shows `title`, `date`, `notes` and nothing temporal about publication) and
**V-11** (no publication horizon documented). `NormalizedObservation` states the
rule that closes the escape: a timestamp is *"**never** filled from a local
clock"*.

**So S4 cannot be written without one of three owner decisions**, and **none is
mine to take**:

| Option | What it costs |
|---|---|
| **(a)** Relax the real-source rule to admit `timestamp_basis: "none"` for this source | **Relaxes a 3.3-L control (A-3, D-G3-10)**. Narrowly scoping it to this `source_id` is possible, as the late-horizon profile was in 3.4-L — but it is a control change and needs approval |
| **(b)** Derive a published instant from the response | **Inventing a timestamp.** There is nothing to derive it from, and this is the option the project's own rules forbid |
| **(c)** Defer S4 until the first fetch shows the real response (**D-9**) | **Costs nothing and resolves the unknown with evidence.** But it means **S4 waits on Z-6's named fetch permission and S5's egress**, inverting the order the authorization assumed |

**Recommended: (c), with (a) prepared.** **D-9** already says the first fetch is
evidence-gathering; if the response carries a usable instant, (a) is
unnecessary, and if it does not, (a) can be decided on a known fact instead of
a guess.

**F-1, recorded and narrowed.** v1.0 of the authorization assumed the event
model was the obstacle. It is not the **contract**:
`contracts/events/event-envelope.v1.schema.json` **already lists
`bank_holiday`** with a generic payload. It is **this service's code** —
`cbdc_ingestion/envelope.py` hard-codes `"event_type": "fx_rate"` and
`validation.py` refuses anything else. **That is asserted by a test**, because
it is the fail-closed property S1 leans on. Widening it is **S6's** work and
needs its own authorization; it does not block S4.

**A third, smaller observation.** `plausibility.max_relative_jump` is a
**required positive number** for every record, and a bank holiday carries no
numeric value. The record sets `0.2` with **empty `ranges`**, which is
meaningless rather than wrong. Recorded as a limitation; **the required-field
shape is FX-specific and changing it is not authorized**.

## 3. Verification

| Suite | Result |
|---|---|
| `services/ingestion`, `python -m pytest -q` | **1706 passed** |
| `services/ingestion/tests/test_govuk_registry.py` | **11 passed** |
| Phase 1, `python -m pytest tests/` | **193 passed, 9 warnings** in 167.6 s — the known pandas `pct_change` warnings, unchanged |
| `python infra/testing/a4_demo/run_demo.py` | **exit 0** |
| `python infra/testing/a4_demo/run_fixture_demo.py` | **`RESULT: OK (0 failing)`**, breaker sequence `['closed','closed','closed','open','open','closed']` |

### 3.1 What was and was not run

Reported exactly: the ingestion suite is the one this change touches, and it
passes in full. The Phase 1 suite, the backend suites, the `infra/scripts`
suite and the A-4 demonstrations were **not affected by this change** — no file
under `services/backend`, `services/web`, `infra/` or the root `src/` was
touched. **The backend integration suite needs a live `DATABASE_URL` and
Docker, neither available on this machine**, so it is **not claimed as
passing** (**Z-8**).

## 4. Limitations

* **L-1** **S4 is not implemented**, blocked by **F-2**. Decision needed.
* **L-2** **`plausibility` is FX-shaped** for a record with no numeric value.
* **L-3** **The response shape is unknown** (**V-10**). The record's divisions
  come from a repository data file no official page says the endpoint mirrors.
* **L-4** **The service cannot envelope the type** (**F-1**), so even a written
  adapter could not be wired here without S6's own authorization.
* **L-5** **No display** — **D-1 unresolved**, **L-G1**, **L-G8**: the OGL
  attribution wording has never been retrieved by this project's tooling.
* **L-6** **No egress exists** for this source: S5 is on hold behind **Z-1**.
* **L-7** **No request has been made** and none may be before **Z-6**.
* **L-8** **D-20 NOT satisfied** — the owner is the sole reviewer.

## 5. State

**Gates 1, 2 and 4 stay CLOSED**; **Gate 3 covers two sources and two event
types**; **`ppoProjected` stays disabled**; **the D-24 defaults are unchanged** —
the generator and `GET /v1/latest` are still the service default, and
`GOVUK_BANK_HOLIDAYS_ADAPTER`, `ECB_FX_ADAPTER`, `OBSERVED_INGEST`,
`REVIEW_QUEUE`, `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`,
`OBSERVATIONS_ROUTE_STATUS`, `OBSERVABILITY` and `OBSERVED_DASHBOARD` are all
**off by default**. **No PR, no `main` merge, no deployment.**
