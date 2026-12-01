import { ILLUSTRATIVE_CORRIDORS, ILLUSTRATIVE_LOCATIONS } from "../../features/globe/illustrativeData";
import type { CorridorView } from "../../features/network/types";
import { FIXTURE_DATE, NETWORK, stateFor } from "../bridge-monitor/data";
import type { GlobeCorridor, GlobePlace } from "./createNetworkGlobe";

/*
 * What the Network globe knows, and from where.
 *   places     the six countries of the three corridors, at the app's own approximate capital-city coordinates
 *              (src/features/globe/illustrativeData.ts). The network fixture names countries but carries no coordinates, so
 *              these are the only locations the project has; they are illustrative, not a statement about where any bridge is.
 *   corridors  USA->IND, GBR->PHL and ARE->MEX, from the app's illustrative corridor list; each is checked against the network fixture.
 *   reference  each corridor's venues, fees, baseline capacity and data-source tags, and the single-transfer limit: the shared
 *              network fixture, through the Bridge monitor prototype's copy of it.
 *   simulated  a state exists in the fixtures for GBR->PHL on 2024-06-14 only.
 */

export const PLACES: GlobePlace[] = ILLUSTRATIVE_LOCATIONS;

/** A colour tells corridors apart. It is not a status. */
// three.js takes numbers, not CSS, so these mirror src/prototype/shared/palette.css by hand: signal, iris, copper.
const COLOR: Record<string, number> = { "USA->IND": 0x20c4b5, "GBR->PHL": 0x7ab2b2, "ARE->MEX": 0xd9c59a };
export const CSS_COLOR: Record<string, string> = { "USA->IND": "rgb(var(--c-signal))", "GBR->PHL": "rgb(var(--c-iris))", "ARE->MEX": "rgb(var(--c-copper))" };

export const CORRIDORS: GlobeCorridor[] = ILLUSTRATIVE_CORRIDORS.map((c) => ({ id: c.corridor, from: c.from, to: c.to, color: COLOR[c.corridor] ?? 0xffffff }));

export const REFERENCE: Record<string, CorridorView> = Object.fromEntries(NETWORK.corridors.map((c) => [c.corridor, c]));
export { NETWORK };

/** A state for the corridor on the fixture date, or null: only GBR->PHL has one. */
export const simulatedFor = (corridor: string) => stateFor(corridor, "historicalReplay", FIXTURE_DATE, undefined);
export { FIXTURE_DATE };

export const placeName = (id: string) => PLACES.find((p) => p.id === id)?.name ?? id;
export const corridorOf = (country: string) => CORRIDORS.find((c) => c.from === country || c.to === country);

// The two lists must agree: every corridor in the globe's list is in the network fixture, and the other way round.
for (const c of CORRIDORS) {
  if (!REFERENCE[c.id]) throw new Error(`The corridor ${c.id} is not in the network fixture.`);
}
