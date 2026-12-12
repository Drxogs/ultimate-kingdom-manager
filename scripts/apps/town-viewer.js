import { MODULE_ID } from "../constants.js";
import { getHexDefinitions, hexTerrain } from "../integrations/map.js";
import { getRealm } from "../realm/state.js";
import { settlementHex, settlements } from "../realm/settlements.js";
import { SHEET_CLASSES } from "./dialog.js";
import { renderPanorama } from "./panorama.js";
import { artScale, customArt } from "./panorama-custom.js";

const { ApplicationV2 } = foundry.applications.api;

/** One settlement's town picture, as the sheet draws it. */
export function townPicture(s) {
  const hexKey = settlementHex(s);
  const terrain = hexTerrain(hexKey) ?? getHexDefinitions().find((h) => h.key === hexKey)?.terrain ?? null;
  return renderPanorama(s, { terrain });
}

/**
 * How far the viewer may zoom: until one pixel of the 576 x 120 grid covers this many screen pixels.
 * Past about 8 the pixel art turns into big blocks; the GM's own art, usually far more detailed, may go
 * to three times its own resolution (the buildings are drawn finer than the background).
 */
export function maxGridPixel({ custom = !!customArt("bg-plains"), scale = artScale() } = {}) {
  return custom ? Math.max(8, scale * 3) : 8;
}

/** Keep the picture covering the frame: zoom no less than 1 and no more than max, offsets inside the frame. */
export function clampView({ z, x, y }, w, h, max) {
  const zz = Math.min(Math.max(z, 1), Math.max(1, max));
  return { z: zz, x: Math.min(0, Math.max(w - w * zz, x)), y: Math.min(0, Math.max(h - h * zz, y)) };
}

/** Zoom by factor about the point (px, py) in the frame, keeping that point under the cursor. */
export function zoomAt(view, factor, px, py, w, h, max) {
  const next = clampView({ ...view, z: view.z * factor }, w, h, max);
  const k = next.z / view.z;
  return clampView({ z: next.z, x: px - (px - view.x) * k, y: py - (py - view.y) * k }, w, h, max);
}

/**
 * A larger look at one settlement's town picture: scroll to zoom toward the cursor, drag to look around,
 * double-click to see the whole town again. It only shows; anyone can open it, and it follows the realm
 * as the town grows.
 */
export class TownViewer extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: [...SHEET_CLASSES, "ukm-town-viewer"],
    window: { icon: "fa-solid fa-magnifying-glass-plus", resizable: true },
    position: { width: 1100, height: "auto" }
  };

  /** Open the viewer for a settlement, or bring an open one forward. */
  static show(settlementId) {
    const open = foundry.applications.instances.get(`ukm-town-${settlementId}`);
    if (open) return open.bringToFront();
    const width = Math.round(Math.min(1500, Math.max(600, window.innerWidth * 0.85)));
    return new TownViewer({ id: `ukm-town-${settlementId}`, settlementId, position: { width } }).render(true);
  }

  #view = { z: 1, x: 0, y: 0 };
  #drag = null;
  #hook = null;
  #resize = null;

  get settlement() {
    return settlements(getRealm()).find((s) => s.id === this.options.settlementId) ?? null;
  }

  get title() {
    return game.i18n.format("UKM.TownView.Title", { name: this.settlement?.name ?? "" });
  }

  async _renderHTML() {
    const s = this.settlement;
    if (!s) return `<p class="hint">${game.i18n.localize("UKM.TownView.Gone")}</p>`;
    return `<div class="ukm-tv-frame"><div class="ukm-tv-zoom">${townPicture(s)}</div></div>`
      + `<p class="ukm-tv-hint hint">${game.i18n.localize("UKM.TownView.Hint")}</p>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    this.#place();
  }

  #frame() {
    return this.element?.querySelector(".ukm-tv-frame");
  }

  #max(w) {
    return (576 * maxGridPixel()) / Math.max(1, w);
  }

  #place() {
    const frame = this.#frame();
    const zoom = frame?.querySelector(".ukm-tv-zoom");
    if (!zoom) return;
    const { width: w, height: h } = frame.getBoundingClientRect();
    this.#view = clampView(this.#view, w, h, this.#max(w));
    const { z, x, y } = this.#view;
    // Sized, not scaled, so the browser redraws the art at the new size and the pixel art stays crisp.
    zoom.style.width = `${w * z}px`;
    zoom.style.left = `${x}px`;
    zoom.style.top = `${y}px`;
    frame.classList.toggle("zoomed", z > 1.001);
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const frame = this.#frame();
    if (!frame) return;
    frame.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const r = frame.getBoundingClientRect();
      this.#view = zoomAt(this.#view, Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top, r.width, r.height, this.#max(r.width));
      this.#place();
    }, { passive: false });
    frame.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      this.#drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, x: this.#view.x, y: this.#view.y };
      frame.setPointerCapture(ev.pointerId);
      frame.classList.add("dragging");
    });
    frame.addEventListener("pointermove", (ev) => {
      if (this.#drag?.id !== ev.pointerId) return;
      this.#view = { ...this.#view, x: this.#drag.x + ev.clientX - this.#drag.sx, y: this.#drag.y + ev.clientY - this.#drag.sy };
      this.#place();
    });
    const stop = (ev) => {
      if (this.#drag?.id !== ev.pointerId) return;
      this.#drag = null;
      frame.classList.remove("dragging");
    };
    frame.addEventListener("pointerup", stop);
    frame.addEventListener("pointercancel", stop);
    frame.addEventListener("dblclick", () => {
      this.#view = { z: 1, x: 0, y: 0 };
      this.#place();
    });
    this.#resize?.disconnect();
    this.#resize = new ResizeObserver(() => this.#place());
    this.#resize.observe(frame);
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    // Follow the realm: the town redraws as it grows, and the window closes if the settlement goes.
    this.#hook = Hooks.on(`${MODULE_ID}.refresh`, () => (this.settlement ? this.render() : this.close()));
  }

  _onClose(options) {
    super._onClose?.(options);
    if (this.#hook !== null) Hooks.off(`${MODULE_ID}.refresh`, this.#hook);
    this.#hook = null;
    this.#resize?.disconnect();
    this.#resize = null;
  }
}
