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

export const MAP_SETTINGS = { pictures: "mapPictures", names: "mapNames" };

/** Picture width as a share of the hex width. Kept under Oleg's trading post at the smallest size. */
export const MAP_PICTURES = {
  village: { file: "map-village.webp", width: 0.5 },
  town: { file: "map-town.webp", width: 0.58 },
  city: { file: "map-city.webp", width: 0.72 },
  metropolis: { file: "map-metropolis.webp", width: 0.86 }
};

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
    out.push({
      id: settlement.id,
      name: settlement.name,
      size,
      src: `modules/${MODULE_ID}/art/map/${pic.file}`,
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
  const fontSize = Math.max(10, Math.round(hexW * 0.1));
  for (const pic of list) {
    const texture = textures[pic.src];
    if (!texture) continue;
    if (texture.baseTexture) texture.baseTexture.scaleMode = PIXI.SCALE_MODES.NEAREST;
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5, 0.5);
    const scale = pic.width / texture.width;
    sprite.scale.set(scale);
    // Leave room under the picture for the name, and keep both inside the hex.
    const lift = showNames ? Math.min(fontSize * 0.7, hexH * 0.08) : 0;
    sprite.position.set(pic.x, pic.y - lift);
    container.addChild(sprite);
    if (showNames && pic.name) {
      const label = nameLabel(pic.name, fontSize);
      const below = pic.y - lift + (texture.height * scale) / 2 - fontSize * 0.25;
      label.position.set(pic.x, Math.min(below, pic.y + hexH * 0.42 - fontSize * 1.2));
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
