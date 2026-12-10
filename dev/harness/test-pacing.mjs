import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const { preloadData, getEvents } = await import(`${R}/content/data.js`);
await preloadData();
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
env.settings.set("seatAssignments", {}); env.settings.set("levelGravity", 1); env.settings.set("costGradient", {}); env.settings.set("clock", {});
env.settings.set("deskMatters", true); env.settings.set("audiences", false);
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const S = await import(`${R}/realm/settlements.js`);
const P = await import(`${R}/realm/pacing.js`);
const { tick } = await import(`${R}/realm/clock.js`);
await S.foundCapital({ name: "Monkeyton", userId: "gm" });
await updateRealm((r) => { r.treasury = 500; });
const deck = () => new Set(getEvents().map((e) => e.id));
const eventsDrawn = () => getRealm().cards.filter((c) => !c.matter && deck().has(c.eventId)).length;
const matterCards = () => getRealm().cards.filter((c) => c.matter).length;
const clearCards = () => updateRealm((r) => { r.cards = []; r.log = []; });
const run = async (days) => { for (let d = 0; d < days; d++) { env.advance(1); await tick(); } };

ok(P.everyDays("events") === 30 && P.everyDays("matters") === 7 && !P.customPace("events") && !P.customPace("matters"), "standard rhythm: monthly events, weekly matters");
await tick();
await clearCards();
await run(28);
const e28 = eventsDrawn(), m28 = matterCards();
ok(e28 >= 1 && e28 <= 2 && m28 >= 3 && m28 <= 5, `standard, over 4 weeks: about a month's events (${e28}) and a matter a week (${m28})`);

env.settings.set("eventDays", 7);
env.settings.set("matterDays", 4);
ok(P.everyDays("events") === 7 && P.everyDays("matters") === 4 && P.customPace("events"), "GM sets events every 7 days, matters every 4");
await tick();
await clearCards();
await run(28);
const e7 = eventsDrawn(), m4 = matterCards();
ok(e7 >= 3 && e7 <= 8, `every 7 days: an event about every week (${e7} in 4 weeks)`);
ok(m4 >= 6 && m4 <= 8, `every 4 days: about 7 matters in 4 weeks (${m4})`);

await clearCards();
env.advance(60); await tick();
ok(eventsDrawn() <= 2 * 2, `a long jump (60 days) draws at most a couple, not a flood (${eventsDrawn()})`);

env.settings.set("eventDays", 99); env.settings.set("matterDays", 1);
ok(P.everyDays("events") === 30 && P.everyDays("matters") === 4, "values outside the slider are held to its ends");
env.settings.set("eventDays", 30); env.settings.set("matterDays", 7);
ok(!P.customPace("events") && !P.customPace("matters"), "back to the standard");
