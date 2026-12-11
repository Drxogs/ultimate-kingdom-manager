/**
 * 2.0 phase 2b: zones on the kingdom's own map. A zone is an area with a name, a level and a colour; its hexes
 * carry its id (hex.zone). The level is what the module reads: events land near the kingdom's level, work far
 * above the party's level costs more, and hex names show the zone. A copy of Kingmaker's map brings its 21
 * zones; on any map the GM adds, changes and paints their own.
 */
import { addLog, getRealm, updateRealm } from "./state.js";
import { MODULE_ID } from "../constants.js";

const HEX = /^#[0-9a-f]{6}$/i;
/** Colours handed to new zones in turn, so neighbouring zones tend to differ. */
export const ZONE_COLORS = ["#d9534f", "#5b9bd5", "#70ad47", "#ffc000", "#9e5ecf", "#ed7d31", "#26a69a", "#c2185b", "#8d6e63", "#7f8c8d"];

export function zoneId(label) {
  return String(label ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** The map's zones, lowest level first: [{ id, label, level, color, hexes }]. */
export function listZones(realm = getRealm()) {
  const zones = realm?.map?.zones ?? {};
  const counts = {};
  for (const h of Object.values(realm?.map?.hexes ?? {})) if (h?.zone) counts[h.zone] = (counts[h.zone] ?? 0) + 1;
  return Object.entries(zones)
    .filter(([id, z]) => z && id !== "NA")
    .map(([id, z], n) => ({
      id,
      label: z.label ?? id,
      level: Number(z.level) || 0,
      color: HEX.test(z.color ?? "") ? z.color.toLowerCase() : ZONE_COLORS[n % ZONE_COLORS.length],
      hexes: counts[id] ?? 0
    }))
    .sort((a, b) => a.level - b.level || a.label.localeCompare(b.label));
}

/**
 * Add a zone (no id: one is made from the name) or change one (GM op). Zones copied from Kingmaker keep the
 * rest of what Kingmaker gave them (terrain, travel, outline). Returns { ok, id }.
 */
export async function saveZone({ id, label, level, color }) {
  const name = String(label ?? "").trim().slice(0, 40);
  const existing = id ? getRealm()?.map?.zones?.[id] : null;
  if (id && !existing) return { ok: false, reason: "Unknown" };
  if (!name && !existing) return { ok: false, reason: "ZoneName" };
  let key = id;
  if (!key) {
    const base = zoneId(name) || "zone";
    const taken = getRealm()?.map?.zones ?? {};
    key = base;
    for (let n = 2; taken[key]; n++) key = `${base}-${n}`;
  }
  const lvl = Math.min(25, Math.max(0, Math.round(Number(level)) || 0));
  const count = Object.values(getRealm()?.map?.zones ?? {}).filter(Boolean).length;
  const record = {
    ...(existing ?? {}),
    label: name || existing.label,
    level: lvl,
    color: HEX.test(color ?? "") ? color.toLowerCase() : existing?.color ?? ZONE_COLORS[count % ZONE_COLORS.length]
  };
  await updateRealm((r) => {
    r.map = { ...(r.map ?? {}), zones: { ...(r.map?.zones ?? {}), [key]: record } };
    addLog(r, { type: "map-zone", text: game.i18n.format("UKM.Map.Zones.SavedLog", { name: record.label, level: record.level }) });
  });
  Hooks.callAll(`${MODULE_ID}.mapChanged`);
  return { ok: true, id: key };
}

/** Remove a zone (GM op). Its hexes are left with no zone. */
export async function removeZone({ id }) {
  if (!id || !getRealm()?.map?.zones?.[id]) return { ok: false, reason: "Unknown" };
  await updateRealm((r) => {
    const hexes = { ...(r.map?.hexes ?? {}) };
    for (const [k, h] of Object.entries(hexes)) if (h?.zone === id) hexes[k] = { ...h, zone: null };
    r.map = { ...(r.map ?? {}), zones: { ...(r.map?.zones ?? {}), [id]: null }, hexes };
  });
  Hooks.callAll(`${MODULE_ID}.mapChanged`);
  return { ok: true };
}
