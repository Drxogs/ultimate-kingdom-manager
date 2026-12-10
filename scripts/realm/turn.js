/**
 * The kingdom turn. Once a month the council plans: each advisor and each character takes on at most one
 * card. When the table is ready the ruler (or the GM) submits the turn and every planned card is rolled at
 * once; the results wait on the cards to be accepted, rerolled or decreed. Cards that come in after the turn
 * is submitted are handled on the spot by whoever hasn't acted yet. Projects and rank-ups keep their own build
 * time. Planned cards still waiting when the month ends are rolled then.
 */
import { MODULE_ID } from "../constants.js";
import { getKingdom } from "../integrations/party.js";
import { getSetting, SETTINGS } from "../settings.js";
import { isLeader } from "./leader.js";
import { addLog, getRealm, updateRealm } from "./state.js";
import { formatDate, monthKey, secondsPerDay } from "./time.js";

const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

const setting = (key, fallback) => {
  try {
    return getSetting(key) ?? fallback;
  } catch {
    return fallback;
  }
};

/** Whether the table plays in kingdom turns (Module Settings; on by default). */
export function turnOn() {
  return setting(SETTINGS.turn, true) !== false;
}

/** This month's turn, read-only: a fresh one when the stored turn is from another month. */
export function currentTurn(realm = getRealm(), month = monthKey()) {
  const t = realm.turn;
  if (t?.month === month) return { submitted: false, ready: {}, spent: [], ...t };
  return { month, submitted: false, ready: {}, spent: [] };
}

/** Inside a realm change: this month's turn, started fresh if the stored one is from another month. */
export function turnFor(realm, month = monthKey()) {
  if (realm.turn?.month !== month) realm.turn = { month, submitted: false, ready: {}, spent: [] };
  realm.turn.ready ??= {};
  realm.turn.spent ??= [];
  return realm.turn;
}

/** Whether a card waits for the turn: desk cards do; projects keep their build time. */
export function turnCard(card) {
  return turnOn() && card?.kind !== "project" && !card?.project;
}

/** Whether a worker (an advisor "seat:x" or a character's uuid) has already acted this month. */
export function spentThisTurn(realm, key) {
  return !!key && turnOn() && currentTurn(realm).spent.includes(key);
}

/** Inside a realm change: mark a worker as having acted this month. */
export function spendWorker(realm, key, month = monthKey()) {
  if (!key || !turnOn()) return;
  const turn = turnFor(realm, month);
  if (!turn.spent.includes(key)) turn.spent = [...turn.spent, key];
}

/** Who may submit the turn: the GM, or the ruler's player unless the GM keeps the button. */
export async function canSubmitTurn(user, realm = getRealm()) {
  if (user?.isGM) return true;
  if (setting(SETTINGS.turnGmOnly, false)) return false;
  const { canUseRoyal } = await import("./royal.js");
  return canUseRoyal(user, realm);
}

/** Tick or untick a desk as ready. Runs on the leader GM. */
export async function setTurnReady({ seat, ready, userId }) {
  const user = game.users.get(userId) ?? game.user;
  const { canActForSeat } = await import("./resolve.js");
  if (!turnOn()) return { ok: false, reason: "NoTurn" };
  if (!canActForSeat(user, seat)) return { ok: false, reason: "NotYourSeat" };
  if (currentTurn().submitted) return { ok: false, reason: "TurnSubmitted" };
  await updateRealm((realm) => {
    // False, not deleted: the realm is saved by merging, so a deleted key would come back.
    turnFor(realm).ready = { ...turnFor(realm).ready, [seat]: !!ready };
  });
  return { ok: true };
}

/** The cards planned this turn and still waiting for it. */
export function waitingCards(realm = getRealm()) {
  return realm.cards.filter((c) => c.status === "assigned" && c.waitsForTurn);
}

/** Submit the turn: settle the council's votes and roll every planned card. Runs on the leader GM. */
export async function submitTurn({ userId }) {
  const user = game.users.get(userId) ?? game.user;
  if (!turnOn()) return { ok: false, reason: "NoTurn" };
  if (!(await canSubmitTurn(user))) return { ok: false, reason: "NotRuler" };
  if (currentTurn().submitted) return { ok: false, reason: "TurnSubmitted" };

  const { councilVotes, settleVotes } = await import("./council.js");
  if (councilVotes()) await settleVotes();

  const planned = waitingCards().map((c) => c.id);
  const days = Math.max(0, ...waitingCards().map((c) => c.workDays ?? 0));
  await updateRealm((realm) => {
    const turn = turnFor(realm);
    turn.submitted = true;
    turn.submittedAt = game.time.worldTime;
    for (const card of realm.cards) if (planned.includes(card.id)) card.waitsForTurn = false;
    addLog(realm, { type: "turn", text: game.i18n.format("UKM.Turn.Log", { n: planned.length }) });
  });

  // A table that wants time to pass for the work moves the clock by the longest job (GM setting).
  if (setting(SETTINGS.turnClock, false) && days > 0) await game.time.advance(days * secondsPerDay());

  const { rollCard } = await import("./resolve.js");
  for (const id of planned) await rollCard(id);
  await announceTurn(planned.length);
  return { ok: true, notice: game.i18n.format("UKM.Turn.Submitted", { n: planned.length }) };
}

/** At the turn of the month: anything planned but never submitted is rolled now, as last month's work. */
export async function closeTurn() {
  if (!isLeader() || !turnOn()) return;
  const planned = waitingCards().map((c) => c.id);
  if (!planned.length) return;
  await updateRealm((realm) => {
    for (const card of realm.cards) if (planned.includes(card.id)) card.waitsForTurn = false;
  });
  const { rollCard } = await import("./resolve.js");
  for (const id of planned) await rollCard(id, { spend: false });
}

function monthOf(date) {
  return String(date).match(/^\d+\s+([^\d\s]+)/)?.[1] ?? String(date);
}

async function announceTurn(n) {
  const i18n = game.i18n;
  const month = esc(monthOf(formatDate(game.time.worldTime)));
  await ChatMessage.create({
    speaker: { alias: getKingdom()?.name || i18n.localize("UKM.Manager.Unnamed") },
    content: `<div class="ukm-chat ukm-month"><h3><i class="fa-solid fa-chess-rook"></i> ${i18n.localize("UKM.Turn.ChatTitle")}</h3><p>${i18n.format(n === 1 ? "UKM.Turn.ChatTextOne" : n ? "UKM.Turn.ChatText" : "UKM.Turn.ChatNone", { n, month })}</p><button type="button" class="ukm-month-open" data-ukm-open="desks"><i class="fa-solid fa-chess-rook"></i> ${i18n.localize("UKM.Month.Open")}</button></div>`,
    flags: { [MODULE_ID]: { turn: true } }
  });
}

/** The turn bar on the Desks tab. desks: [{ seat, label }] for the desks shown. */
export function turnView(user, realm, desks, { canAct, canSubmit, canCourt }) {
  if (!turnOn()) return null;
  const turn = currentTurn(realm);
  const month = monthOf(formatDate(game.time.worldTime));
  const waiting = waitingCards(realm).length;
  const list = desks.map((d) => ({ seat: d.seat, label: d.label, ready: !!turn.ready?.[d.seat], canToggle: !turn.submitted && canAct(d.seat) }));
  return {
    submitted: turn.submitted,
    title: game.i18n.format(turn.submitted ? "UKM.Turn.DoneTitle" : "UKM.Turn.PlanTitle", { month }),
    text: game.i18n.format(turn.submitted ? "UKM.Turn.DoneText" : "UKM.Turn.PlanText", { n: waiting }),
    desks: list,
    waiting,
    allReady: list.every((d) => d.ready),
    canSubmit: !turn.submitted && canSubmit,
    canCourt: !turn.submitted && canCourt
  };
}
