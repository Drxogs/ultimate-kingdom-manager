import { canUseRoyal } from "./royal.js";
import { MODULE_ID } from "../constants.js";
import { getProject } from "../content/data.js";
import { getKingdom } from "../integrations/party.js";
import { developmentQuote, isHexProject, projectQuote, projectTargets, signatureForSeat, startProject } from "./projects.js";
import { canActForSeat } from "./resolve.js";
import { addLog, getRealm, newId, updateRealm } from "./state.js";
import { secondsPerDay } from "./time.js";
import { isLeader } from "./leader.js";
import { getSetting, SETTINGS } from "../settings.js";

/** True when the council's vote decides proposals instead of the ruler (Setup). */
export function councilVotes() {
  try {
    return !!getSetting(SETTINGS.councilVote);
  } catch {
    return false;
  }
}

/** The players who sit on the council: every non-GM user with a character. */
export function councilSize() {
  return Math.max(1, game.users.filter((u) => !u.isGM && u.character).length);
}

/** For and against. With the council deciding, only the players' votes count, not the GM's. */
export function tally(p) {
  const counts = (id) => !councilVotes() || !game.users.get(id)?.isGM;
  const votes = Object.entries(p?.votes ?? {}).filter(([id]) => counts(id)).map(([, v]) => v);
  return { yes: votes.filter((v) => v > 0).length, no: votes.filter((v) => v < 0).length };
}

const KEEP_DAYS = 60;

export function proposals(realm = getRealm()) {
  return realm.council?.proposals ?? [];
}

/** Put a project before the council instead of paying for it straight away. */
export async function proposeProject(request) {
  const user = game.users.get(request.userId) ?? game.user;
  const def = getProject(request.type);
  if (!def) return { ok: false, reason: "Unknown" };
  if (def.id === "develop-settlement") return proposeDevelopment(def, request, user);
  const seatDef = def.signature ? signatureForSeat(def.seat) : def;
  if (!seatDef?.seat || !canActForSeat(user, seatDef.seat)) return { ok: false, reason: "NotYourSeat" };
  const targets = projectTargets(seatDef);
  const target = isHexProject(seatDef) ? targets[0] : targets.find((t) => t.hexKey === (request.hexKey ?? null));
  if (!target) return { ok: false, reason: "NoTarget" };
  const quote = projectQuote(seatDef, target);
  const where = String(request.where ?? "").trim().slice(0, 80);
  const settlementName = String(request.settlementName ?? "").trim().slice(0, 60);
  const label = settlementName || where || target.label;

  await updateRealm((realm) => {
    realm.council ??= { proposals: [] };
    realm.council.proposals.push({
      id: newId(),
      request: { type: request.type, hexKey: request.hexKey ?? null, camp: request.camp ?? null, where, settlementId: request.settlementId ?? null, settlementName, waterside: !!request.waterside },
      name: label ? `${seatDef.name}: ${label}` : seatDef.name,
      seat: seatDef.seat,
      cost: quote.cost,
      days: quote.days,
      by: user.id,
      byName: user.character?.name ?? user.name,
      votes: { [user.id]: 1 },
      created: game.time.worldTime,
      status: "open"
    });
    addLog(realm, { type: "proposal", seat: seatDef.seat, text: label ? `${seatDef.name}: ${label}` : seatDef.name });
  });
  return { ok: true };
}

/** A settlement track's next stage, put to the council. */
async function proposeDevelopment(def, request, user) {
  const q = developmentQuote(request.settlementId, request.track);
  if (!q.settlement || !q.track) return { ok: false, reason: "NoTarget" };
  if (!canActForSeat(user, q.track.seat)) return { ok: false, reason: "NotYourSeat" };
  if (q.blocked) return { ok: false, reason: `Track${q.blocked}`, data: { level: q.level ?? "" } };
  const name = game.i18n.format("UKM.Track.CardName", { track: q.track.name, stage: q.def.name, settlement: q.settlement.name });
  await updateRealm((realm) => {
    realm.council ??= { proposals: [] };
    realm.council.proposals.push({
      id: newId(),
      request: { type: def.id, settlementId: q.settlement.id, track: q.track.id },
      name,
      seat: q.track.seat,
      cost: q.cost,
      days: q.days,
      by: user.id,
      byName: user.character?.name ?? user.name,
      votes: { [user.id]: 1 },
      created: game.time.worldTime,
      status: "open"
    });
    addLog(realm, { type: "proposal", seat: q.track.seat, text: name });
  });
  return { ok: true };
}

export async function voteProposal({ proposalId, vote, userId }) {
  const user = game.users.get(userId);
  if (!user) return { ok: false, reason: "Unknown" };
  await updateRealm((realm) => {
    const p = realm.council?.proposals?.find((x) => x.id === proposalId && x.status === "open");
    if (!p) return;
    if (p.votes[user.id] === vote) delete p.votes[user.id];
    else p.votes[user.id] = vote > 0 ? 1 : -1;
  });
  // With the council deciding, a proposal is settled as soon as most of the council agrees.
  if (councilVotes()) {
    const p = proposals().find((x) => x.id === proposalId && x.status === "open");
    const { yes, no } = tally(p);
    const half = councilSize() / 2;
    if (p && yes > half) return decideByVote(p);
    if (p && no > half) {
      await settle(p.id, "rejected");
      return { ok: true };
    }
  }
  return { ok: true };
}

/** The council voted it through: start it, unless the treasury can't pay, in which case it stays open. */
async function decideByVote(p) {
  const result = await fundProposal({ proposalId: p.id, userId: null, byVote: true });
  if (!result.ok && result.reason) {
    ui.notifications?.warn(game.i18n.format("UKM.Council.VotedButCannot", { name: p.name }));
    return { ok: true };
  }
  return result;
}

/** The ruler (or the GM) decides which proposals the crown funds; with the council voting, only the GM can overrule it. */
function canDecide(user) {
  if (councilVotes()) return !!user?.isGM;
  return canUseRoyal(user);
}

/** The Ruler funds a proposal: it starts as if its seat had started it. */
export async function fundProposal({ proposalId, userId, byVote = false }) {
  const user = game.users.get(userId) ?? game.user;
  if (!byVote && !canDecide(user)) return { ok: false, reason: "NotRuler" };
  const p = proposals().find((x) => x.id === proposalId && x.status === "open");
  if (!p) return { ok: false, reason: "Unknown" };
  if (p.request?.type === "service") {
    const { performService } = await import("./services.js");
    const done = await performService({ serviceId: p.request.serviceId, details: p.request.details });
    if (!done.ok) return done;
    await settle(proposalId, "funded");
    return done;
  }
  const result = await startProject({ ...p.request, userId: p.by }, { canActForSeat: () => true });
  if (!result.ok) return result;
  await settle(proposalId, "funded");
  return result;
}

export async function rejectProposal({ proposalId, userId }) {
  const user = game.users.get(userId) ?? game.user;
  const p = proposals().find((x) => x.id === proposalId && x.status === "open");
  if (!p) return { ok: false, reason: "Unknown" };
  if (!canDecide(user) && p.by !== user.id) return { ok: false, reason: "NotRuler" };
  await settle(proposalId, p.by === user.id && !canDecide(user) ? "withdrawn" : "rejected");
  return { ok: true };
}

async function settle(proposalId, status) {
  const proposal = proposals().find((x) => x.id === proposalId);
  await updateRealm((realm) => {
    const p = realm.council?.proposals?.find((x) => x.id === proposalId);
    if (!p) return;
    p.status = status;
    p.settled = game.time.worldTime;
    const cutoff = game.time.worldTime - KEEP_DAYS * secondsPerDay();
    realm.council.proposals = realm.council.proposals.filter((x) => x.status === "open" || (x.settled ?? 0) > cutoff);
    addLog(realm, { type: `proposal-${status}`, seat: p.seat, text: p.name });
  });
  if (!proposal || status === "withdrawn") return;
  // The decision is announced to the table: the crown's, or the council's own vote.
  const { rulerName } = await import("./royal.js");
  const esc = Handlebars.escapeExpression;
  const { yes, no } = tally(proposal);
  const key = `${status === "funded" ? "DecisionFunded" : "DecisionRejected"}${councilVotes() ? "Vote" : ""}`;
  await ChatMessage.create({
    speaker: { alias: getKingdom()?.name || game.i18n.localize("UKM.Manager.Unnamed") },
    content: `<div class="ukm-chat ukm-royal"><h3><i class="fa-solid fa-crown"></i> ${esc(game.i18n.localize(`UKM.Council.${key}Title`))}</h3><p>${game.i18n.format(`UKM.Council.${key}`, {
      ruler: esc(rulerName() ?? game.i18n.localize("UKM.Royal.TheCrown")),
      name: esc(proposal.name),
      cost: proposal.cost,
      yes,
      no
    })}</p></div>`
  });
}

/** At the turn of the month, remind the table what's waiting on the council. */
/** The council's meeting settles every proposal someone voted on: most votes wins, a tie waits. */
export async function settleVotes() {
  for (const p of proposals().filter((x) => x.status === "open")) {
    const { yes, no } = tally(p);
    if (yes > no) await decideByVote(p);
    else if (no > yes) await settle(p.id, "rejected");
  }
}

export async function announceCouncil() {
  if (!isLeader()) return;
  // With the council deciding, the month's meeting settles the votes (with kingdom turns, submitting the turn does too).
  if (councilVotes()) await settleVotes();
  const open = proposals().filter((p) => p.status === "open");
  const kingdom = getKingdom();
  const list = open.map((p) => `<li>${Handlebars.escapeExpression(p.name)} — ${p.cost} BP</li>`).join("");
  await ChatMessage.create({
    speaker: { alias: kingdom?.name || game.i18n.localize("UKM.Manager.Unnamed") },
    content: `<div class="ukm-chat"><h3>${game.i18n.localize("UKM.Council.MeetsTitle")}</h3><p>${game.i18n.format(open.length ? "UKM.Council.MeetsWaiting" : "UKM.Council.MeetsEmpty", {
      count: open.length,
      bp: getRealm().treasury
    })}</p>${list ? `<ul>${list}</ul>` : ""}</div>`
  });
  Hooks.callAll(`${MODULE_ID}.councilMeets`, open);
}
