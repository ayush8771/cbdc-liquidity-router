# AD-8 latency: T1→T6 measured, and §3.4 with real reconnects — 4 December 2026

Evidence **E-3** for AD-8 §2.4 gap 1a (AD8-Q9), Phase 3.5-S slice S-5. This run **supersedes** the
two earlier ones (`../t6_latency_20261204_131700/`, `../t6_latency_20261204_141500/`, both kept) on
every figure they left open. Synthetic-only; **all four capability gates remain CLOSED**.

## Command

```
python e2e/p3_t6_latency.py
```

Two phases against one disposable stack built `VITE_OBSERVATIONS=on VITE_T6_PROBE=on`, removed
afterwards. Exit status **0**, both tests passed. Reports beside this file.

## Results — every AD-8 budget in scope is met

| Figure | AD-8 | Measured | Budget | Samples | Verdict |
|---|---|---|---|---|---|
| T5→T6 p95 | §3.2 | **0.9 ms** | ≤ 250 ms | 620 | **PASS** |
| **T1→T6 p95** | **§3.1** | **478.7 ms** | **≤ 1000 ms** | **599** | **PASS — measured** |
| T1→T6 p50 / p99 / max | §3.1 | 402.7 / 486.5 / 488.6 ms | — | 599 | — |
| **Reconnect-to-render p95** | **§3.4** | **1031.1 ms** | **≤ 5000 ms** | **8** | **PASS — measured** |
| Reconnect p50 / max | §3.4 | 154.2 / 1031.1 ms | — | 8 | — |
| **First snapshot, to arrival, p95** | **§3.4** | **53.4 ms** | **≤ 500 ms** | **9** | **PASS** |
| Clock agreement p50 / p95 / max | §2.4 | 3.2 / 5.7 / 37.5 ms | — | 620 | reported, never applied |

Soak: 300 s, 620 messages, 620 rendered — above §3.1's floor of ≥ 500 events over ≥ 300 s. 599 of
them carried a `retrieved_at` and so contribute to T1→T6; a snapshot carries four values with
different ages and is deliberately excluded.

## Why T1→T6 is now MEASURED and not a lower bound

AD-8 §2.4 prescribes the method and this run follows it: *"Express stamps each `update` with its own
`server_time` … the client records a monotonic timestamp at render and reports the paired values,
and the figure is derived in the acceptance harness."* So:

- **T1** is `timestamps.retrieved_at` from the event, as AD-8 §2.2 defines it — not `emitted_at`
  (T2), which is what the older `p3_stream_probe.py` figure starts from.
- **T6** is the paint, on the browser's monotonic clock, placed on the host wall clock through one
  monotonic/wall pair taken in the page.
- **One host, one clock.** F-6's single-host pilot is what makes this a subtraction rather than an
  estimate, exactly as §2.4 says ("with both clocks on one host").

**The clock agreement is reported, not applied.** `arrival wall − server_time` has p50 **3.2 ms**
and max 37.5 ms, which is one-way transit plus any skew. The earlier **lower bound** is still
computed beside the measured figure: 475.5 ms against 478.7 ms. The 3.2 ms gap between them is the
clock-agreement p50 — the transit the lower bound omits by construction. The two figures agreeing
to within the quantity that separates them is the internal check that the method is sound.

**The two remain separate figures and are not merged into one claim**, per AD-8 §2.3.1.

## Why reconnect-to-render is now measured

The cause is a **real backend restart** through `p3_stack.py restart --service backend`, which ends
every SSE stream — the recoverable cause AD-1 §3.3 requires the client to handle. **None of AD-8
§3.4's excluded cases is involved**: no permanent stop, no 429, no `Retry-After`, no hidden tab.

The interval starts where **AD-8 starts it**: "the moment the backend is reachable through the edge
proxy", polled on the **published port** at 50 ms. `restart_service` deliberately does **not** wait
for health, because `wait_healthy` polls every 5 s — the same order as the 5 000 ms budget — and
waiting would have destroyed the figure. A restart whose outage is never observed is **discarded**,
not counted as a fast reconnect; `discarded` was empty here, so all 8 are real.

This also answers the first half of **N-4**: it is the **real client** reconnecting, with its own
backoff, header timeout, no-bytes timeout and single-connection rule — not the programmatic probe,
which implements none of them (AD-8 §3.4.1).

Run-to-run, over three runs of this test, reconnect p95 was **1031 / 1382 / 1576 ms** against the
5 000 ms budget — comfortably inside, with the margin coming mostly from the client's backoff.

## Two harness defects this run found and fixed

1. **`--grep @t6` also matched `@t6reconnect`**, because Playwright's `--grep` is a regex, so the
   reconnect test ran in both phases. The soak phase now greps `"@t6 "`.
2. **Reports were being written into Playwright's own `outputDir`**, which Playwright **clears at
   the start of every run** — so the second phase deleted the first phase's report, and the soak
   report of the previous run was lost. Reports now go to a separate `E2E_REPORT_DIR`.

## What is still NOT established

- **Exit criterion 9 remains UNMET.** T6 is instrumented and §3.1, §3.2 and §3.4 are measured, which
  closes gap **1a**, but **no load test exists** and AD-8 §6.2's envelope — 20 events/s sustained,
  100 burst — was never driven. The observed rate was about **2 events/s**, the D-24 generator's own
  interval. **AD-8 §6.2.1's escalation is untouched**, and **E-4** and **E-9** stay open.
- **First snapshot has 9 samples**, which is enough for the figure to mean something but is not a
  large sample; `p95` over 9 points is the second-largest observation.
- **N-4's second obligation is only partly met**: the measurement covers the restart cause, not
  *each* recoverable cause (header timeout, no-bytes timeout, 5xx, stream end without restart).
- **The render stamp is a passive effect**, so T6 is late by up to about one frame; every figure
  that ends at T6 is a lower bound on that account.
- No capacity evidence, **no real network fault**, no provider, no egress, no TLS, no DNS.
- **Single host, single run, one machine under no competing load.** These are not production
  numbers and no production claim follows from them.
