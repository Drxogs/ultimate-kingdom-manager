import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
void env;
const { clampView, zoomAt, maxGridPixel } = await import(`${R}/apps/town-viewer.js`);
const fs = await import("node:fs");

const W = 1000, H = 1000 * 120 / 576, M = 576 * 8 / W;
ok(JSON.stringify(clampView({ z: 0.5, x: 30, y: 10 }, W, H, M)) === JSON.stringify({ z: 1, x: 0, y: 0 }), "can't zoom out past the whole town or slide it off the frame");
ok(clampView({ z: 99, x: 0, y: 0 }, W, H, M).z === M, `zoom stops at the art's limit (${M.toFixed(2)})`);
const v = zoomAt({ z: 1, x: 0, y: 0 }, 2, 250, 100, W, H, M);
ok(v.z === 2 && Math.abs((250 - v.x) / v.z - 250) < 1e-9 && Math.abs((100 - v.y) / v.z - 100) < 1e-9, "zooming keeps the point under the cursor in place");
const back = zoomAt(v, 0.5, 250, 100, W, H, M);
ok(back.z === 1 && back.x === 0 && back.y === 0, "zooming back out returns to the whole town");
const edge = clampView({ z: 3, x: -5000, y: -5000 }, W, H, M);
ok(edge.x === W - W * 3 && Math.abs(edge.y - (H - H * 3)) < 1e-9, "dragging stops at the picture's edge");
ok(maxGridPixel({ custom: false }) === 8, "pixel art may zoom to 8 screen pixels per art pixel");
ok(maxGridPixel({ custom: true, scale: 3 }) === 9 && maxGridPixel({ custom: true, scale: 1 }) === 8, "the GM's art may go to three times its own resolution");

const hbs = fs.readFileSync("/home/claude/ukm-repo/templates/manager/settlements.hbs", "utf8");
ok(hbs.includes('data-action="openTownView" data-settlement="{{id}}"'), "clicking the town picture opens the viewer");
const km = fs.readFileSync(`${R}/apps/kingdom-manager.js`, "utf8");
ok(km.includes("openTownView: KingdomManager.#openTownView") && km.includes("TownViewer.show(target.dataset.settlement)"), "sheet action wired");
const lang = JSON.parse(fs.readFileSync("/home/claude/ukm-repo/lang/en.json", "utf8"));
ok(["Title", "Open", "Hint", "Gone"].every((k) => lang.UKM.TownView[k]), "viewer text in the language file");
