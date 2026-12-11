import { MODULE_ID, REALM_STATS } from "../constants.js";
import { getProject, getProjects, getSeatAbility, getTrack } from "../content/data.js";
import {
  getAllHexStates,
  getClaimedHexes,
  getHexDefinitions,
  getZone,
  hasFeature,
  hasMap,
  mapSource,
  ourMapIsCopy
} from "../integrations/map.js";
import { countProject } from "../integrations/nomap.js";
import { getKingdom, getPartyLevel } from "../integrations/party.js";
import { getSetting, SETTINGS } from "../settings.js";
import { neighbors } from "./deck.js";
import { attitudeAtLeast, seatCompanionId, weeklyIncome } from "./rules.js";
import { addLog, getRealm, newId, updateRealm } from "./state.js";
import { syncPins } from "./pins.js";
import { monthKey, secondsPerDay } from "./time.js";
import { applyTrackStage, hasCapital, newSettlement, settlementHex, settlements, trackBlockedBy } from "./settlements.js";
import { discountHere, kingdomPerks, nextStep } from "./tracks.js";

const NEVER = 3650;
const CAMPS = ["quarry", "mine", "lumber"];
const CAMP_FOR_COMMODITY = { stone: "quarry", ore: "mine", lumber: "lumber" };
const SETTLEMENT_TYPES = ["village", "town", "city", "metropolis"];

function definitions() {
  return new Map(getHexDefinitions().map((h) => [h.key, h]));
}

export function hexLabel(hexKey, defs = definitions()) {
  const n = Number(hexKey);
  const coords = Number.isInteger(n) ? `${Math.floor(n / 1000)}.${n % 1000}` : hexKey;
  const zone = getZone(defs.get(hexKey)?.zone);
  return zone ? `${zone.label} ${coords}, ${game.i18n.localize("UKM.Manager.Level").toLowerCase()} ${zone.level}` : coords;
}

/**
 * Work far above the party's level costs more and takes longer; settled,
 * safe land is cheaper. Returns a multiplier for both.
 */
export function gradientFactor(hexKey, defs = definitions()) {
  const zone = getZone(defs.get(hexKey)?.zone);
  if (!zone) return 1;
  const g = getSetting(SETTINGS.costGradient) ?? {};
  const delta = zone.level - getPartyLevel();
  if (delta <= -2) return 1 + (g.below ?? -0.25);
  if (delta >= 3) return 1 + (g.plusThree ?? 1);
  if (delta === 2) return 1 + (g.plusTwo ?? 0.5);
  return 1 + (g.near ?? 0);
}

/** Hex projects go wherever the party tells the GM; the module only checks one is possible. */
export function isHexProject(def) {
  return !["none", "settlement"].includes(def?.target);
}

const PARTY_PICKS = { hexKey: null, label: "", factor: 1 };

/** Where a project of this kind could go right now. */
export function projectTargets(def, realm = getRealm()) {
  if (isHexProject(def)) {
    if (!hasMap()) return [PARTY_PICKS];
    return possibleHexes(def, realm).length ? [PARTY_PICKS] : [];
  }
  if (!hasMap()) return def.target === "none" ? [PARTY_PICKS] : [];
  return possibleHexes(def, realm);
}

function possibleHexes(def, realm) {
  const defs = definitions();
  const claimed = getClaimedHexes();
  const isSettlement = (h) => SETTLEMENT_TYPES.some((t) => hasFeature(h, t));
  let hexes = [];

  switch (def.target) {
    case "frontier": {
      const claimedKeys = new Set(claimed.map((h) => h.key));
      // A hex scene of the GM's own has no zones: every hex on the scene next to the kingdom is open.
      const open = mapSource() === "ours" && !ourMapIsCopy();
      const known = new Map(getAllHexStates().map((h) => [h.key, h]));
      const keys = new Set();
      for (const hex of claimed) {
        for (const n of neighbors(hex.key)) {
          const def = defs.get(n);
          if (!claimedKeys.has(n) && (def ? def.zone !== "NA" : open)) keys.add(n);
        }
      }
      hexes = [...keys].map((key) => known.get(key) ?? { key });
      break;
    }
    case "claimed-no-road":
      hexes = claimed.filter((h) => !hasFeature(h, "road"));
      break;
    case "claimed-no-farm":
      hexes = claimed.filter((h) => !hasFeature(h, "farmland") && !isSettlement(h));
      break;
    case "claimed-not-fortified": {
      const fortified = new Set(realm.fortified ?? []);
      hexes = claimed.filter((h) => !fortified.has(h.key));
      break;
    }
    case "claimed-no-camp":
      hexes = claimed.filter((h) => !h.camp && !isSettlement(h));
      break;
    case "none":
      return [{ hexKey: null, label: "", factor: 1 }];
    case "settlement":
      return [];
    case "claimed-no-settlement":
      hexes = claimed.filter((h) => !isSettlement(h));
      break;
    default:
      hexes = [];
  }

  return hexes
    .map((h) => {
      const factor = gradientFactor(h.key, defs);
      const commodity = h.commodity ?? null;
      return {
        hexKey: h.key,
        commodity,
        label: `${hexLabel(h.key, defs)}${commodity ? ` · ${game.i18n.localize(`UKM.Project.Commodity.${commodity}`)}` : ""}`,
        factor
      };
    })
    .sort((a, b) => a.factor - b.factor || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

function baseCost(def) {
  return Math.max(2, Math.round(weeklyIncome(getRealm()).base * (def.costWeeks ?? 1)));
}

/** BP cost and working days for a project at a target. */
export function projectQuote(def, target) {
  const factor = target?.factor ?? 1;
  if (def.target === "none") return { cost: def.costBP || (def.costWeeks ? baseCost(def) : 0), days: def.workDays ?? 7 };
  return { cost: Math.max(1, Math.round(baseCost(def) * factor)), days: Math.max(3, Math.round(def.workDays * factor)) };
}

/** The seat's special ability, when a friendly companion advises it, and whether it's usable now. */
export function signatureForSeat(seat, realm = getRealm()) {
  const companionId = seatCompanionId(seat);
  const def = companionId ? getSeatAbility(seat, companionId) : null;
  if (!def) return null;
  if (!attitudeAtLeast(companionId, "friendly")) return null;
  const readyAt = realm.cooldowns?.[def.id] ?? 0;
  const busy = realm.cards.some((c) => c.eventId === `project:${def.id}` && ["open", "assigned", "rolled"].includes(c.status));
  return { ...def, seat, readyAt, available: !busy && readyAt <= game.time.worldTime };
}

function onCooldown(def, realm) {
  if (!def.cooldownDays) return false;
  return (realm.cooldowns?.[def.id] ?? 0) > game.time.worldTime ||
    realm.cards.some((c) => c.eventId === `project:${def.id}` && ["open", "assigned", "rolled"].includes(c.status));
}

export function projectsForSeat(seat, realm = getRealm()) {
  // Settlements are developed from the Settlements tab, not from a desk's project list.
  const list = getProjects().filter((p) => p.seat === seat && p.target !== "settlement" && !onCooldown(p, realm));
  const signature = signatureForSeat(seat);
  if (signature?.available) list.push(signature);
  return list;
}

/* ---------- Starting and finishing ---------- */

/**
 * Pay for a project and put it on its seat's desk, ready to hand to the
 * advisor or a PC like any other card.
 * request: { type, hexKey, camp, where, settlementName, waterside, userId }
 */
export async function startProject(request, { canActForSeat }) {
  const user = game.users.get(request.userId) ?? game.user;
  let def = getProject(request.type);
  if (def?.signature) {
    const usable = signatureForSeat(def.seat);
    if (!usable?.available) return { ok: false, reason: "NotReady" };
    def = usable;
  }
  if (!def) return { ok: false, reason: "Unknown" };
  if (def.id === "develop-settlement") return startDevelopment(def, request, user, { canActForSeat });
  if (failedThisMonth(def.id)) return { ok: false, reason: "FailedThisMonth", data: { name: def.name } };
  if (!canActForSeat(user, def.seat)) return { ok: false, reason: "NotYourSeat" };

  const realm = getRealm();
  if (!hasCapital(realm) && !def.signature) return { ok: false, reason: "NoCapital" };
  const targets = projectTargets(def, realm);
  const target = isHexProject(def) ? targets[0] : targets.find((t) => t.hexKey === (request.hexKey ?? null));
  if (!target) return { ok: false, reason: "NoTarget" };
  let founding = null;
  if (def.id === "found-settlement") {
    const name = String(request.settlementName ?? "").trim().slice(0, 60);
    if (!name) return { ok: false, reason: "NoName" };
    if (settlements(realm).some((s) => s.name.toLowerCase() === name.toLowerCase())) return { ok: false, reason: "NameTaken" };
    founding = { name, waterside: !!request.waterside };
  }
  let camp = null;
  if (def.id === "establish-work-site") {
    camp = CAMPS.includes(request.camp) ? request.camp : CAMP_FOR_COMMODITY[target.commodity] ?? "lumber";
  }
  const where = isHexProject(def) ? String(request.where ?? "").trim().slice(0, 80) : "";
  const quote = projectQuote(def, target);
  const off = projectDiscount(null, realm);
  if (off && quote.cost) quote.cost = Math.max(1, Math.round(quote.cost * (1 - off / 100)));
  if (realm.treasury < quote.cost) return { ok: false, reason: "TooPoor", data: { cost: quote.cost } };

  const now = game.time.worldTime;
  const label = founding ? founding.name : where || target.label;
  const name = label ? `${def.name}: ${label}` : def.name;
  await updateRealm((r) => {
    r.treasury -= quote.cost;
    const card = {
      id: newId(),
      eventId: `project:${def.id}`,
      tier: null,
      matter: false,
      name,
      kind: "project",
      seat: def.seat,
      stage: 0,
      status: "open",
      drawnAt: now,
      deadline: now + NEVER * secondsPerDay(),
      target: { hexKey: target.hexKey, settlement: target.settlement ?? null, settlementId: target.settlementId ?? null, hidden: false },
      revealed: true,
      assignee: null,
      workUntil: null,
      months: 1,
      noteId: null,
      project: {
        type: def.id,
        cost: quote.cost,
        days: quote.days,
        camp,
        where,
        commodity: target.commodity ?? null,
        founding,
        by: user.id
      }
    };
    if (def.signature || def.cooldownDays) {
      r.cooldowns ??= {};
      r.cooldowns[def.id] = now + (def.cooldownDays ?? 30) * secondsPerDay();
    }
    r.cards.push(card);
    addLog(r, { type: "project-start", card: card.id, seat: def.seat, text: card.name, amount: -quote.cost });
  });
  await syncPins();
  return { ok: true, cost: quote.cost };
}

/** What the GM needs to do on the map once a project succeeds. On the kingdom's own map, how to do it there. */
function mapTask(card) {
  const task = mapTaskText(card);
  if (!task || mapSource() !== "ours") return task;
  const how = card.project.type === "claim-hex" ? "UKM.Map.TaskOursClaim" : "UKM.Map.TaskOursOther";
  return `${task} ${game.i18n.localize(how)}`;
}

function mapTaskText(card) {
  const p = card.project;
  const where = card.target?.hexKey
    ? hexLabel(card.target.hexKey)
    : p.where
      ? game.i18n.format("UKM.Project.PartyWhere", { where: p.where })
      : game.i18n.localize("UKM.Project.PartyHex");
  switch (p.type) {
    case "claim-hex":
      return game.i18n.format("UKM.Project.Task.claim", { where });
    case "build-road":
      return game.i18n.format("UKM.Project.Task.road", { where });
    case "establish-farmland":
      return game.i18n.format("UKM.Project.Task.farm", { where });
    case "establish-work-site":
      return game.i18n.format("UKM.Project.Task.camp", { where, camp: game.i18n.localize(`UKM.Project.Camp.${p.camp}`).toLowerCase() });
    case "fortify-hex":
      return game.i18n.format(card.target?.hexKey ? "UKM.Project.Task.fortify" : "UKM.Project.Task.fortifyPick", { where });
    case "found-settlement":
      return game.i18n.format("UKM.Project.Task.settlement", { name: p.founding?.name ?? "", where });
    default:
      return null;
  }
}

/** Percent off projects: a settlement's workshops, and a Foundry anywhere in the kingdom. */
export function projectDiscount(settlement = null, realm = getRealm()) {
  const all = kingdomPerks(settlements(realm)).discountAll;
  return Math.min(50, (settlement ? discountHere(settlement) : 0) + all);
}

/** Is a track already being worked on in this settlement? */
export function trackUnderway(settlementId, trackId, realm = getRealm()) {
  return realm.cards.some((c) => c.project?.track?.id === trackId && c.project.track.settlementId === settlementId && ["open", "assigned", "rolled", "escalated"].includes(c.status));
}

/** What building a track's next stage would cost here, or why it can't be built. */
export function developmentQuote(settlementId, trackId, realm = getRealm()) {
  const settlement = settlements(realm).find((s) => s.id === settlementId);
  const track = getTrack(trackId);
  if (!settlement || !track) return { blocked: "Unknown" };
  const step = nextStep(settlement, track.id, { kingdomLevel: getKingdom()?.level ?? 1, others: settlements(realm), working: trackUnderway(settlement.id, track.id, realm) });
  if (step.blocked) return { ...step, settlement, track };
  const stoppedBy = trackBlockedBy(realm, settlement, track.id);
  if (stoppedBy) return { ...step, blocked: "Event", event: stoppedBy, settlement, track };
  const cost = Math.max(1, Math.round(step.bp * (1 - projectDiscount(settlement, realm) / 100)));
  return { ...step, cost, settlement, track };
}

/**
 * Develop a settlement: build a track's next stage. The track's seat runs it, with that stat's skills.
 * request: { settlementId, track, userId }
 */
async function startDevelopment(def, request, user, { canActForSeat }) {
  const realm = getRealm();
  if (!hasCapital(realm)) return { ok: false, reason: "NoCapital" };
  const step = developmentQuote(request.settlementId, request.track, realm);
  const { settlement, track } = step;
  if (!settlement || !track) return { ok: false, reason: "NoTarget" };
  if (!canActForSeat(user, track.seat)) return { ok: false, reason: "NotYourSeat" };
  if (failedThisMonth(def.id, realm, { settlementId: settlement.id, id: track.id })) {
    return { ok: false, reason: "TrackFailedThisMonth", data: { track: track.name, settlement: settlement.name } };
  }
  if (step.blocked) return { ok: false, reason: `Track${step.blocked}`, data: { level: step.level ?? "", event: step.event ?? "" } };
  const cost = step.cost;
  if (realm.treasury < cost) return { ok: false, reason: "TooPoor", data: { cost } };
  const now = game.time.worldTime;
  const skills = REALM_STATS[track.stat]?.skills ?? def.skill;
  await updateRealm((r) => {
    r.treasury -= cost;
    r.cards.push({
      id: newId(),
      eventId: `project:${def.id}`,
      tier: null,
      matter: false,
      name: game.i18n.format("UKM.Track.CardName", { track: track.name, stage: step.def.name, settlement: settlement.name }),
      kind: "project",
      seat: track.seat,
      stage: 0,
      status: "open",
      drawnAt: now,
      deadline: now + NEVER * secondsPerDay(),
      target: { hexKey: settlementHex(settlement), settlement: settlement.name, settlementId: settlement.id, hidden: false },
      revealed: true,
      assignee: null,
      workUntil: null,
      months: 1,
      noteId: null,
      project: { type: def.id, cost, days: step.days, track: { id: track.id, stage: step.stage, name: step.def.name, settlementId: settlement.id, skills }, by: user.id }
    });
    addLog(r, { type: "project-started", seat: track.seat, text: `${track.name}: ${step.def.name} (${settlement.name})` });
  });
  return { ok: true, cost, days: step.days };
}

/** Called from the effects engine when a project's check succeeds. */
export function completeProject(ctx) {
  const card = ctx.card;
  if (!card?.project) return;
  // Map-free: the kingdom's own counts go up, and there's nothing for the GM to mark.
  const counted = mapSource() === "none" && countProject(ctx.realm, card.project);
  if (counted) ctx.note(game.i18n.localize(`UKM.Map.Counted.${card.project.type}`));
  const task = counted || (mapSource() === "none" && card.project.type === "found-settlement") ? null : mapTask(card);
  if (task) ctx.gmTask(task);
  if (card.project.type === "fortify-hex" && card.target?.hexKey) {
    ctx.realm.fortified ??= [];
    ctx.realm.fortified.push(card.target.hexKey);
  }
  if (card.project.track) {
    const t = card.project.track;
    applyTrackStage(ctx.realm, t.settlementId, t.id, t.stage, ctx);
  }
  if (card.project.founding) {
    ctx.realm.settlements ??= [];
    if (!ctx.realm.settlements.some((s) => s.name.toLowerCase() === card.project.founding.name.toLowerCase())) {
      ctx.realm.settlements.push(newSettlement(card.project.founding));
      ctx.realm.settlementsStarted = true;
      ctx.note(game.i18n.format("UKM.Settlement.Founded", { name: card.project.founding.name }));
    }
  }
  ctx.realm.projectRecord ??= {};
  ctx.realm.projectRecord[card.project.type] = (ctx.realm.projectRecord[card.project.type] ?? 0) + 1;
  ctx.note(game.i18n.localize("UKM.Project.Done"));
  Hooks.callAll(`${MODULE_ID}.projectComplete`, { card });
}

/** The GM marks a hex fortified (or not) from the Kingmaker hex panel. */
export async function setFortified(hexKey, on) {
  const key = String(hexKey);
  await updateRealm((realm) => {
    const list = new Set(realm.fortified ?? []);
    if (on) list.add(key);
    else list.delete(key);
    realm.fortified = [...list];
  });
}

export function isFortified(hexKey, realm = getRealm()) {
  return (realm.fortified ?? []).includes(String(hexKey));
}

/**
 * What a failure holds back for the rest of the month: that kind of project, or for a settlement upgrade,
 * that track in that settlement only.
 */
export function failureKey(type, track = null) {
  return track?.settlementId && track?.id ? `${type}:${track.settlementId}:${track.id}` : type;
}

/** Whether this project (or this settlement's track) failed this month: it can be tried again next month. */
export function failedThisMonth(type, realm = getRealm(), track = null) {
  return realm.failedProjects?.[failureKey(type, track)] === monthKey();
}

export function refundProject(ctx, share) {
  const cost = ctx.card?.project?.cost ?? 0;
  const amount = Math.floor(cost * share);
  if (!amount) return;
  ctx.realm.treasury += amount;
  ctx.note(game.i18n.format("UKM.Project.Refund", { amount }));
}
