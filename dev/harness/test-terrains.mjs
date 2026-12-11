// 2.0 phase 2b step 1: the map's terrain list. Built-in terrains, the GM's own, and what uses them.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm } = await import(`${R}/realm/state.js`);
const T = await import(`${R}/realm/terrains.js`);
const H = await import(`${R}/realm/hexmap-copy.js`);
const M = await import(`${R}/integrations/map.js`);
const { terrainKey } = await import(`${R}/apps/panorama.js`);

const ids = T.terrainIds();
ok(ids.length === 16 && ids.slice(0, 7).join() === "plains,forest,hills,mountains,swamp,wetlands,lake", "16 built-in terrains, Kingmaker's first");
ok(["ocean", "coast", "tundra", "badlands", "jungle", "glacier", "volcanic", "urban"].every((t) => ids.includes(t)), "with ocean, coast, tundra, badlands, jungle, glacier, volcanic and urban");

// The GM adds one of their own.
let r = await T.saveTerrain({ label: "Arcology Sprawl", color: "#33CCFF", travel: "open", look: "hills" });
ok(r.ok && r.id === "arcology-sprawl", "the GM adds a terrain; its id comes from its name");
const arc = T.getTerrain("arcology-sprawl");
ok(arc.label === "Arcology Sprawl" && arc.color === "#33ccff" && arc.look === "hills" && !arc.builtin, "with its name, colour and town view");
ok(terrainKey("arcology-sprawl") === "hills", "a settlement on it gets the town view the GM picked");
r = await T.saveTerrain({ label: "", color: "#000000" });
ok(!r.ok && r.reason === "TerrainName", "a new terrain needs a name");
r = await T.saveTerrain({ label: "Moon", color: "blue", travel: "warp", look: "space" });
const moon = T.getTerrain("moon");
ok(r.ok && moon.color === "#999999" && moon.travel === "open" && moon.look === "plains", "nonsense colour, travel and look fall back to plain ones");
ok(terrainKey("moon") === "plains", "a terrain with no town view of its own gets the generic one");

// Built-in terrains can be changed and put back.
await T.saveTerrain({ id: "forest", color: "#112233" });
ok(T.getTerrain("forest").color === "#112233" && T.getTerrain("forest").changed && T.getTerrain("forest").label === "Forest", "the GM recolours Forest, and it keeps its name");
await T.removeTerrain({ id: "forest" });
ok(T.getTerrain("forest").color === "#3f7a3a" && !T.getTerrain("forest").changed, "and puts it back as it shipped");

// The brushes and Inspect use the list.
await H.copyFromKingmaker();
await H.setMapSource({ source: "ours" });
await H.editHexes({ keys: ["1001"], changes: { terrain: "arcology-sprawl" } });
ok(M.hexTerrain("1001") === "arcology-sprawl", "the Terrain brush paints the GM's own terrain");
await H.editHexes({ keys: ["1002"], changes: { terrain: "lava-moon" } });
ok(!getRealm().map.hexes["1002"].terrain, "a terrain that isn't on the list isn't painted");

// Removing a terrain.
await T.removeTerrain({ id: "moon" });
ok(!T.getTerrain("moon"), "the GM removes a terrain of their own");
ok(!(await T.removeTerrain({ id: "plains" })).ok, "an unchanged built-in terrain has nothing to remove");
ok(terrainKey("Forest") === "forest" && terrainKey("Rocky Hills") === "hills", "Kingmaker's terrain names still find their town view");
ok(T.getTerrain("arcology-sprawl").rules && typeof T.getTerrain("arcology-sprawl").rules === "object", "each terrain has room for rules later");
env.advance(0);
