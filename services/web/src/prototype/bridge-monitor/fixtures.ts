/*
 * FIXTURE DATA for the Bridge monitor prototype: the response bodies of the shared contract fixtures in
 * contracts/fixtures/app/meta/, copied verbatim (values are not edited, added or rounded) because the dev server cannot
 * import files outside the web app. Generated from these files:
 *   200_network.json  (fixture source: phase1_derived)
 *   200_scenarios.json  (fixture source: phase1_derived)
 *   200_replay_calendar.json  (fixture source: phase1_derived)
 *   200_state_replay.json  (fixture source: illustrative)
 *   200_state_scenario_with_history.json  (fixture source: illustrative)
 *
 * These are the only monitor data the project has. The state fixtures cover ONE corridor on ONE date, GBR->PHL on
 * 2024-06-14 (a replay, and the cheapest_venue_outage scenario with its 30-day history). For every other corridor,
 * date or scenario there is no state fixture, and the prototype says so instead of making numbers up.
 */

export const FIXTURE_NETWORK = {
  "corridors": [
    {
      "corridor": "USA->IND",
      "senderCountry": "USA",
      "receiverCountry": "IND",
      "venues": [
        {
          "slot": 0,
          "bridgeUid": "USA->IND#0",
          "feePct": 0.015,
          "baselineCapacityUsd": 1000000.0,
          "dataSourceTag": "real_static_bridge"
        },
        {
          "slot": 1,
          "bridgeUid": "USA->IND#1",
          "feePct": 0.0105,
          "baselineCapacityUsd": 320000.0,
          "dataSourceTag": "synthetic_bridge_expansion"
        },
        {
          "slot": 2,
          "bridgeUid": "USA->IND#2",
          "feePct": 0.0225,
          "baselineCapacityUsd": 180000.0,
          "dataSourceTag": "synthetic_bridge_expansion"
        }
      ]
    },
    {
      "corridor": "GBR->PHL",
      "senderCountry": "GBR",
      "receiverCountry": "PHL",
      "venues": [
        {
          "slot": 0,
          "bridgeUid": "GBR->PHL#0",
          "feePct": 0.02,
          "baselineCapacityUsd": 500000.0,
          "dataSourceTag": "real_static_bridge"
        },
        {
          "slot": 1,
          "bridgeUid": "GBR->PHL#1",
          "feePct": 0.014,
          "baselineCapacityUsd": 160000.0,
          "dataSourceTag": "synthetic_bridge_expansion"
        },
        {
          "slot": 2,
          "bridgeUid": "GBR->PHL#2",
          "feePct": 0.03,
          "baselineCapacityUsd": 90000.0,
          "dataSourceTag": "synthetic_bridge_expansion"
        }
      ]
    },
    {
      "corridor": "ARE->MEX",
      "senderCountry": "ARE",
      "receiverCountry": "MEX",
      "venues": [
        {
          "slot": 0,
          "bridgeUid": "ARE->MEX#0",
          "feePct": 0.012,
          "baselineCapacityUsd": 750000.0,
          "dataSourceTag": "synthetic_no_real_anchor"
        },
        {
          "slot": 1,
          "bridgeUid": "ARE->MEX#1",
          "feePct": 0.0084,
          "baselineCapacityUsd": 240000.0,
          "dataSourceTag": "synthetic_bridge_expansion"
        },
        {
          "slot": 2,
          "bridgeUid": "ARE->MEX#2",
          "feePct": 0.018,
          "baselineCapacityUsd": 135000.0,
          "dataSourceTag": "synthetic_bridge_expansion"
        }
      ]
    }
  ],
  "maxSingleTransferUsd": 500000.0,
  "maxSingleTransferProvenance": "project_assumption"
} as const;

export const FIXTURE_SCENARIOS = {
  "scenarios": [
    {
      "scenarioId": "baseline",
      "description": "Unmodified synthetic bridge state.",
      "liquidityMultiplier": 1.0,
      "congestionMultiplier": 1.0,
      "cheapestVenueLiquidityMultiplier": 1.0
    },
    {
      "scenarioId": "cheapest_venue_outage",
      "description": "Fee-cheapest venue of each corridor at 10% liquidity.",
      "liquidityMultiplier": 1.0,
      "congestionMultiplier": 1.0,
      "cheapestVenueLiquidityMultiplier": 0.1
    },
    {
      "scenarioId": "combined_stress",
      "description": "Liquidity x0.7 and congestion x1.5 on all venues.",
      "liquidityMultiplier": 0.7,
      "congestionMultiplier": 1.5,
      "cheapestVenueLiquidityMultiplier": 1.0
    },
    {
      "scenarioId": "congestion_x2",
      "description": "All venues' congestion doubled.",
      "liquidityMultiplier": 1.0,
      "congestionMultiplier": 2.0,
      "cheapestVenueLiquidityMultiplier": 1.0
    },
    {
      "scenarioId": "liquidity_minus30",
      "description": "All venues' liquidity scaled by 0.7.",
      "liquidityMultiplier": 0.7,
      "congestionMultiplier": 1.0,
      "cheapestVenueLiquidityMultiplier": 1.0
    },
    {
      "scenarioId": "liquidity_minus50",
      "description": "All venues' liquidity scaled by 0.5.",
      "liquidityMultiplier": 0.5,
      "congestionMultiplier": 1.0,
      "cheapestVenueLiquidityMultiplier": 1.0
    }
  ],
  "note": "Uniform multipliers from Stage 1F, applied to the whole series. Not calibrated historical shocks."
} as const;

export const FIXTURE_CALENDAR = {
  "start": "2011-01-01",
  "end": "2025-09-30",
  "splits": {
    "train": {
      "start": "2011-01-01",
      "end": "2021-12-31"
    },
    "validation": {
      "start": "2022-01-01",
      "end": "2023-12-31"
    },
    "test": {
      "start": "2024-01-01",
      "end": "2025-09-30"
    }
  },
  "gapBufferDays": 30,
  "excludedRanges": [
    {
      "start": "2011-01-01",
      "end": "2011-01-31"
    },
    {
      "start": "2021-12-01",
      "end": "2022-01-31"
    },
    {
      "start": "2023-12-01",
      "end": "2024-01-31"
    },
    {
      "start": "2025-08-31",
      "end": "2025-09-30"
    }
  ],
  "note": "Synthetic daily bridge state. Not real CBDC telemetry. No data after 2025-09-30."
} as const;

export const FIXTURE_REPLAYSTATE = {
  "corridor": "GBR->PHL",
  "state": {
    "mode": "historicalReplay",
    "date": "2024-06-14",
    "split": "test",
    "scenarioId": null
  },
  "corridorRisk": 0.0,
  "baselineCostPct": 0.0612,
  "venues": [
    {
      "slot": 0,
      "bridgeUid": "GBR->PHL#0",
      "feePct": 0.02,
      "liquidityUsd": 412345.6,
      "congestion": 0.31,
      "dataSourceTag": "real_static_bridge",
      "valuesProvenance": "synthetic_simulation"
    },
    {
      "slot": 1,
      "bridgeUid": "GBR->PHL#1",
      "feePct": 0.014,
      "liquidityUsd": 150000.0,
      "congestion": 0.22,
      "dataSourceTag": "synthetic_bridge_expansion",
      "valuesProvenance": "synthetic_simulation"
    },
    {
      "slot": 2,
      "bridgeUid": "GBR->PHL#2",
      "feePct": 0.03,
      "liquidityUsd": 85000.0,
      "congestion": 0.48,
      "dataSourceTag": "synthetic_bridge_expansion",
      "valuesProvenance": "synthetic_simulation"
    }
  ],
  "warnings": [
    {
      "code": "RISK_FALLBACK_USED",
      "message": "The corridor risk proxy is unavailable for this date, so the static placeholder 0.0 is used."
    }
  ]
} as const;

export const FIXTURE_SCENARIOSTATE = {
  "corridor": "GBR->PHL",
  "state": {
    "mode": "scenario",
    "date": "2024-06-14",
    "split": "test",
    "scenarioId": "cheapest_venue_outage"
  },
  "corridorRisk": 0.0,
  "baselineCostPct": 0.0612,
  "venues": [
    {
      "slot": 0,
      "bridgeUid": "GBR->PHL#0",
      "feePct": 0.02,
      "liquidityUsd": 412345.6,
      "congestion": 0.31,
      "dataSourceTag": "real_static_bridge",
      "valuesProvenance": "synthetic_scenario",
      "history": {
        "dates": [
          "2024-05-16",
          "2024-05-17",
          "2024-05-18",
          "2024-05-19",
          "2024-05-20",
          "2024-05-21",
          "2024-05-22",
          "2024-05-23",
          "2024-05-24",
          "2024-05-25",
          "2024-05-26",
          "2024-05-27",
          "2024-05-28",
          "2024-05-29",
          "2024-05-30",
          "2024-05-31",
          "2024-06-01",
          "2024-06-02",
          "2024-06-03",
          "2024-06-04",
          "2024-06-05",
          "2024-06-06",
          "2024-06-07",
          "2024-06-08",
          "2024-06-09",
          "2024-06-10",
          "2024-06-11",
          "2024-06-12",
          "2024-06-13",
          "2024-06-14"
        ],
        "liquidityUsd": [
          395851.78,
          412345.6,
          428839.42,
          404098.69,
          420592.51,
          395851.78,
          412345.6,
          428839.42,
          404098.69,
          420592.51,
          395851.78,
          412345.6,
          428839.42,
          404098.69,
          420592.51,
          395851.78,
          412345.6,
          428839.42,
          404098.69,
          420592.51,
          395851.78,
          412345.6,
          428839.42,
          404098.69,
          420592.51,
          395851.78,
          412345.6,
          428839.42,
          404098.69,
          412345.6
        ],
        "congestion": [
          0.2868,
          0.3332,
          0.3177,
          0.3023,
          0.2868,
          0.3332,
          0.3177,
          0.3023,
          0.2868,
          0.3332,
          0.3177,
          0.3023,
          0.2868,
          0.3332,
          0.3177,
          0.3023,
          0.2868,
          0.3332,
          0.3177,
          0.3023,
          0.2868,
          0.3332,
          0.3177,
          0.3023,
          0.2868,
          0.3332,
          0.3177,
          0.3023,
          0.2868,
          0.31
        ]
      }
    },
    {
      "slot": 1,
      "bridgeUid": "GBR->PHL#1",
      "feePct": 0.014,
      "liquidityUsd": 15000.0,
      "congestion": 0.22,
      "dataSourceTag": "synthetic_bridge_expansion",
      "valuesProvenance": "synthetic_scenario",
      "history": {
        "dates": [
          "2024-05-16",
          "2024-05-17",
          "2024-05-18",
          "2024-05-19",
          "2024-05-20",
          "2024-05-21",
          "2024-05-22",
          "2024-05-23",
          "2024-05-24",
          "2024-05-25",
          "2024-05-26",
          "2024-05-27",
          "2024-05-28",
          "2024-05-29",
          "2024-05-30",
          "2024-05-31",
          "2024-06-01",
          "2024-06-02",
          "2024-06-03",
          "2024-06-04",
          "2024-06-05",
          "2024-06-06",
          "2024-06-07",
          "2024-06-08",
          "2024-06-09",
          "2024-06-10",
          "2024-06-11",
          "2024-06-12",
          "2024-06-13",
          "2024-06-14"
        ],
        "liquidityUsd": [
          14700.0,
          15300.0,
          14400.0,
          15000.0,
          15600.0,
          14700.0,
          15300.0,
          14400.0,
          15000.0,
          15600.0,
          14700.0,
          15300.0,
          14400.0,
          15000.0,
          15600.0,
          14700.0,
          15300.0,
          14400.0,
          15000.0,
          15600.0,
          14700.0,
          15300.0,
          14400.0,
          15000.0,
          15600.0,
          14700.0,
          15300.0,
          14400.0,
          15000.0,
          15000.0
        ],
        "congestion": [
          0.2145,
          0.2035,
          0.2365,
          0.2255,
          0.2145,
          0.2035,
          0.2365,
          0.2255,
          0.2145,
          0.2035,
          0.2365,
          0.2255,
          0.2145,
          0.2035,
          0.2365,
          0.2255,
          0.2145,
          0.2035,
          0.2365,
          0.2255,
          0.2145,
          0.2035,
          0.2365,
          0.2255,
          0.2145,
          0.2035,
          0.2365,
          0.2255,
          0.2145,
          0.22
        ]
      }
    },
    {
      "slot": 2,
      "bridgeUid": "GBR->PHL#2",
      "feePct": 0.03,
      "liquidityUsd": 85000.0,
      "congestion": 0.48,
      "dataSourceTag": "synthetic_bridge_expansion",
      "valuesProvenance": "synthetic_scenario",
      "history": {
        "dates": [
          "2024-05-16",
          "2024-05-17",
          "2024-05-18",
          "2024-05-19",
          "2024-05-20",
          "2024-05-21",
          "2024-05-22",
          "2024-05-23",
          "2024-05-24",
          "2024-05-25",
          "2024-05-26",
          "2024-05-27",
          "2024-05-28",
          "2024-05-29",
          "2024-05-30",
          "2024-05-31",
          "2024-06-01",
          "2024-06-02",
          "2024-06-03",
          "2024-06-04",
          "2024-06-05",
          "2024-06-06",
          "2024-06-07",
          "2024-06-08",
          "2024-06-09",
          "2024-06-10",
          "2024-06-11",
          "2024-06-12",
          "2024-06-13",
          "2024-06-14"
        ],
        "liquidityUsd": [
          85000.0,
          88400.0,
          83300.0,
          86700.0,
          81600.0,
          85000.0,
          88400.0,
          83300.0,
          86700.0,
          81600.0,
          85000.0,
          88400.0,
          83300.0,
          86700.0,
          81600.0,
          85000.0,
          88400.0,
          83300.0,
          86700.0,
          81600.0,
          85000.0,
          88400.0,
          83300.0,
          86700.0,
          81600.0,
          85000.0,
          88400.0,
          83300.0,
          86700.0,
          85000.0
        ],
        "congestion": [
          0.492,
          0.468,
          0.444,
          0.516,
          0.492,
          0.468,
          0.444,
          0.516,
          0.492,
          0.468,
          0.444,
          0.516,
          0.492,
          0.468,
          0.444,
          0.516,
          0.492,
          0.468,
          0.444,
          0.516,
          0.492,
          0.468,
          0.444,
          0.516,
          0.492,
          0.468,
          0.444,
          0.516,
          0.492,
          0.48
        ]
      }
    }
  ],
  "warnings": [
    {
      "code": "RISK_FALLBACK_USED",
      "message": "The corridor risk proxy is unavailable for this date, so the static placeholder 0.0 is used."
    }
  ]
} as const;
