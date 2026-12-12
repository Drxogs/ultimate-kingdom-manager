/**
 * The GM's changes to the module's own kingdom events (2.0). Kept in a world setting apart from the module's
 * files, so an update never wipes them, keyed by the event's id. An event the GM changed reads with their
 * name, text, desk, skills, difficulty, placement, how often, and results, laid over the module's event.
 *
 * Results: the GM's version holds only the effects the form and the sheet can show (see splitEffects). The
 * module event's special effects (escalation, choices, flat checks and the like) are kept after them, so
 * rewording an event in a spreadsheet never loses what it does.
 *
 * Turning an event off is "how often: never" (weight 0): it isn't drawn, but the GM can still put it on a desk.
 */
import { MODULE_ID } from "../constants.js";
import { DEGREES, PLACEMENTS, splitEffects } from "./custom-events.js";

export const EVENT_OVERRIDES = "eventOverrides";

export function getOverrides() {
  try {
    const all = game.settings.get(MODULE_ID, EVENT_OVERRIDES);
    return all && typeof all === "object" ? all : {};
  } catch {
    return {};
  }
}

/** The form's placement for a module event's placement, or "stock" when it's one the form doesn't offer. */
export function placementKeyOf(placement) {
  const same = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());
  return Object.keys(PLACEMENTS).find((k) => same(PLACEMENTS[k], placement)) ?? "stock";
}

/** A module event with the GM's changes laid over it (or as it is, with none). */
export function applyOverride(stock, ov) {
  if (!ov) return stock;
  const outcomes = {};
  for (const degree of DEGREES) {
    const base = stock.outcomes?.[degree] ?? [];
    outcomes[degree] = ov.outcomes?.[degree] ? [...ov.outcomes[degree], ...splitEffects(base).locked] : base;
  }
  return {
    ...stock,
    name: ov.name || stock.name,
    hook: ov.hook ?? stock.hook,
    kind: ov.kind ?? stock.kind,
    seat: ov.seat ?? stock.seat,
    skill: ov.skill?.length ? ov.skill : stock.skill,
    mod: Number.isInteger(ov.mod) ? ov.mod : stock.mod,
    weight: Number.isInteger(ov.weight) ? ov.weight : stock.weight,
    placement: ov.placementKey && ov.placementKey !== "stock" && PLACEMENTS[ov.placementKey] ? { ...PLACEMENTS[ov.placementKey] } : stock.placement,
    outcomes,
    overridden: true,
    stockWeight: stock.weight
  };
}

/** What a GM-built event (from the form or a sheet row) changes about a module event. */
export function overrideFromBuilt(built, placementKey) {
  return {
    name: built.name,
    hook: built.hook,
    kind: built.kind,
    seat: built.seat,
    skill: built.skill,
    mod: built.mod,
    weight: built.weight,
    placementKey: placementKey ?? built.placementKey ?? "stock",
    outcomes: built.outcomes,
    stories: Object.fromEntries(Object.entries(built.stories ?? {}).filter(([, v]) => v))
  };
}

/** JSON with keys in order, so two versions of an event compare by content, not key order. */
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * Which sheet rows really change a module event: each row's version is compared with the event as it reads
 * now, put through the same form, so a sheet exported and imported untouched changes nothing.
 * rows: built events with stockId and placementKey. current(id): that event as the form builds it now.
 */
export function changedRows(rows, current) {
  return rows.filter((row) => {
    const now = current(row.stockId);
    return !now || stableJson(overrideFromBuilt(row, row.placementKey)) !== stableJson(now);
  });
}

/** A line the GM wrote for what happened on a result of a module event, if any. */
export function overrideStory(eventId, degree) {
  return getOverrides()[eventId]?.stories?.[degree] || null;
}

async function write(all) {
  await game.settings.set(MODULE_ID, EVENT_OVERRIDES, all);
}

export async function saveOverride(id, ov) {
  await write({ ...getOverrides(), [id]: ov });
}

/** Many at once (a sheet import). */
export async function saveOverrides(map) {
  await write({ ...getOverrides(), ...map });
}

/** Put a module event back as it shipped. */
export async function resetOverride(id) {
  const all = { ...getOverrides() };
  delete all[id];
  await write(all);
}

/** Turn a module event off (never drawn) or back on (as often as before). */
export async function setEventOff(stock, off) {
  const all = getOverrides();
  const ov = { ...(all[stock.id] ?? {}) };
  if (off) {
    ov.weightBeforeOff = Number.isInteger(ov.weight) ? ov.weight : stock.weight;
    ov.weight = 0;
  } else {
    ov.weight = Number.isInteger(ov.weightBeforeOff) ? ov.weightBeforeOff : stock.weight;
    delete ov.weightBeforeOff;
  }
  await saveOverride(stock.id, ov);
}
