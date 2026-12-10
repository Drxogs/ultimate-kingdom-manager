// 2.0 step 8: map-free mode. The kingdom keeps its own counts; land projects add to them; the GM corrects them.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData, getProject } = await import(`${R}/content/data.js`);
await preloadData();
env.settings.set("seatAssignments", { warden: { companion: "amiri" }, viceroy: { companion: "jubilost" }, treasurer: { companion: "jubilost" } });
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const M = await import(`${R}/integrations/map.js`);
const { setMapSource, setMapCounts } = await import(`${R}/realm/hexmap-copy.js`);
const { countProject, mapCounts } = await import(`${R}/integrations/nomap.js`);
const P = await import(`${R}/realm/projects.js`);
const RS = await import(`${R}/realm/resolve.js`);
const { weeklyIncome, weeklyFoodShortfall } = await import(`${R}/realm/rules.js`);
const { getKingdom } = await import(`${R}/integrations/party.js`);
await updateRealm((r) => {
  r.settlements = [{ id: "cap", name: "Tatzleford", type: "village", capital: true, buildings: [] }];
  r.treasury = 200;
});

const kmSize = M.summarizeRealm().size;
const kmRoads = M.summarizeRealm().roads;

// Switching to map-free starts the counts at what the kingdom reads now.
let r = await setMapSource({ source: "none" });
ok(r.ok && M.mapSource() === "none", "the GM switches to map-free mode");
ok(!M.hasMap() && M.hasLand(), "there's no map, but the kingdom still has land");
ok(M.summarizeRealm().size === kmSize && M.summarizeRealm().roads === kmRoads, `the counts start where the map was (${kmSize} hexes, ${kmRoads} road)`);
ok(getKingdom().size === kmSize, "the kingdom's size reads the counts");
ok(M.landSummary().hexes === kmSize && M.landSummary().features.village === 1, "the Land section reads them too, settlements from the realm");

// Hex projects go wherever the party says, like playing without Kingmaker.
const claim = getProject("claim-hex");
const targets = P.projectTargets(claim);
ok(targets.length === 1 && targets[0].hexKey === null, "Claim a Hex has one target: the hex the party picks");

// A claim that succeeds adds a hex and asks nothing of the GM.
const tasksBefore = getRealm().gmTasks.length;
r = await P.startProject({ type: "claim-hex", where: "east of the river", userId: "gm" }, { canActForSeat: RS.canActForSeat });
ok(r.ok, "the party starts Claim a Hex");
const card = getRealm().cards.at(-1);
await RS.assignCard({ cardId: card.id, type: "advisor", userId: "gm" });
let size = M.summarizeRealm().size;
for (let i = 0; i < 6; i++) {
  env.advance(5);
  await RS.resolveDue();
  const now = getRealm().cards.find((c) => c.id === card.id);
  if (!["open", "assigned", "rolled"].includes(now.status)) break;
}
const done = getRealm().cards.find((c) => c.id === card.id);
const won = ["success", "critSuccess"].includes(done.outcome);
ok(M.summarizeRealm().size === size + (won ? 1 : 0), `a ${done.outcome} adds ${won ? "one hex" : "nothing"}`);
ok(getRealm().gmTasks.length === tasksBefore, "and gives the GM nothing to mark");

// Every land project adds its own count.
const realm = structuredClone(getRealm());
const before = mapCounts(realm);
countProject(realm, { type: "build-road" });
countProject(realm, { type: "establish-farmland" });
countProject(realm, { type: "establish-work-site", camp: "quarry" });
const after = mapCounts(realm);
ok(after.roads === before.roads + 1 && after.farmland === before.farmland + 1, "a road and a farm add one each");
ok(after.quarry === before.quarry + 1 && after.quarryOn === before.quarryOn + 1, "a work site adds one, counted as on its commodity");
ok(!countProject(realm, { type: "fortify-hex" }), "projects that aren't land don't count");

// The GM corrects the counts; income and food follow them.
await setMapCounts({ size: 12, farmland: 4, roads: 3, mine: 2, mineOn: 5, lumber: 0, lumberOn: 0, quarry: 0, quarryOn: 0 });
const c = mapCounts();
ok(c.size === 12 && c.farmland === 4 && c.mine === 2 && c.mineOn === 2, "the GM's counts are saved (never more sites on a commodity than sites)");
ok(getKingdom().size === 12, "the kingdom's size follows");
ok(weeklyIncome(getRealm()).worksites === 2, "two mines on ore pay 2 BP a week");
const need = getKingdom().consumption.value;
const fed = weeklyFoodShortfall(getRealm());
await setMapCounts({ farmland: 0 });
ok(fed === Math.max(0, need - 4) && weeklyFoodShortfall(getRealm()) === need, `farmland feeds the settlements (need ${need}: short ${fed} with 4 farms, ${need} with none)`);
await setMapCounts({ size: -3, roads: "x" });
ok(mapCounts().size === 0 && mapCounts().roads === 0, "nonsense becomes zero");

// Back to Kingmaker's map, and map-free again keeps its counts.
await setMapCounts({ size: 9 });
r = await setMapSource({ source: "kingmaker" });
ok(r.ok && M.summarizeRealm().size === kmSize, "switching back reads the Kingmaker map again");
await setMapSource({ source: "none" });
ok(M.summarizeRealm().size === 9, "and the counts are kept for next time");
