/**
 * Settlement pictures on the Stolen Lands map: one top-down picture per Homes stage (huts, tenements,
 * neighbourhoods, boroughs) drawn on the settlement's hex, with its name underneath. Drawn on each
 * person's own screen only; nothing is written to the scene or to Kingmaker.
 */
import { MODULE_ID } from "../constants.js";
import { getRealm } from "../realm/state.js";
import { settlements, settlementHex } from "../realm/settlements.js";
import { sizeFor } from "../realm/tracks.js";
import { getHexCenter, getRegionScene } from "./kingmaker.js";
import { customArt } from "../apps/panorama-custom.js";

export const MAP_SETTINGS = { pictures: "mapPictures", names: "mapNames" };

/**
 * Picture width as a share of the hex width. Each picture sits in a hex "token": a ring just inside the map's
 * hex that crops it, so the huts sit small in the middle and the metropolis runs out under the ring.
 */
export const MAP_PICTURES = {
  village: { file: "map-village.webp", width: 0.5 },
  town: { file: "map-town.webp", width: 0.62 },
  city: { file: "map-city.webp", width: 0.8 },
  metropolis: { file: "map-metropolis.webp", width: 1 }
};

/** The token's ring: how far inside the map's hex it sits, and its colours. */
export const TOKEN = { inset: 0.86, ring: 0x2a1d10, trim: 0xc9a24a, fill: 0x1d140c, fillAlpha: 0.22 };

/**
 * The corners of a hex around (0, 0), scaled. Foundry's grid gives the real shape; otherwise a pointy-topped
 * hex of the grid's size (the Stolen Lands map's).
 */
export function hexPoints(scale = 1, { shape = null, width = 100, height = 100, pointy = true } = {}) {
  const pts = [];
  if (shape?.length) {
    for (const p of shape) pts.push(p.x * scale, p.y * scale);
    return pts;
  }
  // Corners at 30°, 90°, … (pointy) or 0°, 60°, … (flat), stretched so the flat sides touch the hex's width or height.
  const k = Math.cos(Math.PI / 6);
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + (pointy ? Math.PI / 6 : 0);
    const x = (Math.cos(a) * (width / 2)) / (pointy ? k : 1);
    const y = (Math.sin(a) * (height / 2)) / (pointy ? 1 : k);
    pts.push(x * scale, y * scale);
  }
  return pts;
}

const read = (key, fallback) => {
  try {
    return game.settings.get(MODULE_ID, key);
  } catch {
    return fallback;
  }
};

/** What to draw for each settlement that has a hex on the map: picture, size, place and name. */
export function mapPictureList(realm = getRealm(), hexWidth = 100) {
  const out = [];
  for (const settlement of settlements(realm)) {
    const key = settlementHex(settlement);
    if (key == null) continue;
    const center = getHexCenter(key);
    if (!center) continue;
    const size = sizeFor(settlement) ?? "village";
    const pic = MAP_PICTURES[size] ?? MAP_PICTURES.village;
    const custom = customArt(pic.file.replace(/\.\w+$/, ""));
    out.push({
      id: settlement.id,
      name: settlement.name,
      size,
      // The GM's own picture from the panorama art folder (map-village.png …), or ours.
      src: custom?.src ?? `modules/${MODULE_ID}/art/map/${pic.file}`,
      custom: !!custom,
      width: Math.round(hexWidth * pic.width),
      x: center.x,
      y: center.y
    });
  }
  return out;
}

let layer = null;
let drawing = 0;

function removeLayer() {
  if (layer && !layer.destroyed) {
    layer.parent?.removeChild(layer);
    layer.destroy({ children: true });
  }
  layer = null;
}

function hexWidth() {
  const grid = canvas?.grid;
  return grid?.sizeX || grid?.size || canvas?.dimensions?.size || 100;
}

function hexHeight() {
  const grid = canvas?.grid;
  return grid?.sizeY || grid?.size || canvas?.dimensions?.size || 100;
}

function gridShape() {
  try {
    const shape = canvas.grid?.getShape?.();
    if (!shape?.length) return null;
    // Centre it: some versions give the shape from the hex's top-left corner.
    const xs = shape.map((p) => p.x);
    const ys = shape.map((p) => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    return shape.map((p) => ({ x: p.x - cx, y: p.y - cy }));
  } catch {
    return null;
  }
}

/** One settlement's hex token: the picture cropped by a ring just inside the map's hex. */
function hexToken(texture, pic, hexW, hexH) {
  const token = new PIXI.Container();
  token.position.set(pic.x, pic.y);
  const pointy = !canvas.grid?.columns;
  const inner = hexPoints(TOKEN.inset, { shape: gridShape(), width: hexW, height: hexH, pointy });
  const line = Math.max(2, hexW * 0.03);

  const back = new PIXI.Graphics();
  back.beginFill(TOKEN.fill, TOKEN.fillAlpha).drawPolygon(inner).endFill();
  token.addChild(back);

  const sprite = new PIXI.Sprite(texture);
  sprite.anchor.set(0.5, 0.5);
  sprite.scale.set(pic.width / texture.width);
  const mask = new PIXI.Graphics();
  mask.beginFill(0xffffff).drawPolygon(inner).endFill();
  sprite.mask = mask;
  token.addChild(sprite, mask);

  const ring = new PIXI.Graphics();
  ring.lineStyle({ width: line * 1.6, color: TOKEN.ring, alpha: 0.95, join: "round" }).drawPolygon(inner);
  ring.lineStyle({ width: line * 0.55, color: TOKEN.trim, alpha: 1, join: "round" }).drawPolygon(inner);
  token.addChild(ring);
  return token;
}

function nameLabel(text, fontSize) {
  const PreciseText = foundry.canvas?.containers?.PreciseText ?? globalThis.PreciseText;
  const base = PreciseText?.getTextStyle?.({ fontSize }) ?? { fontFamily: "Signika", fontSize, fill: "#ffffff" };
  const style = base instanceof PIXI.TextStyle ? base : new PIXI.TextStyle(base);
  style.fontSize = fontSize;
  style.fill = "#f6ecd4";
  style.stroke = "#1d140c";
  style.strokeThickness = Math.max(2, Math.round(fontSize / 5));
  style.align = "center";
  const label = PreciseText ? new PreciseText(text, style) : new PIXI.Text(text, style);
  label.anchor.set(0.5, 0);
  return label;
}

/** Draw (or clear) the pictures on the Stolen Lands map for this person. */
export async function drawMapPictures() {
  const run = ++drawing;
  removeLayer();
  if (!canvas?.ready || !canvas.scene) return;
  const scene = getRegionScene();
  if (!scene || canvas.scene.id !== scene.id) return;
  if (!read(MAP_SETTINGS.pictures, true)) return;
  const parent = canvas.interface?.grid ?? canvas.interface;
  if (!parent) return;

  const showNames = read(MAP_SETTINGS.names, true);
  const hexW = hexWidth();
  const hexH = hexHeight();
  const list = mapPictureList(getRealm(), hexW);
  if (!list.length) return;

  const load = foundry.canvas?.loadTexture ?? globalThis.loadTexture;
  const textures = {};
  for (const src of new Set(list.map((p) => p.src))) {
    try {
      textures[src] = await load(src);
    } catch (err) {
      console.warn(`${MODULE_ID} | map picture ${src} didn't load`, err);
    }
  }
  if (run !== drawing) return; // A newer redraw started while the pictures loaded.

  const container = new PIXI.Container();
  container.name = `${MODULE_ID}-map-pictures`;
  container.eventMode = "none";
  const fontSize = Math.max(10, Math.round(hexW * 0.085));
  for (const pic of list) {
    const texture = textures[pic.src];
    if (!texture) continue;
    // Our pixel art stays crisp; a GM's own (maybe painted) picture is smoothed.
    if (texture.baseTexture && !pic.custom) texture.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
    container.addChild(hexToken(texture, pic, hexW, hexH));
    if (showNames && pic.name) {
      // A nameplate across the bottom of the ring, like a token's label.
      const label = nameLabel(pic.name, fontSize);
      label.anchor.set(0.5, 0.5);
      label.position.set(pic.x, pic.y + (hexH / 2) * TOKEN.inset * 0.78);
      container.addChild(label);
    }
  }
  layer = container;
  parent.addChild(container);
}

let timer = null;
/** Redraw shortly, so a burst of changes draws once. */
export function redrawMapPictures() {
  clearTimeout(timer);
  timer = setTimeout(() => drawMapPictures().catch((err) => console.error(`${MODULE_ID} |`, err)), 150);
}

export function registerMapPictures() {
  Hooks.on("canvasReady", () => redrawMapPictures());
  Hooks.on("canvasTearDown", () => removeLayer());
  Hooks.on(`${MODULE_ID}.refresh`, () => redrawMapPictures());
  Hooks.on("updateActor", (actor, changes) => {
    if (actor.type === "party" && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) redrawMapPictures();
  });
  Hooks.on("updateSetting", (setting) => {
    if (setting.key?.startsWith?.("pf2e-kingmaker.")) redrawMapPictures();
  });
  Hooks.on("closeKingmakerHexEdit", () => redrawMapPictures());
}
