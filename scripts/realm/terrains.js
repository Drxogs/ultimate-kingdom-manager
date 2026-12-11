/**
 * 2.0 phase 2b: the kingdom map's terrains. A built-in list (Kingmaker's terrains and more) plus the GM's own,
 * kept in realm.map.terrains. Each terrain is a record: a name, a tint for the map, a travel rating, and which
 * town-view background it uses. The record is also where terrain rules go later (farmland only on some terrains,
 * commodities found on others and so on): `rules` is read by nothing yet, on purpose.
 */
import { getRealm, updateRealm, addLog } from "./state.js";
import { MODULE_ID } from "../constants.js";

/** Town-view backgrounds there are pictures for. Anything else uses the generic one (plains). */
export const LOOKS = ["plains", "forest", "hills", "mountains", "swamp"];
export const TRAVEL = ["open", "difficult", "greater"];

/** The built-in terrains. Kingmaker's seven come first. */
export const BUILTIN_TERRAINS = {
  plains: { color: "#c9c46b", travel: "open", look: "plains" },
  forest: { color: "#3f7a3a", travel: "difficult", look: "forest" },
  hills: { color: "#a68a55", travel: "difficult", look: "hills" },
  mountains: { color: "#8a8580", travel: "greater", look: "mountains" },
  swamp: { color: "#5f7a5a", travel: "greater", look: "swamp" },
  wetlands: { color: "#6f9a8a", travel: "difficult", look: "swamp" },
  lake: { color: "#4a7fb0", travel: "greater", look: "swamp" },
  desert: { color: "#e0c27a", travel: "difficult", look: "plains" },
  ocean: { color: "#2f5f8f", travel: "greater", look: "plains" },
  coast: { color: "#d8cfa0", travel: "open", look: "plains" },
  tundra: { color: "#c8d4d8", travel: "difficult", look: "plains" },
  badlands: { color: "#b07a52", travel: "difficult", look: "hills" },
  jungle: { color: "#2f6a2a", travel: "greater", look: "forest" },
  glacier: { color: "#e4eef2", travel: "greater", look: "mountains" },
  volcanic: { color: "#5a3a34", travel: "greater", look: "mountains" },
  urban: { color: "#9a8f86", travel: "open", look: "plains" }
};

const HEX = /^#[0-9a-f]{6}$/i;

/** A terrain id from a name the GM typed: lowercase letters, numbers and dashes. */
export function terrainId(name) {
  return String(name ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** A terrain record tidied: known travel and look, a real colour, a name. */
export function cleanTerrain(record, fallback = {}) {
  const r = { ...fallback, ...(record ?? {}) };
  return {
    label: String(r.label ?? "").trim().slice(0, 40) || null,
    color: HEX.test(r.color ?? "") ? r.color.toLowerCase() : fallback.color ?? "#999999",
    travel: TRAVEL.includes(r.travel) ? r.travel : "open",
    look: LOOKS.includes(r.look) ? r.look : "plains",
    rules: r.rules && typeof r.rules === "object" ? r.rules : {}
  };
}

function builtinLabel(id) {
  const key = `UKM.Map.Terrain.${id}`;
  return game.i18n?.has?.(key) ? game.i18n.localize(key) : id.charAt(0).toUpperCase() + id.slice(1);
}

/**
 * Every terrain the map knows, in order: built-in ones (with any changes the GM made to them), then the GM's
 * own. A GM's terrain set to null is removed. Returns [{ id, label, color, travel, look, rules, builtin, changed }].
 */
export function getTerrains(realm = getRealm()) {
  const own = realm?.map?.terrains ?? {};
  const out = [];
  for (const [id, base] of Object.entries(BUILTIN_TERRAINS)) {
    const mine = own[id];
    const t = cleanTerrain(mine ?? {}, base);
    out.push({ id, ...t, label: t.label ?? builtinLabel(id), builtin: true, changed: !!mine });
  }
  for (const [id, mine] of Object.entries(own)) {
    if (!mine || id in BUILTIN_TERRAINS) continue;
    const t = cleanTerrain(mine);
    out.push({ id, ...t, label: t.label ?? id, builtin: false, changed: true });
  }
  return out;
}

export const terrainIds = (realm) => getTerrains(realm).map((t) => t.id);

/** One terrain's record, if the map knows it. */
export function getTerrain(id, realm) {
  return getTerrains(realm).find((t) => t.id === id) ?? null;
}

/**
 * Add or change a terrain (GM op). A new terrain needs a name; its id comes from the name. Changing a built-in
 * one keeps its id. Returns { ok, id }.
 */
export async function saveTerrain({ id, label, color, travel, look }) {
  const key = id || terrainId(label);
  if (!key) return { ok: false, reason: "TerrainName" };
  const builtin = key in BUILTIN_TERRAINS;
  const record = cleanTerrain({ label, color, travel, look }, builtin ? BUILTIN_TERRAINS[key] : {});
  if (!builtin && !record.label) return { ok: false, reason: "TerrainName" };
  await updateRealm((r) => {
    r.map = { ...(r.map ?? {}), terrains: { ...(r.map?.terrains ?? {}), [key]: record } };
    addLog(r, { type: "map-terrain", text: game.i18n.format("UKM.Map.Terrains.SavedLog", { name: record.label ?? builtinLabel(key) }) });
  });
  Hooks.callAll(`${MODULE_ID}.mapChanged`);
  return { ok: true, id: key };
}

/**
 * Remove a GM's terrain, or put a built-in one back as it shipped (GM op). Hexes painted with a removed
 * terrain keep its id and read as no terrain until it's added again.
 */
export async function removeTerrain({ id }) {
  if (!id || !(getRealm()?.map?.terrains ?? {})[id]) return { ok: false, reason: "Unknown" };
  await updateRealm((r) => {
    r.map = { ...(r.map ?? {}), terrains: { ...(r.map?.terrains ?? {}), [id]: null } };
  });
  Hooks.callAll(`${MODULE_ID}.mapChanged`);
  return { ok: true };
}
