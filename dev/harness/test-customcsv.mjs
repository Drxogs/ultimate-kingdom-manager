import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const X = await import(`${R}/content/custom-csv.js`);
void env;

const examples = X.templateEvents();
ok(examples.length === 2 && examples.every((e) => e.custom && e.name), "the template has two worked examples");
const csv = X.toCsv(examples);
ok(csv.charCodeAt(0) === 0xfeff && csv.includes("\r\n"), "template starts with Excel's UTF-8 marker and uses Windows line ends");
ok(X.COLUMNS.length === 79 && csv.split("\r\n")[0].split(",").length === 79, "79 columns: the card, 17 per result, and Id");
ok(csv.includes("Emissary") && csv.includes("Statecraft") && csv.includes("Hard") && csv.includes("The capital") && csv.includes("Sometimes"), "plain words, not codes");

const back = X.readCsv(csv);
ok(back.problems.length === 0 && back.events.length === 2, `the template reads back with no problems (${JSON.stringify(back.problems)})`);
const strip = (e) => { const { id, ...rest } = e; void id; return JSON.stringify(rest); };
ok(back.events.length === examples.length && back.events.every((e, i) => strip(e) === strip(examples[i])), "round trip: every field survives");
const { PLACEMENTS, WEIGHTS, MODS, buildCustomEvent } = await import(`${R}/content/custom-events.js`);
const one = (form) => X.readCsv(X.toCsv([buildCustomEvent(form).event]));
const baseForm = { name: "x", seat: "viceroy", skill1: "trade", results: {} };
let allBack = true;
for (const placement of Object.keys(PLACEMENTS)) { const t = await one({ ...baseForm, placement }); if (t.problems.length || t.events[0].placementKey !== placement) allBack = false; }
for (const weight of WEIGHTS) { const t = await one({ ...baseForm, weight }); if (t.problems.length || t.events[0].weight !== weight) allBack = false; }
for (const mod of MODS) { const t = await one({ ...baseForm, mod }); if (t.problems.length || t.events[0].mod !== mod) allBack = false; }
ok(allBack, "every place, frequency and difficulty the sheet writes reads back the same");

// What a European Excel saves: semicolons, quotes around text with commas, a line break inside a cell.
const head = X.COLUMNS.map((c) => c.head).join(";");
const cells = Object.fromEntries(X.COLUMNS.map((c) => [c.head, ""]));
Object.assign(cells, { Name: "Bandits; again", "What's happening": "Line one,\nline two", "Problem or opportunity": "problem", Desk: "general", Skill: "WARFARE", Difficulty: "-1", Where: "largest", "How often": "Often", Days: "14", "Failure: Unrest": "1d4", "Failure: What happened": 'He said "no"' });
const q = (v) => (/[";\n,]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const euro = `${head}\n${X.COLUMNS.map((c) => q(cells[c.head])).join(";")}\n`;
const read = X.readCsv(euro);
const e = read.events[0];
ok(read.problems.length === 0 && e?.name === "Bandits; again", `semicolon file read (${JSON.stringify(read.problems)})`);
ok(e?.hook === "Line one,\nline two" && e?.stories?.failure === 'He said "no"', "commas, line breaks and quotes inside cells survive");
ok(e?.seat === "general" && e?.skill[0] === "warfare" && e?.mod === -1 && e?.placement.rule === "largest" && e?.weight === 3 && e?.deadlineDays === 14, "lowercase and capital words, numbers and short place names all understood");

// Bad rows are reported by row number and left out; good rows still come through.
const bad = [X.COLUMNS.map((c) => c.head).join(","),
  ["Good one", "", "Problem", "Viceroy", "Agriculture"].concat(Array(37).fill("")).join(","),
  ["", "no name", "Problem", "Viceroy", "Agriculture"].concat(Array(37).fill("")).join(","),
  ["No desk", "", "Problem", "Jester", "Agriculture"].concat(Array(37).fill("")).join(","),
  ["Bad number", "", "Problem", "Viceroy", "Agriculture", "", "", "", "", "", "lots"].concat(Array(31).fill("")).join(","),
  ["Bad words", "", "Maybe", "Viceroy", "Juggling", "", "Impossible", "Moon", "Always"].concat(Array(33).fill("")).join(",")
].join("\n");
const r = X.readCsv(bad);
ok(r.events.length === 1 && r.events[0].name === "Good one", "only the good row is kept");
const by = Object.fromEntries(r.problems.map((p) => [p.row, p.what]));
ok(by[3]?.includes("Name") && by[4]?.includes("Seat") && by[5]?.includes("criticalSuccess.unrest"), `problems point at the row and field (${JSON.stringify(by)})`);
ok(["Kind", "Skill", "Mod", "Placement", "Weight"].every((w) => by[6]?.includes(w)), "unknown words are each named");
ok(X.readCsv("").problems[0]?.what[0] === "Empty" && X.readCsv("foo,bar\n1,2").problems[0]?.what[0] === "NoHeader", "an empty file or the wrong file says so");
const shuffled = X.readCsv([["Desk", "Name", "Skill"].join(","), ["Treasurer", "Moved columns", "Trade"].join(",")].join("\n"));
ok(shuffled.events[0]?.seat === "treasurer" && shuffled.problems.length === 0, "columns can be in any order, and missing ones are just empty");

// Import, replace by name, undo, remove all, undo again.
const C = await import(`${R}/content/custom-events.js`);
const mine = C.buildCustomEvent({ name: "The Duke's Wedding", seat: "ruler" === "x" ? "" : "counselor", skill1: "arts", results: {} }).event;
await C.saveCustomEvent(mine);
const own = C.buildCustomEvent({ name: "My Old Event", seat: "viceroy", skill1: "agriculture", results: {} }).event;
await C.saveCustomEvent(own);
const res = await C.importCustomEvents(X.readCsv(X.toCsv(X.templateEvents())).events);
const list = C.getCustomEvents();
ok(res.added === 1 && res.replaced === 1 && list.length === 3, `import: 1 new, 1 replaced by name (${JSON.stringify(res)}, ${list.length} now)`);
ok(list.find((e) => e.name === "The Duke's Wedding")?.id === mine.id && list.find((e) => e.name === "The Duke's Wedding")?.seat === "emissary", "the replaced one keeps its id (cards on desks still find it) and takes the new content");
ok(C.getCustomBackup()?.what === "import" && C.getCustomBackup()?.events.length === 2, "the list before the import is kept for Undo");
await C.undoCustomBulk();
ok(C.getCustomEvents().length === 2 && C.getCustomEvents().find((e) => e.id === mine.id)?.seat === "counselor" && !C.getCustomBackup(), "undo puts back exactly what was there, replaced event included");
await C.removeAllCustomEvents();
ok(C.getCustomEvents().length === 0 && C.getCustomBackup()?.what === "removeAll", "remove all empties the list and can be undone");
await C.undoCustomBulk();
ok(C.getCustomEvents().length === 2, "undo brings them all back");
ok((await C.undoCustomBulk()) === false, "nothing left to undo");
