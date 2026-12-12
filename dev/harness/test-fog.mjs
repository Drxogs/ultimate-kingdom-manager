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
ok(cells.hidden.length === 12 && cells.partial.map((c) => c.key).join() === "1002", "fog covers the unexplored hexes; one is partly revealed");
// A hex grid whose edge hexes poke past the scene: the part-hexes fog too, and those with no key follow the hex inside.
const hexGrid = { ...grid, getVertices: ({ i, j }) => [[0, -60], [60, 0], [0, 60], [-60, 0]].map(([dx, dy]) => ({ x: j * 100 + 50 + dx, y: i * 100 + 50 + dy })) };
const edge = F.fogCells(hexGrid, { x: 0, y: 0, width: 500, height: 290 }, { map: { fog: { on: true }, hexes: { 2: { exploration: 2 } } } });
const all2 = [...edge.hidden, ...edge.partial];
ok(all2.some((c) => c.i === -1 && c.j === 0 && c.key === "0") && all2.some((c) => c.i === 2), "part-hexes past the top edge are fogged, following the hex below; the bottom row that pokes out counts too");
ok(!edge.hidden.some((c) => c.key === "2"), "a revealed hex clears its part-hex neighbour above the edge too");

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

// On a map copied from Kingmaker, the part-hexes along the edges aren't Kingmaker hexes, but the fog brushes may mark them.
{
  const prev = game.scenes;
  const scene = { id: "s1", dimensions: { sceneRect: { x: 0, y: 0, width: 1000, height: 1000 } }, grid: { getVertices: ({ i, j }) => [{ x: j * 100 - 40, y: i * 100 - 40 }, { x: j * 100 + 40, y: i * 100 + 40 }] } };
  game.scenes = { get: (id) => (id === "s1" ? scene : null), find: () => null, contents: [scene] };
  const { updateRealm } = await import(`${R}/realm/state.js`);
  await updateRealm((r) => { r.map = { ...(r.map ?? {}), sceneId: "s1", importedAt: 1 }; });
  const edgeKey = "9"; // row 0, column 9: on the scene but not one of Kingmaker's hexes
  const before = getRealm().map.hexes[edgeKey];
  const fog = await H.editHexes({ keys: [edgeKey], changes: { exploration: 2 } });
  ok(!before && fog.ok && getRealm().map.hexes[edgeKey]?.exploration === 2, "the fog brushes reach part-hexes on the scene's edge");
  const claim = await H.editHexes({ keys: ["50050"], changes: { claimed: true } });
  ok(!claim.ok && claim.reason === "OffMap", "claiming stays limited to the map's own hexes");
  game.scenes = prev;
}

// The fog's look: Kingmaker's faded map on its own scene, the GM's own picture anywhere, or plain colour.
{
  const base = F.fogSettings({ map: { fog: { on: true } } });
  ok(base.look === "picture" && base.picture === "", "the fog looks like a picture of the map unless the GM picks plain colour");
  ok(F.fogPicture(base, "km", "km", true) === F.KINGMAKER_FOG, "on Kingmaker's Stolen Lands scene, the fog is Kingmaker's faded map");
  ok(F.fogPicture(base, "other", "km", true) === null, "on another scene with no picture chosen, it's the plain colour");
  const own = F.fogSettings({ map: { fog: { picture: "worlds/x/fog.webp" } } });
  ok(F.fogPicture(own, "other", "km", true) === "worlds/x/fog.webp" && F.fogPicture(own, "km", "km", true) === "worlds/x/fog.webp", "the GM's own picture is used on any scene");
  ok(F.fogPicture(F.fogSettings({ map: { fog: { look: "colour" } } }), "km", "km") === null, "plain colour when the GM picks it");
  ok(F.KINGMAKER_FOG.startsWith("modules/pf2e-kingmaker/"), "Kingmaker's picture is read from the Kingmaker module, not shipped with ours");
}

// Fog is trimmed to the scene's edge in the drawing itself (no masks: Foundry's primary group ignores them).
{
  const r = { x: 0, y: 0, width: 100, height: 100 };
  const tri = F.clipToRect([{ x: 50, y: -50 }, { x: 150, y: 50 }, { x: 50, y: 150 }, { x: -50, y: 50 }], r);
  ok(tri.length >= 4 && tri.every((p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100), "a hex poking past the edge is trimmed to the scene");
  ok(F.clipToRect([{ x: 200, y: 200 }, { x: 250, y: 200 }, { x: 225, y: 250 }], r).length === 0, "a hex wholly outside draws nothing");
  const src = (await import("node:fs")).readFileSync(`${R}/integrations/map-fog.js`, "utf8");
  ok(!/\.mask\s*=/.test(src), "the fog uses no masks");
}

ok(F.fogPicture(F.fogSettings({ map: { fog: {} } }), "km", "km") === null, "picture fog stays off until it draws right in Foundry (plain colour meanwhile)");
