import { env } from "./setup.mjs";
// Kingmaker's region hexes are a Foundry Collection: iterating it gives the hexes themselves.
class Collection extends Map { *[Symbol.iterator]() { yield* this.values(); } }
globalThis.kingmaker.region.hexes = new Collection([[1002, { key: 1002, offset: { i: 1, j: 2 }, center: { x: 10, y: 20 } }]]);
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { exportMapData, hasMap } = await import(`${R}/integrations/map.js`);
const data = exportMapData();
ok(hasMap() && !!data, "the GM can save the map's data when the Kingmaker map is there");
ok(Object.keys(data.state).length > 0 && typeof data.zones === "object" && typeof data.hexes === "object", "it holds the zones, hex definitions and saved hex state");
ok(Array.isArray(data.centers) && data.centers[0]?.key === 1002 && data.centers[0].center.x === 10, "and a list of hex centres, read from a Foundry Collection like the real one");
const before = JSON.stringify(globalThis.kingmaker.state.hexes);
data.state[Object.keys(data.state)[0]].claimed = "changed";
ok(JSON.stringify(globalThis.kingmaker.state.hexes) === before, "it's a copy: changing the file's data doesn't touch the world");
