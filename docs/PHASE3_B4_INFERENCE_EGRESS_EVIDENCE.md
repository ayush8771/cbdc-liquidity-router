# B-4, inference side — AD-10 §3.6 evidence, and why stage 4 is NOT recorded

**Status: `[EVIDENCE. Stages 1 to 3 of AD-10 §3.6 are satisfied for probes 1 to
8. STAGE 4 — the owner recording B-4 CLOSED and retiring D-25 — IS NOT
RECORDED, so E-2 stays OPEN and Gate 4's G4-3 is not met. Nothing here closes
B-4, opens a gate or changes a default.]` v1.0, 8 December 2026.**
Branch `release/option-b-finalization-2`. Prepared under **D-26: no independent
human review exists, and D-20 is NOT satisfied.**

> **The owner's authorization, 8 December 2026, recorded verbatim.**
>
> *"B-4/E-2: Approve the default-deny inference-isolation design for private
> verification, not automatic closure. Complete positive and effective negative
> controls, T-13 and AD-10 §3.6 evidence. Close B-4 only when its documented
> criteria are genuinely satisfied."*
>
> This document is that evidence, and **§4 is the honest answer to the last
> sentence**.

---

## 1. The control

`infra/compose.engine-isolation.yaml`, an **overlay, off by default**, exactly as
AD-10 §3.2 and §3.6 specify:

| Property | How | Asserted from |
|---|---|---|
| no route out of the engine | the `engine` network is `internal: true` | `docker network inspect … {{.Internal}}` = `true` |
| no gateway address to reach the host at | `com.docker.network.bridge.gateway_mode_ipv4: isolated` | the same inspect; the probe also reports `INFO default route: none` |
| IPv4 only | `enable_ipv6: false`, and IPv4-only subnets | inspect: `EnableIPv6` = `false`, no `:` in the subnets |
| the engine is on that network **alone** | `networks: [engine]` | inspect: exactly `<project>_engine` |
| the **backend is the only bridge** (AD-10 §9 item 1) | `networks: [default, engine]` | inspect: both, and it is the only service with both |
| hardening the image cannot set for itself | `read_only`, `cap_drop: [ALL]`, `no-new-privileges`, one `noexec,nosuid` tmpfs at `/tmp` | `ReadonlyRootfs`, `CapDrop`, `CapAdd`, `SecurityOpt`, `Privileged`, `PortBindings` |

**Compose-only**, because AD-10 §3.7 records that a change under
`services/inference/` would fail the AD-6 **T-7** gate. Verified: this branch
touches no protected path.

## 2. Probes 1 to 8 — where each one is evidenced

The probe is the **shipped** `infra/scripts/probe_ingestion_isolation.py`, the
same script T-5 runs, driven by `e2e/p3_inference_egress.py`.

| AD-10 §3.6 probe | Evidence |
|---|---|
| **1. positive controls** — its own port answers, `localhost` resolves | the probe's own first two lines, asserted by the harness so an empty run cannot pass |
| **2. no external name resolves; no external address connects** | `example.com` does not resolve; `1.1.1.1:443` and `8.8.8.8:53` do not connect |
| **3. the host gateway is unreachable**, after the harness proves the same listener IS reachable through an ordinary network's gateway | a listener in the **Docker host's own network namespace**, proved reachable from a container on the sentinel network, then unreachable through the engine network's gateway address (derived from the subnet when isolated mode reports none) |
| **4. sentinels aliased `postgres`, `ingestion` and a stand-in distribution service, on another network: none resolves or connects** | three sentinels, each proved reachable by name **and** by address from the sentinel network first |
| **5. no IPv6 besides loopback** | the probe fails on any non-loopback IPv6 address |
| **6. no proxy variables; no credential-like variable names** | the probe's environment check, plus a harness check that the container's own `Config.Env` names no proxy |
| **7. not root; root filesystem read-only** | uid 10001; the read-only check now runs against a path whose parent exists — see §3 |
| **8. backend positive control** — the backend reaches the engine, and routing is unchanged | the **end-to-end API smoke routes a transaction through the isolated engine**, and a peer on the engine network reaches `inference:8000` |

## 3. Two defects this work found, both fixed

1. **The shipped probe's read-only check could pass without testing anything.**
   It wrote to `/app`, which does not exist in the inference image, so `open()`
   raised `OSError` and the check reported a read-only filesystem **having
   tested nothing**. It now takes `PROBE_WRITE_PATH` and **fails** when the
   parent directory is missing. The ingestion default is unchanged, and CI's
   T-5 job still passes.
2. **The host-listener positive control was wrong on Docker Desktop**, where a
   port published to `127.0.0.1` is not reachable through the bridge gateway
   because the Docker host is a VM — so the control failed while the isolation
   it supported held. It now runs in the Docker host's own network namespace.

## 4. The negative control — and what it replaced

**This is what the owner's instruction asked for, and what the first attempt
did not have.** Two mutations of the overlay were tried — removing
`internal: true`, and separately putting the engine back on the default network
— and **neither produced a clean negative**: each made `docker compose up` fail
to start the stack, so no run reached a check.

The harness now carries a negative control that works: **the same probe, with
the same targets, run in a container built from the same inference image on the
ordinary sentinel network**, which has a gateway and a route out. It must
**exit non-zero** and it must fail **on the isolation assertions themselves** —
an external name resolving, and the sentinels being reachable — not on a
missing variable or a broken positive control.

So the claim is now the right shape: **a pass inside the engine is a property
of the isolation, not of the probe.**

## 5. Result

`python e2e/p3_inference_egress.py --up`, this developer machine:

| Run | Result |
|---|---|
| 8 December 2026, before the negative control | **21/21 checks, `RESULT: OK`**; the probe contributed **17 passes, 0 failures** |
| 8 December 2026, with the negative control | see `PHASE3_OPTION_B_FINALIZATION_ROUND2.md` §12.2 for the recorded figure |

## 6. Why stage 4 is NOT recorded — the documented criteria, item by item

AD-10 §3.6's closure table has four stages. **Three are satisfied; the fourth is
the owner's act and is deliberately withheld.**

| Stage | State |
|---|---|
| **1. Design approved** | **MET.** AD-10 §3.2 and §3.6 are approved documents |
| **2. Implemented** | **MET as code**, with one deviation disclosed: AD-10 §3.6 stage 2 names *"Dev D implements, Dev B reviews"*. **There is no Dev D and no Dev B** (**D-26**), so the implementation has **no second-person review** |
| **3. Evidence** | **PARTLY MET, and closer than it was.** §3.6 stage 3 requires *"probes 1–8, the §3.4 invariants, AD-6 T-1, T-2, T-6, T-7 and `e2e/stack-security.py` pass **in CI on the merged commit**"*. **Probes 1 to 8 now run in CI**: `phase3-hardening.yml`'s `inference_egress` job, added 8 December 2026, dispatches this harness with both its positive controls and its negative control, and the `summary` job fails unless it passes. **What is still not satisfied**: the run is a **manual dispatch on a branch**, not a push run **on the merged commit**, and T-1, T-2, T-6 and `stack-security.py` pass in CI on their **own** jobs, not as part of one run carrying the overlay. **`phase3-hardening` is also not a required check, by design** |
| **4. Closed** | **NOT RECORDED.** It is the owner's record, and the owner's instruction was *"not automatic closure"* |

**Three things would have to change before stage 4 could honestly be recorded:**

1. **the evidence has to run in CI on the merged commit.** The workflow now
   exists (`phase3-hardening.yml`'s `inference_egress` job, 8 December 2026), so
   what remains is narrower: a run **on the merged commit** rather than a manual
   dispatch on a branch, and the §3.4 invariants and T-1/T-2/T-6 in the **same**
   run;
2. **the overlay would have to be in force where it matters.** It is **off by
   default**, so the default stack is still the unisolated D-24 default: today
   the control *exists* and is *not applied*. Making it the default is a change
   to `infra/compose.yaml`, which triggers the full acceptance run and needs its
   own authorization;
3. **stage 2's second-person review does not exist** and cannot under D-26 —
   which is the same **D-20** blocker that stands on every other grant.

**Until stage 4 is recorded: `E-2` is OPEN, `D-25`'s waiver stands, AD-6 and
every status document must keep "B-4 unresolved", and Gate 4's `G4-3` is NOT
met.** `PHASE3_GATE4_DECISION_PACK.md` **G4-E** records that as an undecided
decision rather than an oversight.

## 7. What this document does not claim

- **B-4 is not closed.** Nothing here closes it.
- **No gate passes**, no default changes, nothing is exposed (**D-16**).
- **No provider request** is made or possible: every target is a container or
  this host.
- **It is not an independent review**: **D-26**, **D-20 unsatisfied**, and
  AD-10 §3.6 stage 2's own named reviewers do not exist.
