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
/** The stock panorama art, 4x, named as the module expects, for GMs to change and load back in. */
export const ART_PACK_URL = MODULE_ID.endsWith("-next")
  ? "https://github.com/Drxogs/ultimate-kingdom-manager/releases/download/next-latest/panorama-art.zip"
  : "https://github.com/Drxogs/ultimate-kingdom-manager/releases/latest/download/panorama-art.zip";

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

/** Shrink [w, h] to fit inside [maxW, maxH], keeping its shape. */
function fitInside([w, h], maxW, maxH) {
  const k = Math.min(1, maxW / w, maxH / h);
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/**
 * A sprite's size on the panorama grid. A GM's background fills the frame. A GM's building, on Auto, takes
 * the size of the pixel art it replaces (keeping its own shape, up to half as wide again), so any picture
 * works whatever its size. With a scale set by hand it's the image divided by that scale, never taller
 * than the panorama.
 */
export function artSize(name) {
  const custom = customArt(name);
  const ours = ART_SIZES[name] ?? null;
  if (!custom) return ours;
  if (!custom.w || !custom.h) return ours;
  if (name.startsWith("bg-") || !ours) {
    const scale = artScale();
    return [Math.max(1, Math.round(custom.w / scale)), Math.max(1, Math.round(custom.h / scale))];
  }
  const set = Number(read(ART_SETTINGS.scale, 0));
  if (set > 0) return fitInside([custom.w / set, custom.h / set], ours[0] * 3, 110);
  const byHeight = [(custom.w * ours[1]) / custom.h, ours[1]];
  return fitInside(byHeight, ours[0] * 1.5, ours[1]);
}

/** Where a sprite's image lives. */
export function artSrc(name) {
  return customArt(name)?.src ?? `modules/${MODULE_ID}/art/panorama/${name}.png`;
}

/** The settlement tokens on the Stolen Lands map: replaceable too, any size (they're drawn to the hex). */
export const MAP_ART = ["map-village", "map-town", "map-city", "map-metropolis"];

/** The sprite name an image file stands for, if it's one of ours ("Faith-2.webp" is faith-2). */
export function spriteName(file) {
  // Windows hides extensions, so "bg-plains.png" typed there is saved as bg-plains.png.png: drop them all.
  let base = decodeURIComponent(String(file).split(/[\\/]/).pop() ?? "").toLowerCase();
  while (IMAGE.test(base)) base = base.replace(IMAGE, "");
  base = base.trim();
  return IMAGE.test(String(file)) && (ART_SIZES[base] || MAP_ART.includes(base)) ? base : null;
}

function imageSize(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Where to look for a folder setting: the file source and path within it. Foundry's own parser knows the
 * host's sources (on the Forge, a full Assets Library address becomes the forgevtt source and its path).
 */
export function folderTargets(folder, FP) {
  const targets = [];
  try {
    const parsed = FP?.parse?.(folder);
    if (parsed?.source && parsed.current !== undefined) targets.push({ source: parsed.source, path: parsed.current, options: parsed.bucket ? { bucket: parsed.bucket } : {} });
  } catch {
    // Fall through to the guesses below.
  }
  const forge = folder.match(/^https?:\/\/assets\.forge-vtt\.com\/[^/]+\/(.*)$/);
  if (forge) targets.push({ source: "forgevtt", path: forge[1], options: {} });
  for (const source of ["data", "forgevtt"]) targets.push({ source, path: folder, options: {} });
  return targets;
}

let lastScan = 0;

/** Look again if it's been a while: the GM may have added images since. Called when the manager opens. */
export function rescanSoon() {
  if (!game.user?.isGM || Date.now() - lastScan < 30000) return;
  scanCustomArt({ quiet: true }).catch(() => null);
}

/** List the GM's folder and save what replaces what. GM only; an empty folder clears the list. */
export async function scanCustomArt({ quiet = false } = {}) {
  if (!game.user?.isGM) return;
  lastScan = Date.now();
  const folder = String(read(ART_SETTINGS.folder, "") ?? "").trim();
  const found = {};
  if (folder) {
    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    let files = null;
    for (const { source, path, options } of folderTargets(folder, FP)) {
      try {
        const result = await FP.browse(source, path, options);
        if (result?.files) {
          files = result.files;
          break;
        }
      } catch {
        // Try the next way of reaching the folder.
      }
    }
    if (!files && !quiet) ui.notifications?.warn(game.i18n.localize("UKM.Settings.ArtFolder.NotFound"));
    for (const src of files ?? []) {
      const name = spriteName(src);
      if (!name) continue;
      const size = await imageSize(src);
      if (size) found[name] = { src, w: size[0], h: size[1] };
    }
    const changed = JSON.stringify(found) !== JSON.stringify(read(ART_SETTINGS.found, {}));
    if (files && (!quiet || changed)) ui.notifications?.info(game.i18n.format("UKM.Settings.ArtFolder.Found", { n: Object.keys(found).length, files: files.length }));
    console.log(`ultimate-kingdom-manager | panorama art: ${files ? files.length : "no"} files in "${folder}", ${Object.keys(found).length} used`, Object.keys(found));
  }
  // Only save when something changed, so a login doesn't re-render every window for nothing.
  if (JSON.stringify(found) !== JSON.stringify(read(ART_SETTINGS.found, {}))) await game.settings.set(MODULE_ID, ART_SETTINGS.found, found);
}
