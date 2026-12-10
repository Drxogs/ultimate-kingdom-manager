// 2.0 steps 7 and 9: our map on any hex scene, the kingdom's border, and the GM's claim tool.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData, getProject } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const M = await import(`${R}/integrations/map.js`);
const { setMapSource, setHexClaimed, copyFromKingmaker, isHexScene, clearOurMap } = await import(`${R}/realm/hexmap-copy.js`);
const { borderEdges } = await import(`${R}/integrations/map-border.js`);
const P = await import(`${R}/realm/projects.js`);
await updateRealm((r) => {
  r.settlements = [{ id: "cap", name: "Tatzleford", type: "village", capital: true, buildings: [] }];
});

// A pointy-topped hex grid with odd rows pushed right (the Stolen Lands' layout), radius 100.
const RAD = 100;
const W = Math.sqrt(3) * RAD;
const center = ({ i, j }) => ({ x: W * (j + 0.5 * (i & 1)) + W / 2, y: 1.5 * RAD * i + RAD });
const grid = {
  type: 2,
  size: 2 * RAD,
  isHexagonal: true,
  getCenterPoint: center,
  getVertices: (o) => {
    const c = center(o);
    return [0, 1, 2, 3, 4, 5].map((k) => ({ x: c.x + RAD * Math.cos(((60 * k + 30) * Math.PI) / 180), y: c.y + RAD * Math.sin(((60 * k + 30) * Math.PI) / 180) }));
  },
  getOffset: (p) => {
    let best = null;
    const i0 = Math.round((p.y - RAD) / (1.5 * RAD));
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      const j0 = Math.round((p.x - W / 2) / W - 0.5 * (i & 1));
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const c = center({ i, j });
        const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
        if (!best || d < best.d) best = { i, j, d };
      }
    }
    return { i: best.i, j: best.j };
  },
  getAdjacentOffsets: ({ i, j }) => {
    const odd = i & 1;
    return [
      { i, j: j - 1 }, { i, j: j + 1 },
      { i: i - 1, j: j - 1 + odd }, { i: i - 1, j: j + odd },
      { i: i + 1, j: j - 1 + odd }, { i: i + 1, j: j + odd }
    ];
  }
};
const key = (i, j) => String(1000 * i + j);

// The border: only the sides facing hexes outside the kingdom.
ok(borderEdges(grid, [key(5, 5)]).length === 6, "one hex has six sides of border");
ok(borderEdges(grid, [key(5, 5), key(5, 6)]).length === 10, "two hexes side by side share one side: ten");
const flower = [key(5, 5), ...grid.getAdjacentOffsets({ i: 5, j: 5 }).map((o) => key(o.i, o.j))];
ok(borderEdges(grid, flower).length === 18, "a hex and its six neighbours: eighteen");
const evenRow = [key(4, 5), ...grid.getAdjacentOffsets({ i: 4, j: 5 }).map((o) => key(o.i, o.j))];
ok(borderEdges(grid, evenRow).length === 18, "the same on an even row");

// Hex scenes: which scenes the GM can pick.
const sceneRect = { contains: (x, y) => x >= 0 && y >= 0 && x <= 20 * W && y <= 20 * 1.5 * RAD };
const scenes = {
  homebrew: { id: "homebrew", name: "Homebrew Lands", grid, dimensions: { sceneRect } },
  square: { id: "square", name: "Tavern", grid: { type: 1, isHexagonal: false } }
};
globalThis.game.scenes = { get: (id) => scenes[id] ?? null, filter: (f) => Object.values(scenes).filter(f) };
ok(isHexScene(scenes.homebrew) && !isHexScene(scenes.square), "only scenes with a hex grid count");

let r = await setMapSource({ source: "ours", sceneId: "square" });
ok(!r.ok && r.reason === "NotHexScene", "a square-grid scene is refused");
r = await setMapSource({ source: "ours", sceneId: "homebrew" });
ok(r.ok && M.mapSource() === "ours" && M.ourMapScene()?.id === "homebrew", "our map starts empty on any hex scene");
ok(M.hasLand() && M.summarizeRealm().size === 0, "with nothing claimed yet");
ok(P.projectTargets(getProject("claim-hex"))[0]?.hexKey === null, "the first claim goes where the party says, and the GM marks it");

// The GM's claim tool.
r = await setHexClaimed({ hexKey: key(3, 3), claimed: true });
ok(r.ok && M.summarizeRealm().size === 1, "clicking a hex claims it");
await setHexClaimed({ hexKey: key(3, 4), claimed: true });
ok(M.getClaimedHexes().map((h) => h.key).sort().join() === [key(3, 3), key(3, 4)].join(), "and another");
r = await setHexClaimed({ hexKey: key(90, 3), claimed: true });
ok(!r.ok && r.reason === "OffMap", "a hex outside the scene can't be claimed");
ok(P.projectTargets(getProject("claim-hex")).length === 1, "Claim a Hex now has land next to the kingdom");
const frontier = M.hexNeighbors(key(3, 3));
ok(frontier.length === 6, "every hex on the scene is a neighbour (no zones on a GM's own map)");
await setHexClaimed({ hexKey: key(3, 4), claimed: false });
ok(M.summarizeRealm().size === 1, "clicking a claimed hex gives it up");

// The recorded hexes only fit their scene.
scenes.other = { id: "other", name: "Elsewhere", grid };
r = await setMapSource({ source: "ours", sceneId: "other" });
ok(!r.ok && r.reason === "MapOtherScene", "the GM can't move a map's hexes to another scene");
await clearOurMap();
ok(M.mapSource() === "kingmaker" && !Object.values(getRealm().map.hexes).some(Boolean), "clearing the map throws its hexes away and goes back to Kingmaker's");
r = await setMapSource({ source: "ours", sceneId: "other" });
ok(r.ok && M.ourMapScene()?.id === "other" && M.summarizeRealm().size === 0, "then a new, empty map starts on the other scene");

// On a map copied from Kingmaker only its own hexes can be claimed.
await copyFromKingmaker();
r = await setHexClaimed({ hexKey: key(7, 7), claimed: true });
ok(!r.ok && r.reason === "OffMap", "on Kingmaker's copied map, hexes outside the Stolen Lands can't be claimed");
r = await setHexClaimed({ hexKey: "1003", claimed: true });
ok(r.ok && M.getClaimedHexes().some((h) => h.key === "1003"), "but its own unclaimed hexes can");

// Projects on our map tell the GM how to mark them there.
await updateRealm((rr) => { rr.treasury = 200; });
const { completeProject } = P;
const tasks = [];
completeProject({ card: { project: { type: "claim-hex", where: "" }, target: { hexKey: null } }, realm: structuredClone(getRealm()), gmTask: (t) => tasks.push(t), note: () => {} });
ok(tasks.length === 1 && /Mark claimed hexes/.test(tasks[0]), "a claim tells the GM to use Mark claimed hexes");
env.advance(0);
