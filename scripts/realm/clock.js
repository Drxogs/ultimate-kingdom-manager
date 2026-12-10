import { HIRED_UPKEEP, MISSED_PROBLEM_POINTS, MODULE_ID, SEATS, SKILL_TO_STAT } from "../constants.js";
import { getCardEvent } from "../content/data.js";
import { getKingdom, isKingdomActive } from "../integrations/party.js";
import { getSetting, setSetting, SETTINGS } from "../settings.js";
import { drawMonthlyEvents, drawWeeklyMatter } from "./deck.js";
import { drawTroubles } from "./troubles.js";
import { drawAudience } from "./audiences.js";
import { announceCouncil } from "./council.js";
import { checkAmbitions } from "./ambitions.js";
import { checkWatchers, commitKingdomChanges } from "./effects.js";
import { addStatPoints, isHired, routinePoints, weeklyFoodShortfall, weeklyIncome } from "./rules.js";
import { addLog, getRealm, updateRealm } from "./state.js";
import { monthKey, sameMonthKind, secondsPerDay, weekNumber } from "./time.js";
import { syncPins } from "./pins.js";
import { resolveDue } from "./resolve.js";
import { advanceRankUps } from "./ranks.js";
import { isLeader } from "./leader.js";
import { adoptMapSettlements, hasCapital, settlementHex } from "./settlements.js";
import { kingdomPerks } from "./tracks.js";
import { applyEffects, EffectContext } from "./effects.js";
import { monthlyStanding, setUnrest } from "./standing.js";
import { customPace, isDue, takeDue } from "./pacing.js";
import { announceMonth } from "./month-card.js";
import { closeTurn } from "./turn.js";

const MAX_CATCH_UP_WEEKS = 26;
const MAX_MATTERS_PER_TICK = 2;

let running = false;

function inCombat() {
  return game.combats?.some((c) => c.started) ?? false;
}

let shownDay = null;
let redraw = null;

/** Days left on cards count down: redraw the manager for everyone when the day changes. */
function redrawOnNewDay() {
  const day = Math.floor(game.time.worldTime / secondsPerDay());
  if (day === shownDay) return;
  shownDay = day;
  clearTimeout(redraw);
  redraw = setTimeout(() => import("../apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.()), 300);
}

export function registerClock() {
  Hooks.on("updateWorldTime", () => {
    redrawOnNewDay();
    tick();
  });
  Hooks.on("deleteCombat", () => tick());
  Hooks.on("updateCombat", (combat, changes) => {
    if ("round" in changes && !combat.started) tick();
  });
}

/** Bring the realm up to the current world time. Safe to call at any moment. */
export async function tick() {
  if (running || !isLeader() || !isKingdomActive() || inCombat()) return;
  running = true;
  try {
    const clock = getSetting(SETTINGS.clock) ?? {};
    const week = weekNumber();
    const month = monthKey();

    // First run, or the month's key changed kind (an update): note where we are without turning a month.
    if (clock.week === undefined || clock.month === undefined || !sameMonthKind(clock.month, month)) {
      await setSetting(SETTINGS.clock, { week, month });
      return;
    }

    const weeks = Math.min(Math.max(0, week - clock.week), MAX_CATCH_UP_WEEKS);
    const newMonth = month !== clock.month;
    // A GM can draw events and desk matters on a rhythm of their own (see pacing.js).
    const paceDue = isDue(getRealm(), "events") || isDue(getRealm(), "matters");
    if (!weeks && !newMonth && !paceDue) {
      if (hasExpiring(getRealm())) await updateRealm((realm) => expireCards(realm));
      await resolveDue();
      await advanceRankUps();
      await checkAmbitions();
      await runWatchers();
      await adoptMapSettlements();
      await syncPins();
      return;
    }

    // Kingdom turns: last month's plans that were never submitted are rolled as last month's work.
    if (newMonth) await closeTurn();

    let drawn = [];
    let unrest = 0;
    await updateRealm((realm) => {
      const founded = hasCapital(realm);
      for (let i = 0; i < weeks; i++) unrest += runWeek(realm);
      expireCards(realm);
      const eventDraws = customPace("events") ? (founded ? takeDue(realm, "events") : 0) : newMonth && founded ? 1 : 0;
      for (let i = 0; i < eventDraws; i++) drawn.push(...drawMonthlyEvents(realm));
      if (newMonth && founded) drawn.push(...drawTroubles(realm, { hexOf: settlementHex }));
      if (newMonth && founded && getSetting(SETTINGS.audiences)) {
        const card = drawAudience(realm);
        if (card) drawn.push(card);
      }
      const matterDraws = customPace("matters") ? (founded ? takeDue(realm, "matters") : 0) : Math.min(weeks, MAX_MATTERS_PER_TICK);
      if (matterDraws && founded && getSetting(SETTINGS.deskMatters)) {
        for (let i = 0; i < matterDraws; i++) {
          const card = drawWeeklyMatter(realm);
          if (card) drawn.push(card);
        }
      }
    });
    await setSetting(SETTINGS.clock, { week, month });
    if (unrest) await addUnrest(unrest);
    if (newMonth && hasCapital()) await monthlyStanding();
    if (newMonth && hasCapital()) await monthlyTrackPerks();
    await resolveDue();
    await advanceRankUps();
    await checkAmbitions();
    await runWatchers();
    await adoptMapSettlements();
    await syncPins();

    if (newMonth && getSetting(SETTINGS.council)) await announceCouncil();
    if (newMonth && hasCapital()) await announceMonth(drawn).catch((err) => console.error(`${MODULE_ID} |`, err));
    if (newMonth) Hooks.callAll(`${MODULE_ID}.newMonth`, { month, drawn });
  } finally {
    running = false;
  }
}

async function runWatchers() {
  if (!(getRealm().watchers ?? []).length) return;
  let ctx = null;
  await updateRealm(async (realm) => {
    ctx = await checkWatchers(realm);
  });
  if (ctx) await commitKingdomChanges(ctx);
}

async function addUnrest(amount) {
  const kingdom = getKingdom();
  if (!kingdom) return;
  await setUnrest((kingdom.unrest?.value ?? 0) + amount);
}

/** One week of upkeep. Returns Unrest gained from food the treasury couldn't cover. */
function runWeek(realm) {
  let unrest = 0;
  const income = weeklyIncome(realm);
  const foodCost = Math.round(weeklyFoodShortfall(realm) * 0.5);
  realm.treasury += income.total;
  const hired = SEATS.filter((seat) => isHired(seat)).length;
  if (hired) {
    realm.treasury = Math.max(0, realm.treasury - hired * HIRED_UPKEEP);
    addLog(realm, { type: "hired-upkeep", amount: -hired * HIRED_UPKEEP });
  }
  addLog(realm, { type: "income", amount: income.total });

  if (foodCost > 0) {
    if (realm.treasury >= foodCost) {
      realm.treasury -= foodCost;
      addLog(realm, { type: "food", amount: -foodCost });
    } else {
      realm.treasury = 0;
      unrest += 1;
      addLog(realm, { type: "food-shortfall" });
    }
  }

  const level = getKingdom()?.level ?? 1;
  for (const statKey of Object.keys(realm.stats)) addStatPoints(realm, statKey, routinePoints(realm, statKey, level), level);
  // Academies, war colleges and the like add realm-stat points every week.
  for (const [statKey, n] of Object.entries(kingdomPerks(realm.settlements ?? []).points)) addStatPoints(realm, statKey, n, level);

  realm.incomeAdjustments = realm.incomeAdjustments
    .map((a) => ({ ...a, weeks: a.weeks - 1 }))
    .filter((a) => a.weeks > 0);
  realm.consumptionAdjustments = realm.consumptionAdjustments
    .map((c) => ({ ...c, weeks: c.weeks - 1 }))
    .filter((c) => c.weeks > 0);
  return unrest;
}

function isExpiring(card, now) {
  if (!["open", "assigned"].includes(card.status) || card.deadline > now) return false;
  // A card planned for the turn is rolled when its time runs out instead (see resolveDue).
  if (card.status === "assigned" && card.waitsForTurn) return false;
  return !(card.status === "assigned" && card.workUntil && card.workUntil <= card.deadline);
}

function hasExpiring(realm) {
  const now = game.time.worldTime;
  return realm.cards.some((card) => isExpiring(card, now));
}

const KEEP_CLOSED_DAYS = 60;

function expireCards(realm) {
  const now = game.time.worldTime;
  const cutoff = now - KEEP_CLOSED_DAYS * secondsPerDay();
  realm.cards = realm.cards.filter((c) => !c.resolvedAt || c.pendingEffects || ["open", "assigned", "escalated", "rolled"].includes(c.status) || c.resolvedAt > cutoff);
  realm.timedModifiers = realm.timedModifiers.filter((m) => m.expires > now);
  realm.fortunes = realm.fortunes.filter((f) => f.expires > now && f.uses > 0);
  // Ticked-off GM tasks stay a month, then go.
  realm.gmTasks = realm.gmTasks.filter((t) => !t.done || now - (t.created ?? 0) < 30 * secondsPerDay());
  for (const card of realm.cards) {
    if (!isExpiring(card, now)) continue;

    const event = getCardEvent(card);
    card.status = "expired";
    card.resolvedAt = now;
    if (card.kind === "audience") {
      card.outcome = "failure";
      card.pendingEffects = true;
    }
    if (card.kind === "problem") {
      card.outcome = "failure";
      card.pendingEffects = true;
      const stat = SKILL_TO_STAT[(event?.skill ?? [])[0]];
      if (stat) realm.stats[stat].points = Math.max(0, realm.stats[stat].points + MISSED_PROBLEM_POINTS);
    }
    addLog(realm, { type: "card-expired", card: card.id, seat: card.seat, text: card.name, kind: card.kind });
  }
}

/** Each month: cathedrals, magistrates and the like calm the realm or wear down its Ruin. */
export async function monthlyTrackPerks() {
  const perks = kingdomPerks(getRealm().settlements ?? []).monthly;
  const effects = [];
  if (perks.unrest) effects.push({ unrest: perks.unrest });
  const ruin = Object.fromEntries(Object.entries(perks.ruin).filter(([, n]) => n));
  if (Object.keys(ruin).length) effects.push({ ruin });
  if (!effects.length) return;
  let ctx = null;
  await updateRealm(async (realm) => {
    ctx = new EffectContext({ realm, card: null, event: null });
    await applyEffects(ctx, effects);
    addLog(realm, { type: "track-monthly", text: ctx.lines.join("; ") });
  });
  if (ctx) await commitKingdomChanges(ctx);
}
