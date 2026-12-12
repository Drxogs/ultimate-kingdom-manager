// 2.0: editing events. The new easy effects, and the module's own events changed through the form and the sheet.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const D = await import(`${R}/content/data.js`);
await D.preloadData();
const C = await import(`${R}/content/custom-events.js`);
const O = await import(`${R}/content/event-overrides.js`);
const X = await import(`${R}/content/custom-csv.js`);
const DEG = C.DEGREES;

// The new easy effects on a custom event.
const form = C.formFromEvent(null);
Object.assign(form, { name: "Harvest Moon", seat: "viceroy", skill1: "agriculture", weight: 2 });
Object.assign(form.results.success, { bonus: "+2", bonusTo: "culture", bonusDays: "14", foodBill: "-1", foodBillDays: "21", goodsKind: "food", goods: "1d4", ruinType: "decay", ruinAmount: "-1", ruin2Type: "crime", ruin2Amount: "-1" });
let built = C.buildCustomEvent(form);
const eff = built.event?.outcomes?.success ?? [];
ok(built.ok && eff.some((e) => e.modifier?.value === 2 && e.modifier.selector[0] === "culture" && e.modifier.days === 14), "a bonus to a stat for some days");
ok(eff.some((e) => e.consumption === -1 && e.days === 21) && eff.some((e) => e.food === "1d4"), "a change to the food bill, and goods");
ok(eff.some((e) => e.ruin?.decay === -1 && e.ruin?.crime === -1), "two kinds of Ruin in one result");
const back = C.formFromEvent(built.event).results.success;
ok(back.bonus === "2" && back.bonusTo === "culture" && back.foodBill === "-1" && back.goodsKind === "food" && back.ruin2Type === "crime", "and the form reads them all back");
form.results.success.bonusTo = "";
ok(!C.buildCustomEvent(form).ok, "a bonus needs something it's a bonus to");

// Every module event goes through the form unchanged.
const stock = D.getStockEvents();
ok(stock.length === 40, "40 module events");
let same = 0;
const differ = [];
for (const e of stock) {
  const withStories = { ...e, placementKey: O.placementKeyOf(e.placement), stories: Object.fromEntries(DEG.map((d) => [d, D.getStory(e.id, d) ?? ""])) };
  const f = C.formFromEvent(withStories);
  const b = C.buildCustomEvent(f, e.id);
  if (!b.ok) { differ.push(`${e.id}: ${b.problems}`); continue; }
  const merged = O.applyOverride(e, O.overrideFromBuilt(b.event, f.placement));
  const count = (o) => DEG.map((d) => (o?.[d] ?? []).length).join();
  const sameCard = merged.name === e.name && merged.seat === e.seat && merged.mod === e.mod && merged.weight === e.weight && merged.skill.join() === e.skill.join() && JSON.stringify(merged.placement) === JSON.stringify(e.placement);
  if (sameCard && count(merged.outcomes) === count(e.outcomes)) same++;
  else differ.push(e.id);
}
ok(same === 40, `saving each module event through the form, unchanged, keeps every effect and setting (${same}/40)${differ.length ? ": " + differ.slice(0, 4).join("; ") : ""}`);

// Special effects stay when an event is reworded.
const arch = stock.find((e) => e.id === "archaeological-find");
const parts = C.splitEffects(arch.outcomes.criticalSuccess);
ok(parts.easy.length === 1 && parts.locked.length === 2 && parts.locked.some((e) => e.if) && parts.locked.some((e) => e.modifier?.selector.length === 2), "special effects are told apart: Archaeological Find's track condition, and its bonus to two stats at once");
await O.saveOverride(arch.id, { name: "A Buried Shrine", hook: "Farmers found an old shrine.", outcomes: { criticalSuccess: [{ unrest: -3 }], success: [], failure: [], criticalFailure: [] } });
let now = D.getEvents().find((e) => e.id === arch.id);
ok(now.name === "A Buried Shrine" && now.skill.join() === arch.skill.join(), "the GM's name and text are used; what they didn't change stays");
ok(now.outcomes.criticalSuccess.some((e) => e.unrest === -3) && now.outcomes.criticalSuccess.some((e) => e.if), "their results replace the easy effects, and the special one is kept");
ok(now.outcomes.criticalFailure.some((e) => e.retry), "even on a result they emptied");

// Off, on, and back as it shipped.
await O.setEventOff(arch, true);
ok(D.getEvents().find((e) => e.id === arch.id).weight === 0, "turned off: never drawn");
await O.setEventOff(arch, false);
ok(D.getEvents().find((e) => e.id === arch.id).weight === arch.weight, "turned back on: as often as before");
await O.resetOverride(arch.id);
now = D.getEvents().find((e) => e.id === arch.id);
ok(now.name === arch.name && !now.overridden, "put back as it shipped");

// Stories: the GM's line, else the module's.
await O.saveOverride(arch.id, { stories: { success: "The shrine is restored." } });
ok(D.getStory(arch.id, "success") === "The shrine is restored." && D.getStory(arch.id, "failure") === (await O.resetOverride(arch.id), D.getStory(arch.id, "failure")), "a story line the GM wrote is told, the rest are the module's");

// The sheet: export all 40, read them back with no problems.
const sheetEvents = D.getEvents().filter((e) => !e.custom).map((e) => ({ ...e, placementKey: O.placementKeyOf(e.placement), stories: Object.fromEntries(DEG.map((d) => [d, D.getStory(e.id, d) ?? ""])) }));
const csv = X.toCsv(sheetEvents);
const read = X.readCsv(csv);
ok(read.problems.length === 0, `the module's events export and read back with no problems${read.problems.length ? ": " + JSON.stringify(read.problems.slice(0, 3)) : ""}`);
ok(read.events.length === 40 && read.events.every((e) => e.stockId), "every row keeps its event's Id");
const hidden = read.events.filter((e) => e.placementKey === "stock").length;
ok(hidden === stock.filter((e) => O.placementKeyOf(e.placement) === "stock").length, `placements the form doesn't offer stay "As built in" (${hidden})`);
env.advance(0);

// Importing the exported sheet untouched changes nothing; one renamed row changes one event.
const current = (id) => {
  const e = sheetEvents.find((x) => x.id === id);
  const f = C.formFromEvent(e);
  const b = C.buildCustomEvent(f, e.id);
  return b.ok ? O.overrideFromBuilt(b.event, f.placement) : null;
};
ok(O.changedRows(read.events, current).length === 0, "an exported sheet imported untouched changes none of the module's events");
const edited = X.readCsv(csv.replace("Archaeological Find", "A Buried Shrine"));
const changed = O.changedRows(edited.events, current);
ok(changed.length === 1 && changed[0].stockId === "archaeological-find", "renaming one row changes just that event");
