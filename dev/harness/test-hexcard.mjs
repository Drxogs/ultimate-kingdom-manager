// 2.0: the hex card (what a hex says about itself) and the Kingdom hexes tool taking Kingmaker's place.
import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const { hexCardData, takeOverHexTool } = await import(`${R}/integrations/hex-card.js`);

const realm = {
  settlements: [{ id: "cap", name: "Tatzleford", hexKey: "1002" }],
  fortified: ["1002"],
  map: {
    fog: { on: true },
    zones: { goblin: { label: "Goblin Hills", level: 4, terrain: "hills" } },
    hexes: {
      1002: { claimed: true, zone: "goblin", travel: "difficult", camp: "quarry", commodity: "stone", features: [{ type: "village", name: "Tatzleford" }, { type: "road" }, { type: "lair", name: "Tuskgutter's den", discovered: false }, { type: "landmark", name: "Old Beacon" }], notes: "Bandits use the ford.", cleared: true },
      1003: { zone: "goblin", exploration: 1, terrain: "forest" },
      1004: { terrain: "swamp" }
    }
  }
};
const val = (card, label) => card.rows.find((r) => r.label === label)?.value;

let c = hexCardData("1002", { realm });
ok(c.title === "Goblin Hills 1.2", "the card is titled by zone and hex");
ok(val(c, "Terrain") === "Hills" && val(c, "Zone") === "Goblin Hills, level 4" && val(c, "Travel") === "Difficult", "terrain (from its zone), zone and level, travel");
ok(val(c, "Part of the kingdom") === "Yes" && val(c, "Settlement") === "Tatzleford", "claimed, and its settlement");
ok(val(c, "Land") === "road, fortified" && val(c, "Work site") === "Quarry on stone", `road, fort and work site (${val(c, "Work site")})`);
ok(val(c, "Features") === "Old Beacon (landmark)", "players see the features that were found, not the hidden lair");
ok(!val(c, "GM notes"), "and never the GM's notes");
const g = hexCardData("1002", { realm, gm: true });
ok(/Tuskgutter's den \(lair\) \(not found yet\)/.test(val(g, "Features")) && val(g, "GM notes") === "Bandits use the ford.", "the GM sees everything, hidden features marked, and the notes");

c = hexCardData("1003", { realm });
ok(c.rows.length === 2 && val(c, "Terrain") === "Forest" && c.note, "a partly revealed hex shows only terrain and zone");
c = hexCardData("1004", { realm });
ok(!c.rows.length && c.note && c.title === "Hex 1.4", "a hidden hex shows nothing but that it's unexplored");
ok(hexCardData("1004", { realm, gm: true }).rows.length > 0, "the GM sees hidden hexes");
realm.map.fog.on = false;
ok(hexCardData("1004", { realm }).rows.length > 0, "with the fog off, players see every hex");

// The tool swap, with the tools the Kingmaker module really adds (read from Jason's world, 1.99.16).
const tools = {
  select: { name: "select", order: 1 },
  hex: { name: "hex", title: "KINGMAKER.ToggleHexTool", toggle: true, icon: "fa-solid fa-hexagon-image" },
  zones: { name: "zones", title: "KINGMAKER.ToggleZoneBoundaries", toggle: true, active: true, icon: "fa-solid fa-chart-area" },
  ukmKingdom: { name: "ukmKingdom", order: 7, button: true, title: "UKM.Manager.Open" }
};
const keepZones = structuredClone(tools);
takeOverHexTool(keepZones, { name: "ukmHexes", toggle: true });
ok(keepZones.zones.visible !== false, "asked only for the hex tool, the zone toggle is left alone");
const hidden = takeOverHexTool(tools, { name: "ukmHexes", toggle: true, hideZoneGlow: true });
ok(hidden === "hex" && tools.hex.visible === false, "Kingmaker's hex tool is hidden");
ok(tools.zones.visible === false, "and on the kingdom's own map, its zone glow toggle too (the glow is switched off there)");

// Quieting Kingmaker's own drawing on our map, and putting it back.
const { quietKingmakerMap } = await import(`${R}/integrations/map.js`);
const region = globalThis.kingmaker.region ?? (globalThis.kingmaker.region = {});
region.zoneGraphics = { visible: true };
region.kingdomLayer = { visible: true };
let closed = false;
region.hud = { close: () => (closed = true) };
ok(quietKingmakerMap(true) && !region.zoneGraphics.visible && !region.kingdomLayer.visible && closed, "the zone glow and Kingmaker's territory overlay are switched off, and its hex card closed");
quietKingmakerMap(true);
quietKingmakerMap(false);
ok(region.zoneGraphics.visible && region.kingdomLayer.visible, "leaving the map puts them back as they were");
ok(tools.ukmHexes && tools.ukmKingdom.visible !== false && tools.select.visible !== false, "Kingdom hexes is added; other tools are left alone");
const tools3 = { select: { name: "select", order: 0 } };
ok(takeOverHexTool(tools3, { name: "ukmHexes" }) === null && tools3.ukmHexes.order === 1, "without Kingmaker, Kingdom hexes is just added");
env.advance(0);
