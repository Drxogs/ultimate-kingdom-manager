import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { getRealm, updateRealm, addLog } = await import(`${R}/realm/state.js`);
const { gmAction } = await import(`${R}/realm/gm.js`);
env.advance(100);
const now = env.time;
await updateRealm((r) => {
  r.log = [];
  addLog(r, { type: "event-drawn", text: "Test event A" });
  addLog(r, { type: "event-drawn", text: "Test event B" });
  addLog(r, { type: "event-drawn", text: "Test event C" });
});
const day = 86400;
let log = getRealm().log;
ok(log.length === 3, "three entries to start");

await gmAction({ op: "logEdit", userId: "gm", index: 1, time: log[1].time, text: "The founding feast", daysAgo: 30 });
log = getRealm().log;
ok(log[0].text === "The founding feast" && log[0].type === "custom" && log[0].time === now - 30 * day, "edit: new text, moved 30 days back, sorted to the front");

const stale = await gmAction({ op: "logEdit", userId: "gm", index: 1, time: 12345, text: "x" });
ok(stale?.ok === false && getRealm().log.every((e) => e.text !== "x"), "an edit aimed at an entry that moved is refused");

await gmAction({ op: "logAdd", userId: "gm", text: "  Charter signed  ", daysAgo: 60 });
log = getRealm().log;
ok(log[0].text === "Charter signed" && log[0].time === now - 60 * day && log.length === 4, "add: trimmed, dated 60 days back, first in order");
ok((await gmAction({ op: "logAdd", userId: "gm", text: "   ", daysAgo: 0 }))?.ok === false, "an empty entry isn't added");
await gmAction({ op: "logAdd", userId: "gm", text: "Future?", daysAgo: -5 });
ok(getRealm().log.at(-1).text === "Future?" && getRealm().log.at(-1).time === now, "negative days count as today, never the future");

log = getRealm().log;
const idx = log.findIndex((e) => e.text === "Test event A");
await gmAction({ op: "logDelete", userId: "gm", index: idx, time: log[idx].time });
ok(!getRealm().log.some((e) => e.text === "Test event A") && getRealm().log.length === 4, "delete removes just that entry");

await gmAction({ op: "logClear", userId: "gm" });
ok(getRealm().log.length === 0, "clear empties the Chronicle");
