import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { mapPictureList, MAP_PICTURES } = await import(`${R}/integrations/map-pictures.js`);
const { newSettlement } = await import(`${R}/realm/settlements.js`);
const fs = await import("node:fs");

const centers = { 1001: { x: 500, y: 300 }, 1002: { x: 800, y: 420 } };
globalThis.kingmaker.region.hexes.get = (n) => (centers[n] ? { key: n, center: centers[n] } : null);

const village = newSettlement({ name: "Tatzlford", hexKey: "1001" });
const city = newSettlement({ name: "Restov's Rest", hexKey: "1002" });
city.tracks = { ...(city.tracks ?? {}), homes: 2 };
const lost = newSettlement({ name: "Nowhere" });
const realm = { settlements: [village, city, lost] };

const list = mapPictureList(realm, 200);
ok(list.length === 2, "a settlement without a hex on the map gets no picture");
const v = list.find((p) => p.name === "Tatzlford");
const c = list.find((p) => p.name === "Restov's Rest");
ok(v.size === "village" && v.src.endsWith("art/map/map-village.webp") && v.width === 100, "huts: the village picture, half a hex wide");
ok(c.size === "city" && c.src.endsWith("art/map/map-city.webp") && c.width === 144, "neighbourhoods: the city picture, wider");
ok(v.x === 500 && v.y === 300 && c.x === 800, "pictures sit on their hex's centre");
const widths = ["village", "town", "city", "metropolis"].map((s) => MAP_PICTURES[s].width);
ok(widths.every((w, i) => i === 0 || w > widths[i - 1]) && widths.at(-1) < 0.9, "each stage is bigger than the last and still fits inside the hex");
for (const pic of Object.values(MAP_PICTURES)) ok(fs.existsSync(`/home/claude/ukm-repo/art/map/${pic.file}`), `${pic.file} is in the module`);
