// 2.0 phase 2: the GM's hex tools. Brushes edit many hexes at once; inspect edits one; roads and farms draw.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const M = await import(`${R}/integrations/map.js`);
const H = await import(`${R}/realm/hexmap-copy.js`);
const { roadLines } = await import(`${R}/integrations/map-border.js`);
const { weeklyIncome } = await import(`${R}/realm/rules.js`);
await updateRealm((r) => { r.settlements = [{ id: "cap", name: "Tatzleford", type: "village", capital: true, buildings: [] }]; });

// One hex's changes, on their own.
let hex = H.applyHexChanges({ features: [{ type: "village", name: "Tatzleford" }] }, { road: true, farmland: true, claimed: true, terrain: "hills", camp: "mine", commodity: "ore" });
ok(hex.claimed && hex.terrain === "hills" && hex.camp === "mine" && hex.commodity === "ore", "a hex takes claimed, terrain, work site and commodity");
ok(hex.features.map((f) => f.type).join() === "village,road,farmland", "road and farmland are added beside what's there (the village keeps its name)");
hex = H.applyHexChanges(hex, { road: false, farmland: false, camp: "", terrain: "lava", claimed: false });
ok(hex.features.map((f) => f.type).join() === "village" && hex.camp === null && hex.terrain === null && hex.claimed === null, "and taken off again; unknown terrain clears it");
ok(H.applyHexChanges({ claimed: true }, {}).claimed === true, "fields not in the changes are left alone");

// The Kingmaker map copied in, and in use.
await H.copyFromKingmaker();
await H.setMapSource({ source: "ours" });
const size = M.summarizeRealm().size;

// A paint stroke: many hexes, one request.
let r = await H.editHexes({ keys: ["1002", "1004", "1001"], changes: { road: true } });
ok(r.ok && r.changed === 3 && M.summarizeRealm().roads === 3, "a Road stroke over three claimed hexes gives three roads");
r = await H.editHexes({ keys: ["1003", "7007"], changes: { claimed: true } });
ok(r.ok && r.changed === 1 && r.skipped === 1 && M.summarizeRealm().size === size + 1, "a Claim stroke claims the map's hexes and skips the ones off it");
r = await H.editHexes({ keys: ["7007"], changes: { claimed: true } });
ok(!r.ok && r.reason === "OffMap", "a stroke entirely off the map is refused");
await H.editHexes({ keys: ["1001"], changes: { road: false } });
ok(M.summarizeRealm().roads === 2, "No road takes one away");
await H.editHexes({ keys: ["1002", "1003"], changes: { farmland: true } });
ok(M.summarizeRealm().farmlands === 2, "Farmland adds farms");

// Inspect: work sites, commodities and fortifying change the kingdom's numbers.
const before = weeklyIncome(getRealm()).worksites;
await H.editHexes({ keys: ["1003"], changes: { camp: "quarry", commodity: "stone", fortified: true } });
ok(weeklyIncome(getRealm()).worksites === before + 1, "a quarry on stone pays 1 BP a week");
ok((getRealm().fortified ?? []).includes("1003"), "and the hex is fortified");
await H.editHexes({ keys: ["1003"], changes: { fortified: false } });
ok(!(getRealm().fortified ?? []).includes("1003"), "and unfortified");
r = await H.editHexes({ keys: ["1003"], changes: { terrain: "swamp" } });
ok(M.hexTerrain("1003") === "swamp", "Terrain paints the hex's terrain");
ok(!(await H.editHexes({ keys: [], changes: { road: true } })).ok, "an empty stroke does nothing");

// Road lines: neighbouring road hexes join, each pair once; roads join settlements; a lone road is a dot.
const grid = {
  getCenterPoint: ({ i, j }) => ({ x: j * 10, y: i * 10 }),
  getAdjacentOffsets: ({ i, j }) => [{ i, j: j - 1 }, { i, j: j + 1 }, { i: i - 1, j }, { i: i + 1, j }]
};
const k = (i, j) => String(1000 * i + j);
let out = roadLines(grid, [{ key: k(1, 1), road: true }, { key: k(1, 2), road: true }, { key: k(1, 3), town: true }]);
ok(out.lines.length === 2 && !out.dots.length, "a road of two hexes and a town: two lines, the pair drawn once");
out = roadLines(grid, [{ key: k(5, 5), road: true }, { key: k(1, 3), town: true }]);
ok(!out.lines.length && out.dots.length === 1, "a road on its own is a dot");
out = roadLines(grid, [{ key: k(1, 3), town: true }, { key: k(1, 4), town: true }]);
ok(!out.lines.length && !out.dots.length, "two towns with no road between them aren't joined");
env.advance(0);

// Inspect places a settlement on our map's hex, leaving the settlement's own (Kingmaker) hex alone.
const { settlementHex } = await import(`${R}/realm/settlements.js`);
await updateRealm((rr) => { rr.settlements = [{ id: "cap", name: "Tatzleford", type: "village", capital: true, buildings: [], hexKey: "1002" }, { id: "b", name: "Bramble", type: "village", buildings: [] }]; });
await H.editHexes({ keys: ["1004"], changes: { settlement: "b" } });
const bramble = () => getRealm().settlements.find((s) => s.id === "b");
ok(settlementHex(bramble()) === "1004" && !bramble().hexKey, "Settlement here puts a settlement on the hex, on our map only");
await H.editHexes({ keys: ["1003"], changes: { settlement: "b" } });
ok(settlementHex(bramble()) === "1003" && getRealm().map.hexes["1004"].settlement === null, "placing it again moves it");
await H.editHexes({ keys: ["1003"], changes: { settlement: "" } });
ok(settlementHex(getRealm().settlements.find((s) => s.id === "cap")) === "1002", "a copied Kingmaker map keeps each settlement's own hex");
await H.setMapSource({ source: "kingmaker" });
ok(settlementHex(getRealm().settlements.find((s) => s.id === "cap")) === "1002", "and Kingmaker's map still has the capital where it was");
await updateRealm((rr) => { rr.settlements.find((x) => x.id === "cap").hexKey = "1004"; });
ok(settlementHex(getRealm().settlements.find((s) => s.id === "cap")) === "1002", "a capital whose hex was moved off its town finds its town by name again");
await updateRealm((rr) => { rr.settlements.find((x) => x.id === "cap").hexKey = "1002"; });
await H.setMapSource({ source: "ours" });
const offKey = String(1000 * 30 + 30);
ok(M.getHexCenter(offKey) === null, "a hex that isn't on our map has no place to draw a settlement");
const r2 = await H.editHexes({ keys: ["-5"], changes: { claimed: true } });
ok(!r2.ok && r2.reason === "OffMap", "a click in the scene's padding is off the map, not an unknown request");

// Farmland furrows stay inside the hex.
const { hexStripes } = await import(`${R}/integrations/map-border.js`);
const hexPts = [0, 1, 2, 3, 4, 5].map((k) => ({ x: 100 * Math.cos(((60 * k + 30) * Math.PI) / 180), y: 100 * Math.sin(((60 * k + 30) * Math.PI) / 180) }));
const stripes = hexStripes(hexPts, 18);
ok(stripes.length >= 9 && stripes.every((l) => Math.abs(l.a.x) <= 87 && Math.abs(l.b.x) <= 87 && Math.abs(l.a.y) < 100), `${stripes.length} furrows, all inside the hex`);
