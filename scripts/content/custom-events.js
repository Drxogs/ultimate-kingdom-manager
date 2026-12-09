import { KINGDOM_SKILLS, MODULE_ID, RUINS, SEATS } from "../constants.js";

/*
 * The GM's own kingdom events. They're kept in a world setting in the same shape as the module's events,
 * so they're drawn each month, can be put on a desk from the GM tab, and resolve like any other card.
 * Each result can do the things the module applies by itself (Unrest, Fame, BP, income, Ruin), add a
 * task for the GM for anything else, and tell chat what happened.
 */
export const CUSTOM_EVENTS = "customEvents";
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
export const WEIGHTS = [0, 1, 2, 3, 5];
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
    const ruinAmount = Math.round(Number(r.ruinAmount) || 0);
    if (RUINS.includes(r.ruinType) && ruinAmount) effects.push({ ruin: { [r.ruinType]: ruinAmount } });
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

/** The form's fields for an event (to edit it), or a blank form. */
export function formFromEvent(event = null) {
  const results = {};
  for (const degree of DEGREES) {
    const r = { unrest: "", fame: "", bp: "", income: "", ruinType: "", ruinAmount: "", gm: "", story: event?.stories?.[degree] ?? "" };
    for (const effect of event?.outcomes?.[degree] ?? []) {
      if ("unrest" in effect) r.unrest = String(effect.unrest);
      if ("fame" in effect) r.fame = String(effect.fame);
      if ("bp" in effect) r.bp = String(effect.bp);
      if ("bpDice" in effect) r.income = String(effect.bpDice);
      if ("gm" in effect) r.gm = effect.gm;
      if (effect.ruin) {
        const [type, n] = Object.entries(effect.ruin)[0] ?? [];
        r.ruinType = type ?? "";
        r.ruinAmount = n ?? "";
      }
    }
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
