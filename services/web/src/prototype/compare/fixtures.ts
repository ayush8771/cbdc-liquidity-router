/*
 * FIXTURE DATA for the Compare prototype: the response body of the shared contract fixture
 * contracts/fixtures/app/comparisons/201_scenario_outage.json (fixture source: illustrative), copied verbatim: values are not
 * edited, added or rounded. It is copied because the dev server cannot import files outside the web app.
 * (200_get.json and 201_aliases.json carry the same comparison.)
 *
 * It is the only comparison the project has: GBR->PHL, $300,000, the cheapest_venue_outage scenario on 2024-06-14,
 * three policies requested, two run (waterfall, cheapestFeasible) and one skipped by the engine (ppoProjected,
 * POLICY_DISABLED). For any other transaction there is no comparison fixture, and the prototype says so.
 */

export const FIXTURE_COMPARISON = {
  "id": "6be3eb41-9c9f-5caf-87ed-646d66645842",
  "createdAt": "2026-11-02T10:00:00Z",
  "createdBy": "u-analyst-1",
  "transaction": {
    "senderCountry": "GBR",
    "receiverCountry": "PHL",
    "amountUsd": 300000.0,
    "corridor": "GBR->PHL",
    "simulationDate": "2024-06-14",
    "clientReference": null
  },
  "state": {
    "mode": "scenario",
    "date": "2024-06-14",
    "scenarioId": "cheapest_venue_outage"
  },
  "policies": [
    "waterfall",
    "cheapestFeasible",
    "ppoProjected"
  ],
  "results": [
    {
      "decisionId": "sha256:9455bec70782714479142448912a81acdd1399772c0f704cebf465d5211cb699",
      "policy": "waterfall",
      "policyStatus": "default",
      "feasibility": {
        "allowed": true,
        "reason": null,
        "decisiveFactIds": [],
        "knowledgeVersion": "2026-11-02.1"
      },
      "allocations": [
        {
          "slot": 0,
          "bridgeUid": "GBR->PHL#0",
          "dataSourceTag": "real_static_bridge",
          "feePct": 0.02,
          "liquidityUsd": 412345.6,
          "congestion": 0.31,
          "risk": 0.0,
          "shareRequested": 0.95,
          "amountRequestedUsd": 285000.0,
          "amountExecutedUsd": 285000.0,
          "amountClippedUsd": 0.0,
          "shareBeforeProjection": null
        },
        {
          "slot": 1,
          "bridgeUid": "GBR->PHL#1",
          "dataSourceTag": "synthetic_bridge_expansion",
          "feePct": 0.014,
          "liquidityUsd": 15000.0,
          "congestion": 0.22,
          "risk": 0.0,
          "shareRequested": 0.05,
          "amountRequestedUsd": 15000.0,
          "amountExecutedUsd": 15000.0,
          "amountClippedUsd": 0.0,
          "shareBeforeProjection": null
        },
        {
          "slot": 2,
          "bridgeUid": "GBR->PHL#2",
          "dataSourceTag": "synthetic_bridge_expansion",
          "feePct": 0.03,
          "liquidityUsd": 85000.0,
          "congestion": 0.48,
          "risk": 0.0,
          "shareRequested": 0.0,
          "amountRequestedUsd": 0.0,
          "amountExecutedUsd": 0.0,
          "amountClippedUsd": 0.0,
          "shareBeforeProjection": null
        }
      ],
      "totals": {
        "amountUsd": 300000.0,
        "requestedUsd": 300000.0,
        "executedUsd": 300000.0,
        "unroutedEnvUsd": 0.0,
        "unroutedAmountBasedUsd": 0.0,
        "completionRatio": 1.0,
        "completed": true,
        "bridgesUsed": 2
      },
      "metrics": {
        "feeCostUsd": 5910.0,
        "baselineCostPct": 0.0612,
        "costTerm": 0.0415,
        "latencyTerm": 0.3055,
        "riskTerm": 0.0,
        "unroutedTermEnv": 0.0,
        "unroutedTermAmountBased": 0.0,
        "rewardEnv": -0.264,
        "rewardAmountBased": -0.264,
        "rewardWeights": {
          "lambdaLatency": 1.0,
          "lambdaRisk": 1.0,
          "lambdaUnrouted": 1.0,
          "status": "placeholder"
        }
      },
      "diagnostics": {
        "regime": "splitting_needed",
        "combinedLiquidityUsd": 512345.6,
        "projectionApplied": false
      },
      "provenance": {
        "stateMode": "scenario",
        "stateDate": "2024-06-14",
        "split": "test",
        "scenarioId": "cheapest_venue_outage",
        "valuesProvenance": "synthetic_scenario",
        "engineVersion": "0.1.0",
        "gitCommit": "bc9905e",
        "knowledgeSha256": "b01faa5afc8a5b8940ecdfcc0b63f1fe5c590dce93668dafb04e10fff4650ed2",
        "dailyStateSha256": "d0f4b6e7f5acb42a43b6fb679cfe06df028ac2266d7d8d901a2832e5ceb170d0",
        "stateFrameSha256": "ecdaaf6d7039a38087fe9dd8e3cd77ad4a7d5ecfe949f3100591dfdedc137141",
        "checkpoint": null,
        "device": "cpu",
        "platform": "linux-x86_64"
      },
      "warnings": [
        {
          "code": "RISK_FALLBACK_USED",
          "message": "The corridor risk proxy is unavailable for this date, so the static placeholder 0.0 is used."
        }
      ]
    },
    {
      "decisionId": "sha256:7e6841d5f97d8668dc7befd51675eceee20f48bdc840ce7eee869fc392f170fb",
      "policy": "cheapestFeasible",
      "policyStatus": "baseline",
      "feasibility": {
        "allowed": true,
        "reason": null,
        "decisiveFactIds": [],
        "knowledgeVersion": "2026-11-02.1"
      },
      "allocations": [
        {
          "slot": 0,
          "bridgeUid": "GBR->PHL#0",
          "dataSourceTag": "real_static_bridge",
          "feePct": 0.02,
          "liquidityUsd": 412345.6,
          "congestion": 0.31,
          "risk": 0.0,
          "shareRequested": 0.0,
          "amountRequestedUsd": 0.0,
          "amountExecutedUsd": 0.0,
          "amountClippedUsd": 0.0,
          "shareBeforeProjection": null
        },
        {
          "slot": 1,
          "bridgeUid": "GBR->PHL#1",
          "dataSourceTag": "synthetic_bridge_expansion",
          "feePct": 0.014,
          "liquidityUsd": 15000.0,
          "congestion": 0.22,
          "risk": 0.0,
          "shareRequested": 1.0,
          "amountRequestedUsd": 300000.0,
          "amountExecutedUsd": 15000.0,
          "amountClippedUsd": 285000.0,
          "shareBeforeProjection": null
        },
        {
          "slot": 2,
          "bridgeUid": "GBR->PHL#2",
          "dataSourceTag": "synthetic_bridge_expansion",
          "feePct": 0.03,
          "liquidityUsd": 85000.0,
          "congestion": 0.48,
          "risk": 0.0,
          "shareRequested": 0.0,
          "amountRequestedUsd": 0.0,
          "amountExecutedUsd": 0.0,
          "amountClippedUsd": 0.0,
          "shareBeforeProjection": null
        }
      ],
      "totals": {
        "amountUsd": 300000.0,
        "requestedUsd": 300000.0,
        "executedUsd": 15000.0,
        "unroutedEnvUsd": 285000.0,
        "unroutedAmountBasedUsd": 285000.0,
        "completionRatio": 0.05,
        "completed": false,
        "bridgesUsed": 1
      },
      "metrics": {
        "feeCostUsd": 210.0,
        "baselineCostPct": 0.0612,
        "costTerm": 0.00236,
        "latencyTerm": 0.011,
        "riskTerm": 0.0,
        "unroutedTermEnv": 0.95,
        "unroutedTermAmountBased": 0.95,
        "rewardEnv": -0.95864,
        "rewardAmountBased": -0.95864,
        "rewardWeights": {
          "lambdaLatency": 1.0,
          "lambdaRisk": 1.0,
          "lambdaUnrouted": 1.0,
          "status": "placeholder"
        }
      },
      "diagnostics": {
        "regime": "splitting_needed",
        "combinedLiquidityUsd": 512345.6,
        "projectionApplied": false
      },
      "provenance": {
        "stateMode": "scenario",
        "stateDate": "2024-06-14",
        "split": "test",
        "scenarioId": "cheapest_venue_outage",
        "valuesProvenance": "synthetic_scenario",
        "engineVersion": "0.1.0",
        "gitCommit": "bc9905e",
        "knowledgeSha256": "b01faa5afc8a5b8940ecdfcc0b63f1fe5c590dce93668dafb04e10fff4650ed2",
        "dailyStateSha256": "d0f4b6e7f5acb42a43b6fb679cfe06df028ac2266d7d8d901a2832e5ceb170d0",
        "stateFrameSha256": "ecdaaf6d7039a38087fe9dd8e3cd77ad4a7d5ecfe949f3100591dfdedc137141",
        "checkpoint": null,
        "device": "cpu",
        "platform": "linux-x86_64"
      },
      "warnings": [
        {
          "code": "PARTIAL_COMPLETION",
          "message": "Executed 5.0% of the amount; the rest is unrouted."
        },
        {
          "code": "RISK_FALLBACK_USED",
          "message": "The corridor risk proxy is unavailable for this date, so the static placeholder 0.0 is used."
        }
      ]
    }
  ],
  "skipped": [
    {
      "policy": "ppoProjected",
      "code": "POLICY_DISABLED",
      "message": "no approved checkpoint configured"
    }
  ],
  "sameState": true,
  "note": "Single-transaction comparison under placeholder reward weights. Not evidence that one policy is better; see docs/STAGE1F_RESULTS.md."
} as const;
