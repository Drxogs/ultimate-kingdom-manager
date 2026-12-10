// 2.0: every map question goes through scripts/integrations/map.js. Only the sources behind it may read
// the Kingmaker module; story-import may check it's installed (it copies the adventure's journals).
import fs from "node:fs";
import path from "node:path";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const root = "/home/claude/ukm-repo/scripts";
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".js")) files.push(p); } };
walk(root);
const rel = (p) => path.relative(root, p);
const sources = ["integrations/kingmaker.js", "integrations/map.js"];
const direct = files.filter((p) => !sources.includes(rel(p)) && /globalThis\.kingmaker\b/.test(fs.readFileSync(p, "utf8")));
ok(direct.length === 0, `nothing outside the map sources reads the Kingmaker module directly${direct.length ? ": " + direct.map(rel).join(", ") : ""}`);
const importers = files.filter((p) => !sources.includes(rel(p)) && /integrations\/kingmaker\.js|from "\.\/kingmaker\.js"/.test(fs.readFileSync(p, "utf8")));
// Story import checks Kingmaker is installed (it copies the adventure's journals); the map copy reads its map.
const ALLOWED = { "content/story-import.js": /import \{ isKingmakerActive \} from "\.\.\/integrations\/kingmaker\.js"/, "realm/hexmap-copy.js": /import \{ exportMapData \} from "\.\.\/integrations\/kingmaker\.js"/ };
const allowed = importers.every((p) => ALLOWED[rel(p)]?.test(fs.readFileSync(p, "utf8")));
ok(allowed, `only story import (is Kingmaker installed?) and the map copy use kingmaker.js${allowed ? "" : ": " + importers.map(rel).join(", ")}`);
