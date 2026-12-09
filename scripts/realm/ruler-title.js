import { MODULE_ID } from "../constants.js";

/*
 * The ruler's title. A kingdom run by a council, a high priestess or a guild can call its ruler something
 * else; the rules don't change (one character still holds the crown and can step down). When a title is set,
 * the word Ruler is swapped for it throughout the module's own interface text. The originals are kept so
 * clearing the title, or changing it, starts again from the real text.
 */
export const RULER_TITLE = "rulerTitle";
// Keys that talk about the title itself keep the word Ruler.
const KEEP = new Set(["RulerTitle", "RulerTitleHint"]);
let originals = null;

export function rulerTitle() {
  try {
    return String(game.settings.get(MODULE_ID, RULER_TITLE) ?? "").trim();
  } catch {
    return "";
  }
}

/** Swap Ruler/ruler for the title in one string (whole words only: "rulers" stays). */
export function withTitle(text, title) {
  if (!title || typeof text !== "string") return text;
  return text.replace(/\bRuler\b/g, title).replace(/\bruler\b/g, title);
}

/** Apply the current title to the module's translations. */
export function applyRulerTitle(title = rulerTitle()) {
  const root = game.i18n?.translations?.UKM;
  if (!root) return;
  originals ??= foundry.utils.deepClone(root);
  const walk = (src, dst) => {
    for (const [key, value] of Object.entries(src)) {
      if (typeof value === "string") dst[key] = KEEP.has(key) ? value : withTitle(value, title);
      else if (value && typeof value === "object") walk(value, (dst[key] ??= {}));
    }
  };
  walk(originals, root);
}
