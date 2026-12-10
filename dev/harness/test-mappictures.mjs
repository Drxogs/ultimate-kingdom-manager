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
ok(c.size === "city" && c.src.endsWith("art/map/map-city.webp") && c.width === 160, "neighbourhoods: the city picture, wider");
ok(v.x === 500 && v.y === 300 && c.x === 800, "pictures sit on their hex's centre");
const widths = ["village", "town", "city", "metropolis"].map((s) => MAP_PICTURES[s].width);
ok(widths.every((w, i) => i === 0 || w > widths[i - 1]) && widths[0] < 0.6 && widths.at(-1) >= 0.86, "each stage is bigger than the last: huts small in the middle, the metropolis cut off by the ring");
const { hexPoints } = await import(`${R}/integrations/map-pictures.js`);
const pts = hexPoints(0.86, { width: 200, height: 230, pointy: true });
ok(pts.length === 12 && Math.abs(Math.max(...pts.filter((_, i) => i % 2)) - 98.9) < 0.1 && Math.abs(pts[0] - 86) < 0.1, "the ring is a pointy-topped hex just inside the map's");
for (const pic of Object.values(MAP_PICTURES)) ok(fs.existsSync(`/home/claude/ukm-repo/art/map/${pic.file}`), `${pic.file} is in the module`);

const { spriteName } = await import(`${R}/apps/panorama-custom.js`);
ok(spriteName("https://assets.forge-vtt.com/x/ukm-art/Map-City.png") === "map-city", "the art folder accepts the map tokens by name");
env.settings.set("artFound", { "map-city": { src: "worlds/w/art/my-city.png", w: 900, h: 900 } });
const custom = mapPictureList(realm, 200);
ok(custom.find((p) => p.size === "city").src === "worlds/w/art/my-city.png" && custom.find((p) => p.size === "village").src.endsWith("art/map/map-village.webp"), "a GM's map-city replaces our city token; the others stay ours");
ok(custom.find((p) => p.size === "city").width === 160, "drawn at the same size on the hex, whatever size the picture is");
