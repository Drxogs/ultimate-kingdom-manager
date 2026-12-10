import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
env.settings.set("seatAssignments", {}); env.settings.set("levelGravity", 1); env.settings.set("costGradient", {});
env.settings.set("clock", {}); env.settings.set("council", true);
// Four players with characters, plus the GM.
for (const id of ["p1", "p2", "p3", "p4"]) globalThis.game.users.push({ id, name: id, isGM: false, character: { name: `PC ${id}` }, getFlag: () => null });
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const C = await import(`${R}/realm/council.js`);
await updateRealm((r) => { r.settlements = [{ id: "cap", name: "Tatzleford", type: "village", capital: true, buildings: [] }]; r.treasury = 100; });
const propose = async () => { await C.proposeProject({ type: "claim-hex", hexKey: "1003", userId: "gm" }); return C.proposals().filter((p) => p.status === "open").at(-1); };

ok(!C.councilVotes() && C.councilSize() === 4, "off by default; four players on the council");
env.settings.set("councilVote", true);
ok(C.councilVotes(), "switched on in Setup");

let p = await propose();
await C.voteProposal({ proposalId: p.id, vote: 1, userId: "p1" });
await C.voteProposal({ proposalId: p.id, vote: 1, userId: "p2" });
ok(C.proposals().find((x) => x.id === p.id).status === "open", "2 of 4 for (plus the proposer's own vote) isn't yet a majority of the players");
await C.voteProposal({ proposalId: p.id, vote: 1, userId: "p3" });
ok(C.proposals().find((x) => x.id === p.id).status === "funded" && getRealm().treasury < 100, "3 of 4 for: funded at once, paid from the treasury");
ok(env.messages.at(-1)?.content.includes("The council votes"), "chat says the council decided, not the ruler");

p = await propose();
for (const u of ["p1", "p2", "p3"]) await C.voteProposal({ proposalId: p.id, vote: -1, userId: u });
ok(C.proposals().find((x) => x.id === p.id).status === "rejected", "3 of 4 against: turned down at once");

const tie = await propose();
await C.voteProposal({ proposalId: tie.id, vote: 1, userId: "p1" });
await C.voteProposal({ proposalId: tie.id, vote: -1, userId: "p2" });
await C.voteProposal({ proposalId: tie.id, vote: -1, userId: "gm" });
const more = await propose();
await C.voteProposal({ proposalId: more.id, vote: 1, userId: "p1" });
await C.voteProposal({ proposalId: more.id, vote: -1, userId: "p4" });
await C.voteProposal({ proposalId: more.id, vote: 1, userId: "p2" });
await C.announceCouncil();
ok(C.proposals().find((x) => x.id === tie.id).status === "open", "at the month's meeting a tie waits another month");
ok(C.proposals().find((x) => x.id === more.id).status === "funded", "and most votes wins");

const pr = await propose();
const asPlayer = await C.fundProposal({ proposalId: pr.id, userId: "p1" });
ok(asPlayer.ok === false, "with the council voting, nobody funds a proposal by themselves");
const asGm = await C.fundProposal({ proposalId: pr.id, userId: "gm" });
ok(asGm.ok !== false, "the GM can still overrule");
env.settings.set("councilVote", false);
