/**
 * 2.0: what a hex on the kingdom's own map says about itself, for the hex card everyone can open (the
 * "Kingdom hexes" toggle in the token controls). Players see what the fog lets them see; the GM sees all,
 * with notes and an Edit button that opens Inspect.
 *
 * Also takes over the Kingmaker module's "Toggle Hex Controls" tool while the kingdom's own map is on screen:
 * that tool edits Kingmaker's records, which the kingdom's own map doesn't read.
 */
import { getRealm } from "../realm/state.js";
import { getTerrain } from "../realm/terrains.js";
import { fogSettings, fogState, HIDDEN, PARTIAL } from "./map-fog.js";
import { offsetOf } from "./hexmap.js";

const OWN_CONTROLS = ["road", "farmland", "village", "town", "city", "metropolis"];

/**
 * The card's lines for one hex: [{ label, value }] plus a title. `gm` shows everything; a player sees
 * nothing of a hidden hex and only terrain and zone of a partly revealed one (when the fog is on).
 * Pure apart from the realm and the terrain list, which it's given or reads.
 */
export function hexCardData(key, { gm = false, realm = getRealm(), settlements = realm?.settlements ?? [] } = {}) {
  const L = (k, d) => (d ? game.i18n.format(`UKM.Map.Card.${k}`, d) : game.i18n.localize(`UKM.Map.Card.${k}`));
  const map = realm?.map ?? {};
  const hex = map.hexes?.[key] ?? null;
  const zone = hex?.zone ? map.zones?.[hex.zone] : null;
  const { i, j } = offsetOf(key);
  const title = zone ? L("TitleZone", { zone: zone.label ?? hex.zone, i, j }) : L("Title", { i, j });
  const fog = fogSettings(realm);
  const seen = gm || !fog.on ? 2 : fogState(hex ?? {}, fog.start);
  if (seen === HIDDEN) return { title: L("Title", { i, j }), rows: [], note: L("Unexplored") };

  const rows = [];
  const add = (label, value) => {
    if (value !== null && value !== undefined && value !== "") rows.push({ label: L(label), value: String(value) });
  };
  // Terrain: the hex's own, else its zone's.
  const terrainId = hex?.terrain ?? zone?.terrain ?? null;
  const terrain = terrainId ? getTerrain(terrainId, realm) : null;
  add("Terrain", terrain?.label ?? terrainId);
  if (zone) add("Zone", L("ZoneLevel", { zone: zone.label ?? hex.zone, level: zone.level ?? 0 }));
  if (seen === PARTIAL) return { title, rows, note: L("PartlyKnown") };

  const travel = hex?.travel ?? terrain?.travel ?? null;
  if (travel) add("Travel", game.i18n.has(`UKM.Map.Terrains.Travel.${travel}`) ? game.i18n.localize(`UKM.Map.Terrains.Travel.${travel}`) : travel);
  add("Claimed", hex?.claimed ? L("Yes") : L("No"));
  const town = settlements.find((s) => s && (hex?.settlement === s.id || (!hex?.settlement && String(s.hexKey ?? "") === String(key))));
  const mapTown = (hex?.features ?? []).find((f) => ["village", "town", "city", "metropolis"].includes(f?.type));
  add("Settlement", town?.name ?? mapTown?.name ?? null);
  const has = (type) => (hex?.features ?? []).some((f) => f?.type === type);
  const land = [has("road") ? L("Road") : null, has("farmland") ? L("Farmland") : null, (realm?.fortified ?? []).includes(String(key)) ? L("Fortified") : null].filter(Boolean);
  if (land.length) add("Land", land.join(", "));
  if (hex?.camp) {
    const site = game.i18n.has(`UKM.Project.Camp.${hex.camp}`) ? game.i18n.localize(`UKM.Project.Camp.${hex.camp}`) : hex.camp;
    const what = hex.commodity ? (game.i18n.has(`UKM.Project.Commodity.${hex.commodity}`) ? game.i18n.localize(`UKM.Project.Commodity.${hex.commodity}`) : hex.commodity) : null;
    add("WorkSite", what ? L("SiteOn", { site, what }) : site);
  } else if (hex?.commodity) add("Commodity", game.i18n.has(`UKM.Project.Commodity.${hex.commodity}`) ? game.i18n.localize(`UKM.Project.Commodity.${hex.commodity}`) : hex.commodity);
  // Named features: players only see the ones found; the GM sees all, the hidden ones marked.
  const features = (hex?.features ?? []).filter((f) => f?.type && !OWN_CONTROLS.includes(f.type) && (gm || f.discovered !== false));
  if (features.length) {
    add(
      "Features",
      features
        .map((f) => {
          const kind = game.i18n.has(`UKM.Map.Card.Kind.${f.type}`) ? game.i18n.localize(`UKM.Map.Card.Kind.${f.type}`) : f.type;
          const text = f.name ? `${f.name} (${kind})` : kind;
          return gm && f.discovered === false ? `${text} ${L("NotFound")}` : text;
        })
        .join("; ")
    );
  }
  if (hex?.cleared) add("Cleared", L("Yes"));
  if (gm && hex?.notes) add("Notes", hex.notes);
  return { title, rows, note: null };
}

/**
 * The token controls' tools with the Kingmaker module's hex toggle hidden and ours in its place (or at the
 * end). Changes `tools` and returns the name of the tool it hid, or null.
 */
export function takeOverHexTool(tools, ours) {
  let hidden = null;
  let order = Object.keys(tools ?? {}).length;
  for (const [name, tool] of Object.entries(tools ?? {})) {
    const words = `${name} ${tool?.title ?? ""}`.toLowerCase();
    if (name === ours.name) continue;
    // Kingmaker's hex tool only ("hex", KINGMAKER.ToggleHexTool). Its other toggle, "zones" (zone boundaries),
    // stays: it's how the GM turns Kingmaker's zone outlines on and off.
    const title = String(tool?.title ?? "");
    const isHexTool = title === "KINGMAKER.ToggleHexTool" || (name === "hex" && /kingmaker/i.test(title)) || (/kingmaker/i.test(title) && /hex/i.test(title) && !/zone/i.test(words));
    // Its zone glow toggle too: on the kingdom's own map the glow is switched off (our map has its own zone outlines).
    const isZoneGlow = title === "KINGMAKER.ToggleZoneBoundaries" || (name === "zones" && /kingmaker/i.test(title));
    if (isZoneGlow && ours.hideZoneGlow) {
      tool.visible = false;
      continue;
    }
    if (isHexTool) {
      tool.visible = false;
      hidden = name;
      if (Number.isFinite(tool.order)) order = tool.order;
    }
  }
  tools[ours.name] = { ...ours, order };
  return hidden;
}
