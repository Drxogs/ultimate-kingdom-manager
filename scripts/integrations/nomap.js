/**
 * Map-free mode (2.0): no map at all. The kingdom keeps its own counts (realm.map.counts): size, farmland,
 * roads and work sites. Claim a Hex and the other land projects add to them when they succeed, and the GM
 * can correct them on the GM tab. Same functions as kingmaker.js and hexmap.js; there are no hexes, so
 * anything that asks about a particular hex gets nothing back.
 *
 * realm.map.counts = { size, farmland, roads, lumber, quarry, mine, lumberOn, quarryOn, mineOn }
 *   (lumberOn etc.: how many of those work sites sit on their own commodity and pay in full)
 */
import { getRealm } from "../realm/state.js";
import { CAMP_COMMODITY, hasFeature } from "./hex-common.js";
import { MAP_CHANGED } from "./hexmap.js";

export { CAMP_COMMODITY, hasFeature };

export const CAMP_TYPES = ["lumber", "quarry", "mine"];
export const COUNT_FIELDS = ["size", "farmland", "roads", ...CAMP_TYPES, ...CAMP_TYPES.map((c) => `${c}On`)];

const num = (v) => Math.max(0, Math.floor(Number(v) || 0));

/** The counts, tidied: whole numbers, never negative, and never more sites on a commodity than sites. */
export function mapCounts(realm = getRealm()) {
  const raw = realm?.map?.counts ?? {};
  const out = Object.fromEntries(COUNT_FIELDS.map((f) => [f, num(raw[f])]));
  for (const c of CAMP_TYPES) out[`${c}On`] = Math.min(out[`${c}On`], out[c]);
  return out;
}

/** No hexes to read: hex projects go wherever the party says, like playing without the Kingmaker module. */
export const hasMap = () => false;
export const getZones = () => [];
export const getZone = () => null;
export const getHexDefinitions = () => [];
export const hexTerrain = () => null;
export const getAllHexStates = () => [];
export const getClaimedHexes = () => [];
export const getRegionScene = () => null;
export const getHexCenter = () => null;
export const hexNeighbors = () => [];
export const hoveredHexKey = () => undefined;
export async function focusHex() {}

function settlementCount(realm) {
  return (realm?.settlements ?? []).filter(Boolean).length;
}

/** The land in the same shape the map sources give, from the counts. */
export function landSummary() {
  const realm = getRealm();
  const c = mapCounts(realm);
  const camps = {};
  const commodities = {};
  for (const type of CAMP_TYPES) {
    if (c[type]) camps[type] = c[type];
    if (c[`${type}On`]) commodities[CAMP_COMMODITY[type]] = c[`${type}On`];
  }
  const features = {};
  if (c.farmland) features.farmland = c.farmland;
  if (c.roads) features.road = c.roads;
  // Settlements come from the realm's own list; counted under one type, since the Land section only adds them up.
  const towns = settlementCount(realm);
  if (towns) features.village = towns;
  return { hexes: c.size, camps, commodities, idle: {}, features };
}

export function summarizeRealm() {
  const realm = getRealm();
  const c = mapCounts(realm);
  return {
    size: c.size,
    farmlands: c.farmland,
    roads: c.roads,
    workSites: Object.fromEntries(CAMP_TYPES.map((t) => [t, { total: c[t], onResource: c[`${t}On`] }])),
    settlements: settlementCount(realm)
  };
}

/** What a land project adds to the counts when it succeeds. Changes the realm it's given. */
export function countProject(realm, project) {
  const c = mapCounts(realm);
  switch (project?.type) {
    case "claim-hex":
      c.size += 1;
      break;
    case "build-road":
      c.roads += 1;
      break;
    case "establish-farmland":
      c.farmland += 1;
      break;
    case "establish-work-site": {
      const camp = CAMP_TYPES.includes(project.camp) ? project.camp : "lumber";
      c[camp] += 1;
      // With no map to say otherwise, a new site is taken to be on its commodity; the GM can correct it.
      c[`${camp}On`] += 1;
      break;
    }
    default:
      return false;
  }
  realm.map = { ...(realm.map ?? {}), counts: c };
  return true;
}

export function onRegionChange(callback) {
  Hooks.on(MAP_CHANGED, () => callback());
}
