import { MODULE_ID } from "../constants.js";
import { ART_SIZES } from "./panorama-art.js";

/*
 * The GM's own panorama art. A world setting points at a folder; any image in it named like one of ours
 * (bg-forest.png, faith-2.webp, homes-1-c.png ...) replaces ours, and anything missing falls back to the
 * pixel art. The GM's client lists the folder and saves what it found (file and size) in a hidden world
 * setting, so players never need permission to browse files.
 */
export const ART_SETTINGS = { folder: "artFolder", scale: "artScale", found: "artFound" };
const IMAGE = /\.(png|webp|jpe?g|gif|avif|svg)$/i;

function read(key, fallback) {
  try {
    return game.settings.get(MODULE_ID, key) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * How many pixels of the GM's art make one pixel of the 576 x 120 panorama grid. Auto (0) works it out from
 * the GM's backgrounds, which cover the whole grid, and is 1 when there are none.
 */
export function artScale() {
  const scale = Number(read(ART_SETTINGS.scale, 0));
  if (scale > 0) return scale;
  const bg = Object.entries(read(ART_SETTINGS.found, {}) ?? {}).find(([name]) => name.startsWith("bg-"))?.[1];
  return bg?.w ? Math.max(1, bg.w / 576) : 1;
}

/** The GM's replacement for one sprite, if there is one: { src, w, h } in their image's own pixels. */
export function customArt(name) {
  return read(ART_SETTINGS.found, {})?.[name] ?? null;
}

/** A sprite's size on the panorama grid: the GM's image divided by the art scale, or ours. */
export function artSize(name) {
  const custom = customArt(name);
  if (custom) {
    const scale = artScale();
    return [Math.max(1, Math.round(custom.w / scale)), Math.max(1, Math.round(custom.h / scale))];
  }
  return ART_SIZES[name] ?? null;
}

/** Where a sprite's image lives. */
export function artSrc(name) {
  return customArt(name)?.src ?? `modules/${MODULE_ID}/art/panorama/${name}.png`;
}

/** The sprite name an image file stands for, if it's one of ours ("Faith-2.webp" is faith-2). */
export function spriteName(file) {
  const base = decodeURIComponent(String(file).split(/[\\/]/).pop() ?? "").replace(IMAGE, "").toLowerCase();
  return IMAGE.test(String(file)) && ART_SIZES[base] ? base : null;
}

function imageSize(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** List the GM's folder and save what replaces what. GM only; an empty folder clears the list. */
export async function scanCustomArt({ quiet = false } = {}) {
  if (!game.user?.isGM) return;
  const folder = String(read(ART_SETTINGS.folder, "") ?? "").trim();
  const found = {};
  if (folder) {
    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    const sources = folder.startsWith("http") ? ["forgevtt", "s3", "data"] : ["data", "forgevtt"];
    let files = null;
    for (const source of sources) {
      try {
        const result = await FP.browse(source, folder);
        if (result?.files) {
          files = result.files;
          break;
        }
      } catch {
        // Try the next file source.
      }
    }
    if (!files && !quiet) ui.notifications?.warn(game.i18n.localize("UKM.Settings.ArtFolder.NotFound"));
    for (const src of files ?? []) {
      const name = spriteName(src);
      if (!name) continue;
      const size = await imageSize(src);
      if (size) found[name] = { src, w: size[0], h: size[1] };
    }
    if (files && !quiet) ui.notifications?.info(game.i18n.format("UKM.Settings.ArtFolder.Found", { n: Object.keys(found).length }));
  }
  // Only save when something changed, so a login doesn't re-render every window for nothing.
  if (JSON.stringify(found) !== JSON.stringify(read(ART_SETTINGS.found, {}))) await game.settings.set(MODULE_ID, ART_SETTINGS.found, found);
}
