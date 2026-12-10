/**
 * 2.0: copy the Kingmaker module's map into our own hex record (realm.map), once, so a running campaign
 * keeps its claimed hexes, settlements, farms, roads, camps, commodities and exploration. Hex keys stay the
 * same (Kingmaker numbers hexes by Foundry's grid offsets), so nothing else in the realm needs to move.
 * Copying doesn't switch maps: the GM does that separately (setMapSource), and can copy again before then.
 */
import { MODULE_ID } from "../constants.js";
import { exportMapData } from "../integrations/kingmaker.js";
import { MAP_CHANGED, offsetOf } from "../integrations/hexmap.js";
import { COUNT_FIELDS, mapCounts } from "../integrations/nomap.js";
import { getKingdom } from "../integrations/party.js";
import { hasLand, summarizeRealm } from "../integrations/map.js";
import { addLog, getRealm, updateRealm } from "./state.js";

const SOURCES = ["kingmaker", "ours", "none"];
const keyOf = (offsetKey) => {
  const [i, j] = String(offsetKey).split(".").map(Number);
  return Number.isInteger(i) && Number.isInteger(j) ? String(1000 * i + j) : null;
};
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false));

/**
 * Our hex record built from the Kingmaker module's data (the shape exportMapData gives), and what it holds.
 * Pure: reads the data it's given and changes nothing.
 */
export function buildCopy(data) {
  const zones = {};
  for (const [id, z] of Object.entries(data?.zones ?? {})) {
    if (id === "NA") continue;
    zones[id] = clean({
      label: z.label ? game.i18n.localize(z.label) : id,
      level: Number.isFinite(z.level) ? z.level : undefined,
      terrain: z.terrain,
      travel: z.travel,
      color: z.color,
      polygon: Array.isArray(z.polygon) ? [...z.polygon] : undefined
    });
  }

  const hexes = {};
  // What each hex is (the map's own data); hexes outside the region (zone "NA") are left out.
  for (const [offsetKey, def] of Object.entries(data?.hexes ?? {})) {
    const key = keyOf(offsetKey);
    if (!key || !def || def.zone === "NA") continue;
    hexes[key] = clean({
      zone: def.zone,
      terrain: def.terrain,
      travel: def.travel,
      discovery: def.discoveryTrait,
      resource: def.resourceTrait ? true : undefined,
      page: def.page
    });
  }
  // What's happened in each hex (the campaign's saved state), laid over it.
  for (const [key, state] of Object.entries(data?.state ?? {})) {
    if (!Number.isInteger(Number(key)) || !state) continue;
    const features = (state.features ?? []).filter((f) => f?.type).map((f) => clean({ type: f.type, name: f.name, discovered: f.discovered }));
    hexes[key] = {
      ...(hexes[key] ?? {}),
      ...clean({
        terrain: state.terrain,
        claimed: state.claimed,
        cleared: state.cleared,
        exploration: state.exploration || undefined,
        camp: state.camp,
        commodity: state.commodity
      }),
      ...(features.length ? { features } : {})
    };
  }

  return { zones, hexes, report: mapReport(zones, hexes) };
}

/** The counts the GM sees for a copied map: hexes, claimed, and what's on the claimed ones. */
export function mapReport(zones, hexes) {
  const all = Object.values(hexes ?? {}).filter(Boolean);
  const claimed = all.filter((h) => h.claimed);
  const withFeature = (type) => claimed.filter((h) => h.features?.some((f) => f.type === type)).length;
  const report = {
    zones: 0,
    hexes: all.length,
    claimed: claimed.length,
    settlements: claimed.filter((h) => h.features?.some((f) => ["village", "town", "city", "metropolis"].includes(f.type))).length,
    farmland: withFeature("farmland"),
    roads: withFeature("road"),
    camps: claimed.filter((h) => h.camp).length,
    explored: all.filter((h) => h.exploration).length
  };
  report.zones = Object.values(zones ?? {}).filter(Boolean).length;
  return report;
}

/** Copy the Kingmaker module's map into ours. GM op, on the leader. Doesn't switch maps. */
export async function copyFromKingmaker() {
  const data = exportMapData();
  if (!data) return { ok: false, reason: "NoKingmakerMap" };
  const { zones, hexes, report } = buildCopy(data);
  await updateRealm((realm) => {
    const old = realm.map ?? {};
    // A hex or zone the new copy doesn't have is cleared, not deleted: the realm is saved by merging.
    const gone = (before, now) => Object.fromEntries(Object.keys(before ?? {}).filter((k) => !(k in now)).map((k) => [k, null]));
    realm.map = {
      ...old,
      source: old.source ?? "kingmaker",
      sceneId: data.scene?.id ?? old.sceneId ?? null,
      importedAt: game.time.worldTime,
      zones: { ...gone(old.zones, zones), ...zones },
      hexes: { ...gone(old.hexes, hexes), ...hexes }
    };
    addLog(realm, { type: "map-copied", text: game.i18n.format("UKM.Map.CopiedLog", report) });
  });
  Hooks.callAll(MAP_CHANGED);
  return { ok: true, report, notice: game.i18n.format("UKM.Map.Copied", report) };
}

/** Whether a scene has a hex grid our map can use. */
export function isHexScene(scene) {
  const grid = scene?.grid;
  if (!grid) return false;
  if (typeof grid.isHexagonal === "boolean") return grid.isHexagonal;
  return [2, 3, 4, 5].includes(grid.type);
}

/** The kingdom's land as it reads now, as map-free counts: where map-free mode starts. */
function countsFromNow() {
  const counts = Object.fromEntries(COUNT_FIELDS.map((f) => [f, 0]));
  if (hasLand()) {
    const s = summarizeRealm();
    counts.size = s.size ?? 0;
    counts.farmland = s.farmlands ?? 0;
    counts.roads = s.roads ?? 0;
    for (const [type, site] of Object.entries(s.workSites ?? {})) {
      if (!(type in counts)) continue;
      counts[type] = site.total ?? 0;
      counts[`${type}On`] = site.onResource ?? 0;
    }
  } else {
    counts.size = Number(getKingdom()?.size) || 1;
  }
  return counts;
}

/**
 * Which map the kingdom uses: the Kingmaker module's; ours, on a scene with a hex grid; or none (map-free,
 * counts only). GM op. Ours needs a copy of the Kingmaker map or a hex scene to start on; map-free starts
 * its counts at what the kingdom reads now, the first time.
 */
export async function setMapSource({ source, sceneId }) {
  if (!SOURCES.includes(source)) return { ok: false, reason: "Unknown" };
  const realm = getRealm();
  const hasHexes = Object.values(realm.map?.hexes ?? {}).some(Boolean);
  let scene = null;
  if (source === "ours") {
    if (sceneId) {
      scene = game.scenes?.get(sceneId) ?? null;
      if (!isHexScene(scene)) return { ok: false, reason: "NotHexScene" };
      // The hexes already recorded only fit the scene they were made on.
      if (hasHexes && realm.map?.sceneId && realm.map.sceneId !== sceneId) {
        return { ok: false, reason: "MapOtherScene" };
      }
    } else if (!hasHexes) return { ok: false, reason: "NoOurMap" };
  }
  const counts = source === "none" && !realm.map?.counts ? countsFromNow() : null;
  await updateRealm((r) => {
    r.map = { ...(r.map ?? {}), source, ...(scene ? { sceneId: scene.id } : {}), ...(counts ? { counts } : {}) };
    addLog(r, { type: "map-source", text: game.i18n.localize(`UKM.Map.Source.${source}`) });
  });
  Hooks.callAll(MAP_CHANGED);
  Hooks.callAll(`${MODULE_ID}.refresh`);
  return { ok: true };
}

/** Throw away the kingdom's own map (its hexes and zones), to start again on another scene. GM op. */
export async function clearOurMap() {
  await updateRealm((r) => {
    const old = r.map ?? {};
    const nulls = (o) => Object.fromEntries(Object.keys(o ?? {}).map((k) => [k, null]));
    r.map = { ...old, source: old.source === "ours" ? "kingmaker" : old.source ?? "kingmaker", sceneId: null, importedAt: null, zones: nulls(old.zones), hexes: nulls(old.hexes) };
    addLog(r, { type: "map-cleared", text: game.i18n.localize("UKM.Map.ClearedLog") });
  });
  Hooks.callAll(MAP_CHANGED);
  return { ok: true };
}

/** The GM corrects map-free mode's counts. GM op. */
export async function setMapCounts(values) {
  const next = mapCounts({ map: { counts: { ...mapCounts(), ...values } } });
  await updateRealm((r) => {
    r.map = { ...(r.map ?? {}), counts: next };
    addLog(r, { type: "map-counts", text: game.i18n.format("UKM.Map.CountsLog", next) });
  });
  Hooks.callAll(MAP_CHANGED);
  return { ok: true };
}

/**
 * The GM claims or unclaims a hex on our map by clicking it. GM op. On a map copied from Kingmaker only its
 * hexes can be claimed; on any other hex scene, any hex inside the scene can.
 */
export async function setHexClaimed({ hexKey, claimed }) {
  const key = String(hexKey ?? "");
  if (!/^\d+$/.test(key)) return { ok: false, reason: "Unknown" };
  const realm = getRealm();
  const map = realm.map ?? {};
  const known = map.hexes?.[key];
  const zoned = Object.values(map.zones ?? {}).some(Boolean);
  if (!known && zoned) return { ok: false, reason: "OffMap" };
  if (!known) {
    const scene = map.sceneId ? game.scenes?.get(map.sceneId) : null;
    const grid = scene?.grid;
    const rect = scene?.dimensions?.sceneRect;
    const p = grid?.getCenterPoint?.(offsetOf(key));
    if (!p || (rect && !rect.contains(p.x, p.y))) return { ok: false, reason: "OffMap" };
  }
  await updateRealm((r) => {
    const hex = { ...(r.map?.hexes?.[key] ?? {}) };
    if (claimed) hex.claimed = true;
    else hex.claimed = null;
    r.map = { ...(r.map ?? {}), hexes: { ...(r.map?.hexes ?? {}), [key]: hex } };
  });
  Hooks.callAll(MAP_CHANGED);
  return { ok: true };
}
