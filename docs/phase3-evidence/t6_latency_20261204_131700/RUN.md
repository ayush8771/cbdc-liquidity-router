# T6 render-latency measurement — 4 December 2026

Evidence **E-3** for AD-8 §2.4 gap 1a (AD8-Q9), Phase 3.5-S slice S-5. This is the first time the
harness has actually been run: `docs/PHASE3_35S_AUTHORIZATION.md` §7.4 recorded it as written but
**not run**, with no figure claimed.

## Command

```
python e2e/p3_t6_latency.py
```

Default soak (300 s), one disposable Compose stack built with `VITE_OBSERVATIONS=on
VITE_T6_PROBE=on`, removed afterwards. Host: Windows 11, Node 20.20.2 (`.nvmrc`), Docker 29.9.3.

## Result — PASSED its budget

Playwright: `1 passed (5.1m)`. Report: `t6-latency.json` beside this file.

| Figure | Measured | AD-8 §3.2 budget |
|---|---|---|
| T5→T6 p50 | 0.5 ms | — |
| **T5→T6 p95** | **0.9 ms** | **≤ 250 ms** |
| T5→T6 p99 | 1.2 ms | — |
| T5→T6 max | 2.5 ms | — |
| Sample | 620 messages, 620 rendered, over 300 s | ≥ 500 events over ≥ 300 s (§3.1) |

## What this does and does not establish

**Does:** AD-8 §3.2's "wire to render" segment, T5 (stream message decoded) to T6 (the commit that
showed it), on the browser's monotonic clock, so no clock correction is involved. The margin is
roughly 275×, which is consistent with the hook being a passive render effect on a page showing
four values.

**Does not:**
- **AD-8 §3.1's T1-to-T6 end-to-end p95** — this measures one segment only. The
  `emitted_at`-to-arrival half is `e2e/p3_stream_probe.py`, run separately; the two are reported
  side by side and never added into a single claim.
- **AD-8 §3.4's reconnect-to-render and first-snapshot figures** — no instrumentation exists.
- **Exit criterion 9** stays **UNMET**: no load test exists, T6 is instrumented but the §6.2
  envelope was not driven at 20 events/s sustained or 100 burst. The observed rate was about
  2 events/s, the D-24 generator's own interval.
- Capacity, latency under load, or any claim about a provider or real network.

A known limit is recorded in the probe itself: the render stamp is a passive effect, so it is a
lower bound on T6 by about one frame.

## Harness defect found and fixed by this run

`e2e/p3/t6Latency.spec.ts` never navigated: it called `watchBrowser` then `signIn` with no
`page.goto("/")`, so the page stayed on `about:blank`, the sign-in field never existed, and
`fill()` waited for it with Playwright's default action timeout — which is unbounded. Two runs
burned their whole budget (7 min, then 12 min) and wrote **no report**. Adding the navigation, as
`e2e/p3/observations.spec.ts` does, is what made the measurement possible; the soak, the
>50-sample floor and the 250 ms budget are unchanged.
