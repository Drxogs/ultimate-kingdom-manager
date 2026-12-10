/**
 * 2.0: copy the Kingmaker module's map into our own hex record (realm.map), once, so a running campaign
 * keeps its claimed hexes, settlements, farms, roads, camps, commodities and exploration. Hex keys stay the
 * same (Kingmaker numbers hexes by Foundry's grid offsets), so nothing else in the realm needs to move.
 * Copying doesn't switch maps: the GM does that separately (setMapSource), and can copy again before then.
 */
import { MODULE_ID } from "../constants.js";
import { exportMapData } from "../integrations/kingmaker.js";
import { MAP_CHANGED } from "../integrations/hexmap.js";
import { addLog, getRealm, updateRealm } from "./state.js";

const SOURCES = ["kingmaker", "ours"];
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

/** Which map the kingdom uses: the Kingmaker module's, or ours (which needs a copy or hexes first). GM op. */
export async function setMapSource({ source, sceneId }) {
  if (!SOURCES.includes(source)) return { ok: false, reason: "Unknown" };
  if (source === "ours" && !Object.values(getRealm().map?.hexes ?? {}).some(Boolean)) return { ok: false, reason: "NoOurMap" };
  await updateRealm((realm) => {
    realm.map = { ...(realm.map ?? {}), source, ...(sceneId ? { sceneId } : {}) };
    addLog(realm, { type: "map-source", text: game.i18n.localize(`UKM.Map.Source.${source}`) });
  });
  Hooks.callAll(MAP_CHANGED);
  Hooks.callAll(`${MODULE_ID}.refresh`);
  return { ok: true };
}
