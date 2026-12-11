import { EVENT_OVERRIDES } from "./content/event-overrides.js";
import { MODULE_ID } from "./constants.js";
import { SetupWizard } from "./apps/setup-wizard.js";
import { ART_SETTINGS, scanCustomArt } from "./apps/panorama-custom.js";
import { RULER_TITLE, applyRulerTitle } from "./realm/ruler-title.js";
import { CUSTOM_EVENTS, CUSTOM_EVENTS_BACKUP } from "./content/custom-events.js";
import { PACING } from "./realm/pacing.js";
import { MAP_SETTINGS, redrawMapPictures } from "./integrations/map-pictures.js";

export const SETTINGS = {
  setupComplete: "setupComplete",
  storyImported: "storyImported",
  importReminder: "importReminder",
  tapTreasury: "tapTreasury",
  levelGravity: "levelGravity",
  costGradient: "costGradient",
  pinResolved: "pinResolved",
  clock: "clock",
  seatAssignments: "seatAssignments",
  deskMatters: "deskMatters",
  audiences: "audiences",
  companionAttitudes: "companionAttitudes",
  knownAdvisors: "knownAdvisors",
  customAdvisors: "customAdvisors",
  advisorSeats: "advisorSeats",
  toolsNotice: "toolsNotice",
  council: "council",
  pinsShown: "pinsShown",
  raiseDead: "raiseDead",
  rollDice: "rollDice",
  councilVote: "councilVote",
  turn: "kingdomTurn",
  turnClock: "turnClock",
  turnGmOnly: "turnGmOnly",
  chapter: "chapter"
};

export function registerSettings() {
  const world = (key, data) => game.settings.register(MODULE_ID, key, { scope: "world", ...data });

  game.settings.registerMenu(MODULE_ID, "setupMenu", {
    name: "UKM.Settings.Setup.Name",
    label: "UKM.Settings.Setup.Label",
    hint: "UKM.Settings.Setup.Hint",
    icon: "fa-solid fa-crown",
    type: SetupWizard,
    restricted: true
  });

  world(SETTINGS.council, {
    name: "UKM.Settings.Council.Name",
    hint: "UKM.Settings.Council.Hint",
    config: true,
    type: Boolean,
    default: true
  });

  world(SETTINGS.audiences, {
    name: "UKM.Settings.Audiences.Name",
    hint: "UKM.Settings.Audiences.Hint",
    config: true,
    type: Boolean,
    default: true
  });

  // How often cards come (see realm/pacing.js): the standard is monthly events and weekly desk matters.
  world(PACING.events.setting, {
    name: "UKM.Settings.EventDays.Name",
    hint: "UKM.Settings.EventDays.Hint",
    config: true,
    type: Number,
    range: { min: PACING.events.min, max: PACING.events.max, step: 1 },
    default: PACING.events.standard
  });
  world(PACING.matters.setting, {
    name: "UKM.Settings.MatterDays.Name",
    hint: "UKM.Settings.MatterDays.Hint",
    config: true,
    type: Number,
    range: { min: PACING.matters.min, max: PACING.matters.max, step: 1 },
    default: PACING.matters.standard
  });

  world(SETTINGS.deskMatters, {
    name: "UKM.Settings.DeskMatters.Name",
    hint: "UKM.Settings.DeskMatters.Hint",
    config: true,
    type: Boolean,
    default: true
  });

  world(SETTINGS.tapTreasury, {
    name: "UKM.Settings.TapTreasury.Name",
    hint: "UKM.Settings.TapTreasury.Hint",
    config: true,
    type: String,
    choices: {
      approval: "UKM.Settings.TapTreasury.Approval",
      allowed: "UKM.Settings.TapTreasury.Allowed",
      disabled: "UKM.Settings.TapTreasury.Disabled"
    },
    default: "approval"
  });

  world(SETTINGS.pinsShown, {
    name: "UKM.Settings.PinsShown.Name",
    hint: "UKM.Settings.PinsShown.Hint",
    config: true,
    type: Boolean,
    default: false
  });

  world(SETTINGS.turn, {
    name: "UKM.Settings.Turn.Name",
    hint: "UKM.Settings.Turn.Hint",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => import("./apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.())
  });
  world(SETTINGS.turnGmOnly, {
    name: "UKM.Settings.TurnGmOnly.Name",
    hint: "UKM.Settings.TurnGmOnly.Hint",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => import("./apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.())
  });
  world(SETTINGS.turnClock, {
    name: "UKM.Settings.TurnClock.Name",
    hint: "UKM.Settings.TurnClock.Hint",
    config: true,
    type: Boolean,
    default: false
  });
  world(SETTINGS.chapter, { config: false, type: Number, default: 4 });
  // Who decides council proposals: the ruler (the default), or the council's own vote (set in Setup).
  world(SETTINGS.councilVote, { config: false, type: Boolean, default: false });
  world(SETTINGS.rollDice, {
    name: "UKM.Settings.RollDice.Name",
    hint: "UKM.Settings.RollDice.Hint",
    config: true,
    type: Boolean,
    default: true
  });

  world(SETTINGS.raiseDead, {
    name: "UKM.Settings.RaiseDead.Name",
    hint: "UKM.Settings.RaiseDead.Hint",
    config: true,
    type: Boolean,
    default: false
  });

  // The GM's own kingdom events (GM tab → Your events).
  world(CUSTOM_EVENTS, {
    config: false,
    type: Array,
    default: [],
    onChange: () => import("./apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.())
  });

  // The GM's changes to the module's own events (GM tab → The module's events).
  world(EVENT_OVERRIDES, {
    config: false,
    type: Object,
    default: {},
    onChange: () => import("./apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.())
  });

  world(CUSTOM_EVENTS_BACKUP, {
    config: false,
    type: Object,
    default: {},
    onChange: () => import("./apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.())
  });

  // What the realm calls its ruler (set in Setup).
  world(RULER_TITLE, {
    config: false,
    type: String,
    default: "",
    onChange: (value) => {
      applyRulerTitle(value);
      import("./apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.());
    }
  });

  // The GM's own panorama art (see panorama-custom.js): a folder, its scale, and what was found in it.
  world(ART_SETTINGS.folder, {
    name: "UKM.Settings.ArtFolder.Name",
    hint: "UKM.Settings.ArtFolder.Hint",
    config: true,
    type: String,
    filePicker: "folder",
    default: "",
    onChange: () => scanCustomArt()
  });
  world(MAP_SETTINGS.pictures, {
    name: "UKM.Settings.MapPictures.Name",
    hint: "UKM.Settings.MapPictures.Hint",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => redrawMapPictures()
  });
  game.settings.register(MODULE_ID, MAP_SETTINGS.names, {
    name: "UKM.Settings.MapNames.Name",
    hint: "UKM.Settings.MapNames.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => redrawMapPictures()
  });
  world(ART_SETTINGS.scale, {
    name: "UKM.Settings.ArtScale.Name",
    hint: "UKM.Settings.ArtScale.Hint",
    config: true,
    type: Number,
    choices: { 0: "UKM.Settings.ArtScale.Auto", 1: "1", 2: "2", 3: "3", 4: "4", 6: "6", 8: "8" },
    default: 0,
    onChange: () => import("./apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.())
  });
  world(ART_SETTINGS.found, {
    config: false,
    type: Object,
    default: {},
    onChange: () => {
      import("./apps/kingdom-manager.js").then((m) => m.KingdomManager.refresh?.());
      redrawMapPictures();
    }
  });

  world(SETTINGS.pinResolved, {
    name: "UKM.Settings.PinResolved.Name",
    hint: "UKM.Settings.PinResolved.Hint",
    config: true,
    type: String,
    choices: {
      remove: "UKM.Settings.PinResolved.Remove",
      keep: "UKM.Settings.PinResolved.Keep"
    },
    default: "remove"
  });

  world(SETTINGS.costGradient, {
    config: false,
    type: Object,
    default: { below: -0.25, near: 0, plusTwo: 0.5, plusThree: 1, perHexBeyondBorder: 0.1 }
  });

  world(SETTINGS.levelGravity, { config: false, type: Number, default: 1 });
  world(SETTINGS.setupComplete, { config: false, type: Boolean, default: false });
  world(SETTINGS.storyImported, { config: false, type: Boolean, default: false });
  world(SETTINGS.importReminder, { config: false, type: Number, default: 0 });
  world(SETTINGS.clock, { config: false, type: Object, default: {} });
  world(SETTINGS.seatAssignments, { config: false, type: Object, default: {} });
  world(SETTINGS.companionAttitudes, { config: false, type: Object, default: {} });
  world(SETTINGS.knownAdvisors, { config: false, type: Object, default: {} });
  world(SETTINGS.customAdvisors, { config: false, type: Array, default: [] });
  // Desks the GM says a book companion or adventure NPC suits, in place of the book's (Setup → Advisors).
  world(SETTINGS.advisorSeats, { config: false, type: Object, default: {} });
  world(SETTINGS.toolsNotice, { config: false, type: Boolean, default: false });
}

export function getSetting(key) {
  return game.settings.get(MODULE_ID, key);
}

export function setSetting(key, value) {
  return game.settings.set(MODULE_ID, key, value);
}
