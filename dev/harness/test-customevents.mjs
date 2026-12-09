import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const { preloadData, getEvents, getEvent, getStory } = await import(`${R}/content/data.js`);
await preloadData();
env.settings.set("seatAssignments", {});
env.settings.set("rollDice", false);
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const C = await import(`${R}/content/custom-events.js`);
const G = await import(`${R}/realm/gm.js`);
const S = await import(`${R}/realm/settlements.js`);
const RS = await import(`${R}/realm/resolve.js`);
const { getRealm } = await import(`${R}/realm/state.js`);
const { getKingdom } = await import(`${R}/realm/pf2e-kingdom.js`).catch(() => ({}));

const base = getEvents().length;
const blank = C.formFromEvent();
ok(blank.kind === "problem" && blank.weight === 0 && blank.results.success.story === "", "a blank form");

const bad = C.buildCustomEvent({ name: "", seat: "nobody", results: { success: { unrest: "lots" } } });
ok(!bad.ok && ["Name", "Seat", "Skill", "success.unrest"].every((p) => bad.problems.includes(p)), `a broken form says what's wrong (${bad.problems})`);
ok(!C.buildCustomEvent({ name: "x", seat: "viceroy", skill1: "trade", results: { success: { fame: "1d4" } } }).ok, "Fame takes a plain number, not dice");

const form = {
  name: "The Duke's Wedding", hook: "Lord Varn's daughter weds a Brevic noble, and the whole capital wants an invitation.",
  kind: "opportunity", seat: "emissary", skill1: "statecraft", skill2: "arts", mod: "1", weight: "2", placement: "settlement-capital", deadlineDays: "21",
  results: {
    criticalSuccess: { unrest: "-1d4", fame: "1", bp: "5", income: "", story: "The wedding of the decade, and everyone credits the crown." },
    success: { unrest: "-1", story: "A fine wedding. People talk about it for weeks." },
    failure: { story: "A dull affair." },
    criticalFailure: { unrest: "2", ruinType: "strife", ruinAmount: "1", gm: "The groom's family storms out: Brevoy is offended.", income: "-1", story: "A brawl at the feast. Brevoy is not amused." }
  }
};
const built = C.buildCustomEvent(form);
ok(built.ok, "a filled form builds an event");
const e = built.event;
ok(e.id.startsWith("custom-") && e.custom && e.seat === "emissary" && JSON.stringify(e.skill) === '["statecraft","arts"]' && e.mod === 1 && e.weight === 2, "name, desk, skills, difficulty and frequency kept");
ok(e.placement.type === "settlement" && e.placement.rule === "capital" && e.deadlineDays === 21, "placement and deadline kept");
ok(JSON.stringify(e.outcomes.criticalSuccess) === '[{"unrest":"-1d4"},{"fame":1},{"bp":5}]', `critical success effects (${JSON.stringify(e.outcomes.criticalSuccess)})`);
ok(JSON.stringify(e.outcomes.criticalFailure) === '[{"unrest":2},{"bpDice":-1},{"ruin":{"strife":1}},{"gm":"The groom\'s family storms out: Brevoy is offended."}]', `critical failure effects (${JSON.stringify(e.outcomes.criticalFailure)})`);
ok(e.outcomes.failure.length === 0, "a result with nothing filled in does nothing");

const round = C.buildCustomEvent(C.formFromEvent(e), e.id);
ok(round.ok && JSON.stringify(round.event) === JSON.stringify(e), "editing an event and saving it unchanged gives the same event");

await C.saveCustomEvent(e);
ok(getEvents().length === base + 1 && getEvent(e.id)?.name === "The Duke's Wedding", "saved: it joins the deck and can be looked up");
ok(getStory(e.id, "success") === "A fine wedding. People talk about it for weeks.", "its story lines go to chat");

await S.foundCapital({ name: "Monkeyton", userId: "gm" });
await G.gmAction({ op: "deckEvent", userId: "gm", eventId: e.id });
const card = getRealm().cards.find((c) => c.eventId === e.id);
ok(card && card.seat === "emissary" && card.target.settlement === "Monkeyton" && card.kind === "opportunity", "Pick an event puts it on the Emissary's desk, in the capital");
ok(Math.round((card.deadline - card.drawnAt) / 86400) === 21, "with its own deadline");

const before = { unrest: getRealm().kingdom?.unrest ?? null, strife: null };
await RS.recordOutcome(card.id, "criticalFailure");
const after = getRealm().cards.find((c) => c.id === card.id);
ok(after.status === "resolved" || after.outcome === "criticalFailure", `it resolves (${after.status})`);
ok(getRealm().gmTasks.some((t) => String(t.text ?? t.description ?? JSON.stringify(t)).includes("storms out")), "the GM note becomes a GM task");

const other = C.buildCustomEvent({ ...form, name: "Quiet one", weight: "0" }).event;
await C.saveCustomEvent(other);
ok(getEvents().find((x) => x.id === other.id)?.weight === 0, "frequency Never: weight 0, so the monthly draw never picks it");

await C.deleteCustomEvent(e.id);
ok(!getEvents().some((x) => x.id === e.id) && getEvents().some((x) => x.id === other.id), "delete removes only that one");
void before; void getKingdom;
