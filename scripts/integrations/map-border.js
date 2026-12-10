/**
 * 2.0: the kingdom drawn on its own map. While the kingdom uses its own map, its claimed hexes get a light
 * tint and a border round the outside, on that map's scene, for everyone. The Kingmaker module's own
 * territory and zone outlines are its own to switch off, with its own map buttons.
 *
 * Also the GM's "Mark claimed hexes" tool: while it's on, clicking a hex on the map claims or unclaims it.
 * Drawn on each person's own screen only; nothing is written to the scene.
 */
import { MODULE_ID } from "../constants.js";
import { getRealm } from "../realm/state.js";
import { sendRequest } from "../realm/requests.js";
import { getAllHexStates, getClaimedHexes, hexTerrain, mapSource, ourMapScene } from "./map.js";
import { UkmDialog } from "../apps/dialog.js";
import { keyOf, MAP_CHANGED, offsetOf } from "./hexmap.js";

export const BORDER = { line: 0xc9a24a, shadow: 0x2a1d10, fill: 0xc9a24a, fillAlpha: 0.12 };
/** Farmland and roads, drawn plainly until the pixel art for phase 3. */
export const LAND = { farm: 0x7fa83a, farmAlpha: 0.22, road: 0x8a5a2b, roadEdge: 0x3b2613 };

/**
 * The road lines: a line between the centres of every two neighbouring hexes that both have a road (or a
 * settlement), each pair once, and a dot on a road hex with no road next to it. Pure, for the harness.
 * hexes: [{ key, road, town }]. Returns { lines: [{ a, b }], dots: [{ x, y }] }.
 */
export function roadLines(grid, hexes) {
  const byKey = new Map(hexes.filter((h) => h.road || h.town).map((h) => [String(h.key), h]));
  const lines = [];
  const dots = [];
  for (const [key, hex] of byKey) {
    if (!hex.road) continue;
    const o = offsetOf(key);
    const c = grid.getCenterPoint(o);
    let joined = false;
    for (const n of grid.getAdjacentOffsets(o)) {
      const nk = keyOf(n.i, n.j);
      const other = byKey.get(nk);
      if (!other) continue;
      joined = true;
      // Each road pair once; a road always joins a neighbouring settlement.
      if (other.road && Number(nk) < Number(key)) continue;
      lines.push({ a: { x: c.x, y: c.y }, b: grid.getCenterPoint(n) });
    }
    if (!joined) dots.push({ x: c.x, y: c.y });
  }
  return { lines, dots };
}

/**
 * The outside edges of a set of claimed hexes: for each hex, each side whose neighbour across it isn't
 * claimed. `grid` is Foundry's grid (getVertices, getCenterPoint, getOffset); keys are "1000 * i + j".
 * Pure, so the harness can check it. Returns [{ a: {x, y}, b: {x, y} }].
 */
export function borderEdges(grid, keys) {
  const claimed = new Set([...keys].map(String));
  const edges = [];
  for (const key of claimed) {
    const offset = offsetOf(key);
    const center = grid.getCenterPoint(offset);
    const corners = grid.getVertices(offset) ?? [];
    for (let k = 0; k < corners.length; k++) {
      const a = corners[k];
      const b = corners[(k + 1) % corners.length];
      // The neighbour across this side has its centre mirrored through the side's middle.
      const across = { x: a.x + b.x - center.x, y: a.y + b.y - center.y };
      const o = grid.getOffset(across);
      if (!claimed.has(keyOf(o.i, o.j))) edges.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } });
    }
  }
  return edges;
}

let layer = null;

function removeLayer() {
  if (layer && !layer.destroyed) {
    layer.parent?.removeChild(layer);
    layer.destroy({ children: true });
  }
  layer = null;
}

/** Whether the kingdom's own map is in use and on screen. */
function onOurMap() {
  const scene = ourMapScene();
  return mapSource() === "ours" && !!scene && globalThis.canvas?.ready && canvas.scene?.id === scene.id;
}

export function drawBorder() {
  removeLayer();
  const here = onOurMap();
  if (!here) return;
  const parent = canvas.interface?.grid ?? canvas.interface;
  const grid = canvas.grid;
  if (!parent || !grid?.getVertices) return;
  const keys = getClaimedHexes().map((h) => h.key);

  const container = new PIXI.Container();
  container.name = `${MODULE_ID}-kingdom-border`;
  container.eventMode = "none";
  const tint = new PIXI.Graphics();
  for (const key of keys) {
    const corners = grid.getVertices(offsetOf(key)) ?? [];
    if (corners.length) tint.beginFill(BORDER.fill, BORDER.fillAlpha).drawPolygon(corners.flatMap((p) => [p.x, p.y])).endFill();
  }
  const width = Math.max(3, (grid.size ?? 100) * 0.035);
  const line = new PIXI.Graphics();
  const edges = borderEdges(grid, keys);
  for (const [w, color, alpha] of [
    [width * 2, BORDER.shadow, 0.8],
    [width, BORDER.line, 1]
  ]) {
    line.lineStyle({ width: w, color, alpha, cap: "round", join: "round" });
    for (const { a, b } of edges) line.moveTo(a.x, a.y).lineTo(b.x, b.y);
  }
  // Farmland and roads, on every hex of the map that has them.
  const states = getAllHexStates();
  const has = (h, type) => (h.features ?? []).some((f) => f.type === type);
  const farms = new PIXI.Graphics();
  for (const h of states.filter((x) => has(x, "farmland"))) {
    const corners = grid.getVertices(offsetOf(h.key)) ?? [];
    if (corners.length) farms.beginFill(LAND.farm, LAND.farmAlpha).drawPolygon(corners.flatMap((p) => [p.x, p.y])).endFill();
  }
  const towns = ["village", "town", "city", "metropolis"];
  const { lines, dots } = roadLines(grid, states.map((h) => ({ key: h.key, road: has(h, "road"), town: towns.some((t) => has(h, t)) })));
  const roads = new PIXI.Graphics();
  const roadW = Math.max(2, (grid.size ?? 100) * 0.03);
  for (const [w, color] of [
    [roadW * 2, LAND.roadEdge],
    [roadW, LAND.road]
  ]) {
    roads.lineStyle({ width: w, color, alpha: 0.9, cap: "round", join: "round" });
    for (const { a, b } of lines) roads.moveTo(a.x, a.y).lineTo(b.x, b.y);
  }
  for (const d of dots) roads.lineStyle(0).beginFill(LAND.road, 0.9).drawCircle(d.x, d.y, roadW * 1.5).endFill();
  container.addChild(tint, farms, roads, line);
  layer = container;
  // Under the settlement pictures, which are drawn on the same layer.
  parent.addChildAt(container, 0);
}

let timer = null;
export function redrawBorder() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      drawBorder();
    } catch (err) {
      console.error(`${MODULE_ID} | kingdom border`, err);
    }
  }, 150);
}

/* ---------- The GM's hex tools: paint brushes and the inspect form ---------- */

/** What each brush does to the hexes it touches. "inspect" opens a form for one hex instead. */
export const BRUSHES = {
  claim: { claimed: true },
  unclaim: { claimed: false },
  road: { road: true },
  noroad: { road: false },
  farm: { farmland: true },
  nofarm: { farmland: false },
  terrain: null,
  inspect: null
};

let brush = null;
let terrain = "forest";
let stroke = null;

export const currentBrush = () => brush;
export const currentTerrain = () => terrain;

function hexAt(event) {
  const pos = event.getLocalPosition?.(canvas.stage) ?? canvas.mousePosition;
  if (!pos) return null;
  const o = canvas.grid.getOffset(pos);
  // Off the top or left of the grid, or past column 999, the key would name some other hex.
  if (o.i < 0 || o.j < 0 || o.j > 999) return "";
  return keyOf(o.i, o.j);
}

function changesFor(name) {
  if (name === "terrain") return { terrain };
  return BRUSHES[name] ?? null;
}

function onDown(event) {
  if (!brush || !onOurMap() || event.button !== 0) return;
  const key = hexAt(event);
  if (key === null) return;
  if (!key) {
    ui.notifications.warn(game.i18n.localize("UKM.Request.Reason.OffMap"));
    return;
  }
  if (brush === "inspect") {
    inspectHex(key);
    return;
  }
  stroke = new Set([key]);
}

function onMove(event) {
  if (!stroke) return;
  const key = hexAt(event);
  if (key) stroke.add(key);
}

function onUp() {
  if (!stroke) return;
  const keys = [...stroke];
  stroke = null;
  const changes = changesFor(brush);
  if (changes) sendRequest("gm", { op: "mapEdit", keys, changes });
}

/** The inspect form: everything about one hex, for the GM to change. */
async function inspectHex(key) {
  const { TERRAINS, CAMPS, COMMODITIES } = await import("../realm/hexmap-copy.js");
  const state = getAllHexStates().find((h) => h.key === key) ?? { key, features: [] };
  const realm = getRealm();
  const fortified = (realm?.fortified ?? []).includes(key);
  const towns = (realm?.settlements ?? []).filter(Boolean);
  const here = towns.find((s) => String(s.hexKey ?? "") === key)?.id ?? "";
  const t = (k) => game.i18n.localize(k);
  const esc = Handlebars.escapeExpression;
  const options = (list, current, prefix) =>
    [`<option value="">${t("UKM.Map.Inspect.None")}</option>`, ...list.map((v) => `<option value="${v}" ${v === current ? "selected" : ""}>${esc(game.i18n.has(`${prefix}.${v}`) ? t(`${prefix}.${v}`) : v)}</option>`)].join("");
  const box = (name, on) => `<label class="ukm-hex-box"><input type="checkbox" name="${name}" ${on ? "checked" : ""}> ${t(`UKM.Map.Inspect.${name}`)}</label>`;
  const has = (type) => (state.features ?? []).some((f) => f.type === type);
  const others = (state.features ?? []).filter((f) => !["road", "farmland"].includes(f.type)).map((f) => esc(f.name ? `${f.type}: ${f.name}` : f.type));
  const { i, j } = offsetOf(key);
  const content = `<div class="ukm-hex-form">
    <p class="hint">${game.i18n.format("UKM.Map.Inspect.Where", { i, j })}${others.length ? ` · ${others.join(", ")}` : ""}</p>
    <div class="ukm-hex-boxes">${box("claimed", state.claimed)}${box("road", has("road"))}${box("farmland", has("farmland"))}${box("fortified", fortified)}</div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.terrain")}</label><select name="terrain">${options(TERRAINS, state.terrain ?? hexTerrain(key), "UKM.Map.Terrain")}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.camp")}</label><select name="camp">${options(CAMPS, state.camp, "UKM.Project.Camp")}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.settlement")}</label><select name="settlement"><option value="">${t("UKM.Map.Inspect.None")}</option>${towns.map((s) => `<option value="${esc(s.id)}" ${s.id === here ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.commodity")}</label><select name="commodity">${options(COMMODITIES, state.commodity, "UKM.Project.Commodity")}</select></div>
  </div>`;
  const changes = await UkmDialog.prompt({
    window: { title: t("UKM.Map.Inspect.Title") },
    content,
    ok: {
      label: t("UKM.Map.Inspect.Save"),
      callback: (ev, button) => {
        const f = button.form.elements;
        return {
          claimed: f.claimed.checked,
          road: f.road.checked,
          farmland: f.farmland.checked,
          fortified: f.fortified.checked,
          terrain: f.terrain.value,
          camp: f.camp.value,
          commodity: f.commodity.value,
          settlement: f.settlement.value
        };
      }
    },
    rejectClose: false
  });
  if (changes) await sendRequest("gm", { op: "mapEdit", keys: [key], changes });
}

/** Pick a brush (GM only); picking the brush already in hand puts it down. Shows the map's scene. */
export async function pickBrush(name) {
  if (!game.user.isGM || !(name in BRUSHES)) return null;
  brush = brush === name ? null : name;
  stroke = null;
  if (brush) {
    const scene = ourMapScene();
    if (scene && canvas.scene?.id !== scene.id) await scene.view();
    ui.notifications.info(game.i18n.localize(brush === "inspect" ? "UKM.Map.InspectOn" : "UKM.Map.PaintOn"));
  }
  Hooks.callAll(`${MODULE_ID}.refresh`);
  return brush;
}

/** The terrain the terrain brush paints. */
export function pickTerrain(value) {
  terrain = value;
}


export function registerBorder() {
  Hooks.on("canvasReady", () => {
    canvas.stage?.on?.("pointerdown", onDown);
    canvas.stage?.on?.("pointermove", onMove);
    canvas.stage?.on?.("pointerup", onUp);
    canvas.stage?.on?.("pointerupoutside", onUp);
    redrawBorder();
  });
  Hooks.on("canvasTearDown", () => {
    canvas.stage?.off?.("pointerdown", onDown);
    canvas.stage?.off?.("pointermove", onMove);
    canvas.stage?.off?.("pointerup", onUp);
    canvas.stage?.off?.("pointerupoutside", onUp);
    removeLayer();
  });
  Hooks.on(MAP_CHANGED, () => redrawBorder());
  Hooks.on(`${MODULE_ID}.refresh`, () => redrawBorder());
  Hooks.on("updateActor", (actor, changes) => {
    if (actor.type === "party" && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) redrawBorder();
  });
}
