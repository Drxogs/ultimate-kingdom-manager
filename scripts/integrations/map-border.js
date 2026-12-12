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
import { SHEET_CLASSES, UkmDialog } from "../apps/dialog.js";
import { settlementHex } from "../realm/settlements.js";
import { getTerrains } from "../realm/terrains.js";
import { listZones } from "../realm/zones.js";
import { keyOf, MAP_CHANGED, offsetOf } from "./hexmap.js";

export const BORDER = { line: 0xc9a24a, shadow: 0x2a1d10, fill: 0xc9a24a, fillAlpha: 0.12 };
/** Farmland and roads, drawn plainly until the pixel art for phase 3. */
export const LAND = { farm: 0xd9c25a, farmAlpha: 0.38, furrow: 0x5f6b22, furrowAlpha: 0.7, road: 0x4a2e14, roadEdge: 0xeadbb0, roadEdgeAlpha: 0.6 };

/**
 * Furrows for a farmland hex: horizontal lines across the hex, each cut to the hex's edges. corners is the
 * hex's outline; spacing is the gap between furrows. Pure, for the harness. Returns [{ a, b }].
 */
export function hexStripes(corners, spacing) {
  if (!corners?.length || !(spacing > 0)) return [];
  const ys = corners.map((p) => p.y);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const out = [];
  for (let y = top + spacing / 2; y < bottom; y += spacing) {
    const xs = [];
    for (let k = 0; k < corners.length; k++) {
      const p = corners[k];
      const q = corners[(k + 1) % corners.length];
      if (p.y === q.y || y < Math.min(p.y, q.y) || y > Math.max(p.y, q.y)) continue;
      xs.push(p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y));
    }
    if (xs.length < 2) continue;
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    // A little in from the edges, like a field inside its hedge.
    const inset = (right - left) * 0.08;
    if (right - left > inset * 2) out.push({ a: { x: left + inset, y }, b: { x: right - inset, y } });
  }
  return out;
}

/** A road between two hex centres as a gentle hand-drawn curve: the bend comes from the ends, so it's always the same. */
function roadCurve(a, b) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const seed = Math.sin(a.x * 12.9898 + a.y * 78.233 + b.x * 37.719 + b.y * 4.581) * 43758.5453;
  const bend = (seed - Math.floor(seed) - 0.5) * 0.25 * len;
  return { a, c: { x: mx - (dy / len) * bend, y: my + (dx / len) * bend }, b };
}

function curvePoints({ a, c, b }, steps = 24) {
  const pts = [];
  for (let n = 0; n <= steps; n++) {
    const t = n / steps;
    const u = 1 - t;
    pts.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return pts;
}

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
  ensurePad();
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
  const furrowW = Math.max(1.5, (grid.size ?? 100) * 0.012);
  for (const h of states.filter((x) => has(x, "farmland"))) {
    const corners = grid.getVertices(offsetOf(h.key)) ?? [];
    if (!corners.length) continue;
    farms.lineStyle(0).beginFill(LAND.farm, LAND.farmAlpha).drawPolygon(corners.flatMap((p) => [p.x, p.y])).endFill();
    farms.lineStyle({ width: furrowW, color: LAND.furrow, alpha: LAND.furrowAlpha, cap: "round" });
    for (const { a, b } of hexStripes(corners, (grid.size ?? 100) * 0.09)) farms.moveTo(a.x, a.y).lineTo(b.x, b.y);
  }
  const towns = ["village", "town", "city", "metropolis"];
  const { lines, dots } = roadLines(grid, states.map((h) => ({ key: h.key, road: has(h, "road"), town: towns.some((t) => has(h, t)) })));
  // Roads as on a drawn map: a pale verge with a dashed track along a gentle curve.
  const roads = new PIXI.Graphics();
  const roadW = Math.max(2, (grid.size ?? 100) * 0.022);
  const curves = lines.map(({ a, b }) => curvePoints(roadCurve(a, b)));
  roads.lineStyle({ width: roadW * 3, color: LAND.roadEdge, alpha: LAND.roadEdgeAlpha, cap: "round", join: "round" });
  for (const pts of curves) {
    roads.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) roads.lineTo(p.x, p.y);
  }
  roads.lineStyle({ width: roadW, color: LAND.road, alpha: 0.95, cap: "round" });
  for (const pts of curves) {
    // Dashes: every other pair of steps along the curve.
    for (let n = 0; n + 1 < pts.length; n += 2) roads.moveTo(pts[n].x, pts[n].y).lineTo(pts[n + 1].x, pts[n + 1].y);
  }
  for (const d of dots) roads.lineStyle({ width: roadW, color: LAND.road, alpha: 0.95 }).beginFill(LAND.roadEdge, LAND.roadEdgeAlpha).drawCircle(d.x, d.y, roadW * 2).endFill();
  // Terrain colours, when the GM has them on: under everything else.
  const ground = new PIXI.Graphics();
  if (getRealm()?.map?.showTerrain === true) {
    const colors = new Map(getTerrains().map((t) => [t.id, Number.parseInt(t.color.slice(1), 16)]));
    for (const h of states) {
      const color = colors.get(hexTerrain(h.key));
      const corners = color === undefined ? [] : grid.getVertices(offsetOf(h.key)) ?? [];
      if (corners.length) ground.beginFill(color, 0.3).drawPolygon(corners.flatMap((p) => [p.x, p.y])).endFill();
    }
  }
  // Zone outlines, when the GM has them on: each zone's edge in its colour.
  const zoneLines = new PIXI.Graphics();
  if (getRealm()?.map?.showZones === true) {
    const byZone = new Map();
    for (const h of getAllHexStates()) {
      const z = getRealm()?.map?.hexes?.[h.key]?.zone;
      if (z) byZone.set(z, [...(byZone.get(z) ?? []), h.key]);
    }
    const colors = new Map(listZones().map((z) => [z.id, Number.parseInt(z.color.slice(1), 16)]));
    const zw = Math.max(2, (grid.size ?? 100) * 0.02);
    for (const [z, zkeys] of byZone) {
      const color = colors.get(z);
      if (color === undefined) continue;
      zoneLines.lineStyle({ width: zw, color, alpha: 0.85, cap: "round" });
      for (const { a, b } of borderEdges(grid, zkeys)) zoneLines.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
  }
  container.addChild(ground, zoneLines, tint, farms, roads, line);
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
  zone: null,
  reveal: { exploration: 2 },
  partly: { exploration: 1 },
  hide: { exploration: 0 },
  inspect: null
};

let brush = null;
let terrain = "forest";
let zone = "";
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
  if (name === "zone") return { zone };
  return BRUSHES[name] ?? null;
}

/** Brush colours for the highlight under the pointer and the hexes in a stroke. */
const BRUSH_COLOR = { claim: 0xc9a24a, unclaim: 0xb33a3a, road: 0x8a5a2b, noroad: 0x777777, farm: 0x7fa83a, nofarm: 0x777777, terrain: 0x3a7fb3, zone: 0x9e5ecf, reveal: 0xeeeeee, partly: 0x999999, hide: 0x222222, inspect: 0xffffff };

/**
 * While a brush is in hand, a see-through pad over the map takes the GM's left clicks and drags, so Foundry
 * doesn't start a selection box, and shows the hex under the pointer and the hexes in the stroke. Right-drag
 * still pans the map.
 */
let pad = null;
let marks = null;

function removePad() {
  if (pad && !pad.destroyed) {
    pad.parent?.removeChild(pad);
    pad.destroy({ children: true });
  }
  pad = null;
  marks = null;
  stroke = null;
}

/** The "Kingdom hexes" toggle: clicking a hex opens its card (everyone). A GM's brush takes precedence. */
let viewing = false;
export const isViewing = () => viewing;

export function setViewing(on) {
  const was = viewing;
  viewing = !!on;
  if (viewing && !was) ui.notifications.info(game.i18n.localize("UKM.Map.Card.On"));
  removePad();
  ensurePad();
}

function ensurePad() {
  if ((!brush && !viewing) || !onOurMap()) return removePad();
  if (pad && !pad.destroyed) return;
  const d = canvas.dimensions;
  pad = new PIXI.Container();
  pad.name = `${MODULE_ID}-hex-tools`;
  pad.eventMode = "static";
  pad.cursor = "crosshair";
  pad.hitArea = new PIXI.Rectangle(0, 0, d.width, d.height);
  marks = new PIXI.Graphics();
  marks.eventMode = "none";
  pad.addChild(marks);
  pad.on("pointerdown", onDown);
  pad.on("pointermove", onMove);
  pad.on("pointerup", onUp);
  pad.on("pointerupoutside", onUp);
  canvas.stage.addChild(pad);
}

function hexShape(key) {
  const corners = canvas.grid.getVertices(offsetOf(key)) ?? [];
  return corners.flatMap((p) => [p.x, p.y]);
}

function drawMarks(hover) {
  if (!marks || marks.destroyed) return;
  const color = brush ? BRUSH_COLOR[brush] ?? 0xffffff : 0xffffff;
  const w = Math.max(2, (canvas.grid.size ?? 100) * 0.025);
  marks.clear();
  for (const key of stroke ?? []) marks.beginFill(color, 0.35).drawPolygon(hexShape(key)).endFill();
  if (hover) marks.lineStyle({ width: w, color, alpha: 0.95 }).drawPolygon(hexShape(hover)).lineStyle(0);
}

function onDown(event) {
  if (event.button !== 0) return; // right-drag pans as usual
  event.stopPropagation();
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
  if (!brush) {
    showHexCard(key);
    return;
  }
  stroke = new Set([key]);
  drawMarks(key);
}

function onMove(event) {
  const key = hexAt(event);
  if (stroke && key) stroke.add(key);
  drawMarks(key || null);
}

function onUp(event) {
  if (!stroke) return;
  event?.stopPropagation?.();
  const keys = [...stroke];
  stroke = null;
  drawMarks(null);
  const changes = changesFor(brush);
  if (changes) sendRequest("gm", { op: "mapEdit", keys, changes });
}

/** The hex card: what a hex says about itself, as the person looking may see it. The GM can open Inspect from it. */
let card = null;
async function showHexCard(key) {
  const gm = game.user.isGM;
  const { hexCardData } = await import("./hex-card.js");
  const data = hexCardData(key, { gm });
  const esc = Handlebars.escapeExpression;
  const content = `<div class="ukm-hex-card">
    ${data.rows.map((r) => `<div class="ukm-hex-card-row"><span>${esc(r.label)}</span><span>${esc(r.value)}</span></div>`).join("")}
    ${data.note ? `<p class="hint">${esc(data.note)}</p>` : ""}
  </div>`;
  card?.close?.();
  const buttons = [{ action: "close", label: game.i18n.localize("UKM.Map.Card.Close"), default: !gm }];
  if (gm) buttons.unshift({ action: "edit", label: game.i18n.localize("UKM.Map.Card.Edit"), icon: "fa-solid fa-pen", default: true, callback: () => "edit" });
  const DialogV2 = foundry.applications.api.DialogV2;
  card = new DialogV2({ window: { title: data.title }, content, buttons, classes: [...SHEET_CLASSES, "ukm-dialog"], position: { width: 340 }, submit: (result) => (result === "edit" ? inspectHex(key) : null) });
  card.render({ force: true });
}

/** The inspect form: everything about one hex, for the GM to change. */
async function inspectHex(key) {
  const { CAMPS, COMMODITIES, featuresText } = await import("../realm/hexmap-copy.js");
  const { TRAVEL } = await import("../realm/terrains.js");
  const terrains = getTerrains();
  const zones = listZones();
  const state = getAllHexStates().find((h) => h.key === key) ?? { key, features: [] };
  const realm = getRealm();
  const raw = realm?.map?.hexes?.[key] ?? {};
  const fortified = (realm?.fortified ?? []).includes(key);
  const towns = (realm?.settlements ?? []).filter(Boolean);
  const here = towns.find((s) => String(settlementHex(s) ?? "") === key)?.id ?? "";
  const t = (k) => game.i18n.localize(k);
  const esc = Handlebars.escapeExpression;
  const options = (list, current, prefix) =>
    [`<option value="">${t("UKM.Map.Inspect.None")}</option>`, ...list.map((v) => `<option value="${v}" ${v === current ? "selected" : ""}>${esc(game.i18n.has(`${prefix}.${v}`) ? t(`${prefix}.${v}`) : v)}</option>`)].join("");
  const box = (name, on) => `<label class="ukm-hex-box"><input type="checkbox" name="${name}" ${on ? "checked" : ""}> ${t(`UKM.Map.Inspect.${name}`)}</label>`;
  const has = (type) => (state.features ?? []).some((f) => f.type === type);
  const { i, j } = offsetOf(key);
  // A travel rating copied from Kingmaker that isn't one of ours is kept unless the GM picks another.
  const oddTravel = raw.travel && !TRAVEL.includes(raw.travel) ? raw.travel : null;
  const travelOptions = [`<option value="">${t("UKM.Map.Inspect.TravelTerrain")}</option>`, ...TRAVEL.map((v) => `<option value="${v}" ${v === raw.travel ? "selected" : ""}>${esc(t(`UKM.Map.Terrains.Travel.${v}`))}</option>`), ...(oddTravel ? [`<option value="__keep" selected>${esc(oddTravel)}</option>`] : [])].join("");
  const explored = Number(raw.exploration) || 0;
  const content = `<div class="ukm-hex-form">
    <p class="hint">${game.i18n.format("UKM.Map.Inspect.Where", { i, j })}</p>
    <div class="ukm-hex-boxes">${box("claimed", state.claimed)}${box("road", has("road"))}${box("farmland", has("farmland"))}${box("fortified", fortified)}${box("cleared", raw.cleared)}</div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.terrain")}</label><select name="terrain"><option value="">${t("UKM.Map.Inspect.None")}</option>${terrains.map((x) => `<option value="${esc(x.id)}" ${x.id === (state.terrain ?? hexTerrain(key)) ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.zone")}</label><select name="zone"><option value="">${t("UKM.Map.Inspect.None")}</option>${zones.map((z) => `<option value="${esc(z.id)}" ${z.id === raw.zone ? "selected" : ""}>${esc(z.label)} (${game.i18n.localize("UKM.Manager.Level").toLowerCase()} ${z.level})</option>`).join("")}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.camp")}</label><select name="camp">${options(CAMPS, state.camp, "UKM.Project.Camp")}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.settlement")}</label><select name="settlement"><option value="">${t("UKM.Map.Inspect.None")}</option>${towns.map((s) => `<option value="${esc(s.id)}" ${s.id === here ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.commodity")}</label><select name="commodity">${options(COMMODITIES, state.commodity, "UKM.Project.Commodity")}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.travel")}</label><select name="travel">${travelOptions}</select></div>
    <div class="form-group"><label>${t("UKM.Map.Inspect.exploration")}</label><select name="exploration">${[0, 1, 2].map((n) => `<option value="${n}" ${n === explored ? "selected" : ""}>${esc(t(`UKM.Map.Inspect.Explored.${n}`))}</option>`).join("")}</select></div>
    <div class="form-group stacked"><label>${t("UKM.Map.Inspect.features")}</label><textarea name="features" rows="3" placeholder="${esc(t("UKM.Map.Inspect.FeaturesPlaceholder"))}">${esc(featuresText(state.features))}</textarea><p class="hint">${t("UKM.Map.Inspect.FeaturesHint")}</p></div>
    <div class="form-group stacked"><label>${t("UKM.Map.Inspect.notes")}</label><textarea name="notes" rows="3">${esc(raw.notes ?? "")}</textarea><p class="hint">${t("UKM.Map.Inspect.NotesHint")}</p></div>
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
          zone: f.zone.value,
          camp: f.camp.value,
          commodity: f.commodity.value,
          settlement: f.settlement.value,
          cleared: f.cleared.checked,
          ...(f.travel.value === "__keep" ? {} : { travel: f.travel.value }),
          exploration: Number(f.exploration.value),
          features: f.features.value,
          notes: f.notes.value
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
  removePad();
  if (brush) {
    const scene = ourMapScene();
    if (scene && canvas.scene?.id !== scene.id) await scene.view();
    ensurePad();
    ui.notifications.info(game.i18n.localize(brush === "inspect" ? "UKM.Map.InspectOn" : "UKM.Map.PaintOn"));
  }
  Hooks.callAll(`${MODULE_ID}.refresh`);
  return brush;
}

/** The zone the zone brush paints ("" takes hexes out of their zone). */
export function pickZone(value) {
  zone = value ?? "";
}

export const currentZone = () => zone;

/** The terrain the terrain brush paints. */
export function pickTerrain(value) {
  terrain = value;
}


export function registerBorder() {
  Hooks.on("canvasReady", () => {
    pad = null;
    ensurePad();
    redrawBorder();
  });
  Hooks.on("canvasTearDown", () => {
    removePad();
    removeLayer();
  });
  Hooks.on(MAP_CHANGED, () => redrawBorder());
  Hooks.on(`${MODULE_ID}.refresh`, () => redrawBorder());
  Hooks.on("updateActor", (actor, changes) => {
    if (actor.type === "party" && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) redrawBorder();
  });
}
