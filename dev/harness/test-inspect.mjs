// 2.0 phase 2b step 3: the rest of Inspect. Travel, exploration, cleared, named features and GM notes.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm } = await import(`${R}/realm/state.js`);
const H = await import(`${R}/realm/hexmap-copy.js`);
const M = await import(`${R}/integrations/map.js`);

// The features list as the GM writes it.
const parsed = H.parseFeatures("landmark: The Old Beacon\nRuin:  Old Watchtower \nTuskgutter's den\nspaceport: Dock 9\n\n");
ok(parsed.length === 4, "one feature per line, blank lines skipped");
ok(parsed[0].type === "landmark" && parsed[0].name === "The Old Beacon" && parsed[1].type === "ruin" && parsed[1].name === "Old Watchtower", "\"kind: name\", any case, trimmed");
ok(parsed[2].type === "other" && parsed[2].name === "Tuskgutter's den", "a name with no kind is \"other\"");
ok(parsed[3].type === "spaceport", "a kind of the GM's own (one word) is kept");

await H.copyFromKingmaker();
await H.setMapSource({ source: "ours" });
const hex = () => getRealm().map.hexes["1002"];
const types = () => (hex().features ?? []).map((f) => f.type);
const before = types();

await H.editHexes({ keys: ["1002"], changes: { features: "lair: Tuskgutter's den\nlandmark: Old Beacon", notes: "  The bandits use the ford.  ", travel: "greater", exploration: 2, cleared: true } });
ok(types().includes("lair") && types().includes("landmark"), "Inspect adds named features");
ok(before.every((t) => types().includes(t)), "and keeps the hex's settlement and road, which have their own controls");
ok(hex().notes === "The bandits use the ford." && hex().travel === "greater" && hex().exploration === 2 && hex().cleared === true, "notes, travel, explored and cleared are saved");
ok(H.featuresText(hex().features) === "lair: Tuskgutter's den\nlandmark: Old Beacon", "Inspect shows the features the same way it reads them");
ok(M.summarizeRealm().settlements >= 1, "the kingdom still counts the settlement on that hex");

await H.editHexes({ keys: ["1002"], changes: { features: "landmark: Old Beacon", notes: "", travel: "", exploration: 0, cleared: false } });
ok(!types().includes("lair") && types().includes("landmark"), "taking a line out removes that feature");
ok(hex().notes === null && hex().travel === null && hex().exploration === 0 && hex().cleared === null, "and empty fields are cleared (\"not explored\" is kept as 0)");
await H.editHexes({ keys: ["1002"], changes: { travel: "warp speed" } });
ok(hex().travel === null, "a travel rating that isn't one of ours isn't saved");
env.advance(0);

// "(hidden)": a feature the party hasn't found yet.
const hid = H.parseFeatures("lair: Tuskgutter's den (hidden)\nlandmark: Old Beacon");
ok(hid[0].discovered === false && hid[0].name === "Tuskgutter's den" && hid[1].discovered === undefined, "\"(hidden)\" marks a feature not found yet");
ok(H.featuresText(hid) === "lair: Tuskgutter's den (hidden)\nlandmark: Old Beacon", "and Inspect shows it the same way");
await H.editHexes({ keys: ["1002"], changes: { features: "lair: Tuskgutter's den (hidden)" } });
await H.editHexes({ keys: ["1002"], changes: { features: "lair: Tuskgutter's den" } });
ok(hex().features.find((f) => f.type === "lair").discovered !== false, "taking \"(hidden)\" off makes it found");
