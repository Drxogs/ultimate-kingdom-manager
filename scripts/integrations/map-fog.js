/**
 * 2.0: fog of war on the kingdom's own map. Each hex is hidden, partly revealed (known about, not visited) or
 * revealed, from its explored state (hex.exploration 0, 1 or 2). Claimed hexes are always revealed. Hexes with
 * no explored state follow the map's starting fog: hidden, or revealed.
 *
 * Drawn as a canvas layer in the primary group, above the map picture and tiles but under drawings and tokens,
 * so tokens stay visible. The GM sees through it (their own opacity); players see it solid. Nothing here
 * depends on any other module.
 *
 * realm.map.fog = { on, start: "hidden"|"revealed", color, gm (0–1), partial (0–1, players) }
 */
import { MODULE_ID } from "../constants.js";
import { getRealm } from "../realm/state.js";
import { kingmakerScene, mapSource, ourMapScene } from "./map.js";
import { keyOf, MAP_CHANGED } from "./hexmap.js";

export const FOG_DEFAULTS = { on: false, start: "hidden", color: "#1d1a17", gm: 0.5, partial: 0.5 };
export const HIDDEN = 0;
export const PARTIAL = 1;
export const REVEALED = 2;

/** The map's fog settings, filled in with the defaults. */
export function fogSettings(realm = getRealm()) {
  const f = realm?.map?.fog ?? {};
  const num = (v, d) => (Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : d);
  return {
    on: f.on === true,
    start: f.start === "revealed" ? "revealed" : "hidden",
    color: /^#[0-9a-f]{6}$/i.test(f.color ?? "") ? f.color : FOG_DEFAULTS.color,
    gm: num(f.gm, FOG_DEFAULTS.gm),
    partial: num(f.partial, FOG_DEFAULTS.partial)
  };
}

/**
 * Who sees the fog. On Kingmaker's Stolen Lands scene the players already have Foundry's fog of war, which
 * Kingmaker shapes into hexes and covers with its faded map, clearing wherever their tokens go. There our fog is
 * the GM's record of what the party knows, drawn for the GM only. On any other scene it's the players' fog too.
 */
export function fogForPlayers(sceneId = ourMapScene()?.id, kmSceneId = kingmakerScene()?.id) {
  return !(sceneId && kmSceneId && sceneId === kmSceneId);
}

/** How much a hex is revealed: HIDDEN, PARTIAL or REVEALED. Claimed hexes and settlement hexes are always revealed. */
export function fogState(hex, start = "hidden") {
  if (hex?.claimed || hex?.settlement) return REVEALED;
  const e = hex?.exploration;
  if (e === 2 || e === 1 || e === 0) return e;
  return start === "revealed" ? REVEALED : HIDDEN;
}

/**
 * Every hex of a grid whose centre is inside a rectangle, as keys. Pure, for the harness.
 * grid: getOffset, getCenterPoint. rect: { x, y, width, height }.
 */
export function hexesInRect(grid, rect) {
  const a = grid.getOffset({ x: rect.x, y: rect.y });
  const b = grid.getOffset({ x: rect.x + rect.width, y: rect.y + rect.height });
  const keys = [];
  for (let i = Math.max(0, Math.min(a.i, b.i) - 1); i <= Math.max(a.i, b.i) + 1; i++) {
    for (let j = Math.max(0, Math.min(a.j, b.j) - 1); j <= Math.min(999, Math.max(a.j, b.j) + 1); j++) {
      const c = grid.getCenterPoint({ i, j });
      if (c.x >= rect.x && c.x <= rect.x + rect.width && c.y >= rect.y && c.y <= rect.y + rect.height) keys.push(keyOf(i, j));
    }
  }
  return keys;
}

/**
 * The fog to draw: { hidden: [cells], partial: [cells] }, each cell { i, j, key }. Every hex that reaches into
 * the scene counts, the part-hexes along the edges too. A part-hex with no key of its own (above the first row or
 * left of the first column) follows its neighbour one step in, so the edges fog and clear with the map.
 */
export function fogCells(grid, rect, realm = getRealm()) {
  const { start } = fogSettings(realm);
  const hexes = realm?.map?.hexes ?? {};
  const hidden = [];
  const partial = [];
  const a = grid.getOffset({ x: rect.x, y: rect.y });
  const b = grid.getOffset({ x: rect.x + rect.width, y: rect.y + rect.height });
  const inside = (p) => p.x > rect.x && p.x < rect.x + rect.width && p.y > rect.y && p.y < rect.y + rect.height;
  for (let i = Math.min(a.i, b.i) - 1; i <= Math.max(a.i, b.i) + 1; i++) {
    for (let j = Math.min(a.j, b.j) - 1; j <= Math.max(a.j, b.j) + 1; j++) {
      const corners = grid.getVertices?.({ i, j }) ?? [];
      if (!inside(grid.getCenterPoint({ i, j })) && !corners.some(inside)) continue;
      const key = keyOf(Math.max(0, i), Math.min(999, Math.max(0, j)));
      const s = fogState(hexes[key], start);
      if (s === HIDDEN) hidden.push({ i, j, key });
      else if (s === PARTIAL) partial.push({ i, j, key });
    }
  }
  return { hidden, partial };
}

/* ---------- The canvas layer ---------- */

let FogLayer = null;

function makeLayerClass() {
  const Base = foundry.canvas?.layers?.CanvasLayer ?? globalThis.CanvasLayer;
  if (!Base) return null;
  return class UkmFogLayer extends Base {
    static get layerOptions() {
      return foundry.utils.mergeObject(super.layerOptions, { name: "ukmFog" });
    }
    /** Above the map picture and tiles (500), under drawings (600) and tokens (700). */
    get sortLayer() {
      return 550;
    }
    get elevation() {
      return 0;
    }
    async _draw() {
      // Hidden and partly revealed hexes, each drawn solid and faded as a whole, so hexes don't darken where they meet.
      // No masks or picture fills: Foundry's primary group ignores masks and samples fills in screen space.
      // Hexes are plain colour, trimmed to the scene's edge before they're drawn.
      this.hiddenFog = this.addChild(new PIXI.Graphics());
      this.partialFog = this.addChild(new PIXI.Graphics());
      for (const g of [this.hiddenFog, this.partialFog]) {
        g.eventMode = "none";
        g.name = `${MODULE_ID}-fog`;
      }
      drawFog();
    }
    async _tearDown() {
      this.hiddenFog = null;
      this.partialFog = null;
      return super._tearDown?.();
    }
  };
}

/** Draw (or clear) the fog on the current scene. */
export function drawFog() {
  const layer = globalThis.canvas?.ukmFog;
  const hiddenG = layer?.hiddenFog;
  const partialG = layer?.partialFog;
  if (!hiddenG || hiddenG.destroyed || !partialG || partialG.destroyed) return;
  hiddenG.clear();
  partialG.clear();
  const realm = getRealm();
  const settings = fogSettings(realm);
  const scene = ourMapScene();
  if (!settings.on || mapSource() !== "ours" || !scene || canvas.scene?.id !== scene.id) return;
  if (!game.user.isGM && !fogForPlayers(scene.id)) return;
  const grid = canvas.grid;
  const rect = canvas.dimensions?.sceneRect;
  if (!grid?.getVertices || !rect) return;
  const { hidden, partial } = fogCells(grid, rect, realm);
  const color = Number.parseInt(settings.color.slice(1), 16);
  const gm = game.user.isGM;
  const full = gm ? settings.gm : 1;
  const part = gm ? settings.gm * settings.partial : settings.partial;
  const shape = (cell) => clipToRect(grid.getVertices({ i: cell.i, j: cell.j }) ?? [], rect).flatMap((p) => [p.x, p.y]);
  const Fade = PIXI.AlphaFilter ?? PIXI.filters?.AlphaFilter;
  for (const [g, keys, alpha] of [
    [hiddenG, hidden, full],
    [partialG, partial, part]
  ]) {
    // A thin edge in the same colour closes the hairline gaps between neighbouring hexes.
    g.lineStyle({ width: 2, color, alpha: 1 });
    for (const cell of keys) {
      const pts = shape(cell);
      if (pts.length >= 6) g.beginFill(color, 1).drawPolygon(pts).endFill();
    }
    // Drawn solid and faded as a whole, so overlapping edges don't darken.
    if (Fade) {
      g.alpha = 1;
      g.filters = alpha < 1 ? [new Fade(alpha)] : null;
    } else g.alpha = alpha;
  }
}

/** A polygon trimmed to a rectangle (Sutherland-Hodgman), so fog never reaches into the scene's padding. */
export function clipToRect(points, rect) {
  const edges = [
    [(p) => p.x >= rect.x, (a, b) => ({ x: rect.x, y: a.y + ((b.y - a.y) * (rect.x - a.x)) / (b.x - a.x) })],
    [(p) => p.x <= rect.x + rect.width, (a, b) => ({ x: rect.x + rect.width, y: a.y + ((b.y - a.y) * (rect.x + rect.width - a.x)) / (b.x - a.x) })],
    [(p) => p.y >= rect.y, (a, b) => ({ x: a.x + ((b.x - a.x) * (rect.y - a.y)) / (b.y - a.y), y: rect.y })],
    [(p) => p.y <= rect.y + rect.height, (a, b) => ({ x: a.x + ((b.x - a.x) * (rect.y + rect.height - a.y)) / (b.y - a.y), y: rect.y + rect.height })]
  ];
  let out = points.map((p) => ({ x: p.x, y: p.y }));
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k++) {
      const cur = input[k];
      const prev = input[(k + input.length - 1) % input.length];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cross(prev, cur));
    }
    if (!out.length) break;
  }
  return out;
}

let timer = null;
export function redrawFog() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      drawFog();
    } catch (err) {
      console.error(`${MODULE_ID} | fog`, err);
    }
  }, 150);
}

/** Register the layer (at init) and redraw it when the map changes. */
export function registerFog() {
  Hooks.once("init", () => {
    FogLayer = makeLayerClass();
    if (FogLayer) CONFIG.Canvas.layers.ukmFog = { layerClass: FogLayer, group: "primary" };
  });
  Hooks.on(MAP_CHANGED, () => redrawFog());
  Hooks.on(`${MODULE_ID}.refresh`, () => redrawFog());
  Hooks.on("updateActor", (actor, changes) => {
    if (actor.type === "party" && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) redrawFog();
  });
}
