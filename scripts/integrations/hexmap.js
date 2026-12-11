/**
 * Our own hex map (2.0): the kingdom's record of every hex, kept in the realm as realm.map, and drawn on a
 * scene with Foundry's own hex grid. Same functions as kingmaker.js, so map.js can put either behind the
 * bridge. Hexes are keyed "1000 * i + j" from Foundry's grid offsets, the same keys the Kingmaker module
 * uses, so settlements, fortified hexes, pins and cards keep their hexes.
 *
 * realm.map = {
 *   source: "kingmaker" | "ours" | "none", sceneId, importedAt,
 *   zones: { [id]: { label, level, terrain, travel, color, polygon } },
 *   hexes: { [key]: { zone, terrain, travel, discovery, resource, page,      // what the hex is
 *                     claimed, cleared, exploration, camp, commodity, features } } // what's happened there
 * }
 */
import { MODULE_ID } from "../constants.js";
import { getRealm } from "../realm/state.js";
import { CAMP_COMMODITY, hasFeature, landSummaryOf, summarizeOf } from "./hex-common.js";

export { CAMP_COMMODITY, hasFeature };

/** The hook fired whenever our map's hexes change (the realm was saved with a new realm.map). */
export const MAP_CHANGED = `${MODULE_ID}.mapChanged`;

const record = () => getRealm()?.map ?? null;
/** Our hexes, without entries a later copy cleared (written as null: the realm is saved by merging). */
const hexesOf = (m) => Object.fromEntries(Object.entries(m?.hexes ?? {}).filter(([, h]) => h));

export function keyOf(i, j) {
  return String(1000 * i + j);
}

export function offsetOf(key) {
  const n = Number(key);
  return { i: Math.floor(n / 1000), j: n % 1000 };
}

/** Whether our map is in use and has hexes. */
export function hasMap() {
  const m = record();
  return m?.source === "ours" && Object.keys(hexesOf(m)).length > 0;
}

/**
 * Whether our map is a copy of Kingmaker's: its hexes are the whole map. A map of the GM's own (zones painted
 * or not) runs to the edge of its scene.
 */
export function isCopy(m = record()) {
  return m?.importedAt != null;
}

export function getZones() {
  const zones = record()?.zones ?? {};
  return Object.entries(zones)
    .filter(([id]) => id !== "NA")
    .filter(([, z]) => z)
    .map(([id, z]) => ({ id, label: z.label ?? id, level: z.level ?? 0, terrain: z.terrain ?? null, travel: z.travel ?? null, color: z.color ?? null }))
    .sort((a, b) => a.level - b.level);
}

export function getZone(zoneId) {
  return getZones().find((z) => z.id === zoneId) ?? null;
}

/** What each hex is: zone, terrain and so on, like the Kingmaker module's hex definitions. */
export function getHexDefinitions() {
  return Object.entries(hexesOf(record())).map(([key, h]) => {
    const { i, j } = offsetOf(key);
    return {
      offsetKey: `${i}.${j}`,
      key,
      zone: h.zone ?? null,
      terrain: h.terrain ?? null,
      travel: h.travel ?? null,
      discovery: h.discovery ?? null,
      resource: !!h.resource,
      page: h.page ?? null,
      defaults: null
    };
  });
}

/** The terrain of one hex: its own, else its zone's. */
export function hexTerrain(stateKey) {
  if (stateKey === undefined || stateKey === null) return null;
  const m = record();
  const h = hexesOf(m)[String(stateKey)];
  if (!h) return null;
  return h.terrain ?? m?.zones?.[h.zone]?.terrain ?? null;
}

/** Every hex in the Kingmaker module's state shape, so the rest of the module reads both alike. */
export function getAllHexStates() {
  return Object.entries(hexesOf(record())).map(([key, h]) => ({
    key,
    claimed: !!h.claimed,
    cleared: !!h.cleared,
    exploration: h.exploration ?? 0,
    camp: h.camp ?? "",
    commodity: h.commodity ?? "",
    terrain: h.terrain ?? null,
    features: foundry.utils.deepClone(h.features ?? [])
  }));
}

export function getClaimedHexes() {
  return getAllHexStates().filter((h) => h.claimed);
}

export function landSummary() {
  return landSummaryOf(getClaimedHexes());
}

export function summarizeRealm() {
  return summarizeOf(getClaimedHexes());
}

export function getRegionScene() {
  const id = record()?.sceneId;
  return (id && game.scenes?.get(id)) || null;
}

/** The scene's grid: Foundry's own hex maths, usable without the scene being on screen. */
function sceneGrid() {
  const scene = getRegionScene();
  if (!scene) return null;
  const view = globalThis.canvas;
  if (view?.scene?.id === scene.id && view.grid) return view.grid;
  return scene.grid?.getCenterPoint ? scene.grid : null;
}

/** See map.js placedSettlementHex: placed by Inspect on our map, or (on a copy of Kingmaker's) its own hex. */
export function placedSettlementHex(id) {
  const m = record();
  const hexes = hexesOf(m);
  const key = Object.keys(hexes).find((k) => hexes[k]?.settlement === id);
  if (key) return key;
  // A copy of Kingmaker's map keeps each settlement's own hex; a map of the GM's own has only what was placed.
  return isCopy(m) ? undefined : null;
}

export function getHexCenter(stateKey) {
  const grid = sceneGrid();
  if (!grid || stateKey === undefined || stateKey === null) return null;
  // Only hexes on our map have a place: a settlement or pin from another map isn't drawn somewhere random.
  if (!hexesOf(record())[String(stateKey)]) return null;
  const p = grid.getCenterPoint(offsetOf(stateKey));
  return p ? { x: p.x, y: p.y } : null;
}

/**
 * The keys of a hex's neighbours that are on our map. A map copied from Kingmaker has its own edge (its
 * hexes); on a hex scene of the GM's own (no zones), every hex inside the scene counts.
 */
export function hexNeighbors(hexKey) {
  const grid = sceneGrid();
  if (!grid?.getAdjacentOffsets) return [];
  const m = record();
  const hexes = hexesOf(m);
  const zoned = isCopy(m);
  const rect = getRegionScene()?.dimensions?.sceneRect;
  const inside = (o) => {
    if (!rect) return true;
    const p = grid.getCenterPoint(o);
    return !!p && rect.contains(p.x, p.y);
  };
  return grid
    .getAdjacentOffsets(offsetOf(hexKey))
    .filter((o) => (zoned ? hexes[keyOf(o.i, o.j)] : inside(o)))
    .map((o) => keyOf(o.i, o.j));
}

/** The hex under the pointer on our map scene. */
export function hoveredHexKey() {
  const scene = getRegionScene();
  const view = globalThis.canvas;
  if (!scene || view?.scene?.id !== scene.id) return undefined;
  const pos = view.mousePosition;
  if (!pos) return undefined;
  const o = view.grid.getOffset(pos);
  return Number(keyOf(o.i, o.j));
}

/** Show the map scene and pan to a hex. */
export async function focusHex(stateKey) {
  const scene = getRegionScene();
  if (!scene) return;
  if (canvas.scene?.id !== scene.id) await scene.view();
  const center = getHexCenter(stateKey);
  if (center) await canvas.animatePan({ x: center.x, y: center.y, scale: Math.max(canvas.stage.scale.x, 0.6) });
}

/** Called whenever our map's hexes change. */
export function onRegionChange(callback) {
  Hooks.on(MAP_CHANGED, () => callback());
}
