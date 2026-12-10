import { MODULE_ID } from "../constants.js";
import { getStoryEvents } from "../content/data.js";
import { getKingdom, getPlayerCharacters, getUnrest } from "../integrations/party.js";
import { applyEffects, commitKingdomChanges, describeEffects, EffectContext } from "./effects.js";
import { addLog, getRealm, newId, updateRealm } from "./state.js";
import { announceAnarchy, inAnarchy, setUnrest } from "./standing.js";
import { monthKey, secondsPerDay } from "./time.js";
import { kingdomPerks } from "./tracks.js";
import { currentTurn, turnOn } from "./turn.js";

/*
 * The ruler is a title, not a seat: the GM names one player character king or queen in Setup.
 * The ruler has three powers, each usable once a month, and may hold one-use favours that cards
 * hand out. Any user who owns the ruler's character can use them; so can the GM.
 */

export const ROYAL_POWERS = ["decree", "court", "charge"];

const loc = (key, data) => (data ? game.i18n.format(`UKM.Royal.${key}`, data) : game.i18n.localize(`UKM.Royal.${key}`));
const esc = (s) => Handlebars.escapeExpression(s ?? "");

export function rulerUuid(realm = getRealm()) {
  return realm.kingdom?.ruler ?? null;
}

export function rulerActor(realm = getRealm()) {
  const uuid = rulerUuid(realm);
  return uuid ? fromUuidSync(uuid) : null;
}

export function rulerName(realm = getRealm()) {
  return rulerActor(realm)?.name ?? null;
}

/** The ruler's player (anyone who owns the ruler's character). */
export function isRuler(user = game.user, realm = getRealm()) {
  const actor = rulerActor(realm);
  return !!actor && !!user && actor.testUserPermission?.(user, "OWNER") === true;
}

export function canUseRoyal(user = game.user, realm = getRealm()) {
  return !!user?.isGM || isRuler(user, realm);
}

/** Uses of each power a month. (A Palace will add one in stage 3.) */
/** Each power once a month; a Palace adds one more. */
export function usesPerMonth(realm = getRealm()) {
  return 1 + kingdomPerks(realm.settlements ?? []).royalExtra;
}

export function usesLeft(power, realm = getRealm()) {
  const state = realm.royal;
  const used = state?.month === monthKey() ? state.used?.[power] ?? 0 : 0;
  return Math.max(0, usesPerMonth(realm) - used);
}

/** Inside a realm change: spend a use, or return false if there's none left this month. */
export function spendUse(realm, power) {
  realm.royal ??= { month: null, used: {}, favours: [] };
  if (realm.royal.month !== monthKey()) {
    realm.royal.month = monthKey();
    realm.royal.used = {};
  }
  if (usesLeft(power, realm) < 1) return false;
  realm.royal.used[power] = (realm.royal.used[power] ?? 0) + 1;
  return true;
}

export function favours(realm = getRealm()) {
  return realm.royal?.favours ?? [];
}

/** Inside a realm change: give the ruler a one-use favour (from a card's outcome). */
export function grantFavour(realm, favour, from = "") {
  realm.royal ??= { month: null, used: {}, favours: [] };
  const record = { id: newId(), name: favour.name ?? loc("Favour"), text: favour.text ?? "", effects: favour.effects ?? [], from, granted: game.time.worldTime };
  realm.royal.favours.push(record);
  return record;
}

function speaker() {
  return { alias: getKingdom()?.name || game.i18n.localize("UKM.Manager.Unnamed") };
}

async function announce(title, text, lines = []) {
  const list = lines.length ? `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>` : "";
  await ChatMessage.create({ speaker: speaker(), content: `<div class="ukm-chat ukm-royal"><h3><i class="fa-solid fa-crown"></i> ${esc(title)}</h3><p>${esc(text)}</p>${list}</div>` });
}

/** With kingdom turns, Hold Court and Royal Charge are chosen while the council plans, not after the turn. */
export function afterTurn(realm = getRealm()) {
  return turnOn() && currentTurn(realm).submitted;
}

function who(userId) {
  return game.users.get(userId) ?? game.user;
}

/** Royal Court calms the realm by 1, or by 2 while it's in anarchy. */
export function courtCalm() {
  return inAnarchy() ? 2 : 1;
}

/** Royal Court: the ruler holds court in the capital and the realm calms down. */
export async function royalCourt({ userId }) {
  const user = who(userId);
  if (!canUseRoyal(user)) return { ok: false, reason: "NotRuler" };
  if (!rulerUuid()) return { ok: false, reason: "NoRuler" };
  if (afterTurn()) return { ok: false, reason: "AfterTurn" };
  let spent = false;
  await updateRealm((realm) => {
    spent = spendUse(realm, "court");
    if (spent) addLog(realm, { type: "royal", text: loc("CourtName") });
  });
  if (!spent) return { ok: false, reason: "NoRoyalUse" };
  const calm = courtCalm();
  await setUnrest(getUnrest() - calm);
  await announce(loc("CourtName"), loc("CourtChat", { ruler: rulerName() ?? "", n: calm }));
  return { ok: true };
}

/** Royal Charge: the ruler urges a project on; it finishes a week sooner. */
export async function royalCharge({ cardId, userId }) {
  const user = who(userId);
  if (!canUseRoyal(user)) return { ok: false, reason: "NotRuler" };
  const card = getRealm().cards.find((c) => c.id === cardId);
  if (!card || card.kind !== "project" || card.status !== "assigned" || !card.workUntil) return { ok: false, reason: "NotWorking" };
  if (afterTurn()) return { ok: false, reason: "AfterTurn" };
  let spent = false;
  await updateRealm((realm) => {
    const target = realm.cards.find((c) => c.id === cardId);
    if (!target?.workUntil) return;
    spent = spendUse(realm, "charge");
    if (!spent) return;
    target.workUntil = Math.max(game.time.worldTime, target.workUntil - 7 * secondsPerDay());
    addLog(realm, { type: "royal", text: `${loc("ChargeName")}: ${target.name}` });
  });
  if (!spent) return { ok: false, reason: "NoRoyalUse" };
  await announce(loc("ChargeName"), loc("ChargeChat", { ruler: rulerName() ?? "", project: card.name }));
  // If that brought it due, it finishes now rather than at the next tick.
  const { resolveDue } = await import("./resolve.js");
  await resolveDue();
  return { ok: true };
}

/** Spend one of the ruler's favours. */
export async function useFavour({ favourId, userId }) {
  const user = who(userId);
  if (!canUseRoyal(user)) return { ok: false, reason: "NotRuler" };
  let ctx = null;
  let used = null;
  await updateRealm(async (realm) => {
    const list = realm.royal?.favours ?? [];
    used = list.find((f) => f.id === favourId);
    if (!used) return;
    realm.royal.favours = list.filter((f) => f.id !== favourId);
    ctx = new EffectContext({ realm, card: null, event: null, source: used.name });
    await applyEffects(ctx, used.effects ?? []);
    for (const task of ctx.gmTasks) realm.gmTasks.push(task);
    addLog(realm, { type: "royal", text: `${loc("FavourUsed")}: ${used.name}` });
  });
  if (!ctx || !used) return { ok: false, reason: "NoFavour" };
  await commitKingdomChanges(ctx);
  await announce(used.name, loc("FavourChat", { ruler: rulerName() ?? "" }), ctx.lines);
  Hooks.callAll(`${MODULE_ID}.refresh`);
  return { ok: true };
}

/** What a favour will do, for its button's tooltip. */
export function favourPreview(favour) {
  const effects = describeEffects(favour.effects ?? []).join("; ");
  return [favour.text, effects].filter(Boolean).join(" ");
}

/*
 * The last resort: in anarchy the ruler can give up the crown to another player character.
 * The people take it as a fresh start: Unrest falls to 0 and every problem on the desks is
 * dropped, except the adventure's story events. It costs all Fame, the crown's favours and this
 * month's royal powers, and a ruler who stepped down can't be crowned again for a year.
 */

/** How long a ruler who stepped down waits before they can be crowned again. */
export const RECROWN_DAYS = 365;

function stepDowns(realm) {
  // Older saves kept only the uuid; those count as long ago.
  return (realm.kingdom?.formerRulers ?? []).map((f) => (typeof f === "string" ? { uuid: f, at: null } : f));
}

/** The characters who could take the crown if the ruler stepped down now. */
export function heirs(realm = getRealm()) {
  const since = game.time.worldTime - RECROWN_DAYS * secondsPerDay();
  const barred = new Set(stepDowns(realm).filter((f) => f.at != null && f.at > since).map((f) => f.uuid));
  const ruler = rulerUuid(realm);
  return getPlayerCharacters().filter((a) => a.uuid !== ruler && !barred.has(a.uuid));
}

const LIVE = ["open", "assigned", "rolled", "escalated"];

/** Drop every problem on the desks except the adventure's story events. Returns how many. */
export function clearProblems(realm) {
  const story = new Set(getStoryEvents().map((e) => e.id));
  let cleared = 0;
  for (const card of realm.cards ?? []) {
    if (card.kind !== "problem" || story.has(card.eventId) || !LIVE.includes(card.status)) continue;
    card.status = "resolved";
    card.outcome = "dismissed";
    card.resolvedAt = game.time.worldTime;
    card.assignee = null;
    card.pendingEffects = false;
    realm.consumptionAdjustments = (realm.consumptionAdjustments ?? []).filter((c) => c.until !== card.id);
    cleared++;
  }
  // Follow-ups still waiting to land (a plague's spread) go with them.
  realm.scheduled = (realm.scheduled ?? []).filter((entry) => story.has(entry.eventId));
  return cleared;
}

export function canAbdicate(user = game.user, realm = getRealm()) {
  return !!rulerUuid(realm) && inAnarchy() && canUseRoyal(user, realm) && heirs(realm).length > 0;
}

export async function abdicate({ heirUuid, userId }) {
  const user = who(userId);
  if (!rulerUuid()) return { ok: false, reason: "NoRuler" };
  if (!canUseRoyal(user)) return { ok: false, reason: "NotRuler" };
  if (!inAnarchy()) return { ok: false, reason: "NotAnarchy" };
  const heir = heirs().find((a) => a.uuid === heirUuid);
  if (!heir) return { ok: false, reason: "NoHeir" };
  const old = rulerName() ?? "";
  const unrest = getUnrest();
  let cleared = 0;
  await updateRealm((realm) => {
    realm.kingdom.formerRulers = [...stepDowns(realm).filter((f) => f.uuid !== realm.kingdom.ruler), { uuid: realm.kingdom.ruler, at: game.time.worldTime }];
    cleared = clearProblems(realm);
    realm.royal ??= { month: null, used: {}, favours: [] };
    realm.royal.month = monthKey();
    realm.royal.used = Object.fromEntries(ROYAL_POWERS.map((p) => [p, usesPerMonth(realm)]));
    realm.royal.favours = [];
    addLog(realm, { type: "royal", text: loc("AbdicateLog", { old, heir: heir.name }) });
  });
  await getKingdom().update({ ruler: heir.uuid, "unrest.value": 0, "resources.fame.value": 0 });
  await announceAnarchy();
  await announce(loc("AbdicateTitle"), loc("AbdicateChat", { old, heir: heir.name, unrest, cleared }));
  Hooks.callAll(`${MODULE_ID}.refresh`);
  return { ok: true };
}
