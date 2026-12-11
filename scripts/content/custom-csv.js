import { KINGDOM_SKILLS, RUINS, SEATS } from "../constants.js";
import { BONUS_TARGETS, DEGREES, MODS, PLACEMENTS, WEIGHTS, buildCustomEvent, formFromEvent } from "./custom-events.js";

/*
 * Custom kingdom events as a spreadsheet (CSV): one row per event, one column per field of the form.
 * Values are the plain words the form shows (Emissary, Statecraft, Hard, The capital, Sometimes), so a GM
 * can fill it in by hand. Reading copes with what spreadsheets do: quoted text with commas or line
 * breaks, Excel's byte-order mark, and semicolons instead of commas.
 */
const DEGREE_HEAD = { criticalSuccess: "Crit success", success: "Success", failure: "Failure", criticalFailure: "Crit failure" };
const RESULT_FIELDS = [
  ["unrest", "Unrest"],
  ["fame", "Fame"],
  ["bp", "BP now"],
  ["income", "Income"],
  ["ruinType", "Ruin type"],
  ["ruinAmount", "Ruin"],
  ["ruin2Type", "Ruin 2 type"],
  ["ruin2Amount", "Ruin 2"],
  ["bonus", "Bonus"],
  ["bonusTo", "Bonus to"],
  ["bonusDays", "Bonus days"],
  ["foodBill", "Food bill"],
  ["foodBillDays", "Food bill days"],
  ["goodsKind", "Goods kind"],
  ["goods", "Goods"],
  ["story", "What happened"],
  ["gm", "GM note"]
];
const CARD_FIELDS = [
  ["name", "Name"],
  ["hook", "What's happening"],
  ["kind", "Problem or opportunity"],
  ["seat", "Desk"],
  ["skill1", "Skill"],
  ["skill2", "Second skill"],
  ["mod", "Difficulty"],
  ["placement", "Where"],
  ["weight", "How often"],
  ["deadlineDays", "Days"]
];

/** Every column: its heading and where it goes in the form. */
export const COLUMNS = [
  ...CARD_FIELDS.map(([key, head]) => ({ head, key })),
  ...DEGREES.flatMap((degree) => RESULT_FIELDS.map(([field, head]) => ({ head: `${DEGREE_HEAD[degree]}: ${head}`, degree, field }))),
  // Last, so sheets made before it still read: which module event a row changes (empty for the GM's own).
  { head: "Id", key: "id" }
];

const GOODS_WORDS = { food: "food", luxuries: "luxuries", luxury: "luxuries", "building materials": "commodities", materials: "commodities", commodities: "commodities" };
const GOODS_OUT = { food: "Food", luxuries: "Luxuries", commodities: "Building materials" };
const BONUS_WORDS = { "every event check": "events", "every check": "events", events: "events", loyalty: "relations", stability: "community" };

const DIFFICULTY_WORDS = { "very easy": -2, easy: -1, even: 0, "even odds": 0, hard: 1, "very hard": 2 };
const DIFFICULTY_OUT = { [-2]: "Very easy", [-1]: "Easy", 0: "Even odds", 1: "Hard", 2: "Very hard", 3: "3" };
const WEIGHT_WORDS = { never: 0, rarely: 1, rare: 1, sometimes: 2, often: 3, "more often": 4, "very often": 5 };
const WEIGHT_OUT = { 0: "Never", 1: "Rarely", 2: "Sometimes", 3: "Often", 4: "More often", 5: "Very often" };
const PLACE_WORDS = {
  "the whole realm": "kingdom", realm: "kingdom", kingdom: "kingdom", "whole realm": "kingdom",
  "a settlement, picked at random": "settlement-random", "random settlement": "settlement-random", "a settlement": "settlement-random", settlement: "settlement-random",
  "the largest settlement": "settlement-largest", "largest settlement": "settlement-largest", largest: "settlement-largest",
  "the smallest settlement": "settlement-smallest", "smallest settlement": "settlement-smallest", smallest: "settlement-smallest",
  "the capital": "settlement-capital", capital: "settlement-capital",
  "a claimed hex out in the countryside": "hex-claimed", "a claimed hex": "hex-claimed", "claimed hex": "hex-claimed", hex: "hex-claimed", countryside: "hex-claimed",
  "an unclaimed hex on the border": "hex-frontier", "unclaimed hex": "hex-frontier", border: "hex-frontier", frontier: "hex-frontier",
  "as built in": "stock", stock: "stock"
};
const PLACE_OUT = {
  kingdom: "The whole realm", "settlement-random": "A settlement", "settlement-largest": "The largest settlement",
  "settlement-smallest": "The smallest settlement", "settlement-capital": "The capital", "hex-claimed": "A claimed hex", "hex-frontier": "An unclaimed hex on the border", stock: "As built in"
};
const norm = (v) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const title = (id) => id.charAt(0).toUpperCase() + id.slice(1);

/** A word from the sheet to the module's id ("Statecraft" to statecraft); null if it isn't one. */
function fromList(value, ids) {
  const v = norm(value);
  if (!v) return "";
  return ids.find((id) => id === v || norm(title(id)) === v) ?? null;
}

/** Split CSV text into rows of cells. */
export function parseCsv(text) {
  let src = String(text ?? "");
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  // Excel set to a European locale saves with semicolons: use whichever the first line has more of, outside quotes.
  const firstLine = src.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, "");
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const quote = (v) => {
  const s = String(v ?? "");
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Events to CSV text, with a byte-order mark so Excel reads accents right. */
export function toCsv(events) {
  const lines = [COLUMNS.map((c) => quote(c.head)).join(",")];
  for (const event of events) {
    const form = formFromEvent(event);
    const cells = COLUMNS.map((c) => {
      if (c.degree) {
        const value = form.results[c.degree][c.field];
        if ((c.field === "ruinType" || c.field === "ruin2Type" || c.field === "bonusTo") && value) return value === "events" ? "Every event check" : title(value);
        if (c.field === "goodsKind" && value) return GOODS_OUT[value] ?? value;
        return value;
      }
      const value = form[c.key];
      if (c.key === "kind") return title(value);
      if (c.key === "seat" || c.key === "skill1" || c.key === "skill2") return value ? title(value) : "";
      if (c.key === "mod") return DIFFICULTY_OUT[value] ?? value;
      if (c.key === "weight") return WEIGHT_OUT[value] ?? value;
      if (c.key === "placement") return PLACE_OUT[value] ?? value;
      if (c.key === "id") return event.custom ? "" : event.id;
      return value;
    });
    lines.push(cells.map(quote).join(","));
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}

/**
 * Read a sheet into events. Returns { events, problems }: each problem has the row number as the
 * spreadsheet shows it (the heading is row 1) and what's wrong. Rows with a problem are left out.
 */
export function readCsv(text) {
  const rows = parseCsv(text);
  const problems = [];
  if (!rows.length) return { events: [], problems: [{ row: 1, what: ["Empty"] }] };
  const heads = rows[0].map(norm);
  const index = COLUMNS.map((c) => heads.indexOf(norm(c.head)));
  if (index[0] < 0) return { events: [], problems: [{ row: 1, what: ["NoHeader"] }] };
  const events = [];
  rows.slice(1).forEach((cells, i) => {
    const rowNumber = i + 2;
    const cell = (n) => (index[n] >= 0 ? String(cells[index[n]] ?? "").trim() : "");
    const what = [];
    const form = formFromEvent(null);
    COLUMNS.forEach((c, n) => {
      const raw = cell(n);
      if (c.degree) {
        if (c.field === "ruinType" || c.field === "ruin2Type") {
          const ruin = fromList(raw, RUINS);
          if (ruin === null) what.push(`${c.degree}.${c.field === "ruinType" ? "ruin" : "ruin2"}`);
          else form.results[c.degree][c.field] = ruin;
        } else if (c.field === "bonusTo") {
          const to = BONUS_WORDS[norm(raw)] ?? fromList(raw, BONUS_TARGETS);
          if (to === null) what.push(`${c.degree}.bonus`);
          else form.results[c.degree].bonusTo = to;
        } else if (c.field === "goodsKind") {
          const kind = raw ? GOODS_WORDS[norm(raw)] ?? null : "";
          if (kind === null) what.push(`${c.degree}.goods`);
          else form.results[c.degree].goodsKind = kind;
        } else form.results[c.degree][c.field] = raw;
        return;
      }
      switch (c.key) {
        case "kind": {
          const v = norm(raw);
          if (v && !["problem", "opportunity"].includes(v)) what.push("Kind");
          form.kind = v === "opportunity" ? "opportunity" : "problem";
          break;
        }
        case "seat":
          form.seat = fromList(raw, SEATS) ?? "";
          break;
        case "skill1":
        case "skill2": {
          const skill = fromList(raw, KINGDOM_SKILLS);
          if (skill === null) what.push("Skill");
          form[c.key] = skill ?? "";
          break;
        }
        case "mod": {
          const v = norm(raw);
          const mod = v === "" ? 0 : v in DIFFICULTY_WORDS ? DIFFICULTY_WORDS[v] : Number(v);
          if (!MODS.includes(mod)) what.push("Mod");
          form.mod = MODS.includes(mod) ? mod : 0;
          break;
        }
        case "weight": {
          const v = norm(raw).split(":")[0].trim();
          const weight = v === "" ? 0 : v in WEIGHT_WORDS ? WEIGHT_WORDS[v] : Number(v);
          if (!WEIGHTS.includes(weight)) what.push("Weight");
          form.weight = WEIGHTS.includes(weight) ? weight : 0;
          break;
        }
        case "placement": {
          const v = norm(raw);
          const key = v === "" ? "kingdom" : PLACEMENTS[v] ? v : PLACE_WORDS[v];
          if (!key) what.push("Placement");
          form.placement = key ?? "kingdom";
          break;
        }
        case "deadlineDays": {
          if (raw && !/^\d+$/.test(raw)) what.push("Deadline");
          form.deadlineDays = raw ? Number(raw) : 30;
          break;
        }
        default:
          form[c.key] = raw;
      }
    });
    const built = buildCustomEvent(form);
    if (!built.ok) what.push(...built.problems);
    if (what.length) problems.push({ row: rowNumber, name: form.name, what: [...new Set(what)] });
    else events.push(form.id ? { ...built.event, stockId: form.id, placementKey: form.placement === "stock" ? "stock" : built.event.placementKey } : built.event);
  });
  return { events, problems };
}

/** Two worked examples for the template sheet. */
export function templateEvents() {
  const examples = [
    {
      name: "The Duke's Wedding", hook: "A local lord's daughter weds a Brevic noble, and the whole capital wants an invitation.",
      kind: "opportunity", seat: "emissary", skill1: "statecraft", skill2: "arts", mod: 1, weight: 2, placement: "settlement-capital", deadlineDays: 21,
      results: {
        criticalSuccess: { unrest: "-1d4", fame: "1", bp: "5", story: "The wedding of the decade, and everyone credits the crown." },
        success: { unrest: "-1", story: "A fine wedding. People talk about it for weeks." },
        failure: { story: "A dull affair, soon forgotten." },
        criticalFailure: { unrest: "2", ruinType: "strife", ruinAmount: "1", gm: "The groom's family storms out: relations with Brevoy cool.", story: "A brawl at the feast. Brevoy is not amused." }
      }
    },
    {
      name: "Wolves at the Fold", hook: "Wolves are taking sheep from the hill farms, and the shepherds want the crown to act.",
      kind: "problem", seat: "viceroy", skill1: "wilderness", skill2: "", mod: 0, weight: 3, placement: "hex-claimed", deadlineDays: 30,
      results: {
        criticalSuccess: { unrest: "-1", income: "1", story: "The pack is driven off and the wool fair is the best in years." },
        success: { story: "Hunters thin the pack and the flocks are safe again." },
        failure: { unrest: "1", income: "-1", story: "The wolves keep coming and the farms lose half their lambs." },
        criticalFailure: { unrest: "1d4", ruinType: "decay", ruinAmount: "1", gm: "A shepherd was killed: consider a hunt for the party.", story: "A shepherd is found dead in the hills." }
      }
    }
  ];
  return examples.map((form) => {
    const full = formFromEvent(null);
    for (const degree of DEGREES) Object.assign(full.results[degree], form.results[degree] ?? {});
    return buildCustomEvent({ ...full, ...form, results: full.results }).event;
  });
}
