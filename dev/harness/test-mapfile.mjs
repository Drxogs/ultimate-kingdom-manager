// 2.0 phase 2b step 4: saving the kingdom's own map to a file and loading it.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const H = await import(`${R}/realm/hexmap-copy.js`);
const T = await import(`${R}/realm/terrains.js`);
const M = await import(`${R}/integrations/map.js`);
const scene = { id: "km", name: "Stolen Lands", grid: { type: 2, size: 275, isHexagonal: true }, width: 8120, height: 2700 };
globalThis.game.scenes = { get: (id) => (id === "km" ? scene : null), filter: (f) => [scene].filter(f) };

await H.copyFromKingmaker();
await updateRealm((r) => { r.map = { ...r.map, sceneId: "km" }; });
await H.setMapSource({ source: "ours" });
await T.saveTerrain({ label: "Arcology", color: "#33ccff", look: "hills" });
await H.editHexes({ keys: ["1002"], changes: { notes: "Ford", settlement: "cap", camp: "quarry", commodity: "stone", fortified: true } });
const size = M.summarizeRealm().size;

const file = H.exportOurMap();
ok(file.format === "ukm-map" && file.copyOfKingmaker && file.scene.gridSize === 275, "the file says what it is, that it's a copy of Kingmaker's map, and its grid");
ok(Object.keys(file.hexes).length === Object.values(getRealm().map.hexes).filter(Boolean).length, "it holds every hex");
ok(file.hexes["1002"].notes === "Ford" && !("settlement" in file.hexes["1002"]), "with notes, but not this world's settlement placements");
ok(file.terrains.arcology?.label === "Arcology" && Object.keys(file.zones).length > 0, "and the GM's terrains and the zones");
const roundTrip = JSON.parse(JSON.stringify(file));

// Load it back after the map has changed.
await H.editHexes({ keys: ["1001", "1002", "1004"], changes: { claimed: false, notes: "" } });
let r = await H.loadOurMap({ data: roundTrip, claims: true });
ok(r.ok && M.summarizeRealm().size === size && getRealm().map.hexes["1002"].notes === "Ford", "loading it puts the map back as it was saved");
ok(M.ourMapIsCopy(), "still a copy of Kingmaker's map, so its hexes are the whole map");

// Shared without claims: a fresh start.
r = await H.loadOurMap({ data: roundTrip, claims: false });
ok(r.ok && M.summarizeRealm().size === 0 && !getRealm().map.hexes["1002"].camp && !(getRealm().fortified ?? []).length, "without claims, the map loads unclaimed with no work sites or forts");
ok(getRealm().map.hexes["1002"].notes === "Ford" && M.getZones().length > 0, "but keeps its notes and zones");

// Checks.
ok(H.checkMapFile({ hello: 1 }, scene).error === "MapFileBad", "a file that isn't a map is refused");
ok(H.checkMapFile({ format: "ukm-map", hexes: { "-3": {} } }, scene).error === "MapFileBad", "so is one with broken hex keys");
ok(H.checkMapFile(roundTrip, { grid: { type: 4, size: 100 } }).differs, "a different grid is warned about");
ok(!H.checkMapFile(roundTrip, scene).differs, "the same grid isn't");
env.advance(0);

// Copying Kingmaker's map again clears what Kingmaker no longer has, inside a hex too.
await H.copyFromKingmaker();
await H.editHexes({ keys: ["1002"], changes: { notes: "only ours" } });
const kmHex = env.hexes?.["1001"] ?? env.hexes?.[1001];
if (kmHex) kmHex.claimed = false;
await H.copyFromKingmaker();
ok(!getRealm().map.hexes["1002"].notes, "copying again clears a field Kingmaker doesn't have (our notes)");
ok(!kmHex || !M.getAllHexStates().find((h) => h.key === "1001")?.claimed, "and a hex unclaimed in Kingmaker is unclaimed in the copy");

// Fortifications travel with the file's claims.
await H.copyFromKingmaker();
await H.editHexes({ keys: ["1004"], changes: { fortified: true } });
const withFort = JSON.parse(JSON.stringify(H.exportOurMap()));
ok(withFort.fortified.includes("1004"), "the file keeps which hexes are fortified");
await H.loadOurMap({ data: withFort, claims: false });
ok(!(getRealm().fortified ?? []).length, "loading without claims leaves no forts");
await H.loadOurMap({ data: withFort, claims: true });
ok((getRealm().fortified ?? []).includes("1004"), "loading with claims puts them back");
