// 2.0: fog of war on the kingdom's own map, and the typed safety code.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm } = await import(`${R}/realm/state.js`);
const F = await import(`${R}/integrations/map-fog.js`);
const H = await import(`${R}/realm/hexmap-copy.js`);
const G = await import(`${R}/realm/gm.js`);
const { safetyCode } = await import(`${R}/apps/dialog.js`);

// Settings.
let s = F.fogSettings({ map: {} });
ok(!s.on && s.start === "hidden" && s.gm === 0.5 && s.partial === 0.5, "fog starts off; when on, unmarked hexes are hidden, the GM sees through at 50%");
s = F.fogSettings({ map: { fog: { on: true, gm: 7, partial: -1, color: "red", start: "revealed" } } });
ok(s.on && s.gm === 1 && s.partial === 0 && s.color === "#1d1a17" && s.start === "revealed", "nonsense opacities and colours are tidied");

// Each hex's state.
ok(F.fogState(undefined) === F.HIDDEN && F.fogState({}, "revealed") === F.REVEALED, "an unmarked hex follows the map's starting fog");
ok(F.fogState({ exploration: 1 }) === F.PARTIAL && F.fogState({ exploration: 2 }) === F.REVEALED, "partly explored and explored hexes");
ok(F.fogState({ exploration: 0 }, "revealed") === F.HIDDEN, "Hide covers a hex even when the map starts revealed");
ok(F.fogState({ claimed: true, exploration: 0 }) === F.REVEALED && F.fogState({ settlement: "cap" }) === F.REVEALED, "claimed hexes and settlements are always revealed");

// The hexes of a scene.
const grid = { getOffset: (p) => ({ i: Math.floor(p.y / 100), j: Math.floor(p.x / 100) }), getCenterPoint: ({ i, j }) => ({ x: j * 100 + 50, y: i * 100 + 50 }) };
const rect = { x: 0, y: 0, width: 500, height: 300 };
const all = F.hexesInRect(grid, rect);
ok(all.length === 15 && all.includes("2004") && !all.includes("3000"), "every hex with its centre inside the scene, and none in the padding");
const realm = { map: { fog: { on: true }, hexes: { 1001: { claimed: true }, 1002: { exploration: 1 }, 1003: { exploration: 2 } } } };
const cells = F.fogCells(grid, rect, realm);
ok(cells.hidden.length === 12 && cells.partial.join() === "1002", "fog covers the unexplored hexes; one is partly revealed");

// Brushes and Inspect store explored states, 0 included.
await H.copyFromKingmaker();
await H.setMapSource({ source: "ours" });
await H.editHexes({ keys: ["1003"], changes: { exploration: 0 } });
ok(getRealm().map.hexes["1003"].exploration === 0, "Hide stores \"not explored\" (so it can cover a hex on a revealed map)");
await H.editHexes({ keys: ["1003"], changes: { exploration: 2 } });
ok(getRealm().map.hexes["1003"].exploration === 2, "Reveal stores explored");

// The GM's fog settings and reset.
await G.gmAction({ op: "mapFog", userId: "gm", fog: { on: true, gm: 0.3 } });
ok(F.fogSettings().on && F.fogSettings().gm === 0.3, "the GM turns the fog on and sets their own view");
await G.gmAction({ op: "mapFog", userId: "gm", fog: { color: "#223344" } });
ok(F.fogSettings().on && F.fogSettings().gm === 0.3 && F.fogSettings().color === "#223344", "changing one setting keeps the others");
await G.gmAction({ op: "mapFogReset", userId: "gm", start: "revealed" });
ok(F.fogSettings().start === "revealed" && getRealm().map.hexes["1003"].exploration == null, "Reveal everything: the map starts revealed and every hex's mark is cleared");
await G.gmAction({ op: "mapFogReset", userId: "gm", start: "hidden" });
ok(F.fogSettings().start === "hidden", "Hide everything");

// The safety code.
const codes = new Set(Array.from({ length: 50 }, () => safetyCode()));
ok([...codes].every((c) => /^[A-HJKMNP-Z]{4}$/.test(c)) && codes.size > 40, "safety codes are four letters with no I, L or O, and differ each time");
env.advance(0);
