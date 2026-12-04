# T6 render-latency measurement, second run — 4 December 2026

Evidence **E-3** for AD-8 §2.4 gap 1a (AD8-Q9), Phase 3.5-S slice S-5. This run **extends** the
first (`../t6_latency_20261204_131700/`, kept unchanged) with the three figures that run reported
as having no instrumentation. The earlier run stays the record of the T5→T6 segment alone.

## Command

```
python e2e/p3_t6_latency.py
```

Default soak (300 s), one disposable Compose stack built with `VITE_OBSERVATIONS=on
VITE_T6_PROBE=on`, removed afterwards. Exit status 0. Host: Windows 11, Docker 29.9.3.
Report: `t6-latency.json` beside this file.

## Results

| Figure | AD-8 ref | Measured | Budget | Verdict |
|---|---|---|---|---|
| T5→T6 p50 | §3.2 | 0.8 ms | — | — |
| **T5→T6 p95** | **§3.2** | **1.3 ms** | **≤ 250 ms** | **PASS** |
| T5→T6 p99 / max | §3.2 | 1.7 / 3.9 ms | — | — |
| **T1→T6 p95, lower bound** | **§3.1** | **517.9 ms** | **≤ 1000 ms** | **PASS, as a lower bound** |
| T1→T6 p50 / p99 / max | §3.1 | 407 / 534.4 / 548.4 ms | — | — |
| **First snapshot after connect, to arrival** | **§3.4** | **64.8 ms** | **≤ 500 ms** | **inside budget, n = 1** |
| **Reconnect-to-render p95** | **§3.4** | **no sample** | ≤ 5000 ms | **UNMEASURED** |

Sample: 626 messages, 626 rendered, over 300 s — above AD-8 §3.1's floor of ≥ 500 events over
≥ 300 s. 605 of them carried an age and so contribute to the T1→T6 figure; a snapshot carries four
values with different ages and is deliberately excluded.

## What changed in the instrumentation

`services/web/src/features/observations/t6Probe.ts` gains, behind the same harness-only
`VITE_T6_PROBE` flag (AD8-Q9: "a harness-only hook … so no timing path exists in the production
bundle"):

- `ageMs` on each sample — the age the envelope already carried. No wall clock is read in the
  browser and no clock is compared.
- `window.__t6c`, one entry per connection attempt: `startMs`, `snapshotMs`, `renderMs`.

Three call sites in `observationController.ts` record them. Default builds still minify every call
to nothing, and `services/web/test/observations/` asserts the panel is unchanged.

## What these figures do and do not establish

**T1→T6 is a LOWER BOUND, not §3.1's figure.** It is composed per message as *age at receipt +
(render − arrival)*. The age is the server's own number at serialization, so the composition omits
the server-to-browser transit, which no browser clock can see. The true T1→T6 is larger by that
transit. `e2e/p3_stream_probe.py` measures the `emitted_at`-to-arrival half at the host,
clock-skew-corrected; **the two remain separate figures and are not added into one claim.** The
headroom here (518 ms against 1000 ms) is roughly a factor of two, which is **not** a large enough
margin to call §3.1 met on a lower bound alone.

**First snapshot is one sample.** A soak opens exactly one connection, so "p95" over n = 1 is the
single observation restated. 64.8 ms is inside the 500 ms budget but is **not a p95**.

**Reconnect-to-render stays UNMEASURED.** The probe now records it — an attempt after the first
would produce a sample — but the t6 stack has no way to force a recoverable backend-side
disconnect: `p3_stack.py` has `up`, `smoke`, `down`, `run` and `fault`, and `fault` steers the fake
*ingestion*, which produces an `outage` status without dropping the browser's stream. Closing this
needs a harness addition (a scoped backend restart) and is **not** done here. AD-8 §3.4.1's second
obligation under **N-4** — measuring the real client's reconnect from each recoverable cause — also
stays open.

**Still not established, unchanged by this run:**

- **Exit criterion 9 remains UNMET.** No load test exists. The observed rate was about 2 events/s,
  the D-24 generator's own interval; AD-8 §6.2's envelope (20 events/s sustained, 100 burst) was
  never driven. AD-8 §6.2.1's escalation is untouched.
- No capacity evidence, no latency under load, no real network fault, no provider, no egress.
- **All four capability gates remain CLOSED.** D-24 defaults are unchanged.

A known limit recorded in the probe itself still applies: the render stamp is a passive effect, so
T6 is a lower bound by about one frame — which also makes the T5→T6 and T1→T6 figures lower bounds
on that account too.
