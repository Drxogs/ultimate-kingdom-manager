import { KINGDOM_SKILLS, MODULE_ID, REALM_STATS, RUINS, SEATS, STAT_ALIASES } from "../constants.js";

/*
 * The GM's own kingdom events. They're kept in a world setting in the same shape as the module's events,
 * so they're drawn each month, can be put on a desk from the GM tab, and resolve like any other card.
 * Each result can do the things the module applies by itself (Unrest, Fame, BP, income, Ruin), add a
 * task for the GM for anything else, and tell chat what happened.
 */
export const CUSTOM_EVENTS = "customEvents";
/** The list as it was before the last bulk change (an import or Remove all), for Undo. */
export const CUSTOM_EVENTS_BACKUP = "customEventsBackup";
export const DEGREES = ["criticalSuccess", "success", "failure", "criticalFailure"];
export const PLACEMENTS = {
  kingdom: { type: "kingdom" },
  "settlement-random": { type: "settlement", rule: "random" },
  "settlement-largest": { type: "settlement", rule: "largest" },
  "settlement-smallest": { type: "settlement", rule: "smallest" },
  "settlement-capital": { type: "settlement", rule: "capital" },
  "hex-claimed": { type: "hex", rule: "claimed-outside-influence" },
  "hex-frontier": { type: "hex", rule: "unclaimed-adjacent" }
};
export const WEIGHTS = [0, 1, 2, 3, 4, 5];
/** What a bonus or penalty can be to: a realm stat (all its skills), one skill, or every event check. */
export const BONUS_TARGETS = [...Object.keys(REALM_STATS), ...KINGDOM_SKILLS, "events"];
/** Goods an event can hand over (sold at once for BP): food, luxuries, or building materials. */
export const GOODS = ["food", "luxuries", "commodities"];
/** Every field a result has in the form and the sheet, empty. */
export const EMPTY_RESULT = { unrest: "", fame: "", bp: "", income: "", ruinType: "", ruinAmount: "", ruin2Type: "", ruin2Amount: "", bonus: "", bonusTo: "", bonusDays: "", foodBill: "", foodBillDays: "", goodsKind: "", goods: "", gm: "", story: "" };
export const MODS = [-2, -1, 0, 1, 2, 3];
const DICE = /^[+-]?\d*d\d+$/i;

export function getCustomEvents() {
  try {
    const list = game.settings.get(MODULE_ID, CUSTOM_EVENTS);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** A number or a dice expression ("2", "-1", "1d4", "-1d6"); anything else is nothing. */
export function amount(value) {
  const text = String(value ?? "").trim().replace(/\s+/g, "");
  if (!text || text === "0" || text === "+0" || text === "-0") return null;
  if (/^[+-]?\d+$/.test(text)) return Number(text);
  if (DICE.test(text)) return text.replace(/^\+/, "").toLowerCase();
  return undefined;
}

/**
 * Turn the form's fields into an event, or say what's wrong. form.results[degree] has unrest, fame,
 * bp, income, ruinType, ruinAmount, gm and story.
 */
export function buildCustomEvent(form, id = null) {
  const problems = [];
  const name = String(form.name ?? "").trim().slice(0, 80);
  if (!name) problems.push("Name");
  const seat = SEATS.includes(form.seat) ? form.seat : null;
  if (!seat) problems.push("Seat");
  const skill = [form.skill1, form.skill2].filter((s, i, all) => KINGDOM_SKILLS.includes(s) && all.indexOf(s) === i);
  if (!skill.length) problems.push("Skill");
  const placementKey = PLACEMENTS[form.placement] ? form.placement : "kingdom";
  const mod = MODS.includes(Number(form.mod)) ? Number(form.mod) : 0;
  const weight = WEIGHTS.includes(Number(form.weight)) ? Number(form.weight) : 0;
  const deadlineDays = Math.min(120, Math.max(7, Math.round(Number(form.deadlineDays) || 30)));

  const outcomes = {};
  const stories = {};
  for (const degree of DEGREES) {
    const r = form.results?.[degree] ?? {};
    const effects = [];
    for (const [field, key] of [["unrest", "unrest"], ["fame", "fame"], ["bp", "bp"], ["income", "bpDice"]]) {
      const value = amount(r[field]);
      if (value === undefined) problems.push(`${degree}.${field}`);
      else if (value !== null) {
        if (key === "fame" && typeof value !== "number") problems.push(`${degree}.${field}`);
        else effects.push({ [key]: value });
      }
    }
    // Ruin: up to two kinds, in one effect.
    const ruin = {};
    for (const [type, amt] of [[r.ruinType, r.ruinAmount], [r.ruin2Type, r.ruin2Amount]]) {
      const n = Math.round(Number(amt) || 0);
      if (RUINS.includes(type) && n) ruin[type] = (ruin[type] ?? 0) + n;
    }
    if (Object.keys(ruin).length) effects.push({ ruin });
    // A bonus (or penalty) to a stat, a skill or every event check, for some days.
    const bonus = Math.round(Number(r.bonus) || 0);
    if (String(r.bonus ?? "").trim()) {
      if (!bonus || Math.abs(bonus) > 5 || !BONUS_TARGETS.includes(r.bonusTo)) problems.push(`${degree}.bonus`);
      else effects.push({ modifier: { type: "circumstance", value: bonus, selector: [r.bonusTo], days: Math.min(365, Math.max(1, Math.round(Number(r.bonusDays) || 30))) } });
    }
    // The settlements' food bill goes up (or down) for some days.
    const bill = amount(r.foodBill);
    if (bill === undefined) problems.push(`${degree}.foodBill`);
    else if (bill !== null) effects.push({ consumption: bill, days: Math.min(365, Math.max(7, Math.round(Number(r.foodBillDays) || 30))) });
    // Goods handed over, sold at once.
    const goods = amount(r.goods);
    if (goods === undefined || (goods !== null && !GOODS.includes(r.goodsKind))) problems.push(`${degree}.goods`);
    else if (goods !== null) effects.push({ [r.goodsKind]: goods });
    const gm = String(r.gm ?? "").trim();
    if (gm) effects.push({ gm });
    outcomes[degree] = effects;
    const story = String(r.story ?? "").trim();
    if (story) stories[degree] = story;
  }

  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    event: {
      id: id ?? `custom-${foundry.utils.randomID(10)}`,
      custom: true,
      name,
      hook: String(form.hook ?? "").trim(),
      kind: form.kind === "opportunity" ? "opportunity" : "problem",
      seat,
      skill,
      mod,
      weight,
      traits: [form.kind === "opportunity" ? "beneficial" : "dangerous"],
      placement: { ...PLACEMENTS[placementKey] },
      placementKey,
      deadlineDays,
      outcomes,
      stories
    }
  };
}

/**
 * Split a result's effects into the ones the form and the sheet can show ("easy") and the rest ("locked":
 * a stock event's special effects, kept as they are when it's edited). An effect is easy when it is exactly
 * one of the shapes buildCustomEvent writes, and the only one of its kind in the result.
 */
export function splitEffects(effects) {
  const easy = [];
  const locked = [];
  const seen = new Set();
  const isAmount = (v) => typeof v === "number" || (typeof v === "string" && DICE.test(v));
  const shape = (e) => {
    const keys = Object.keys(e);
    if (keys.length === 1 && ["unrest", "fame", "bp", "bpDice"].includes(keys[0]) && isAmount(e[keys[0]])) return keys[0];
    if (keys.length === 1 && keys[0] === "gm" && typeof e.gm === "string") return "gm";
    if (keys.length === 1 && keys[0] === "ruin" && e.ruin && Object.keys(e.ruin).length <= 2 && Object.entries(e.ruin).every(([t, n]) => RUINS.includes(t) && Number.isInteger(n))) return "ruin";
    if (keys.length === 1 && keys[0] === "modifier") {
      const m = e.modifier;
      const sel = [m?.selector].flat();
      if (m && ["circumstance", undefined].includes(m.type) && Number.isInteger(m.value) && sel.length === 1 && BONUS_TARGETS.concat(["loyalty", "stability"]).includes(sel[0])) return "modifier";
    }
    if (keys.every((k) => k === "consumption" || k === "days") && isAmount(e.consumption)) return "consumption";
    if (keys.length === 1 && GOODS.includes(keys[0]) && isAmount(e[keys[0]])) return "goods";
    return null;
  };
  for (const effect of effects ?? []) {
    const s = effect && typeof effect === "object" ? shape(effect) : null;
    if (s && !seen.has(s)) {
      seen.add(s);
      easy.push(effect);
    } else locked.push(effect);
  }
  return { easy, locked };
}

/** The form's fields for an event (to edit it), or a blank form. */
export function formFromEvent(event = null) {
  const results = {};
  for (const degree of DEGREES) {
    const r = { ...EMPTY_RESULT, story: event?.stories?.[degree] ?? "" };
    const { easy, locked } = splitEffects(event?.outcomes?.[degree] ?? []);
    for (const effect of easy) {
      if ("unrest" in effect) r.unrest = String(effect.unrest);
      if ("fame" in effect) r.fame = String(effect.fame);
      if ("bp" in effect) r.bp = String(effect.bp);
      if ("bpDice" in effect) r.income = String(effect.bpDice);
      if ("gm" in effect) r.gm = effect.gm;
      if (effect.ruin) {
        const [[t1, n1] = [], [t2, n2] = []] = Object.entries(effect.ruin);
        r.ruinType = t1 ?? "";
        r.ruinAmount = n1 ?? "";
        r.ruin2Type = t2 ?? "";
        r.ruin2Amount = n2 ?? "";
      }
      if (effect.modifier) {
        r.bonus = String(effect.modifier.value);
        const to = [effect.modifier.selector].flat()[0] ?? "";
        r.bonusTo = STAT_ALIASES[to] ?? to;
        r.bonusDays = String(effect.modifier.days ?? 30);
      }
      if ("consumption" in effect) {
        r.foodBill = String(effect.consumption);
        r.foodBillDays = String(effect.days ?? 30);
      }
      for (const g of GOODS) if (g in effect) {
        r.goodsKind = g;
        r.goods = String(effect[g]);
      }
    }
    r.locked = locked;
    results[degree] = r;
  }
  return {
    name: event?.name ?? "",
    hook: event?.hook ?? "",
    kind: event?.kind ?? "problem",
    seat: event?.seat ?? "",
    skill1: event?.skill?.[0] ?? "",
    skill2: event?.skill?.[1] ?? "",
    mod: event?.mod ?? 0,
    weight: event?.weight ?? 0,
    placement: event?.placementKey ?? "kingdom",
    deadlineDays: event?.deadlineDays ?? 30,
    results
  };
}

export async function saveCustomEvent(event) {
  const list = getCustomEvents().filter((e) => e.id !== event.id);
  list.push(event);
  list.sort((a, b) => a.name.localeCompare(b.name));
  await game.settings.set(MODULE_ID, CUSTOM_EVENTS, list);
}

export async function deleteCustomEvent(id) {
  await game.settings.set(MODULE_ID, CUSTOM_EVENTS, getCustomEvents().filter((e) => e.id !== id));
}

/** What Undo would put back, if anything: { what, count, time, events }. */
export function getCustomBackup() {
  try {
    const backup = game.settings.get(MODULE_ID, CUSTOM_EVENTS_BACKUP);
    return backup?.events ? backup : null;
  } catch {
    return null;
  }
}

async function replaceAll(events, what, count) {
  await game.settings.set(MODULE_ID, CUSTOM_EVENTS_BACKUP, { what, count, time: Date.now(), events: getCustomEvents() });
  await game.settings.set(MODULE_ID, CUSTOM_EVENTS, [...events].sort((a, b) => a.name.localeCompare(b.name)));
}

/**
 * Add imported events. One with the same name as an event already there (any letter case) replaces it and
 * keeps its id, so cards already on a desk still find it. Returns how many were added and replaced.
 */
export function mergeImported(existing, imported) {
  const byName = new Map(existing.map((e) => [e.name.trim().toLowerCase(), e]));
  let replaced = 0;
  for (const event of imported) {
    const key = event.name.trim().toLowerCase();
    const old = byName.get(key);
    if (old) replaced++;
    byName.set(key, old ? { ...event, id: old.id } : event);
  }
  return { events: [...byName.values()], added: imported.length - replaced, replaced };
}

export async function importCustomEvents(imported) {
  const merged = mergeImported(getCustomEvents(), imported);
  await replaceAll(merged.events, "import", imported.length);
  return merged;
}

export async function removeAllCustomEvents() {
  await replaceAll([], "removeAll", getCustomEvents().length);
}

/** Put the list back as it was before the last import or Remove all. */
export async function undoCustomBulk() {
  const backup = getCustomBackup();
  if (!backup) return false;
  await game.settings.set(MODULE_ID, CUSTOM_EVENTS, backup.events);
  await game.settings.set(MODULE_ID, CUSTOM_EVENTS_BACKUP, {});
  return true;
}
