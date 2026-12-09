// How many desk cards arrive in a month, against how many the table can handle under each rule.
// node sim-turn.mjs <kingdomLevel> <settlements> <needsMet 0|1>
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const [level, count, needs] = process.argv.slice(2).map(Number);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
for (const [k, v] of Object.entries({ levelGravity: 1, costGradient: {}, clock: {}, audiences: true, council: false, deskMatters: true, kingdomTurn: false })) env.settings.set(k, v);
env.kingdom.level = level; env.kingdom.size = Math.max(3, level * 6); env.party.level = level;
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const { tick } = await import(`${R}/realm/clock.js`);
const { cardLevelMod } = await import(`${R}/realm/resolve.js`).catch(() => ({}));
const { cardWorkDays } = await import(`${R}/realm/rules.js`);
const { newSettlement } = await import(`${R}/realm/settlements.js`);
await updateRealm((r) => {
  r.settlements = Array.from({ length: count }, (_, i) => {
    const s = newSettlement({ name: `S${i}`, type: i === 0 && level >= 5 ? "town" : "village", capital: i === 0 });
    if (needs) s.tracks = { ...s.tracks, homes: s.tracks.homes ?? 0, food: 0, faith: 0 };
    s.founded = -200 * 86400; // past the first 90 days, so troubles happen
    return s;
  });
  r.treasury = 50;
});
env.advance(0); await tick();
const seen = new Set(getRealm().cards.map((c) => c.id));
const months = [];
for (let day = 0; day < 360; day++) {
  env.advance(1);
  await tick();
  const m = Math.floor(day / 30);
  months[m] ??= [];
  for (const c of getRealm().cards) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    if (c.kind === "project" || c.project) continue;
    let mod = 0; try { mod = cardLevelMod?.(c, getRealm()) ?? 0; } catch {}
    months[m].push({ seat: c.seat, kind: c.kind, days: cardWorkDays(mod), audience: c.kind === "audience" });
  }
}
const SEATS = 8, PCS = 4;
const res = { arrive: [], audiences: [], oneA: [], workB: [] };
for (const cards of months) {
  const work = cards.filter((c) => !c.audience); // audiences are answered, not worked
  res.arrive.push(work.length); res.audiences.push(cards.length - work.length);
  const bySeat = {};
  for (const c of work) (bySeat[c.seat] ??= []).push(c);
  // A: one card per advisor (own desk) and per character (any desk) a month.
  let left = 0; for (const list of Object.values(bySeat)) left += Math.max(0, list.length - 1);
  res.oneA.push(Math.max(0, left - PCS));
  // B: the old way: each worker has a month of work time (cards take 3-9 days).
  const pool = [];
  for (const list of Object.values(bySeat)) { let t = 0; for (const c of list.sort((a, b) => a.days - b.days)) { if (t + c.days <= 30) t += c.days; else pool.push(c); } }
  let pcDays = PCS * 30, unB = 0; for (const c of pool.sort((a, b) => a.days - b.days)) { if (pcDays >= c.days) pcDays -= c.days; else unB++; }
  res.workB.push(unB);
}
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
const max = (a) => Math.max(...a);
const seatsHit = months.map((cards) => new Set(cards.filter((c) => !c.audience).map((c) => c.seat)).size);
console.log(`level ${level}, ${count} settlement(s), needs ${needs ? "met" : "missing"}: cards/month avg ${avg(res.arrive)} (max ${max(res.arrive)}), on ${avg(seatsHit)} desks; workers ${SEATS} advisors + ${PCS} heroes = ${SEATS + PCS}`);
console.log(`  one card each a month: left undone avg ${avg(res.oneA)} (max ${max(res.oneA)}) | old work-time rule: left undone avg ${avg(res.workB)} (max ${max(res.workB)})`);
