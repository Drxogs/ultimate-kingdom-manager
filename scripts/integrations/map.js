/**
 * The kingdom's map. Everything the module asks about hexes goes through here, so the source behind it can
 * change without the rest of the module noticing. Today the only source is the Kingmaker module
 * (kingmaker.js); 2.0 adds our own hex record and a map-free mode (see the design doc "Own Hex Map").
 */
import * as kingmaker from "./kingmaker.js";

/** The source answering map questions right now. */
function source() {
  return kingmaker;
}

/** Which commodity each kind of work site works. */
export const CAMP_COMMODITY = kingmaker.CAMP_COMMODITY;

/** Whether there's a map to read (claimed hexes, farms, roads, settlements on hexes). */
export const hasMap = () => source().isKingmakerActive();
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
export const onRegionChange = (callback) => source().onRegionChange(callback);

/** A copy of the current source's map data, for building and checking 2.0 (GM's "Save map data"). */
export const exportMapData = () => source().exportMapData?.() ?? null;
