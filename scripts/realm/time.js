export function secondsPerDay() {
  const days = game.time.calendar?.days;
  if (!days) return 86400;
  return days.hoursPerDay * days.minutesPerHour * days.secondsPerMinute;
}

export function dayNumber(worldTime = game.time.worldTime) {
  return Math.floor(worldTime / secondsPerDay());
}

export function weekNumber(worldTime = game.time.worldTime) {
  return Math.floor(dayNumber(worldTime) / 7);
}

/**
 * Which month it is, as a key that changes when the month does. Uses PF2e's world clock (Golarion months,
 * the ones players see) when it's there: Foundry's own calendar turns its months on other days.
 */
export function monthKey(worldTime = game.time.worldTime) {
  const golarion = pf2eWhen(worldTime);
  if (golarion) return `g${golarion.year}-${golarion.month}`;
  const c = game.time.calendar?.timeToComponents?.(worldTime);
  if (!c) return `m${Math.floor(dayNumber(worldTime) / 30)}`;
  return `${c.year}-${c.month}`;
}

export function daysUntil(worldTime, now = game.time.worldTime) {
  return Math.ceil((worldTime - now) / secondsPerDay());
}

/**
 * An in-game date. With PF2e's world clock (Golarion, e.g. "19 Calistril 4727 AR") when it's there,
 * since Foundry's own calendar shows Earth months and years that look like real dates.
 */
export function formatDate(worldTime) {
  const golarion = pf2eDate(worldTime);
  if (golarion) return golarion;
  const calendar = game.time.calendar;
  const c = calendar?.timeToComponents?.(worldTime);
  if (!c) return `Day ${dayNumber(worldTime) + 1}`;
  const month = calendar.months?.values?.[c.month];
  const monthName = month ? game.i18n.localize(month.name) : `${c.month + 1}`;
  return `${c.dayOfMonth + 1} ${monthName} ${c.year}`;
}

/** The PF2e world clock's date-time for a world time, or null without it. */
function pf2eWhen(worldTime) {
  try {
    const start = game.pf2e?.worldClock?.worldCreatedOn;
    return typeof start?.plus === "function" ? start.plus({ seconds: worldTime }) : null;
  } catch {
    return null;
  }
}

/** Whether two month keys come from the same kind of calendar (the key's kind changed in 0.99.31). */
export function sameMonthKind(a, b) {
  const kind = (k) => (String(k).startsWith("g") ? "g" : String(k).startsWith("m") ? "m" : "f");
  return kind(a) === kind(b);
}

function pf2eDate(worldTime) {
  try {
    const clock = game.pf2e?.worldClock;
    const theme = clock?.dateTheme;
    const config = theme ? CONFIG.PF2E?.worldClock?.[theme] : null;
    const start = clock?.worldCreatedOn;
    if (!config || typeof start?.plus !== "function") return null;
    const when = start.plus({ seconds: worldTime });
    const englishMonth = when.setLocale("en-US").monthLong;
    const monthKey = config.Months?.[englishMonth];
    const month = monthKey ? game.i18n.localize(monthKey) : when.monthLong;
    const era = config.Era ? game.i18n.localize(config.Era) : "";
    return `${when.day} ${month} ${when.year + (config.yearOffset ?? 0)}${era ? ` ${era}` : ""}`;
  } catch {
    return null;
  }
}

/** A Chronicle date: some whole days before now (0 is today, never in the future). */
export function chronicleTime(daysAgo, now = game.time.worldTime) {
  const days = Math.max(0, Math.round(Number(daysAgo) || 0));
  return now - days * secondsPerDay();
}
