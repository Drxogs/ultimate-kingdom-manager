/**
 * 2.0: the kingdom drawn on its own map. While the kingdom uses its own map, its claimed hexes get a light
 * tint and a border round the outside, on that map's scene, for everyone. The GM can hide the Kingmaker
 * module's own hex layer there, so the two don't draw over each other.
 *
 * Also the GM's "Mark claimed hexes" tool: while it's on, clicking a hex on the map claims or unclaims it.
 * Drawn on each person's own screen only; nothing is written to the scene.
 */
import { MODULE_ID } from "../constants.js";
import { getRealm } from "../realm/state.js";
import { sendRequest } from "../realm/requests.js";
import { getClaimedHexes, mapSource, ourMapScene, setKingmakerOverlayHidden } from "./map.js";
import { keyOf, MAP_CHANGED, offsetOf } from "./hexmap.js";

export const BORDER = { line: 0xc9a24a, shadow: 0x2a1d10, fill: 0xc9a24a, fillAlpha: 0.12 };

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
let hidKingmaker = false;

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

let warned = false;

function hideKingmaker(hide) {
  if (hide === hidKingmaker) return;
  const found = setKingmakerOverlayHidden(hide);
  if (found || !hide) hidKingmaker = hide;
  else if (!warned && game.user.isGM) {
    // Kingmaker's layer wasn't where we looked: say so once, rather than a button that silently does nothing.
    warned = true;
    ui.notifications.warn(game.i18n.localize("UKM.Map.KingmakerLayerMissing"));
  }
}

export function drawBorder() {
  removeLayer();
  const here = onOurMap();
  hideKingmaker(here && getRealm()?.map?.hideKingmaker === true);
  if (!here) return;
  const parent = canvas.interface?.grid ?? canvas.interface;
  const grid = canvas.grid;
  if (!parent || !grid?.getVertices) return;
  const keys = getClaimedHexes().map((h) => h.key);
  if (!keys.length) return;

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
  container.addChild(tint, line);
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

/* ---------- The GM's claim tool ---------- */

let claiming = false;

export const isClaiming = () => claiming;

function onClaimClick(event) {
  if (!claiming || !onOurMap() || event.button !== 0) return;
  const pos = event.getLocalPosition?.(canvas.stage) ?? canvas.mousePosition;
  if (!pos) return;
  const o = canvas.grid.getOffset(pos);
  const key = keyOf(o.i, o.j);
  const claimed = getClaimedHexes().some((h) => h.key === key);
  sendRequest("gm", { op: "mapClaim", hexKey: key, claimed: !claimed });
}

/** Turn the claim tool on or off (GM only). Shows the map's scene when turning it on. */
export async function toggleClaiming() {
  if (!game.user.isGM) return false;
  claiming = !claiming;
  if (claiming) {
    const scene = ourMapScene();
    if (scene && canvas.scene?.id !== scene.id) await scene.view();
    ui.notifications.info(game.i18n.localize("UKM.Map.ClaimOn"));
  } else ui.notifications.info(game.i18n.localize("UKM.Map.ClaimOff"));
  Hooks.callAll(`${MODULE_ID}.refresh`);
  return claiming;
}

export function registerBorder() {
  Hooks.on("canvasReady", () => {
    canvas.stage?.on?.("pointerdown", onClaimClick);
    redrawBorder();
  });
  Hooks.on("canvasTearDown", () => {
    canvas.stage?.off?.("pointerdown", onClaimClick);
    removeLayer();
  });
  Hooks.on(MAP_CHANGED, () => redrawBorder());
  Hooks.on(`${MODULE_ID}.refresh`, () => redrawBorder());
  Hooks.on("updateActor", (actor, changes) => {
    if (actor.type === "party" && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) redrawBorder();
  });
}
