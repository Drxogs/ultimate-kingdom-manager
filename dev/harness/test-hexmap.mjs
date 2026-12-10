import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const M = await import(`${R}/integrations/map.js`);
const { buildCopy, copyFromKingmaker, setMapSource } = await import(`${R}/realm/hexmap-copy.js`);
const { exportMapData } = await import(`${R}/integrations/kingmaker.js`);
const { settlementHexes } = await import(`${R}/realm/deck.js`);

// Kingmaker's hex definitions get terrain on one hex, and its saved state some exploration and a camp.
globalThis.kingmaker.CONST.HEXES["1.3"].terrain = "swamp";
globalThis.kingmaker.CONST.ZONES.RL.terrain = "plains";
globalThis.kingmaker.CONST.ZONES.NA = { id: "NA", label: "Outside", level: 0 };
globalThis.kingmaker.CONST.HEXES["9.9"] = { zone: "NA" };
env.hexes["1004"].camp = "lumber";
env.hexes["1001"].exploration = 2;
env.hexes["1001"].cleared = true;

const read = () => ({
  has: M.hasMap(),
  size: M.summarizeRealm(),
  land: M.landSummary(),
  claimed: M.getClaimedHexes().map((h) => h.key).sort(),
  terrain: ["1001", "1003", "1002"].map((k) => M.hexTerrain(k)),
  zones: M.getZones().map((z) => `${z.id}:${z.level}`),
  zone: M.getZone("GB")?.label,
  settlements: settlementHexes().map((s) => `${s.key}:${s.type}:${s.name}`)
});
const before = read();

// The copy itself, from the data alone.
const { zones, hexes, report } = buildCopy(exportMapData());
ok(!zones.NA && !hexes["9009"], "hexes and zones outside the region aren't copied");
ok(hexes["1003"].terrain === "swamp" && hexes["1001"].zone === "RL", "each hex keeps its zone and terrain");
ok(hexes["1001"].claimed && hexes["1001"].cleared && hexes["1001"].exploration === 2 && hexes["1001"].features[0].type === "road", "and what happened there: claimed, cleared, explored, its road");
ok(hexes["1002"].features[0].name === "Tatzleford" && hexes["1004"].camp === "lumber" && hexes["1004"].commodity === "lumber", "settlements keep their names; camps and commodities come across");
ok(report.claimed === 3 && report.settlements === 1 && report.roads === 1 && report.camps === 1, "the report counts what was copied");

// Copying writes our record but doesn't switch maps.
let r = await setMapSource({ source: "ours" });
ok(!r.ok && r.reason === "NoOurMap", "the kingdom can't switch to its own map before there is one");
r = await copyFromKingmaker();
ok(r.ok && getRealm().map.source === "kingmaker" && M.mapSource() === "kingmaker", "copying doesn't switch maps");
ok(JSON.stringify(read()) === JSON.stringify(before), "and nothing the module reads changes");

// Switching: everything reads the same from our copy as from Kingmaker's map.
r = await setMapSource({ source: "ours" });
ok(r.ok && M.mapSource() === "ours", "the GM switches to the kingdom's own map");
const after = read();
for (const k of Object.keys(before)) ok(JSON.stringify(after[k]) === JSON.stringify(before[k]), `same ${k} from our map as from Kingmaker's`);

// Without Kingmaker running, our map still answers.
const km = globalThis.kingmaker;
globalThis.kingmaker = undefined;
ok(M.hasMap() && M.summarizeRealm().size === 3 && M.hexTerrain("1003") === "swamp", "our map works without the Kingmaker module");
globalThis.kingmaker = km;

// Geometry comes from the scene's own Foundry grid.
const grid = { getCenterPoint: ({ i, j }) => ({ x: j * 100, y: i * 80 }), getAdjacentOffsets: ({ i, j }) => [{ i, j: j + 1 }, { i, j: j - 1 }, { i: i + 1, j }] };
globalThis.game.scenes = { get: (id) => (id === "map" ? { id: "map", grid } : null) };
await updateRealm((rr) => { rr.map.sceneId = "map"; });
ok(JSON.stringify(M.getHexCenter("1002")) === JSON.stringify({ x: 200, y: 80 }), "hex centres come from the scene's grid");
ok(JSON.stringify(M.hexNeighbors("1002").sort()) === JSON.stringify(["1001", "1003"]), "neighbours too, only hexes on our map");

// Copying again replaces the old copy: a hex Kingmaker no longer has is cleared, not kept.
delete env.hexes["1004"];
delete globalThis.kingmaker.CONST.HEXES["1.4"];
await copyFromKingmaker();
ok(!M.getAllHexStates().some((h) => h.key === "1004") && M.summarizeRealm().size === 2, "copying again replaces the old copy (merge-safe)");
ok(getRealm().map.source === "ours", "and leaves the chosen map alone");

r = await setMapSource({ source: "kingmaker" });
ok(r.ok && M.mapSource() === "kingmaker", "the GM can switch back to Kingmaker's map");
