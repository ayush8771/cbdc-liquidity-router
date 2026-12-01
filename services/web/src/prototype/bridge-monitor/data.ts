import type { ApiCalendar, ApiState } from "../../api/types";
import { mapState } from "../../features/bridges/stateApi";
import type { CorridorStateView, MonitorMode } from "../../features/bridges/types";
import type { NetworkView } from "../../features/network/types";
import { FIXTURE_CALENDAR, FIXTURE_NETWORK, FIXTURE_REPLAYSTATE, FIXTURE_SCENARIOS, FIXTURE_SCENARIOSTATE } from "./fixtures";

/*
 * What the monitor can show, and from where. Everything here is read from the shared contract fixtures (see fixtures.ts) and
 * mapped with the app's own mapState(), so the numbers are the fixtures' and the shape is the real monitor's view model.
 *
 *   network    all three corridors: each venue's fee, baseline capacity (static reference, NOT live liquidity) and data-source tag
 *   scenarios  the six scenarios, with their multipliers and the contract's note
 *   calendar   the data range, the three splits and the excluded ranges
 *   state      ONE corridor on ONE date: GBR->PHL on 2024-06-14, as a replay and as cheapest_venue_outage (with 30 days of history)
 *
 * Anything else (another corridor, date or scenario) has no state in the fixtures, and stateFor() returns null for it.
 */

export const NETWORK = FIXTURE_NETWORK as unknown as NetworkView;

export type ScenarioFixture = { scenarioId: string; description: string; liquidityMultiplier: number; congestionMultiplier: number; cheapestVenueLiquidityMultiplier: number };
export const SCENARIOS = FIXTURE_SCENARIOS.scenarios as unknown as ScenarioFixture[];
export const SCENARIOS_NOTE: string = FIXTURE_SCENARIOS.note;

/** A scenario ID as words, for primary text ("cheapest_venue_outage" -> "Cheapest venue outage"). The ID itself is kept as a secondary detail. */
export const scenarioName = (id: string) => (id ? id[0]!.toUpperCase() + id.slice(1).replace(/_/g, " ") : id);

export type CalendarFixture = ApiCalendar & { splits: Record<"train" | "validation" | "test", { start: string; end: string }>; gapBufferDays: number; note: string };
export const CALENDAR = FIXTURE_CALENDAR as unknown as CalendarFixture;

/** The one date the state fixtures are for. */
export const FIXTURE_DATE = "2024-06-14";
export const FIXTURE_CORRIDOR = "GBR->PHL";
export const FIXTURE_SCENARIO_ID = "cheapest_venue_outage";

export type HistoryView = { dates: string[]; liquidityUsd: number[]; congestion: number[] };
export type StateFixture = { view: CorridorStateView; /** By venue; only the scenario fixture carries history. */ history: Record<string, HistoryView> | null };

const REPLAY: StateFixture = { view: mapState(FIXTURE_REPLAYSTATE as unknown as ApiState), history: null };

// The monitor's own state type leaves the history out (it never asks for it); the fixture carries it, so it is read separately.
const scenarioVenues = (FIXTURE_SCENARIOSTATE as unknown as { venues: { bridgeUid: string; history?: HistoryView }[] }).venues;
const SCENARIO: StateFixture = {
  view: mapState(FIXTURE_SCENARIOSTATE as unknown as ApiState),
  history: Object.fromEntries(scenarioVenues.flatMap((v) => (v.history ? [[v.bridgeUid, v.history] as const] : []))),
};

/** The fixture state for a selection, or null when the fixtures have none. Never worked out from anything else. */
export function stateFor(corridor: string, mode: MonitorMode, date: string, scenarioId: string | undefined): StateFixture | null {
  if (corridor !== FIXTURE_CORRIDOR || date !== FIXTURE_DATE) return null;
  if (mode === "historicalReplay") return REPLAY;
  return scenarioId === FIXTURE_SCENARIO_ID ? SCENARIO : null;
}
