import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { monthKey, sameMonthKind } = await import(`${R}/realm/time.js`);

// A stand-in for PF2e's world clock: the world was created on 16 May (Desnus), and Foundry's own
// calendar turns its months on other days.
const created = Date.UTC(2026, 4, 16);
const when = (s) => { const d = new Date(created + s * 1000); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }; };
globalThis.game.pf2e = { worldClock: { worldCreatedOn: { plus: ({ seconds }) => when(seconds) } } };
globalThis.game.time.calendar = { timeToComponents: (t) => ({ year: 1, month: Math.floor(t / 86400 / 20), dayOfMonth: 0 }) };

const day = 86400;
ok(monthKey(7 * day) === monthKey(14 * day), "23 and 30 Desnus are the same month, whatever Foundry's calendar says");
ok(monthKey(14 * day) !== monthKey(16 * day), "1 Sarenith is a new month");
ok(monthKey(0).startsWith("g"), "the PF2e clock's months are used");
ok(!sameMonthKind("1-4", "g2026-5") && sameMonthKind("g2026-5", "g2026-6") && sameMonthKind("m3", "m4"), "an old Foundry-calendar key isn't mistaken for a new month");
delete globalThis.game.pf2e;
