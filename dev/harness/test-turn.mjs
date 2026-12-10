import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
env.settings.set("seatAssignments", { viceroy: { companion: "ekundayo" }, emissary: {} });
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const deck = await import(`${R}/realm/deck.js`);
const RS = await import(`${R}/realm/resolve.js`);
const T = await import(`${R}/realm/turn.js`);
const royal = await import(`${R}/realm/royal.js`);

// Four viceroy cards and a ruler for the royal powers.
const vic = [];
await updateRealm((r) => {
  r.settlements = [{ id: "c", name: "Cap", type: "village", capital: true, buildings: [] }];
  r.kingdom.ruler = "Actor.wes";
  for (let i = 0; i < 200 && vic.length < 4; i++) {
    const c = deck.drawWeeklyMatter(r);
    if (c?.seat === "viceroy") vic.push(c);
  }
});
const skill = (c) => RS.cardStage(c).skills[0];
const card = (id) => getRealm().cards.find((c) => c.id === id);
ok(vic.length === 4 && T.turnOn(), "kingdom turns are on by default");

// Planning: delegating waits for the turn.
let r = await RS.assignCard({ cardId: vic[0].id, type: "advisor", skill: skill(vic[0]), userId: "gm" });
ok(r.ok && r.turn === "waits" && card(vic[0].id).status === "assigned" && card(vic[0].id).waitsForTurn && card(vic[0].id).workUntil == null, "a card delegated while the council plans waits for the turn");
r = await RS.assignCard({ cardId: vic[1].id, type: "advisor", skill: skill(vic[1]), userId: "gm" });
ok(!r.ok && r.reason === "Busy", "the advisor can't take a second card the same turn");
env.advance(1);
const { resolveDue } = RS;
await resolveDue();
ok(card(vic[0].id).status === "assigned", "time passing doesn't roll a planned card: it waits for the turn");

// Ready ticks are saved, and unticking sticks (the realm saves by merging).
await T.setTurnReady({ seat: "viceroy", ready: true, userId: "gm" });
await T.setTurnReady({ seat: "viceroy", ready: false, userId: "gm" });
ok(T.currentTurn().ready.viceroy === false, "a desk can be marked ready and unmarked");

// Hold Court while planning.
r = await royal.royalCourt({ userId: "gm" });
ok(r.ok, "the ruler can hold court while the council plans");

// Submit.
const before = env.messages.length;
r = await T.submitTurn({ userId: "gm" });
ok(r.ok && card(vic[0].id).status === "rolled", "submitting the turn rolls every planned card at once");
ok(T.currentTurn().submitted && T.spentThisTurn(getRealm(), "seat:viceroy"), "the turn is in and the advisor has acted this month");
const said = env.messages.slice(before).find((m) => m.content.includes("The council has decided"))?.content ?? "";
ok(!!said && !said.includes("undefined") && !said.includes("{"), "chat says the council has decided, naming the month");
r = await T.submitTurn({ userId: "gm" });
ok(!r.ok && r.reason === "TurnSubmitted", "the turn can't be submitted twice in a month");

// After the turn.
r = await RS.assignCard({ cardId: vic[1].id, type: "advisor", skill: skill(vic[1]), userId: "gm" });
ok(!r.ok && r.reason === "Spent", "after the turn, an advisor who acted can't take another card this month");
r = await RS.assignCard({ cardId: vic[1].id, type: "pc", actorUuid: "Actor.wes", skill: skill(vic[1]), personalSkill: "survival", userId: "gm" });
ok(r.ok && r.turn === "now" && card(vic[1].id).status === "rolled", "after the turn, someone who hasn't acted handles a new card on the spot");
r = await RS.assignCard({ cardId: vic[2].id, type: "pc", actorUuid: "Actor.wes", skill: skill(vic[2]), personalSkill: "survival", userId: "gm" });
ok(!r.ok && r.reason === "Spent", "and then they're done for the month too");
r = await royal.royalCourt({ userId: "gm" });
ok(!r.ok && r.reason === "AfterTurn", "Hold Court can't be used after the turn is in");

// A new month: everyone is free again, and last month's unsubmitted plans are rolled.
await RS.acceptRoll(vic[0].id);
await RS.acceptRoll(vic[1].id);
env.advance(35);
ok(!T.currentTurn().submitted && !T.spentThisTurn(getRealm(), "seat:viceroy"), "a new month starts a fresh turn: everyone can act again");
r = await RS.assignCard({ cardId: vic[2].id, type: "advisor", skill: skill(vic[2]), userId: "gm" });
ok(r.ok && r.turn === "waits", "and cards wait for the new turn");
env.advance(35);
await T.closeTurn();
ok(card(vic[2].id).status === "rolled", "plans never submitted are rolled when the month ends");
ok(!T.spentThisTurn(getRealm(), "seat:viceroy"), "without counting against the new month");

// Unassigning before the turn frees the worker.
await RS.acceptRoll(vic[2].id);
r = await RS.assignCard({ cardId: vic[3].id, type: "advisor", skill: skill(vic[3]), userId: "gm" });
await RS.unassignCard({ cardId: vic[3].id, userId: "gm" });
ok(card(vic[3].id).status === "open" && !card(vic[3].id).waitsForTurn && !RS.busyWith(getRealm(), "seat:viceroy"), "calling a planned card back frees the advisor");

// Turns off: the old way, worked on the clock.
env.settings.set("kingdomTurn", false);
r = await RS.assignCard({ cardId: vic[3].id, type: "advisor", skill: skill(vic[3]), userId: "gm" });
ok(r.ok && !r.turn && card(vic[3].id).workUntil > env.time, "with turns off, a delegated card is worked on the clock as before");

// A planned card that runs out of time before the turn is rolled, not lost.
env.settings.set("kingdomTurn", true);
let spare;
await updateRealm((r) => { for (let i = 0; i < 200 && !spare; i++) { const c = deck.drawWeeklyMatter(r); if (c?.seat === "emissary") spare = c; } });
r = await RS.assignCard({ cardId: spare.id, type: "advisor", skill: skill(spare), userId: "gm" });
await updateRealm((rr) => { rr.cards.find((c) => c.id === spare.id).deadline = env.time - 1; });
await RS.resolveDue();
ok(r.ok && card(spare.id).status === "rolled", "a planned card whose time runs out before the turn is rolled then, not lost");
