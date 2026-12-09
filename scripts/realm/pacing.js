import { MODULE_ID } from "../constants.js";
import { secondsPerDay } from "./time.js";

/*
 * How often cards come. By default the kingdom's events are drawn at the start of each calendar month and
 * desk matters at the start of each week, as the module always has. A GM with more events of their own can
 * draw them more often: every N days, counted from when they changed the setting. Income, upkeep, food,
 * audiences, trouble and Fame keep their own weekly and monthly rhythm.
 */
export const PACING = {
  events: { setting: "eventDays", min: 7, max: 30, standard: 30, cap: 2 },
  matters: { setting: "matterDays", min: 4, max: 7, standard: 7, cap: 2 }
};

/** Days between draws for "events" or "matters"; the standard value means the calendar month or week. */
export function everyDays(kind) {
  const p = PACING[kind];
  let days = p.standard;
  try {
    days = Number(game.settings.get(MODULE_ID, p.setting)) || p.standard;
  } catch {
    // Not registered (tests): the standard rhythm.
  }
  return Math.min(p.max, Math.max(p.min, Math.round(days)));
}

/** True when the GM has set a rhythm of their own for this kind. */
export function customPace(kind) {
  return everyDays(kind) !== PACING[kind].standard;
}

/** Whether a draw is due now, without changing anything. */
export function isDue(realm, kind, now = game.time.worldTime) {
  if (!customPace(kind)) return false;
  const last = realm.pacing?.[kind];
  return last === undefined || now - last >= everyDays(kind) * secondsPerDay();
}

/**
 * How many draws are due, and move the marker on. The first time (or after switching to a custom
 * rhythm) it starts counting from now and draws nothing.
 */
export function takeDue(realm, kind, now = game.time.worldTime) {
  realm.pacing ??= {};
  const last = realm.pacing[kind];
  if (last === undefined || last > now) {
    realm.pacing[kind] = now;
    return 0;
  }
  const step = everyDays(kind) * secondsPerDay();
  const due = Math.floor((now - last) / step);
  if (!due) return 0;
  realm.pacing[kind] = last + due * step;
  return Math.min(due, PACING[kind].cap);
}
