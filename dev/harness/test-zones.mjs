// 2.0 phase 2b step 2: zones on the kingdom's own map. Their levels steer events and costs on any map.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData, getProject } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const Z = await import(`${R}/realm/zones.js`);
const H = await import(`${R}/realm/hexmap-copy.js`);
const M = await import(`${R}/integrations/map.js`);
const P = await import(`${R}/realm/projects.js`);
await updateRealm((r) => { r.settlements = [{ id: "cap", name: "Tatzleford", type: "village", capital: true, buildings: [] }]; });

// A copy of Kingmaker's map brings its zones, and is a copy.
await H.copyFromKingmaker();
await H.setMapSource({ source: "ours" });
ok(Z.listZones().length >= 1 && M.ourMapIsCopy(), `a copy of Kingmaker's map brings its ${Z.listZones().length} zones`);

// A map of the GM's own: zones painted on it don't shut it in.
const RAD = 100, W = Math.sqrt(3) * RAD;
const center = ({ i, j }) => ({ x: W * (j + 0.5 * (i & 1)) + W / 2, y: 1.5 * RAD * i + RAD });
const grid = {
  type: 2, size: 2 * RAD, isHexagonal: true, getCenterPoint: center,
  getVertices: (o) => { const c = center(o); return [0, 1, 2, 3, 4, 5].map((k) => ({ x: c.x + RAD * Math.cos(((60 * k + 30) * Math.PI) / 180), y: c.y + RAD * Math.sin(((60 * k + 30) * Math.PI) / 180) })); },
  getOffset: (p) => ({ i: Math.round((p.y - RAD) / (1.5 * RAD)), j: Math.round((p.x - W / 2) / W - 0.5 * (Math.round((p.y - RAD) / (1.5 * RAD)) & 1)) }),
  getAdjacentOffsets: ({ i, j }) => { const odd = i & 1; return [{ i, j: j - 1 }, { i, j: j + 1 }, { i: i - 1, j: j - 1 + odd }, { i: i - 1, j: j + odd }, { i: i + 1, j: j - 1 + odd }, { i: i + 1, j: j + odd }]; }
};
const rect = { contains: (x, y) => x >= 0 && y >= 0 && x <= 20 * W && y <= 30 * RAD };
const scenes = { home: { id: "home", name: "Homebrew", grid, dimensions: { sceneRect: rect } } };
globalThis.game.scenes = { get: (id) => scenes[id] ?? null, filter: (f) => Object.values(scenes).filter(f) };
await H.clearOurMap();
await H.setMapSource({ source: "ours", sceneId: "home" });
ok(!M.ourMapIsCopy() && !Z.listZones().length, "a map of the GM's own starts with no zones");

let r = await Z.saveZone({ label: "Goblin Hills", level: 4 });
ok(r.ok && r.id === "goblin-hills", "the GM adds a zone");
const z = Z.listZones()[0];
ok(z.label === "Goblin Hills" && z.level === 4 && /^#[0-9a-f]{6}$/.test(z.color), "with its name, level and a colour of its own");
r = await Z.saveZone({ label: "Goblin Hills", level: 9, color: "#123456" });
ok(r.id === "goblin-hills-2", "a second zone with the same name gets its own id");
await Z.removeZone({ id: "goblin-hills-2" });
ok(!(await Z.saveZone({ label: "" })).ok, "a new zone needs a name");

// The Zone brush and the land around it.
await H.editHexes({ keys: ["3003", "3004"], changes: { claimed: true } });
await H.editHexes({ keys: ["3003", "3004", "3005", "4004"], changes: { zone: "goblin-hills" } });
ok(Z.listZones()[0].hexes === 4, "the Zone brush paints four hexes into the zone");
ok(P.hexLabel("3005").startsWith("Goblin Hills 3.5"), "hexes are named by their zone");
const targets = P.projectTargets(getProject("claim-hex")).map((t) => t.hexKey);
ok(targets.length === 1 && M.hexNeighbors("3003").includes("3002"), "Claim a Hex still has land outside any zone next to the kingdom on a GM's own map");
r = await H.editHexes({ keys: ["15015"], changes: { claimed: true } });
ok(r.ok, "and a GM's own map with zones still runs to the edge of its scene");
await H.editHexes({ keys: ["4004"], changes: { zone: "" } });
ok(Z.listZones()[0].hexes === 3, "No zone takes a hex out");
await H.editHexes({ keys: ["4004"], changes: { zone: "no-such-zone" } });
ok(!getRealm().map.hexes["4004"].zone, "a zone that doesn't exist isn't painted");

// Changing and removing.
await Z.saveZone({ id: "goblin-hills", label: "Goblin Hills", level: 7, color: "#00ff00" });
ok(Z.listZones()[0].level === 7 && Z.listZones()[0].color === "#00ff00", "the GM changes a zone's level and colour");
ok(M.getZone("goblin-hills").level === 7, "and the map reads the new level");
await Z.removeZone({ id: "goblin-hills" });
ok(!Z.listZones().length && !getRealm().map.hexes["3003"].zone, "removing a zone leaves its hexes with none");
env.advance(0);
