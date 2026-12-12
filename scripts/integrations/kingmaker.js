/**
 * Read-only access to the official Kingmaker module (pf2e-kingmaker).
 * Everything that touches its runtime lives here, so an update to that
 * module only ever needs changes in this file.
 */

import { CAMP_COMMODITY, hasFeature, landSummaryOf, summarizeOf } from "./hex-common.js";

const KINGMAKER_ID = "pf2e-kingmaker";

/** Whether this source has a map: the Kingmaker module is installed and running. */
export function hasMap() {
  return isKingmakerActive();
}

export function isKingmakerActive() {
  return !!game.modules.get(KINGMAKER_ID)?.active && !!globalThis.kingmaker?.CONST;
}

function km() {
  return isKingmakerActive() ? globalThis.kingmaker : null;
}

/** Static hex definitions are keyed "i.j"; saved hex state is keyed 1000 * i + j. */
export function offsetToStateKey(offsetKey) {
  const [i, j] = String(offsetKey).split(".").map(Number);
  if (!Number.isInteger(i) || !Number.isInteger(j)) return null;
  return String(1000 * i + j);
}

export function getZones() {
  const zones = km()?.CONST.ZONES ?? {};
  return Object.values(zones)
    .filter((z) => z.id !== "NA")
    .map((z) => ({
      id: z.id,
      label: game.i18n.localize(z.label),
      level: z.level,
      terrain: z.terrain,
      travel: z.travel
    }))
    .sort((a, b) => a.level - b.level);
}

export function getZone(zoneId) {
  return getZones().find((z) => z.id === zoneId) ?? null;
}

/** Static data for every hex on the region map. */
export function getHexDefinitions() {
  const hexes = km()?.CONST.HEXES ?? {};
  return Object.entries(hexes).map(([offsetKey, data]) => ({
    offsetKey,
    key: offsetToStateKey(offsetKey),
    zone: data.zone,
    terrain: data.terrain ?? null,
    travel: data.travel ?? null,
    discovery: data.discoveryTrait ?? null,
    resource: !!data.resourceTrait,
    page: data.page ?? null,
    defaults: data.state ?? null
  }));
}

/**
 * The terrain of one hex (state key "1000 * i + j"): what the GM set in the hex editor if anything,
 * else the map's own data for the hex, else its zone's terrain.
 */
export function hexTerrain(stateKey) {
  const k = km();
  if (!k || stateKey === undefined || stateKey === null) return null;
  const saved = k.state?.hexes?.[stateKey]?.terrain;
  if (saved) return saved;
  const i = Math.floor(Number(stateKey) / 1000);
  const j = Number(stateKey) % 1000;
  const def = k.CONST?.HEXES?.[`${i}.${j}`];
  return def?.terrain ?? k.CONST?.ZONES?.[def?.zone]?.terrain ?? null;
}

/** All hex state entries with valid keys. Stray entries (e.g. "NaN") are skipped. */
export function getAllHexStates() {
  const hexes = km()?.state?.hexes ?? {};
  return Object.entries(hexes)
    .filter(([key]) => Number.isInteger(Number(key)))
    .map(([key, state]) => ({ key, ...foundry.utils.deepClone(state) }));
}

export function getClaimedHexes() {
  return getAllHexStates().filter((h) => h.claimed);
}

export { CAMP_COMMODITY, hasFeature };

/** Everything the map holds in the realm's claimed hexes, for the Realm tab. */
export function landSummary() {
  return landSummaryOf(getClaimedHexes());
}

export function summarizeRealm() {
  return summarizeOf(getClaimedHexes());
}

export function getRegionScene() {
  return km()?.region?.scene ?? null;
}

/** Pan the region map to a hex and open the module's hex HUD for it. */
export async function focusHex(stateKey) {
  const region = km()?.region;
  const scene = region?.scene;
  if (!scene) return;
  if (canvas.scene?.id !== scene.id) await scene.view();
  const hex = region.hexes?.get?.(Number(stateKey));
  const center = hex?.center;
  if (center) await canvas.animatePan({ x: center.x, y: center.y, scale: Math.max(canvas.stage.scale.x, 0.6) });
  if (hex && region.hud?.activate) await region.hud.activate(hex);
}

/** The keys of a hex's neighbours on the region map. */
export function hexNeighbors(hexKey) {
  const hex = km()?.region?.hexes?.get?.(Number(hexKey));
  const list = hex?.getNeighbors?.() ?? [];
  return list.map((n) => String(n.key ?? 1000 * n.offset.i + n.offset.j));
}

/** The hex the pointer is over on the region map (for the GM's hex editor). */
export function hoveredHexKey() {
  return km()?.region?.hoveredHex?.key;
}

export function getHexCenter(stateKey) {
  const hex = km()?.region?.hexes?.get?.(Number(stateKey));
  return hex?.center ? { x: hex.center.x, y: hex.center.y } : null;
}

/**
 * Everything the Kingmaker module knows about the map, for the 2.0 copy to be built and checked against.
 * Read-only. Includes each region hex's centre next to Foundry's own grid centre for the same offset, to
 * check the two number hexes the same way.
 */
export function exportMapData() {
  const k = km();
  if (!k) return null;
  const scene = k.region?.scene ?? null;
  const grid = scene?.grid ?? null;
  const centers = [];
  const view = globalThis.canvas;
  const onScene = !!(view?.scene && scene && view.scene.id === scene.id);
  // The region's hexes are a Foundry Collection: iterating it gives hexes, not [key, hex] pairs.
  const regionHexes = typeof k.region?.hexes?.values === "function" ? [...k.region.hexes.values()] : [];
  for (const hex of regionHexes) {
    if (centers.length >= 40) break;
    const key = hex.key;
    const i = hex.offset?.i ?? Math.floor(Number(key) / 1000);
    const j = hex.offset?.j ?? Number(key) % 1000;
    const gridCenter = onScene ? view.grid?.getCenterPoint?.({ i, j }) ?? null : null;
    centers.push({ key, offset: hex.offset ?? { i, j }, center: hex.center ? { x: hex.center.x, y: hex.center.y } : null, foundry: gridCenter });
  }
  return {
    exported: new Date().toISOString(),
    kingmaker: game.modules.get(KINGMAKER_ID)?.version ?? null,
    foundry: game.version,
    scene: scene ? { id: scene.id, name: scene.name, width: scene.width, height: scene.height, background: scene.background?.src ?? null } : null,
    grid: grid ? { type: grid.type, size: grid.size, distance: grid.distance, units: grid.units, sizeX: view?.grid?.sizeX ?? null, sizeY: view?.grid?.sizeY ?? null } : null,
    viewedOnMapScene: !!onScene,
    zones: foundry.utils.deepClone(k.CONST?.ZONES ?? {}),
    hexes: foundry.utils.deepClone(k.CONST?.HEXES ?? {}),
    state: foundry.utils.deepClone(k.state?.hexes ?? {}),
    centers,
    region: describeRegion(k.region)
  };
}

/** What the Kingmaker region object is made of (names and types only), to find the layer it draws on. */
function describeRegion(region) {
  if (!region) return null;
  const DisplayObject = globalThis.PIXI?.DisplayObject;
  const type = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : DisplayObject && v instanceof DisplayObject ? `pixi:${v.constructor?.name}` : typeof v === "object" ? v.constructor?.name ?? "object" : typeof v);
  const keys = {};
  for (const key of new Set([...Object.keys(region), ...Object.getOwnPropertyNames(Object.getPrototypeOf(region) ?? {})])) {
    try {
      keys[key] = type(region[key]);
    } catch {
      keys[key] = "unreadable";
    }
  }
  const children = (region.children ?? []).map((c) => ({ name: c.name ?? null, type: c.constructor?.name ?? null, visible: c.visible }));
  return { type: type(region), keys, children };
}

/** Called whenever the GM edits the region map. */
export function onRegionChange(callback) {
  Hooks.on("updateSetting", (setting) => {
    if (setting.key === `${KINGMAKER_ID}.state`) callback();
  });
  Hooks.on("closeKingmakerHexEdit", () => callback());
}

/**
 * While the kingdom's own map is on screen, quiet the Kingmaker module's own drawing on it: its zone glow
 * under the mouse (region.zoneGraphics, which its "Toggle Zone Boundaries" tool shows and hides) and its
 * kingdom territory overlay (region.kingdomLayer). Off saves how they were; on puts them back.
 * Read from Kingmaker 2.3.3. Returns whether its map was there to quiet.
 */
let quieted = null;
/**
 * Kingmaker's own tan "unexplored" overlay: whatever on the canvas draws its fog picture (maps-regions/.../fog.*).
 * Found by the picture rather than by name, so it survives Kingmaker renaming its layers.
 */
function kingmakerFogObjects(root = globalThis.canvas?.stage, out = [], depth = 0) {
  if (!root || depth > 8) return out;
  for (const child of root.children ?? []) {
    // Our own fog draws the same picture: skip it.
    if (child === globalThis.canvas?.ukmFog || child?.name?.startsWith?.("ultimate-kingdom-manager")) continue;
    // A Graphics filled with the picture carries it in its fill, not a texture of its own.
    const base = child?.texture?.baseTexture;
    const src = `${base?.resource?.src ?? base?.resource?.url ?? base?.cacheId ?? ""}`;
    if (src.includes("pf2e-kingmaker") && /maps-regions\/.*fog\./.test(src)) out.push(child);
    kingmakerFogObjects(child, out, depth + 1);
  }
  return out;
}

export function quietMap(quiet) {
  const region = km()?.region;
  const glow = region?.zoneGraphics;
  const layer = region?.kingdomLayer;
  if (!glow && !layer) return false;
  if (quiet) {
    if (!quieted) quieted = { glow: glow?.visible ?? null, layer: layer?.visible ?? null, fog: new Map() };
    if (glow) glow.visible = false;
    if (layer) layer.visible = false;
    // Kingmaker may rebuild its fog sprite, so look again each time.
    for (const obj of kingmakerFogObjects()) {
      if (obj === undefined || obj.destroyed) continue;
      if (!quieted.fog.has(obj)) quieted.fog.set(obj, obj.visible);
      obj.visible = false;
    }
    try {
      region.hud?.close?.();
    } catch {
      /* its card may not be open */
    }
  } else if (quieted) {
    if (glow && quieted.glow !== null) glow.visible = quieted.glow;
    if (layer && quieted.layer !== null) layer.visible = quieted.layer;
    for (const [obj, was] of quieted.fog ?? []) if (!obj.destroyed) obj.visible = was;
    quieted = null;
  }
  return true;
}

