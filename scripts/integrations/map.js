/**
 * The kingdom's map. Everything the module asks about hexes goes through here, so the source behind it can
 * change without the rest of the module noticing. Today the only source is the Kingmaker module
 * (kingmaker.js); 2.0 adds our own hex record and a map-free mode (see the design doc "Own Hex Map").
 */
import { getRealm } from "../realm/state.js";
import * as ours from "./hexmap.js";
import * as kingmaker from "./kingmaker.js";
import * as none from "./nomap.js";

/** The map sources, by the name realm.map.source uses. */
const SOURCES = { kingmaker, ours, none };

/** The source answering map questions right now: the realm's choice, else the Kingmaker module's map. */
function source() {
  return SOURCES[getRealm()?.map?.source] ?? kingmaker;
}

/** Hide or show the Kingmaker module's own hex layer (while our map draws the kingdom). Whether it was found. */
export const setKingmakerOverlayHidden = (hidden) => kingmaker.setOverlayHidden(hidden);

/** The Kingmaker module's map scene, if it's there (whichever map is in use). */
export const kingmakerScene = () => kingmaker.getRegionScene();

/** The scene our map draws on (whichever map is in use). */
export const ourMapScene = () => ours.getRegionScene();

/** Whether the Kingmaker module's map is there to copy from (whichever map is in use). */
export const kingmakerMapAvailable = () => kingmaker.hasMap();

/** Which map is in use: "kingmaker", "ours" or "none" (map-free). */
export function mapSource() {
  const s = source();
  return Object.keys(SOURCES).find((k) => SOURCES[k] === s) ?? "kingmaker";
}

/**
 * Whether the kingdom's land (size, farms, roads, work sites) comes from the map source: always for our map
 * and map-free mode, and for the Kingmaker module's map when it's there. Otherwise the size is the kingdom's
 * own number and there are no farms or sites, as before 2.0.
 */
export function hasLand() {
  const name = mapSource();
  return name === "none" || name === "ours" || kingmaker.hasMap();
}

/** Which commodity each kind of work site works. */
export const CAMP_COMMODITY = kingmaker.CAMP_COMMODITY;

/** Whether there's a map to read (claimed hexes, farms, roads, settlements on hexes). */
export const hasMap = () => source().hasMap();
export const getZones = () => source().getZones();
export const getZone = (zoneId) => source().getZone(zoneId);
export const getHexDefinitions = () => source().getHexDefinitions();
export const hexTerrain = (stateKey) => source().hexTerrain(stateKey);
export const getAllHexStates = () => source().getAllHexStates();
export const getClaimedHexes = () => source().getClaimedHexes();
export const hasFeature = (hexState, type) => source().hasFeature(hexState, type);
export const landSummary = () => source().landSummary();
export const summarizeRealm = () => source().summarizeRealm();
export const getRegionScene = () => source().getRegionScene();
export const focusHex = (stateKey) => source().focusHex(stateKey);
export const getHexCenter = (stateKey) => source().getHexCenter(stateKey);
export const hexNeighbors = (hexKey) => source().hexNeighbors(hexKey);
export const hoveredHexKey = () => source().hoveredHexKey();
/** Called whenever the map changes. Listens to every source: the GM may switch maps after this is set up. */
export const onRegionChange = (callback) => {
  for (const s of Object.values(SOURCES)) s.onRegionChange(callback);
};

/** A copy of the current source's map data, for building and checking 2.0 (GM's "Save map data"). */
export const exportMapData = () => source().exportMapData?.() ?? null;
