import { DEGREES, MODULE_ID, PERSONAL_SKILLS, REALM_STATS, SEATS } from "../constants.js";
import { getCardEvent, getCompanion } from "../content/data.js";
import { getImportedPage } from "../content/story-import.js";
import { CAMP_COMMODITY, hasLand, landSummary } from "../integrations/map.js";
import { focusHex, getHexDefinitions, getZone, hexTerrain, kingmakerMapAvailable, mapSource, ourMapScene } from "../integrations/map.js";
import { mapCounts } from "../integrations/nomap.js";
import { BRUSHES, currentBrush, currentTerrain, currentZone, pickBrush, pickTerrain, pickZone } from "../integrations/map-border.js";
import { checkMapFile, exportOurMap, mapReport } from "../realm/hexmap-copy.js";
import { EVENT_OVERRIDES, changedRows, getOverrides, overrideFromBuilt, placementKeyOf, resetOverride, saveOverrides, setEventOff } from "../content/event-overrides.js";
import { getTerrains, LOOKS, TRAVEL } from "../realm/terrains.js";
import { listZones } from "../realm/zones.js";
import { fogPicture, fogSettings, KINGMAKER_FOG, PICTURE_FOG_READY } from "../integrations/map-fog.js";
import { getControlDC, getFame, getKingdom, getPlayerCharacters, getRuin, getUnrest } from "../integrations/party.js";
import { weeklyFoodShortfall } from "../realm/rules.js";
import { advisorProficiency, canRankUp, companionAttitude, isHired, rankBonus, rankCap, rawSeatCompanionId, routinePoints, seatCompanionId, statProgress, weeklyIncome } from "../realm/rules.js";
import { getRealm } from "../realm/state.js";
import { rankUpChoices, rankUpCost, rankUpProject } from "../realm/ranks.js";
import { failedThisMonth, isHexProject, projectDiscount, projectQuote, projectsForSeat, projectTargets, trackUnderway } from "../realm/projects.js";
import { hasPinnacle, missingNeeds, nextStep, PINNACLE, sizeFor, stageDef, trackBonuses, trackStage } from "../realm/tracks.js";
import { getTracks } from "../content/data.js";
import { renderPanorama } from "./panorama.js";
import { TownViewer } from "./town-viewer.js";
import { hasTenements, inQuietStart, troubleOptions } from "../realm/troubles.js";
import { getTroubleData } from "../content/data.js";
import { tapCostBP, tapLimit, tapMode } from "../realm/treasury.js";
import { audienceResponses } from "../realm/audiences.js";
import { councilSize, councilVotes, proposals, tally } from "../realm/council.js";
import { ambitionsView } from "../realm/ambitions.js";
import { openHandbook } from "../content/handbook.js";
import {
  canFoundCapital,
  hasCapital,
  settlementHex,
  settlements,
  settlementState,
  trackBlockedBy,
  unknownMapSettlements
} from "../realm/settlements.js";
import { getEvents, getProject, getStockEvents, getStory, getStoryEvents, storyChapter } from "../content/data.js";
import { adventurePage, openAdventurePage } from "../content/adventure-links.js";
import { sendRequest } from "../realm/requests.js";
import {
  busyWith,
  canActForSeat,
  seatOpenToAll,
  canCallBack,
  cardLevelMod,
  cardStage,
  endsText,
  estimateCheck,
  fortuneUses,
  outcomePreview,
  isResting,
  seatsOf
} from "../realm/resolve.js";
import { daysUntil, formatDate, secondsPerDay } from "../realm/time.js";
import { getSetting, setSetting, SETTINGS } from "../settings.js";
import { SetupWizard } from "./setup-wizard.js";
import { StoryImportApp } from "./story-import-app.js";
import { MidCampaignApp } from "./midcampaign-app.js";
import { confirmWithCode, UkmDialog } from "./dialog.js";
import { feastTargets, servicesView } from "../realm/services.js";
import { getServices } from "../content/data.js";
import { afterTurn, canAbdicate, canUseRoyal, favourPreview, favours, heirs, ROYAL_POWERS, rulerName, usesLeft } from "../realm/royal.js";
import { readCsv, templateEvents, toCsv } from "../content/custom-csv.js";
import { buildCustomEvent, deleteCustomEvent, formFromEvent, getCustomBackup, getCustomEvents, importCustomEvents, mergeImported, removeAllCustomEvents, undoCustomBulk } from "../content/custom-events.js";
import { CustomEventForm } from "./custom-event-form.js";
import { rescanSoon } from "./panorama-custom.js";
import { currentTurn, spentThisTurn, turnCard, turnOn, turnView, waitingCards } from "../realm/turn.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

function findCard(target) {
  const id = target.closest("[data-card]")?.dataset.card;
  return getRealm().cards.find((c) => c.id === id) ?? null;
}

async function pickKingdomSkill(card) {
  const { skills } = cardStage(card);
  if (skills.length < 2) return skills[0];
  return UkmDialog.wait({
    window: { title: card.name },
    content: `<p>${game.i18n.localize("UKM.Card.ChooseSkill")}</p>`,
    buttons: skills.map((s) => {
      const odds = estimateCheck(card, { type: "advisor", skill: s });
      return { action: s, label: `${game.i18n.localize(`UKM.Skill.${s}`)}${odds ? ` — ${odds.label}` : ""}` };
    }),
    rejectClose: false
  });
}

function oddsView(odds) {
  if (!odds) return null;
  const sign = odds.total >= 0 ? "+" : "";
  return {
    key: odds.key,
    label: odds.label,
    skill: game.i18n.localize(`UKM.Skill.${odds.skill}`),
    detail: game.user.isGM ? game.i18n.format("UKM.Difficulty.Detail", { mod: `${sign}${odds.total}`, dc: odds.dc, chance: Math.round(odds.chance * 100) }) : ""
  };
}

/** "busy with Build a Road (4 days left)": what someone is working on, and for how long. */
export function busyText(busy) {
  const left = busy.workUntil ? Math.max(1, Math.ceil((busy.workUntil - game.time.worldTime) / secondsPerDay())) : null;
  if (busy.waitsForTurn) return game.i18n.format("UKM.Card.BusyThisTurn", { card: busy.name });
  return left ? game.i18n.format("UKM.Card.BusyFor", { card: busy.name, days: left }) : game.i18n.format("UKM.Card.BusyWith", { card: busy.name });
}

const BRUSH_ICONS = { claim: "fa-flag", unclaim: "fa-flag-checkered", road: "fa-road", noroad: "fa-road-barrier", farm: "fa-wheat-awn", nofarm: "fa-ban", terrain: "fa-mountain-sun", zone: "fa-draw-polygon", reveal: "fa-eye", partly: "fa-eye-low-vision", hide: "fa-cloud", inspect: "fa-magnifying-glass" };
const FOG_BRUSHES = ["reveal", "partly", "hide"];

/** The module's events as the GM has them, ready for the sheet: placement as the form names it, and their stories. */
function moduleEventsForSheet() {
  return getEvents()
    .filter((e) => !e.custom)
    .map((e) => ({ ...e, placementKey: placementKeyOf(e.placement), stories: Object.fromEntries(["criticalSuccess", "success", "failure", "criticalFailure"].map((d) => [d, getStory(e.id, d) ?? ""])) }));
}

/** The GM tab's 2.0 map section: which map is in use, what it holds, and what the GM can do. */
function mapContext(realm) {
  const report = mapReport(realm.map?.zones, realm.map?.hexes);
  const hasOurs = report.hexes > 0;
  const source = mapSource();
  const usingOurs = source === "ours";
  const copied = realm.map?.importedAt != null;
  const date = realm.map?.importedAt != null ? formatDate(realm.map.importedAt) : "";
  const scene = ourMapScene()?.name ?? "";
  let status;
  if (source === "none") status = game.i18n.localize("UKM.Map.StatusFree");
  else if (usingOurs) status = game.i18n.format(copied ? "UKM.Map.StatusOurs" : "UKM.Map.StatusOursScene", { ...report, n: report.hexes, date, scene });
  else if (copied) status = game.i18n.format("UKM.Map.StatusCopied", { ...report, n: report.hexes, date });
  else status = game.i18n.localize("UKM.Map.StatusNone");
  const counts = mapCounts(realm);
  return {
    source,
    hasOurs,
    usingOurs,
    free: source === "none",
    copied,
    canCopy: kingmakerMapAvailable() && source !== "none",
    canUseKingmaker: source !== "kingmaker",
    kingmakerHere: usingOurs && copied && kingmakerMapAvailable(),
    brush: currentBrush(),
    brushes: Object.keys(BRUSHES).filter((name) => fogSettings(realm).on || !FOG_BRUSHES.includes(name)).map((name) => ({ name, label: game.i18n.localize(`UKM.Map.Brush.${name}`), icon: BRUSH_ICONS[name], active: currentBrush() === name })),
    terrains: getTerrains(realm).map((t) => ({ value: t.id, label: t.label, selected: t.id === currentTerrain() })),
    terrainList: getTerrains(realm).map((t) => ({ ...t, travelLabel: game.i18n.localize(`UKM.Map.Terrains.Travel.${t.travel}`), lookLabel: game.i18n.localize(`UKM.Map.Terrains.Look.${t.look}`) })),
    showTerrain: realm.map?.showTerrain === true,
    zoneList: listZones(realm),
    zoneChoices: listZones(realm).map((z) => ({ value: z.id, label: `${z.label} (${z.level})`, selected: z.id === currentZone() })),
    showZones: realm.map?.showZones === true,
    fog: fogContext(realm),
    status,
    counts: [
      { field: "size", value: counts.size },
      { field: "farmland", value: counts.farmland },
      { field: "roads", value: counts.roads },
      ...["lumber", "quarry", "mine"].flatMap((c) => [
        { field: c, value: counts[c] },
        { field: `${c}On`, value: counts[`${c}On`] }
      ])
    ].map((row) => ({ ...row, label: game.i18n.localize(`UKM.Map.Count.${row.field}`) }))
  };
}

function currentTurnReady(realm, seat) {
  return !!currentTurn(realm).ready?.[seat];
}

/** A desk somebody holds or advises (an empty desk can't be "ready"). */
function deskHasHolder(seat) {
  return !!getKingdom()?.leadership?.[seat]?.uuid || !!seatCompanionId(seat) || isHired(seat);
}

function personalChoices(card) {
  const { skills } = cardStage(card);
  const actors = getPlayerCharacters();
  return actors
    .map((actor) => {
      const own = seatsOf(actor.uuid);
      const lent = !own.includes(card.seat);
      const options = [];
      for (const kingdomSkill of skills) {
        for (const slug of PERSONAL_SKILLS[kingdomSkill] ?? []) {
          const statistic = actor.skills?.[slug];
          if (!statistic) continue;
          const odds = estimateCheck(card, { type: "pc", actorUuid: actor.uuid, personalSkill: slug, skill: kingdomSkill });
          options.push({
            value: `${actor.uuid}|${kingdomSkill}|${slug}`,
            label: `${statistic.label} (${statistic.mod >= 0 ? "+" : ""}${statistic.mod}) — ${game.i18n.localize(`UKM.Skill.${kingdomSkill}`)}${odds ? ` — ${odds.label}` : ""}`,
            mod: statistic.mod
          });
        }
      }
      options.sort((a, b) => b.mod - a.mod);
      let group = lent
        ? `${actor.name} (${game.i18n.format("UKM.Card.LentFrom", { desks: own.length ? own.map((s) => game.i18n.localize(`UKM.Seat.${s}`)).join(", ") : game.i18n.localize("UKM.Card.NoDesk") })})`
        : actor.name;
      // Someone already at work, or (with kingdom turns) who has had their card this month, can't take this one.
      const realm = getRealm();
      const busy = busyWith(realm, actor.uuid);
      const spent = !busy && turnCard(card) && spentThisTurn(realm, actor.uuid);
      const unavailable = busy ? busyText(busy) : spent ? game.i18n.localize("UKM.Card.ActedThisMonth") : null;
      if (unavailable) group += ` — ${unavailable}`;
      return { actor, options, group, unavailable };
    })
    .filter((g) => g.options.length);
}

const LOG_SHOWN = 40;
const FOLD_KEY = `${MODULE_ID}.folds`;

/** Which collapsible sections this viewer left open. Only a convenience, so failures are ignored. */
function readFold(name) {
  try {
    return !!JSON.parse(localStorage.getItem(FOLD_KEY) ?? "{}")[name];
  } catch {
    return false;
  }
}

function writeFold(name, open) {
  try {
    const folds = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "{}");
    folds[name] = open;
    localStorage.setItem(FOLD_KEY, JSON.stringify(folds));
  } catch {
    /* storage unavailable */
  }
}

/** The fog section's values, with what the fog will actually look like on this map. */
function fogContext(realm) {
  const f = fogSettings(realm);
  const shows = fogPicture(f);
  const L = (k, d) => game.i18n.format(`UKM.Map.Fog.${k}`, d ?? {});
  let lookNote = L("LookNoteColour");
  if (f.look === "picture") lookNote = shows === KINGMAKER_FOG ? L("LookNoteKingmaker") : shows ? L("LookNoteOwn") : L("LookNoteNone");
  return {
    ...f,
    startsRevealed: f.start === "revealed",
    gmPct: Math.round(f.gm * 100),
    partialPct: Math.round(f.partial * 100),
    lookPicture: f.look === "picture",
    pictureReady: PICTURE_FOG_READY,
    picturePlaceholder: L("PicturePlaceholder"),
    lookNote
  };
}

export class KingdomManager extends HandlebarsApplicationMixin(ApplicationV2) {
  static #instance = null;

  static open() {
    this.#instance ??= new KingdomManager();
    this.#instance.render({ force: true });
    return this.#instance;
  }

  static refresh() {
    if (this.#instance?.rendered) this.#instance.render();
  }

  static DEFAULT_OPTIONS = {
    id: "ukm-manager",
    classes: ["ukm", "ukm-sheet", "ukm-manager", "themed", "theme-light"],
    window: { title: "UKM.Manager.Title", icon: "fa-solid fa-chess-rook", resizable: true },
    position: { width: 860, height: 720 },
    actions: {
      openCard: KingdomManager.#openCard,
      openTownView: KingdomManager.#openTownView,
      openAdventure: KingdomManager.#openAdventure,
      focusHex: KingdomManager.#focusHex,
      drawEvents: KingdomManager.#drawEvents,
      drawMatter: KingdomManager.#drawMatter,
      storyEvent: KingdomManager.#storyEvent,
      storyDone: KingdomManager.#storyDone,
      customNew: () => new CustomEventForm().render(true),
      customEdit: (event, target) => new CustomEventForm({ eventId: target.dataset.eventId }).render(true),
      customPut: KingdomManager.#customPut,
      customDelete: KingdomManager.#customDelete,
      customTemplate: () => foundry.utils.saveDataToFile(toCsv(templateEvents()), "text/csv", "kingdom-events-template.csv"),
      customExport: () => foundry.utils.saveDataToFile(toCsv(getCustomEvents()), "text/csv", "kingdom-events.csv"),
      moduleExport: () => foundry.utils.saveDataToFile(toCsv(moduleEventsForSheet()), "text/csv", "kingdom-module-events.csv"),
      moduleEdit: (event, target) => new CustomEventForm({ stockId: target.dataset.eventId }).render(true),
      moduleOff: KingdomManager.#moduleOff,
      moduleReset: KingdomManager.#moduleReset,
      moduleResetAll: KingdomManager.#moduleResetAll,
      customImport: KingdomManager.#customImport,
      customRemoveAll: KingdomManager.#customRemoveAll,
      customUndo: KingdomManager.#customUndo,
      logEdit: KingdomManager.#logEdit,
      logDelete: KingdomManager.#logDelete,
      logAdd: KingdomManager.#logAdd,
      logClear: KingdomManager.#logClear,
      deckEvent: KingdomManager.#deckEvent,
      openSetup: KingdomManager.#openSetup,
      delegate: KingdomManager.#delegate,
      handlePersonally: KingdomManager.#handlePersonally,
      unassign: KingdomManager.#unassign,
      accept: KingdomManager.#accept,
      useFortune: KingdomManager.#useFortune,
      useFame: KingdomManager.#useFame,
      royalDecree: KingdomManager.#royalDecree,
      royalCharge: KingdomManager.#royalCharge,
      royalCourt: KingdomManager.#royalCourt,
      submitTurn: KingdomManager.#submitTurn,
      turnReady: KingdomManager.#turnReady,
      abdicate: KingdomManager.#abdicate,
      requestService: KingdomManager.#requestService,
      useFavour: KingdomManager.#useFavour,
      escalate: KingdomManager.#escalate,
      rollNow: KingdomManager.#rollNow,
      recordOutcome: KingdomManager.#recordOutcome,
      dismiss: KingdomManager.#dismiss,
      endCard: KingdomManager.#endCard,
      toggleTask: KingdomManager.#toggleTask,
      beginRankUp: KingdomManager.#beginRankUp,
      startProject: KingdomManager.#startProject,
      openHandbook: () => openHandbook(),
      foundCapital: () => KingdomManager.foundCapitalDialog(),
      developTrack: KingdomManager.#developTrack,
      drawTrouble: KingdomManager.#drawTrouble,
      adjustNumbers: KingdomManager.#adjustNumbers,
      gmTrackStage: KingdomManager.#gmTrackStage,
      openMidCampaign: () => new MidCampaignApp().render(true),
      makeCapital: KingdomManager.#makeCapital,
      toggleWaterside: KingdomManager.#toggleWaterside,
      renameSettlement: KingdomManager.#renameSettlement,
      deleteSettlement: KingdomManager.#deleteSettlement,
      reveal: KingdomManager.#reveal,
      tapTreasury: KingdomManager.#tapTreasury,
      hearAudience: KingdomManager.#hearAudience,
      drawAudience: KingdomManager.#drawAudience,
      vote: KingdomManager.#vote,
      fundProposal: KingdomManager.#fundProposal,
      rejectProposal: KingdomManager.#rejectProposal,
      repayDebt: KingdomManager.#repayDebt,
      chooseRankUp: KingdomManager.#chooseRankUp,
      previewRankUp: KingdomManager.#previewRankUp,
      finishRankUp: KingdomManager.#finishRankUp,
      openImport: KingdomManager.#openImport,
      saveMapData: KingdomManager.#saveMapData,
      mapCopy: KingdomManager.#mapCopy,
      mapSource: KingdomManager.#mapSource,
      mapCounts: KingdomManager.#mapCounts,
      mapBrush: (event, target) => pickBrush(target.dataset.brush),
      terrainEdit: KingdomManager.#terrainEdit,
      terrainRemove: (event, target) => sendRequest("gm", { op: "terrainRemove", id: target.dataset.terrain }),
      mapShowTerrain: () => sendRequest("gm", { op: "mapShowTerrain", show: getRealm().map?.showTerrain !== true }),
      mapShowZones: () => sendRequest("gm", { op: "mapShowZones", show: getRealm().map?.showZones !== true }),
      mapFogToggle: () => sendRequest("gm", { op: "mapFog", fog: { on: !fogSettings().on } }),
      mapFogSave: KingdomManager.#mapFogSave,
      mapFogPicture: KingdomManager.#mapFogPicture,
      mapFogReset: KingdomManager.#mapFogReset,
      zoneEdit: KingdomManager.#zoneEdit,
      mapSaveFile: () => {
        const name = (ourMapScene()?.name ?? "kingdom-map").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        foundry.utils.saveDataToFile(JSON.stringify(exportOurMap(), null, 1), "application/json", `${name || "kingdom-map"}.ukm-map.json`);
      },
      mapLoadFile: KingdomManager.#mapLoadFile,
      zoneRemove: (event, target) => sendRequest("gm", { op: "zoneRemove", id: target.dataset.zone })
    }
  };

  static PARTS = {
    header: { template: `modules/${MODULE_ID}/templates/manager/header.hbs` },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    overview: { template: `modules/${MODULE_ID}/templates/manager/overview.hbs`, scrollable: [""] },
    desks: { template: `modules/${MODULE_ID}/templates/manager/desks.hbs`, scrollable: [""] },
    settlements: { template: `modules/${MODULE_ID}/templates/manager/settlements.hbs`, scrollable: [""] },
    council: { template: `modules/${MODULE_ID}/templates/manager/council.hbs`, scrollable: [""] },
    log: { template: `modules/${MODULE_ID}/templates/manager/log.hbs`, scrollable: [""] },
    gm: { template: `modules/${MODULE_ID}/templates/manager/gm.hbs`, scrollable: [""] },
    gmMap: { template: `modules/${MODULE_ID}/templates/manager/gm-map.hbs`, scrollable: [""] },
    gmEvents: { template: `modules/${MODULE_ID}/templates/manager/gm-events.hbs`, scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "overview", icon: "fa-solid fa-landmark", label: "UKM.Manager.Tab.Overview" },
        { id: "desks", icon: "fa-solid fa-inbox", label: "UKM.Manager.Tab.Desks" },
        { id: "settlements", icon: "fa-solid fa-city", label: "UKM.Manager.Tab.Settlements" },
        { id: "council", icon: "fa-solid fa-crown", label: "UKM.Manager.Tab.Council" },
        { id: "log", icon: "fa-solid fa-scroll", label: "UKM.Manager.Tab.Log" },
        { id: "gm", icon: "fa-solid fa-user-secret", label: "UKM.Manager.Tab.Gm" },
        { id: "gmMap", icon: "fa-solid fa-map-location-dot", label: "UKM.Manager.Tab.GmMap" },
        { id: "gmEvents", icon: "fa-solid fa-book-skull", label: "UKM.Manager.Tab.GmEvents" }
      ],
      initial: "desks"
    }
  };

  /** The GM's tabs (setup, map, events) are only for the GM. */
  static GM_TABS = ["gm", "gmMap", "gmEvents"];

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (!game.user.isGM) for (const id of KingdomManager.GM_TABS) delete parts[id];
    return parts;
  }

  _prepareTabs(group) {
    const tabs = super._prepareTabs(group);
    if (group === "primary" && !game.user.isGM) for (const id of KingdomManager.GM_TABS) delete tabs[id];
    return tabs;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.tabs ??= this._prepareTabs?.("primary");
    const kingdom = getKingdom();
    const realm = getRealm();
    const level = kingdom?.level ?? 1;
    const income = weeklyIncome(realm);

    context.isGM = game.user.isGM;
    context.gmAway = !game.user.isGM && !game.users.activeGM;
    context.kingdomActive = !!kingdom?.active;
    context.storyImported = getSetting(SETTINGS.storyImported);
    if (game.user.isGM) context.map = mapContext(realm);
    const fame = getFame();
    context.kingdom = {
      name: kingdom?.name || game.i18n.localize("UKM.Manager.Unnamed"),
      img: kingdom?.img || game.actors.party?.img || "icons/svg/castle.svg",
      capital: kingdom?.capital || "",
      ruler: rulerName(realm),
      famePips: Array.from({ length: fame.max ?? 3 }, (_, i) => i < (fame.value ?? 0)),
      level,
      size: kingdom?.size ?? 0,
      controlDC: getControlDC(),
      unrest: getUnrest(),
      fame,
      ruin: Object.entries(getRuin()).map(([key, r]) => ({
        key,
        label: game.i18n.localize(`UKM.Ruin.${key}`),
        ...r,
        penalty: Math.abs(r.penalty ?? 0),
        percent: Math.round((r.value / Math.max(r.max, 1)) * 100)
      }))
    };
    context.treasury = realm.treasury;
    // Food: what the settlements need each week against the farms; the treasury pays half a BP per missing food.
    const foodNeed = kingdom?.consumption?.value ?? 0;
    const shortfall = weeklyFoodShortfall(realm);
    const foodCost = Math.round(shortfall * 0.5);
    context.income = { ...income, foodNeed, farms: Math.max(0, foodNeed - shortfall), foodCost, net: Math.round((income.total - foodCost) * 10) / 10 };
    context.land = this.#prepareLand(context.income);
    context.debt = realm.debt;
    context.canRepay = realm.debt.amount > 0 && getPlayerCharacters().some((a) => game.user.isGM || a.isOwner);
    context.stats = Object.entries(REALM_STATS).map(([key, def]) => {
      const stat = realm.stats[key];
      return {
        key,
        label: game.i18n.localize(`UKM.Stat.${key}`),
        seat: game.i18n.localize(`UKM.Seat.${def.seat}`),
        skills: def.skills.map((s) => game.i18n.localize(`UKM.Skill.${s}`)).join(", "),
        rank: stat.rank,
        points: stat.points,
        bonus: rankBonus(stat.rank, level),
        proficiency: game.i18n.localize(`UKM.Proficiency.${advisorProficiency(stat.rank).key}`),
        progress: statProgress(stat),
        ...this.#rankUpView(realm, key, def, stat, level),
        routine: Math.round(routinePoints(realm, key, level) * 100) / 100,
        atCap: stat.rank >= rankCap(level)
      };
    });
    const royal = canUseRoyal(game.user, realm);
    context.crown = {
      ruler: rulerName(realm),
      canUse: royal && !!rulerName(realm),
      powers: ROYAL_POWERS.map((power) => ({
        power,
        name: game.i18n.localize(`UKM.Royal.${power === "decree" ? "Decree" : power === "court" ? "Court" : "Charge"}Name`),
        hint: game.i18n.localize(`UKM.Royal.${power === "decree" ? "Decree" : power === "court" ? "Court" : "Charge"}Hint`),
        left: usesLeft(power, realm),
        // With kingdom turns, Hold Court is chosen from the turn bar on the Desks tab.
        button: power === "court" && royal && !!rulerName(realm) && usesLeft(power, realm) > 0 && !turnOn(),
        afterTurn: power !== "decree" && turnOn() && afterTurn(realm)
      })),
      favours: favours(realm).map((f) => ({ ...f, preview: favourPreview(f) })),
      canAbdicate: canAbdicate(game.user, realm),
      abdicateHint: game.i18n.format("UKM.Royal.AbdicateHint", { ruler: rulerName(realm) ?? "" })
    };
    context.services = servicesView(realm);
    context.hasCapital = hasCapital(realm);
    context.canFoundCapital = !context.hasCapital && canFoundCapital(game.user);
    context.settlements = this.#prepareSettlements(realm, level);
    context.canBuild = context.hasCapital && canActForSeat(game.user, "viceroy");
    context.desks = this.#prepareDesks(realm, kingdom);
    // Two columns that each run on their own, so a busy desk doesn't push the one beside it down.
    // Same reading order as before: first desk on the left, second on the right, and so on.
    for (const desk of context.desks) for (const card of desk.cards ?? []) card.folded = readFold(`card-${card.id}`);
    context.deskColumns = [context.desks.filter((d, i) => i % 2 === 0), context.desks.filter((d, i) => i % 2 === 1)];
    context.turn =
      context.hasCapital &&
      turnView(game.user, realm, context.desks.filter((d) => d.holder), {
        canAct: (seat) => canActForSeat(game.user, seat),
        canSubmit: game.user.isGM || (!getSetting(SETTINGS.turnGmOnly) && canUseRoyal(game.user, realm)),
        canCourt: canUseRoyal(game.user, realm) && !!rulerName(realm) && usesLeft("court", realm) > 0
      });
    context.council = this.#prepareCouncil(realm);
    context.ambitions = ambitionsView(realm);
    context.ambitionsDone = context.ambitions.filter((a) => a.complete).length;
    const nowTime = game.time.worldTime;
    context.fortunes = (realm.fortunes ?? [])
      .filter((f) => f.uses > 0 && f.expires > nowTime)
      .sort((a, b) => a.expires - b.expires)
      .map((f) => ({
        text: game.i18n.format("UKM.Fortune.Line", {
          uses: f.uses,
          skills: f.skills?.length ? f.skills.map((s) => game.i18n.localize(`UKM.Skill.${s}`)).join(", ") : game.i18n.localize("UKM.Fortune.AnySkill"),
          date: formatDate(f.expires)
        }),
        from: f.label ? game.i18n.format("UKM.Fortune.From", { name: f.label }) : ""
      }));
    context.foldOpen = { ambitions: readFold("ambitions") };
    context.gmTasks = game.user.isGM
      ? realm.gmTasks
          .slice()
          .sort((a, b) => Number(a.done) - Number(b.done) || b.created - a.created)
          .map((t) => ({
            ...t,
            date: formatDate(t.created),
            cardName: realm.cards.find((c) => c.id === t.card)?.name ?? "",
            canFocus: !!t.hexKey
          }))
      : [];
    context.openTasks = context.gmTasks.filter((t) => !t.done).length;
    if (game.user.isGM) Object.assign(context, this.#prepareGmTools());
    const firstShown = Math.max(0, realm.log.length - LOG_SHOWN);
    context.log = realm.log
      .slice(firstShown)
      .map((entry, i) => ({ ...entry, index: firstShown + i, date: formatDate(entry.time), text: this.#logText(entry) }))
      .reverse();
    context.logMore = Math.max(0, realm.log.length - LOG_SHOWN);
    return context;
  }

  _onRender(context, options) {
    rescanSoon();
    super._onRender?.(context, options);
    for (const fold of this.element.querySelectorAll("details[data-fold]")) {
      fold.addEventListener("toggle", () => writeFold(fold.dataset.fold, fold.open));
    }
    // Desks: fold a card to its title line, or open it again (this viewer's choice).
    for (const toggle of this.element.querySelectorAll("[data-fold-card]")) {
      toggle.addEventListener("click", (ev) => {
        ev.preventDefault();
        const card = toggle.closest(".ukm-card");
        const folded = !card.classList.contains("folded");
        card.classList.toggle("folded", folded);
        toggle.setAttribute("aria-expanded", String(!folded));
        writeFold(`card-${card.dataset.card}`, folded);
      });
    }
    // Desks: fold or open every card on one desk.
    for (const toggle of this.element.querySelectorAll("[data-fold-desk]")) {
      toggle.addEventListener("click", (ev) => {
        ev.preventDefault();
        const cards = [...toggle.closest(".ukm-desk").querySelectorAll(".ukm-card")];
        const fold = cards.some((c) => !c.classList.contains("folded"));
        for (const card of cards) {
          card.classList.toggle("folded", fold);
          card.querySelector("[data-fold-card]")?.setAttribute("aria-expanded", String(!fold));
          writeFold(`card-${card.dataset.card}`, fold);
        }
      });
    }
    // GM tab: hide the story events already done (this viewer's choice).
    this.element.querySelector("input[name=ukm-story-hide-done]")?.addEventListener("change", (ev) => {
      writeFold("story-hide-done", ev.target.checked);
      this.render();
    });
    // GM tab: the terrain the terrain brush paints.
    this.element.querySelector("select[name=ukm-map-terrain]")?.addEventListener("change", (ev) => pickTerrain(ev.target.value));
    // Folding sections stay as the GM left them when the window redraws after a change.
    for (const el of this.element.querySelectorAll("details[data-keep-open]")) {
      el.open = KingdomManager.#openSections.has(el.dataset.keepOpen);
      el.addEventListener("toggle", () => (el.open ? KingdomManager.#openSections.add(el.dataset.keepOpen) : KingdomManager.#openSections.delete(el.dataset.keepOpen)));
    }
    this.element.querySelector("select[name=ukm-map-zone]")?.addEventListener("change", (ev) => pickZone(ev.target.value));
    // GM tab: picking a chapter shows its story events.
    this.element.querySelector("select[name=ukm-story-chapter]")?.addEventListener("change", async (ev) => {
      if (game.user.isGM) await setSetting(SETTINGS.chapter, Number(ev.target.value));
      this.render();
    });
  }

  async _preparePartContext(partId, context) {
    context = await super._preparePartContext(partId, context);
    if (context.tabs?.[partId]) context.tab = context.tabs[partId];
    return context;
  }

  #prepareDesks(realm, kingdom) {
    const assignments = getSetting(SETTINGS.seatAssignments) ?? {};
    const hexes = new Map(getHexDefinitions().map((h) => [h.key, h]));
    const now = game.time.worldTime;

    return SEATS.map((seat) => {
      const leaderUuid = kingdom?.leadership?.[seat]?.uuid;
      const leader = leaderUuid ? fromUuidSync(leaderUuid) : null;
      const assignment = assignments[seat] ?? {};
      const companionId = seatCompanionId(seat);
      const companion = companionId ? getCompanion(companionId) : null;
      const placedId = rawSeatCompanionId(seat);
      const sulking = placedId && placedId !== "hired" && !companionId ? getCompanion(placedId) : null;
      const hired = isHired(seat);
      const supervisor = assignment.supervisor ? fromUuidSync(assignment.supervisor) : null;
      const mine =
        (leader?.isOwner && !game.user.isGM) || (supervisor?.isOwner && !game.user.isGM) || false;
      const canAct = canActForSeat(game.user, seat);
      // The desk is held by a character (or nobody); its delegated work always goes to the advisor.
      const advisorName = companion?.name ?? game.i18n.localize("UKM.Hired.Name");
      const holderName = leader?.name ?? advisorName;
      const advisorBusy = busyWith(realm, `seat:${seat}`);
      const advisorSpent = !advisorBusy && spentThisTurn(realm, `seat:${seat}`);

      const cards = realm.cards
        .filter((c) => c.seat === seat && ["open", "assigned", "escalated", "rolled"].includes(c.status))
        .sort((a, b) => a.deadline - b.deadline)
        .map((card) => {
          const event = getCardEvent(card);
          const hex = card.target?.hexKey ? hexes.get(card.target.hexKey) : null;
          const zone = hex ? getZone(hex.zone) : null;
          const showPlace = game.user.isGM || !card.target?.hidden || card.revealed;
          const days = daysUntil(card.deadline, now);
          const stage = cardStage(card);
          const resting = isResting(card, now);
          const open = card.status === "open" && !resting;
          return {
            ...card,
            stageLabel: stage.stage?.label ?? null,
            progressText: stage.stage?.goal ? game.i18n.format("UKM.Card.Progress", { label: stage.stage.progressLabel ?? "", now: card.progress ?? 0, goal: stage.stage.goal }) : null,
            isOpen: card.status === "open",
            restingUntil: resting ? formatDate(card.restUntil) : null,
            restingText: resting ? game.i18n.format(stage.stage?.label && card.stageStarted === card.stage ? "UKM.Card.RestingStage" : "UKM.Card.RestingIn", { stage: stage.stage?.label ?? "", days: Math.max(1, daysUntil(card.restUntil, now)), date: formatDate(card.restUntil) }) : null,
            tryLabel: (card.months ?? 1) > 1 ? game.i18n.format((stage.stage?.deadlineDays ?? event?.deadlineDays ?? 30) <= 7 ? "UKM.Card.Week" : "UKM.Card.Month", { n: card.months }) : null,
            isAssigned: card.status === "assigned",
            isEscalated: card.status === "escalated",
            isRolled: card.status === "rolled",
            rolledResult: card.pendingRoll ? game.i18n.localize(`UKM.Degree.${DEGREES[card.pendingRoll.degree]}`) : null,
            canAccept: card.status === "rolled" && canAct,
            rerolls: card.status === "rolled" && card.pendingRoll && !card.pendingRoll.fortuneUsed && canCallBack(game.user, card) ? fortuneUses(realm, card.pendingRoll.skill) : 0,
            fameReroll: card.status === "rolled" && card.pendingRoll && !card.pendingRoll.fortuneUsed && canCallBack(game.user, card) && getFame().value > 0,
            canDecree: card.status === "rolled" && !!card.pendingRoll && !card.pendingRoll.decreeUsed && canUseRoyal(game.user, realm) && !!rulerName(realm) && usesLeft("decree", realm) > 0,
            canCharge: card.kind === "project" && card.status === "assigned" && !!card.workUntil && canUseRoyal(game.user, realm) && !!rulerName(realm) && usesLeft("charge", realm) > 0 && !afterTurn(realm),
            rerollTag: ["open", "assigned"].includes(card.status) ? Math.max(0, ...stage.skills.map((sk) => fortuneUses(realm, sk))) : 0,
            workDays: card.workUntil ? Math.max(0, daysUntil(card.workUntil, now)) : null,
            assigneeName: card.assignee?.name ?? null,
            assigneePersonal: card.assignee?.type === "pc",
            canDelegate: open && canAct && !!holderName && !advisorBusy && !(advisorSpent && turnCard(card)) && card.kind !== "audience",
            advisorBusy: open && !!advisorBusy,
            advisorBusyText: open && advisorBusy ? busyText(advisorBusy) : "",
            advisorSpent: open && advisorSpent && turnCard(card),
            waitingTurn: card.status === "assigned" && !!card.waitsForTurn,
            canHandle: open && canAct && !event?.advisorOnly && card.kind !== "audience",
            helping: !!card.assignee?.helping,
            isAudience: card.kind === "audience",
            isProject: card.kind === "project",
            canReveal: game.user.isGM && !!card.target?.hexKey && card.kind !== "project",
            canHear: open && canAct && card.kind === "audience",
            canUnassign: card.status === "assigned" && canCallBack(game.user, card),
            canEscalate: open && canAct && !!event?.escalate,
            outcomes: outcomePreview(card),
            advisorOdds: open && holderName ? stage.skills.map((sk) => oddsView(estimateCheck(card, { type: "advisor", skill: sk }, realm))).filter(Boolean) : [],
            currentOdds: card.status === "assigned" && card.assignee ? oddsView(estimateCheck(card, card.assignee, realm)) : null,
            hook: event?.hook ?? "",
            skill: stage.skills.map((s) => game.i18n.localize(`UKM.Skill.${s}`)).join(" / "),
            mod: cardLevelMod(card, realm) + (card.dcAdjust ?? 0),
            continuous: event?.traits?.includes("continuous"),
            continuousHint: event?.continuous ? game.i18n.format("UKM.Card.ContinuousUntil", { ends: endsText(event) || "…" }) : null,
            gmEnds: game.user.isGM && (event?.continuous?.endOn ?? []).includes("gm") && card.status !== "resolved",
            gmNote: game.user.isGM ? event?.gmNote ?? null : null,
            escalate: !!event?.escalate,
            daysLeft: days,
            urgent: days <= 7 && !resting,
            place: showPlace
              ? card.target?.settlement || (zone ? `${zone.label} (${game.i18n.localize("UKM.Manager.Level")} ${zone.level})` : null)
              : game.i18n.localize("UKM.Manager.Unknown"),
            canFocus: showPlace && !!card.target?.hexKey,
            // A settlement's problem says which settlement in its title, so two plagues can be told apart.
            name: showPlace && card.target?.settlement && event?.placement?.type === "settlement" && !card.name.includes(card.target.settlement) ? `${card.name} (${card.target.settlement})` : card.name,
            hasPage: game.user.isGM && !!getImportedPage(`event-${card.eventId}`),
            adventureLink: game.user.isGM && !!event?.apHeading && !!adventurePage(event.apHeading),
          };
        });

      const companionActor = companion ? game.actors.find((a) => a.name.toLowerCase().startsWith(companion.name.toLowerCase())) : null;
      return {
        seat,
        label: game.i18n.localize(`UKM.Seat.${seat}`),
        stat: game.i18n.localize(`UKM.Stat.${Object.keys(REALM_STATS).find((k) => REALM_STATS[k].seat === seat)}`),
        img: leader?.img ?? companionActor?.img ?? (holderName ? "icons/svg/mystery-man.svg" : null),
        holder: holderName,
        isCompanion: !leader && (!!companion || hired),
        sulking: sulking ? game.i18n.format("UKM.Attitude.WontAdvise", { name: sulking.name, attitude: game.i18n.localize(`UKM.Attitude.${companionAttitude(sulking.id)}`) }) : null,
        advisor: leader ? advisorName : null,
        advisorHired: hired,
        supervisor: supervisor && supervisor.uuid !== leader?.uuid ? supervisor.name : null,
        mine,
        openToAll: seatOpenToAll(seat),
        canStartProject: canAct && hasCapital(realm) && projectsForSeat(seat).length > 0,
        canTap: seat === "treasurer" && canAct && tapMode() !== "disabled",
        cards,
        empty: !cards.length
      };
    });
  }

  /** The Realm tab's "The land": what the Kingmaker map holds in claimed hexes and what it gives. */
  #prepareLand(income) {
    if (!hasLand()) return { available: false };
    const land = landSummary();
    const label = (group, key) => {
      const k = `UKM.Land.${group}.${key}`;
      return game.i18n.has(k) ? game.i18n.localize(k) : key.charAt(0).toUpperCase() + key.slice(1);
    };
    const SETTLEMENTS = ["village", "town", "city", "metropolis"];
    const farms = land.features.farmland ?? 0;
    const camps = Object.entries(land.camps).map(([camp, n]) => {
      const worked = land.commodities[CAMP_COMMODITY[camp]] ? Math.min(n, land.commodities[CAMP_COMMODITY[camp]] - (land.idle[CAMP_COMMODITY[camp]] ?? 0)) : 0;
      return game.i18n.format("UKM.Land.CampLine", { n, camp: label("Camp", camp), worked });
    });
    const idle = Object.entries(land.idle).map(([c, n]) => `${label("Commodity", c)} ×${n}`);
    const commodities = Object.entries(land.commodities).map(([c, n]) => `${label("Commodity", c)} ×${n}`);
    const other = Object.entries(land.features)
      .filter(([type]) => type !== "farmland" && type !== "road" && !SETTLEMENTS.includes(type))
      .map(([type, n]) => `${label("Feature", type)} ×${n}`);
    return {
      available: true,
      hexes: land.hexes,
      farms,
      foodLine:
        game.i18n.format("UKM.Land.FoodLine", { farms, need: income.foodNeed }) +
        (income.foodCost ? ` ${game.i18n.format("UKM.Land.FoodShort", { short: income.foodNeed - income.farms, bp: income.foodCost })}` : ""),
      roads: land.features.road ?? 0,
      settlements: SETTLEMENTS.reduce((sum, t) => sum + (land.features[t] ?? 0), 0),
      camps,
      worksiteBp: income.worksites,
      commodities,
      idle,
      other,
      // Where the numbers come from: the Kingmaker map, or (2.0) the kingdom's own copy of it.
      ours: mapSource() === "ours",
      free: mapSource() === "none"
    };
  }

  #prepareSettlements(realm, level) {
    const label = (type) => game.i18n.localize(`UKM.Settlement.Type.${type}`);
    const skill = (s) => game.i18n.localize(`UKM.Skill.${s}`);
    const all = settlements(realm);
    const hexes = new Map(getHexDefinitions().map((h) => [h.key, h]));
    const quiet = inQuietStart(realm);
    const capitalFounded = all.find((x) => x.capital)?.founded ?? 0;
    const quietDays = quiet ? Math.max(1, Math.ceil(((getTroubleData().quietDays ?? 90) * 86400 - (game.time.worldTime - capitalFounded)) / 86400)) : 0;
    return all
      .slice()
      .sort((a, b) => Number(b.capital) - Number(a.capital) || a.name.localeCompare(b.name))
      .map((s) => {
        const state = settlementState(s, realm);
        const discount = projectDiscount(s, realm);
        const hexKey = settlementHex(s);
        const tracks = getTracks().map((track) => {
          const current = hasPinnacle(s, track.id) ? PINNACLE : trackStage(s, track.id);
          const now = current >= 0 ? stageDef(track.id, current) : null;
          const underway = trackUnderway(s.id, track.id, realm);
          const step = nextStep(s, track.id, { kingdomLevel: level, others: all, working: underway });
          const stoppedBy = step.blocked ? null : trackBlockedBy(realm, s, track.id);
          if (stoppedBy) Object.assign(step, { blocked: "Event", event: stoppedBy });
          // A failed upgrade waits until next month (this track in this settlement only).
          if (!step.blocked && failedThisMonth("develop-settlement", realm, { settlementId: s.id, id: track.id })) step.blocked = "Failed";
          const bp = step.bp ? Math.max(1, Math.round(step.bp * (1 - discount / 100))) : null;
          const blocked = step.blocked && step.blocked !== "Working" ? game.i18n.format(`UKM.Track.Block.${step.blocked}`, { level: step.level ?? "", event: step.event ?? "" }) : null;
          return {
            id: track.id,
            name: track.name,
            basic: !!track.basic,
            seatLabel: game.i18n.localize(`UKM.Seat.${track.seat}`),
            stageLabel: current === PINNACLE ? game.i18n.localize("UKM.Track.Pinnacle") : current === 0 ? game.i18n.localize("UKM.Track.Starter") : current > 0 ? `+${current}` : "",
            pinnacle: current === PINNACLE,
            now,
            next: step.def && step.blocked !== "Done" ? step.def : null,
            nextIsPinnacle: step.stage === PINNACLE,
            cost: bp ? game.i18n.format(discount ? "UKM.Track.CostDiscount" : "UKM.Track.Cost", { bp, days: step.days, pct: discount }) : null,
            canBuild: !step.blocked && hasCapital(realm) && canActForSeat(game.user, track.seat),
            buildLabel: game.i18n.localize(current < 0 || step.stage === PINNACLE ? "UKM.Track.Build" : "UKM.Track.Upgrade"),
            underway,
            blocked,
            canUp: current < (track.pinnacle ? PINNACLE : 3),
            canDown: current > -1,
            stage: current
          };
        });
        const missing = missingNeeds(s).map(({ trackId, min }) => {
          const def = stageDef(trackId, min);
          return game.i18n.format("UKM.Track.MissingItem", { track: getTracks().find((t) => t.id === trackId)?.name ?? trackId, stage: def?.name ?? "" });
        });
        return {
          id: s.id,
          name: s.name,
          capital: s.capital,
          waterside: s.waterside,
          typeLabel: label(sizeFor(s)),
          consumption: state.consumption,
          onMap: !!hexKey,
          hexKey,
          panorama: renderPanorama(s, { terrain: hexTerrain(hexKey) ?? hexes.get(hexKey)?.terrain ?? null }),
          bonuses: Object.entries(trackBonuses(s)).map(([k, v]) => `${skill(k)} +${v}`),
          missing: missing.length ? game.i18n.format("UKM.Track.Missing", { size: label(sizeFor(s)), list: missing.join(", ") }) : null,
          tenements: hasTenements(s),
          canDrawTrouble: game.user.isGM && troubleOptions(s).length > 0,
          troubleRisk: !quiet && missing.length > 0,
          quietNote: quiet && (missing.length || hasTenements(s)) ? game.i18n.format("UKM.Trouble.Quiet", { days: quietDays }) : null,
          foldKey: `settlement-${s.id}`,
          foldOpen: readFold(`settlement-${s.id}`),
          tracksSummary: game.i18n.format("UKM.Track.Summary", { built: tracks.filter((t) => t.now).length, total: tracks.length, ready: tracks.filter((t) => t.canBuild).length }),
          tracks
        };
      });
  }

  #logText(entry) {
    const key = `UKM.Log.${entry.type}`;
    const data = { name: entry.text ?? "", amount: entry.amount ?? 0 };
    return game.i18n.has(key) ? game.i18n.format(key, data) : entry.text ?? entry.type;
  }

  static #openAdventure(event, target) {
    const heading = target.dataset.heading ?? getCardEvent(getRealm().cards.find((c) => c.id === target.closest("[data-card]")?.dataset.card))?.apHeading;
    if (!openAdventurePage(heading)) ui.notifications.info(game.i18n.localize("UKM.Card.NoAdventure"));
  }

  static #openTownView(event, target) {
    TownViewer.show(target.dataset.settlement);
  }

  static #openCard(event, target) {
    const card = getRealm().cards.find((c) => c.id === target.closest("[data-card]")?.dataset.card);
    const page = card ? getImportedPage(`event-${card.eventId}`) : null;
    page?.parent.sheet.render(true, { pageId: page.id });
  }

  static async #focusHex(event, target) {
    const taskId = target.closest("[data-task]")?.dataset.task;
    const hexKey = target.dataset.hex
      ? target.dataset.hex
      : taskId
        ? getRealm().gmTasks.find((t) => t.id === taskId)?.hexKey
        : findCard(target)?.target?.hexKey;
    if (hexKey) await focusHex(hexKey);
  }

  static async #drawEvents() {
    await sendRequest("gm", { op: "drawEvents" });
  }

  static async #delegate(event, target) {
    const card = findCard(target);
    if (!card) return;
    const skill = await pickKingdomSkill(card);
    if (!skill) return;
    await sendRequest("assign", { cardId: card.id, type: "advisor", skill });
  }

  static async #handlePersonally(event, target) {
    const card = findCard(target);
    if (!card) return;
    const groups = personalChoices(card);
    if (!groups.length) {
      ui.notifications.warn(game.i18n.localize("UKM.Card.NoPersonalSkill"));
      return;
    }
    if (groups.every((g) => g.unavailable)) {
      ui.notifications.warn(game.i18n.localize("UKM.Card.NobodyFree"));
      return;
    }
    // Free characters first; the others are listed but can't be picked.
    groups.sort((a, b) => !!a.unavailable - !!b.unavailable);
    const select = groups
      .map(({ group, options, unavailable }) => `<optgroup label="${Handlebars.escapeExpression(group)}">${options.map((o) => `<option value="${o.value}"${unavailable ? " disabled" : ""}>${Handlebars.escapeExpression(o.label)}</option>`).join("")}</optgroup>`)
      .join("");
    const dc = game.i18n.localize("UKM.Card.PersonalHint");
    const choice = await UkmDialog.prompt({
      window: { title: card.name },
      content: `<p class="hint">${dc}</p><div class="form-group"><label>${game.i18n.localize("UKM.Card.Who")}</label><select name="choice">${select}</select></div>`,
      ok: { label: game.i18n.localize("UKM.Card.HandlePersonally"), callback: (event, button) => button.form.elements.choice.value },
      rejectClose: false
    });
    if (!choice) return;
    const [actorUuid, skill, personalSkill] = choice.split("|");
    await sendRequest("assign", { cardId: card.id, type: "pc", actorUuid, skill, personalSkill });
  }

  static async #unassign(event, target) {
    const card = findCard(target);
    if (card) await sendRequest("unassign", { cardId: card.id });
  }

  #rankUpView(realm, key, def, stat, level) {
    const project = rankUpProject(realm, key);
    const canAct = canActForSeat(game.user, def.seat);
    const ready = canRankUp(stat, level);
    return {
      ready: ready && !project,
      rankUpWorking: project?.status === "working",
      rankUpChoosing: project?.status === "choosing",
      rankUpDays: project?.status === "working" ? Math.max(0, daysUntil(project.until)) : null,
      projectId: project?.id ?? null,
      canBegin: ready && !project && canAct,
      canChoose: project?.status === "choosing" && canAct,
      cost: rankUpCost(realm)
    };
  }

  static async #startProject(event, target) {
    const seat = target.closest("[data-seat]")?.dataset.seat;
    const defs = projectsForSeat(seat);
    if (!defs.length) return;
    const esc = Handlebars.escapeExpression;
    const type =
      defs.length === 1
        ? defs[0].id
        : await UkmDialog.wait({
            window: { title: game.i18n.localize("UKM.Project.StartTitle") },
            content: `<ul class="ukm-scene-options">${defs.map((d) => `<li><strong>${esc(d.name)}</strong> ${esc(d.hook)}</li>`).join("")}</ul>`,
            buttons: defs.map((d) => ({ action: d.id, label: failedThisMonth(d.id) ? `${d.name} (${game.i18n.localize("UKM.Turn.NextTurn")})` : d.name })),
            rejectClose: false
          });
    const def = type ? getProject(type) : null;
    if (def) await KingdomManager.#projectDialog(def);
  }

  static async #projectDialog(def) {
    const esc = Handlebars.escapeExpression;
    if (def.id !== "develop-settlement" && failedThisMonth(def.id)) {
      ui.notifications.warn(game.i18n.format("UKM.Request.Reason.FailedThisMonth", { name: def.name }));
      return;
    }
    const targets = projectTargets(def);
    if (!targets.length) {
      ui.notifications.warn(game.i18n.localize(`UKM.Project.NoTargets.${def.target}`));
      return;
    }
    const picked = targets[0];
    const probe = { eventId: `project:${def.id}`, seat: def.seat, dcAdjust: 0 };
    const odds = estimateCheck(probe, { type: "advisor", skill: def.skill[0] });
    const quoteText = (q) => game.i18n.format("UKM.Project.Quote", { cost: q.cost, days: q.days });
    let body = `<p>${quoteText(projectQuote(def, picked))}</p>`;
    if (def.id === "found-settlement") {
      body += `<div class="form-group"><label>${game.i18n.localize("UKM.Project.SettlementName")}</label><input type="text" name="settlementName" maxlength="60" required placeholder="${esc(game.i18n.localize("UKM.Settlement.NamePlaceholder"))}"></div>
        <div class="form-group"><label>${game.i18n.localize("UKM.Settlement.Waterside")}</label><input type="checkbox" name="waterside"></div>
        <p class="hint">${game.i18n.localize("UKM.Settlement.WatersideHint")}</p>`;
    }
    if (isHexProject(def)) {
      body += `<div class="form-group"><label>${game.i18n.localize("UKM.Project.WhereNote")}</label><input type="text" name="where" maxlength="80" placeholder="${esc(game.i18n.localize("UKM.Project.WherePlaceholder"))}"></div>
        <p class="hint">${game.i18n.localize("UKM.Project.WhereHint")}</p>`;
    }
    if (def.id === "establish-work-site") {
      body += `<div class="form-group"><label>${game.i18n.localize("UKM.Project.CampLabel")}</label><select name="camp">${["lumber", "quarry", "mine"]
        .map((c) => `<option value="${c}">${game.i18n.localize(`UKM.Project.Camp.${c}`)}</option>`)
        .join("")}</select><p class="hint">${game.i18n.localize("UKM.Project.CampHint")}</p></div>`;
    }
    const content = `<p>${esc(def.hook)}</p>${odds ? `<p class="hint">${game.i18n.localize("UKM.Difficulty.Advisor")} ${odds.label}</p>` : ""}
      ${body}<p class="hint">${game.i18n.format("UKM.Project.Treasury", { bp: getRealm().treasury })}</p>`;
    const read = (mode) => (event, button) => {
      const f = button.form.elements;
      return {
        mode,
        camp: f.camp?.value ?? null,
        where: f.where?.value ?? "",
        settlementName: f.settlementName?.value ?? "",
        waterside: !!f.waterside?.checked
      };
    };
    const buttons = [{ action: "start", label: game.i18n.localize("UKM.Project.Start"), icon: "fa-solid fa-hammer", default: true, callback: read("start") }];
    if (getSetting(SETTINGS.council)) buttons.push({ action: "propose", label: game.i18n.localize("UKM.Council.Propose"), icon: "fa-solid fa-landmark-dome", callback: read("propose") });
    const choice = await UkmDialog.wait({ window: { title: def.name }, position: { width: 560 }, content, buttons, rejectClose: false });
    if (!choice?.mode) return;
    if (def.id === "found-settlement" && !choice.settlementName.trim()) {
      ui.notifications.warn(game.i18n.localize("UKM.Request.Reason.NoName"));
      return;
    }
    const request = {
      type: def.id,
      hexKey: picked.hexKey,
      settlementId: picked.settlementId ?? null,
      camp: choice.camp,
      where: choice.where,
      settlementName: choice.settlementName,
      waterside: choice.waterside
    };
    await sendRequest(choice.mode === "propose" ? "proposeProject" : "startProject", request);
  }

  /** The GM picks or names the capital. Used by the Settlements tab and by Setup. */
  static async foundCapitalDialog() {
    const esc = Handlebars.escapeExpression;
    const onMap = unknownMapSettlements();
    const mapChoices = onMap.length
      ? `<p>${game.i18n.localize("UKM.Settlement.UseMap")}</p>${onMap
          .map((h, i) => `<label class="ukm-radio"><input type="radio" name="choice" value="${h.key}" ${i === 0 ? "checked" : ""}> ${esc(h.name)} (${game.i18n.localize(`UKM.Settlement.Type.${h.type}`)})</label>`)
          .join("")}<label class="ukm-radio"><input type="radio" name="choice" value=""> ${game.i18n.localize("UKM.Settlement.NewVillage")}</label><hr>`
      : `<input type="hidden" name="choice" value="">`;
    const content = `<p>${game.i18n.localize("UKM.Settlement.FirstStep")}</p>${mapChoices}
      <div class="form-group"><label>${game.i18n.localize("UKM.Settlement.Name")}</label><input type="text" name="name" maxlength="60" placeholder="${esc(game.i18n.localize("UKM.Settlement.NamePlaceholder"))}"></div>
      <div class="form-group"><label>${game.i18n.localize("UKM.Settlement.Waterside")}</label><input type="checkbox" name="waterside"></div>
      <p class="hint">${game.i18n.localize("UKM.Settlement.WatersideHint")}</p>
      <div class="form-group"><label>${game.i18n.localize("UKM.Project.WhereNote")}</label><input type="text" name="where" maxlength="80" placeholder="${esc(game.i18n.localize("UKM.Project.WherePlaceholder"))}"></div>
      <p class="hint">${game.i18n.localize("UKM.Project.WhereHint")}</p>`;
    const choice = await UkmDialog.prompt({
      window: { title: game.i18n.localize("UKM.Settlement.FoundCapital") },
      position: { width: 480 },
      content,
      ok: {
        label: game.i18n.localize("UKM.Settlement.FoundCapital"),
        icon: "fa-solid fa-flag",
        callback: (event, button) => {
          const f = button.form.elements;
          const mapHex = button.form.querySelector("input[name=choice]:checked")?.value ?? f.choice?.value ?? "";
          return { mapHex: mapHex || null, name: f.name.value, waterside: f.waterside.checked, where: f.where.value };
        }
      },
      rejectClose: false
    });
    if (!choice) return;
    if (!choice.mapHex && !choice.name.trim()) {
      ui.notifications.warn(game.i18n.localize("UKM.Request.Reason.NoName"));
      return;
    }
    await sendRequest("foundCapital", choice);
  }

  static async #developTrack(event, target) {
    const settlementId = target.closest("[data-settlement]")?.dataset.settlement;
    const trackId = target.closest("[data-track]")?.dataset.track;
    if (!settlementId || !trackId) return;
    const request = { type: "develop-settlement", settlementId, track: trackId };
    if (getSetting(SETTINGS.council)) {
      const mode = await UkmDialog.wait({
        window: { title: game.i18n.localize("UKM.Track.Build") },
        content: `<p>${game.i18n.localize("UKM.Council.ProposeOrStart")}</p>`,
        buttons: [
          { action: "start", label: game.i18n.localize("UKM.Project.Start"), icon: "fa-solid fa-hammer", default: true },
          { action: "propose", label: game.i18n.localize("UKM.Council.Propose"), icon: "fa-solid fa-landmark-dome" }
        ],
        rejectClose: false
      });
      if (!mode) return;
      await sendRequest(mode === "propose" ? "proposeProject" : "startProject", request);
      return;
    }
    await sendRequest("startProject", request);
  }

  /** GM: set the kingdom's numbers by hand (the PF2e kingdom sheet isn't used any more). */
  static async #adjustNumbers() {
    if (!game.user.isGM) return;
    const realm = getRealm();
    const fame = getFame();
    const ruins = getRuin();
    const esc = Handlebars.escapeExpression;
    const num = (name, value, min = 0, max = 999) => `<input type="number" name="${name}" value="${value}" min="${min}" max="${max}" step="1">`;
    const rows = Object.entries(ruins)
      .map(([key, r]) => `<tr><td>${game.i18n.localize(`UKM.Ruin.${key}`)}</td><td>${num(`${key}.value`, r.value, 0, 99)}</td><td>${num(`${key}.max`, r.max, 1, 99)}</td><td>${num(`${key}.penalty`, Math.abs(r.penalty ?? 0), 0, 20)}</td></tr>`)
      .join("");
    const content = `<p class="hint">${game.i18n.localize("UKM.Adjust.Hint")}</p>
      <div class="form-group"><label>BP</label>${num("treasury", realm.treasury, -9999, 99999)}</div>
      <div class="form-group"><label>${game.i18n.localize("UKM.Manager.Unrest")}</label>${num("unrest", getUnrest(), 0, 99)}</div>
      <div class="form-group"><label>${game.i18n.localize("UKM.Manager.Fame")}</label>${num("fame", fame.value, 0, fame.max ?? 3)}</div>
      <table class="ukm-adjust"><thead><tr><th></th><th>${game.i18n.localize("UKM.Adjust.Ruin")}</th><th>${game.i18n.localize("UKM.Adjust.Threshold")}</th><th>${game.i18n.localize("UKM.Adjust.Penalty")}</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="form-group"><label>${game.i18n.localize("UKM.Adjust.Trade")}</label>${num("trade", realm.tradeAgreements.length, 0, 20)}</div>
      <details class="ukm-fold"><summary>${game.i18n.localize("UKM.Adjust.Stats")}</summary>
        <table class="ukm-adjust"><thead><tr><th></th><th>${game.i18n.localize("UKM.Manager.Rank")}</th><th>${game.i18n.localize("UKM.Adjust.Points")}</th></tr></thead><tbody>${Object.keys(REALM_STATS)
          .map((stat) => `<tr><td>${game.i18n.localize(`UKM.Stat.${stat}`)}</td><td>${num(`stats.${stat}.rank`, realm.stats[stat]?.rank ?? 0, 0, 10)}</td><td>${num(`stats.${stat}.points`, Math.floor(realm.stats[stat]?.points ?? 0), 0, 99)}</td></tr>`)
          .join("")}</tbody></table>
      </details>
      <details class="ukm-fold"><summary>${game.i18n.localize("UKM.Adjust.Ambitions")}</summary>
        <table class="ukm-adjust"><thead><tr><th></th><th>${game.i18n.localize("UKM.Adjust.Steps")}</th><th>${game.i18n.localize("UKM.Adjust.Handled")}</th></tr></thead><tbody>${ambitionsView(realm)
          .map((a) => `<tr><td>${esc(a.seatLabel)}: ${esc(a.title)}</td><td>${num(`ambitions.${a.seat}`, a.reached, 0, a.total)}</td><td>${num(`seatRecord.${a.seat}`, realm.seatRecord?.[a.seat] ?? 0, 0, 999)}</td></tr>`)
          .join("")}</tbody></table>
        <p class="hint">${game.i18n.localize("UKM.Adjust.AmbitionsHint")}</p>
      </details>`;
    const data = await UkmDialog.prompt({
      window: { title: game.i18n.localize("UKM.Adjust.Title") },
      position: { width: 520 },
      content,
      ok: { label: game.i18n.localize("UKM.Adjust.Save"), callback: (event, button) => foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(button.form).object) },
      rejectClose: false
    });
    if (data) await sendRequest("gm", { op: "adjust", data });
  }

  static async #drawTrouble(event, target) {
    const settlementId = target.closest("[data-settlement]")?.dataset.settlement;
    if (settlementId && game.user.isGM) await sendRequest("gm", { op: "drawTrouble", settlementId });
  }

  static async #gmTrackStage(event, target) {
    const settlementId = target.closest("[data-settlement]")?.dataset.settlement;
    const row = target.closest("[data-track]");
    if (!settlementId || !row || !game.user.isGM) return;
    const stage = Number(row.dataset.stage) + Number(target.dataset.step);
    await sendRequest("gm", { op: "trackStage", settlementId, trackId: row.dataset.track, stage });
  }

  static async #makeCapital(event, target) {
    const settlementId = target.closest("[data-settlement]")?.dataset.settlement;
    if (settlementId) await sendRequest("gm", { op: "settlement", settlementId, capital: true });
  }

  /** The GM renames a settlement. The Kingmaker map keeps its own label until the GM changes it there too. */
  static async #renameSettlement(event, target) {
    const settlementId = target.closest("[data-settlement]")?.dataset.settlement;
    const settlement = settlements().find((s) => s.id === settlementId);
    if (!settlement) return;
    const esc = Handlebars.escapeExpression;
    const name = await UkmDialog.prompt({
      window: { title: game.i18n.localize("UKM.Settlement.Rename") },
      content: `<div class="form-group"><label>${game.i18n.localize("UKM.Settlement.NewName")}</label><input type="text" name="name" maxlength="40" value="${esc(settlement.name)}" autofocus></div><p class="hint">${game.i18n.localize("UKM.Settlement.RenameHint")}</p>`,
      ok: { label: game.i18n.localize("UKM.Settlement.Rename"), callback: (event, button) => button.form.elements.name.value },
      rejectClose: false
    });
    if (!name || name.trim() === settlement.name) return;
    await sendRequest("gm", { op: "settlement", settlementId, name });
  }

  static async #toggleWaterside(event, target) {
    const settlementId = target.closest("[data-settlement]")?.dataset.settlement;
    const settlement = settlements().find((s) => s.id === settlementId);
    if (settlement) await sendRequest("gm", { op: "settlement", settlementId, waterside: !settlement.waterside });
  }

  static async #deleteSettlement(event, target) {
    const settlementId = target.closest("[data-settlement]")?.dataset.settlement;
    const settlement = settlements().find((s) => s.id === settlementId);
    if (!settlement) return;
    const ok = await UkmDialog.confirm({
      window: { title: settlement.name },
      content: `<p>${game.i18n.format("UKM.Settlement.DeleteConfirm", { name: Handlebars.escapeExpression(settlement.name) })}</p>`,
      rejectClose: false
    });
    if (ok) await sendRequest("gm", { op: "settlement", settlementId, remove: true });
  }


  #prepareCouncil(realm) {
    const voting = councilVotes();
    // With the council voting, the ruler has no say over proposals; the GM can still overrule.
    const isRuler = voting ? game.user.isGM : canUseRoyal(game.user, realm);
    const all = proposals(realm);
    const view = (p) => {
      const { yes, no } = tally(p);
      return {
        ...p,
        seatLabel: game.i18n.localize(`UKM.Seat.${p.seat}`),
        yes,
        no,
        myVote: p.votes[game.user.id] ?? 0,
        affordable: realm.treasury >= p.cost,
        canFund: isRuler && p.status === "open",
        canReject: p.status === "open" && (isRuler || p.by === game.user.id),
        statusLabel: game.i18n.localize(`UKM.Council.Status.${p.status}`)
      };
    };
    const open = all.filter((p) => p.status === "open").map(view);
    return {
      enabled: getSetting(SETTINGS.council),
      open,
      empty: !open.length,
      recent: all.filter((p) => p.status !== "open").slice(-10).reverse().map(view),
      treasury: realm.treasury,
      asked: open.reduce((sum, p) => sum + p.cost, 0),
      isRuler,
      intro: game.i18n.format(voting ? "UKM.Council.IntroVote" : "UKM.Council.Intro", { n: Math.floor(councilSize() / 2) + 1, size: councilSize() })
    };
  }

  static async #hearAudience(event, target) {
    const card = findCard(target);
    const data = card ? audienceResponses(card) : null;
    if (!data) return;
    const esc = Handlebars.escapeExpression;
    const content = `<div class="ukm-scene"><p><strong>${esc(data.petitioner)}</strong></p><p class="ukm-scene-text">"${esc(data.request)}"</p><ul class="ukm-scene-options">${data.responses
      .map((r) => `<li><strong>${esc(r.label)}</strong>${r.lines.length ? `<br><span class="hint">${r.lines.map(esc).join("; ")}</span>` : ""}</li>`)
      .join("")}</ul></div>`;
    const response = await UkmDialog.wait({
      window: { title: card.name },
      position: { width: 520 },
      content,
      buttons: data.responses.map((r) => ({ action: r.id, label: r.label })),
      rejectClose: false
    });
    if (response) await sendRequest("answerAudience", { cardId: card.id, response });
  }

  static async #drawAudience() {
    await sendRequest("gm", { op: "drawAudience" });
  }

  static async #vote(event, target) {
    const proposalId = target.closest("[data-proposal]")?.dataset.proposal;
    if (proposalId) await sendRequest("voteProposal", { proposalId, vote: Number(target.dataset.vote) });
  }

  static async #fundProposal(event, target) {
    const proposalId = target.closest("[data-proposal]")?.dataset.proposal;
    if (proposalId) await sendRequest("fundProposal", { proposalId });
  }

  static async #rejectProposal(event, target) {
    const proposalId = target.closest("[data-proposal]")?.dataset.proposal;
    if (proposalId) await sendRequest("rejectProposal", { proposalId });
  }

  static #characterOptions() {
    return getPlayerCharacters()
      .filter((a) => game.user.isGM || a.isOwner)
      .map((a) => `<option value="${a.uuid}">${Handlebars.escapeExpression(a.name)}</option>`)
      .join("");
  }

  static async #tapTreasury() {
    const options = KingdomManager.#characterOptions();
    if (!options) return;
    const limit = tapLimit();
    const cost = tapCostBP(limit);
    const debt = getRealm().debt.amount;
    const content = `<p>${game.i18n.format("UKM.Tap.Explain", { gold: limit, cost })}</p>
      ${debt ? `<p class="ukm-urgent">${game.i18n.format("UKM.Tap.DebtWarning", { debt })}</p>` : ""}
      ${tapMode() === "approval" && !game.user.isGM ? `<p class="hint">${game.i18n.localize("UKM.Tap.NeedsApproval")}</p>` : ""}
      <div class="form-group"><label>${game.i18n.localize("UKM.Tap.Recipient")}</label><select name="actor">${options}</select></div>`;
    const actorUuid = await UkmDialog.prompt({
      window: { title: game.i18n.localize("UKM.Tap.Title") },
      position: { width: 480 },
      content,
      ok: { label: game.i18n.localize("UKM.Tap.Confirm"), callback: (event, button) => button.form.elements.actor.value },
      rejectClose: false
    });
    if (actorUuid) await sendRequest("tapTreasury", { actorUuid });
  }

  static async #repayDebt() {
    const options = KingdomManager.#characterOptions();
    const debt = getRealm().debt.amount;
    if (!options || !debt) return;
    const choice = await UkmDialog.prompt({
      window: { title: game.i18n.localize("UKM.Tap.RepayTitle") },
      content: `<p>${game.i18n.format("UKM.Tap.RepayExplain", { debt })}</p>
        <div class="form-group"><label>${game.i18n.localize("UKM.Tap.Payer")}</label><select name="actor">${options}</select></div>
        <div class="form-group"><label>${game.i18n.localize("UKM.Tap.Amount")}</label><input type="number" name="amount" min="1" max="${debt}" value="${debt}"></div>`,
      ok: {
        label: game.i18n.localize("UKM.Tap.Repay"),
        callback: (event, button) => ({ actorUuid: button.form.elements.actor.value, amount: Number(button.form.elements.amount.value) })
      },
      rejectClose: false
    });
    if (choice) await sendRequest("repayDebt", choice);
  }

  static async #beginRankUp(event, target) {
    const stat = target.closest("[data-stat]")?.dataset.stat;
    if (!stat) return;
    const cost = rankUpCost();
    const ok = await UkmDialog.confirm({
      window: { title: game.i18n.format("UKM.Rank.ProjectName", { stat: game.i18n.localize(`UKM.Stat.${stat}`) }) },
      content: `<p>${game.i18n.format("UKM.Rank.BeginConfirm", { cost, days: 14 })}</p>`,
      rejectClose: false
    });
    if (ok) await sendRequest("startRankUp", { stat });
  }

  static #choicesHtml(choices, intro = "") {
    const esc = Handlebars.escapeExpression;
    const always = choices.always.length ? `<p class="hint">${game.i18n.format("UKM.Rank.Always", { effects: choices.always.join(", ") })}</p>` : "";
    return `<div class="ukm-scene">${intro}<p class="ukm-scene-text">${esc(choices.scene)}</p>${always}<ul class="ukm-scene-options">${choices.options
      .map((o) => `<li><strong>${esc(o.label)}</strong> ${esc(o.text)}<br><span class="hint">${o.lines.map(esc).join("; ")}</span>${o.warning ? `<br><span class="ukm-urgent">${esc(o.warning)}</span>` : ""}</li>`)
      .join("")}</ul></div>`;
  }

  static async #previewRankUp(event, target) {
    const stat = target.closest("[data-stat]")?.dataset.stat;
    const current = stat ? getRealm().stats[stat] : null;
    if (!current) return;
    const rank = current.rank + 1;
    const choices = rankUpChoices({ stat, rank });
    if (!choices) return;
    const label = game.i18n.localize(`UKM.Stat.${stat}`);
    const intro = `<p class="hint">${game.i18n.format("UKM.Rank.PreviewHint", { stat: label, rank })}</p>`;
    await UkmDialog.prompt({
      window: { title: game.i18n.format("UKM.Rank.PreviewTitle", { stat: label, rank }) },
      position: { width: 520 },
      content: KingdomManager.#choicesHtml(choices, intro),
      ok: { label: game.i18n.localize("Close") },
      rejectClose: false
    });
  }

  static async #chooseRankUp(event, target) {
    const stat = target.closest("[data-stat]")?.dataset.stat;
    const project = stat ? rankUpProject(getRealm(), stat) : null;
    const choices = project ? rankUpChoices(project) : null;
    if (!choices) return;
    const content = KingdomManager.#choicesHtml(choices);
    const option = await UkmDialog.wait({
      window: { title: `${choices.title} — ${game.i18n.format("UKM.Rank.ToRank", { stat: game.i18n.localize(`UKM.Stat.${stat}`), rank: project.rank })}` },
      position: { width: 520 },
      content,
      buttons: choices.options.map((o) => ({ action: o.id, label: o.label })),
      rejectClose: false
    });
    if (option) await sendRequest("chooseRankUp", { projectId: project.id, option });
  }

  static async #finishRankUp(event, target) {
    const stat = target.closest("[data-stat]")?.dataset.stat;
    const project = stat ? rankUpProject(getRealm(), stat) : null;
    if (project) await sendRequest("gm", { op: "finishRankUp", projectId: project.id });
  }

  static async #reveal(event, target) {
    const card = findCard(target);
    if (card && game.user.isGM) await sendRequest("gm", { op: "reveal", cardId: card.id, revealed: !card.revealed });
  }

  static async #useFame(event, target) {
    const card = findCard(target);
    if (card) await sendRequest("useFame", { cardId: card.id });
  }

  static async #royalDecree(event, target) {
    const card = findCard(target);
    if (card) await sendRequest("royalDecree", { cardId: card.id });
  }

  static async #royalCharge(event, target) {
    const card = findCard(target);
    if (card) await sendRequest("royalCharge", { cardId: card.id });
  }

  static async #requestService(event, target) {
    const esc = Handlebars.escapeExpression;
    const service = getServices().find((s) => s.id === target.closest("[data-service]")?.dataset.service);
    if (!service) return;
    const L = (k) => game.i18n.localize(`UKM.Service.${k}`);
    const select = (name, label, options) => `<div class="form-group"><label>${esc(label)}</label><select name="${name}">${options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("")}</select></div>`;
    const settlementOptions = (getRealm().settlements ?? []).map((s) => ({ value: s.id, label: s.name }));
    let fields = "";
    if (service.detail === "character") fields += select("actorUuid", L("Who"), getPlayerCharacters().map((a) => ({ value: a.uuid, label: a.name })));
    if (service.detail === "route") fields += select("from", L("From"), settlementOptions) + select("to", L("To"), settlementOptions.slice().reverse());
    if (service.detail === "companion") fields += select("companionId", L("Companion"), feastTargets(service).map((c) => ({ value: c.id, label: c.name })));
    if (service.notePrompt) fields += `<div class="form-group"><label>${esc(service.notePrompt)}</label><input type="text" name="note" maxlength="120"></div>`;
    const view = servicesView().find((s) => s.id === service.id);
    const details = await UkmDialog.prompt({
      window: { title: service.name },
      content: `<p>${esc(service.hook)}</p><p class="hint">${view?.cost ?? 0} BP</p>${fields}`,
      ok: {
        label: view?.buyNow ? L("Buy") : L("Ask"),
        callback: (ev, button) => Object.fromEntries([...button.form.elements].filter((el) => el.name).map((el) => [el.name, el.value]))
      },
      rejectClose: false
    });
    if (!details) return;
    const result = await sendRequest("requestService", { serviceId: service.id, details });
    if (result?.ok && result.pending) ui.notifications.info(L("Asked"));
  }

  static async #abdicate() {
    const esc = Handlebars.escapeExpression;
    const options = heirs().map((a) => `<option value="${a.uuid}">${esc(a.name)}</option>`).join("");
    const heirUuid = await UkmDialog.prompt({
      window: { title: game.i18n.localize("UKM.Royal.AbdicateTitle") },
      content: `<p>${esc(game.i18n.format("UKM.Royal.AbdicateHint", { ruler: rulerName() ?? "" }))}</p><div class="form-group"><label>${game.i18n.localize("UKM.Royal.AbdicateAsk")}</label><select name="heir">${options}</select></div>`,
      ok: { label: game.i18n.localize("UKM.Royal.AbdicateConfirm"), callback: (event, button) => button.form.elements.heir.value },
      rejectClose: false
    });
    if (heirUuid) await sendRequest("abdicate", { heirUuid });
  }

  static async #royalCourt() {
    await sendRequest("royalCourt", {});
  }

  /** Submit the kingdom turn: everything planned is rolled at once. Asks first, naming any desk not ready. */
  static async #submitTurn() {
    const realm = getRealm();
    const desks = SEATS.filter((seat) => !currentTurnReady(realm, seat) && deskHasHolder(seat));
    const esc = Handlebars.escapeExpression;
    const n = waitingCards(realm).length;
    const notReady = desks.length
      ? `<p>${game.i18n.format("UKM.Turn.NotReady", { desks: desks.map((s) => esc(game.i18n.localize(`UKM.Seat.${s}`))).join(", ") })}</p>`
      : "";
    const ok = await UkmDialog.confirm({
      window: { title: game.i18n.localize("UKM.Turn.Submit") },
      content: `<p>${game.i18n.format("UKM.Turn.Confirm", { n })}</p>${notReady}<p class="hint">${game.i18n.localize("UKM.Turn.ConfirmHint")}</p>`,
      rejectClose: false
    });
    if (ok) await sendRequest("submitTurn", {});
  }

  static async #turnReady(event, target) {
    const seat = target.dataset.seat;
    const ready = !target.classList.contains("ready");
    await sendRequest("turnReady", { seat, ready });
  }

  static async #useFavour(event, target) {
    const favourId = target.closest("[data-favour]")?.dataset.favour;
    if (favourId) await sendRequest("useFavour", { favourId });
  }

  static async #useFortune(event, target) {
    const card = findCard(target);
    if (card) await sendRequest("useFortune", { cardId: card.id });
  }

  static async #accept(event, target) {
    const card = findCard(target);
    if (card) await sendRequest("accept", { cardId: card.id });
  }

  static async #escalate(event, target) {
    const card = findCard(target);
    if (!card) return;
    const ok = await UkmDialog.confirm({
      window: { title: card.name },
      content: `<p>${game.i18n.localize("UKM.Card.EscalateConfirm")}</p>`,
      rejectClose: false
    });
    if (ok) await sendRequest("escalate", { cardId: card.id });
  }

  static async #rollNow(event, target) {
    const card = findCard(target);
    if (card) await sendRequest("gm", { op: "rollNow", cardId: card.id });
  }

  static async #recordOutcome(event, target) {
    const card = findCard(target);
    if (!card || !game.user.isGM) return;
    const degree = await UkmDialog.wait({
      window: { title: card.name },
      content: `<p>${game.i18n.localize("UKM.Card.RecordPrompt")}</p>`,
      buttons: DEGREES.slice().reverse().map((d) => ({ action: d, label: game.i18n.localize(`UKM.Degree.${d}`) })),
      rejectClose: false
    });
    if (degree) await sendRequest("gm", { op: "record", cardId: card.id, degree });
  }

  static async #endCard(event, target) {
    const card = findCard(target);
    if (!card || !game.user.isGM) return;
    const ok = await UkmDialog.confirm({ window: { title: card.name }, content: `<p>${game.i18n.localize("UKM.Card.EndConfirm")}</p>`, rejectClose: false });
    if (ok) await sendRequest("gm", { op: "endCard", cardId: card.id });
  }

  static async #dismiss(event, target) {
    const card = findCard(target);
    if (!card || !game.user.isGM) return;
    const ok = await UkmDialog.confirm({
      window: { title: card.name },
      content: `<p>${game.i18n.localize("UKM.Card.DismissConfirm")}</p>`,
      rejectClose: false
    });
    if (ok) await sendRequest("gm", { op: "dismiss", cardId: card.id });
  }

  static async #toggleTask(event, target) {
    const id = target.closest("[data-task]")?.dataset.task;
    const task = getRealm().gmTasks.find((t) => t.id === id);
    if (task) await sendRequest("gm", { op: "task", taskId: id });
  }

  /** GM tab: the chosen chapter's story events, and every deck event for Pick an event. */
  #prepareGmTools() {
    const L = (k) => game.i18n.localize(`UKM.Manager.${k}`);
    const chapter = Number(getSetting(SETTINGS.chapter)) || 4;
    const noteKey = `UKM.Manager.StoryNotes.${chapter}`;
    const kinds = { problem: L("PickEventProblem"), opportunity: L("PickEventOpportunity") };
    const done = getRealm().storyDone ?? {};
    return {
      story: {
        chapters: Array.from({ length: 11 }, (_, i) => ({ n: i + 1, label: game.i18n.localize(`UKM.Manager.StoryChapters.${i + 1}`), selected: i + 1 === chapter })),
        note: game.i18n.has(noteKey) ? game.i18n.localize(noteKey) : "",
        hideDone: readFold("story-hide-done"),
        events: getStoryEvents()
          .filter((e) => storyChapter(e) === chapter)
          .map((e) => ({ id: e.id, name: e.name, hook: e.hook ?? "", gmNote: e.gmNote ?? "", heading: e.apHeading && adventurePage(e.apHeading) ? e.apHeading : null, done: done[e.id] != null, doneDate: done[e.id] != null ? formatDate(done[e.id]) : "" }))
          .filter((e) => !(e.done && readFold("story-hide-done")))
      },
      moduleEvents: (() => {
        const ov = getOverrides();
        const merged = new Map(getEvents().map((e) => [e.id, e]));
        return getStockEvents()
          .map((stock) => {
            const e = merged.get(stock.id) ?? stock;
            return {
              id: stock.id,
              name: e.name,
              was: e.name !== stock.name ? stock.name : "",
              seatLabel: game.i18n.localize(`UKM.Seat.${e.seat}`),
              weightLabel: e.weight ? game.i18n.localize(`UKM.Custom.Weight.${e.weight}`) : game.i18n.localize("UKM.Custom.Never"),
              off: e.weight === 0,
              changed: !!ov[stock.id]
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
      })(),
      moduleChanged: Object.keys(getOverrides()).length,
      customEvents: getCustomEvents().map((e) => ({
        id: e.id,
        name: e.name,
        hook: e.hook,
        kind: e.kind,
        kindLabel: game.i18n.localize(`UKM.Custom.Kind.${e.kind}`),
        seatLabel: game.i18n.localize(`UKM.Seat.${e.seat}`),
        weightLabel: e.weight ? game.i18n.localize(`UKM.Custom.Weight.${e.weight}`) : game.i18n.localize("UKM.Custom.Never")
      })),
      customBackup: (() => {
        const b = getCustomBackup();
        if (!b) return null;
        const when = new Date(b.time).toLocaleString();
        return {
          label: game.i18n.localize(b.what === "removeAll" ? "UKM.Custom.Csv.UndoRemove" : "UKM.Custom.Csv.UndoImport"),
          hint: game.i18n.format(b.what === "removeAll" ? "UKM.Custom.Csv.UndoRemoveHint" : "UKM.Custom.Csv.UndoImportHint", { n: b.count, when, back: b.events.length })
        };
      })(),
      deckEvents: getEvents()
        .slice()
        .sort((x, y) => x.name.localeCompare(y.name))
        .map((e) => ({ id: e.id, label: `${e.name} (${kinds[e.kind] ?? e.kind})` }))
    };
  }

  static async #storyEvent(event, target) {
    const eventId = target.dataset.eventId;
    if (eventId) await sendRequest("gm", { op: "storyEvent", eventId });
  }

  /** Put one of the GM's own events on its desk now. */
  static async #customPut(event, target) {
    const eventId = target.dataset.eventId;
    if (eventId) await sendRequest("gm", { op: "deckEvent", eventId });
  }

  static async #customDelete(event, target) {
    const found = getCustomEvents().find((e) => e.id === target.dataset.eventId);
    if (!found) return;
    const yes = await UkmDialog.confirm({
      window: { title: game.i18n.localize("UKM.Custom.DeleteTitle") },
      content: `<p>${game.i18n.format("UKM.Custom.DeleteConfirm", { name: Handlebars.escapeExpression(found.name) })}</p>`,
      rejectClose: false
    });
    if (yes) await deleteCustomEvent(found.id);
  }

  /** A problem from reading the sheet, in words: "row 5: Desk, Failure: Unrest". */
  static #csvProblem(p) {
    const L = (k) => game.i18n.localize(k);
    const what = p.what.map((w) => {
      if (w === "Empty" || w === "NoHeader") return L(`UKM.Custom.Csv.${w}`);
      const [degree, field] = w.split(".");
      return field ? `${L(`UKM.Degree.${degree}`)}: ${L(`UKM.Custom.Field.${field}`)}` : L(`UKM.Custom.Field.${w}`);
    });
    const name = p.name ? ` (${Handlebars.escapeExpression(p.name)})` : "";
    return `<li>${game.i18n.format("UKM.Custom.Csv.Row", { n: p.row })}${name}: ${what.join(", ")}</li>`;
  }

  /** Pick a CSV, show what it holds and what's wrong with it, and import the good rows if the GM says so. */
  static async #customImport() {
    const file = await new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".csv,text/csv";
      input.addEventListener("change", () => resolve(input.files?.[0] ?? null));
      input.addEventListener("cancel", () => resolve(null));
      input.click();
    });
    if (!file) return;
    const read = readCsv(await file.text());
    const L = (k, d) => (d ? game.i18n.format(`UKM.Custom.Csv.${k}`, d) : game.i18n.localize(`UKM.Custom.Csv.${k}`));
    // Rows with the id of one of the module's events change that event; the rest are the GM's own.
    const stockIds = new Set(getStockEvents().map((e) => e.id));
    // Only rows that differ from the event as it reads now: an untouched row changes nothing.
    const stockRows = changedRows(
      read.events.filter((e) => e.stockId && stockIds.has(e.stockId)),
      (id) => {
        const e = moduleEventsForSheet().find((x) => x.id === id);
        if (!e) return null;
        const f = formFromEvent(e);
        const b = buildCustomEvent(f, e.id);
        return b.ok ? overrideFromBuilt(b.event, f.placement) : null;
      }
    );
    const unchanged = read.events.filter((e) => e.stockId && stockIds.has(e.stockId)).length - stockRows.length;
    const events = read.events.filter((e) => !(e.stockId && stockIds.has(e.stockId))).map(({ stockId, ...e }) => e);
    const problems = read.problems;
    const { added, replaced } = mergeImported(getCustomEvents(), events);
    if (stockRows.length || (unchanged && !events.length)) {
      if (!stockRows.length) {
        await UkmDialog.prompt({ window: { title: L("ImportTitle") }, content: `<p>${L("StockNothing", { n: unchanged })}</p>`, rejectClose: false });
        return;
      }
      const content = `<p>${L("StockReady", { n: stockRows.length, own: events.length })}${unchanged ? ` ${L("StockSame", { n: unchanged })}` : ""}</p>${problems.length ? `<p>${L("Skipped", { n: problems.length })}</p><ul class="ukm-csv-problems">${problems.map((p) => KingdomManager.#csvProblem(p)).join("")}</ul>` : ""}<p class="hint">${L("StockNote")}</p>`;
      const go = await UkmDialog.confirm({ window: { title: L("ImportTitle") }, content, yes: { label: L("ImportGo", { n: stockRows.length + events.length }) }, rejectClose: false });
      if (!go) return;
      await saveOverrides(Object.fromEntries(stockRows.map((e) => [e.stockId, overrideFromBuilt(e, e.placementKey)])));
      if (events.length) await importCustomEvents(events);
      ui.notifications.info(L("StockImported", { n: stockRows.length, own: events.length }));
      return;
    }
    const problemList = problems.length ? `<p>${L("Skipped", { n: problems.length })}</p><ul class="ukm-csv-problems">${problems.map((p) => KingdomManager.#csvProblem(p)).join("")}</ul>` : "";
    if (!events.length) {
      await UkmDialog.prompt({ window: { title: L("ImportTitle") }, content: `<p>${L("NothingToImport")}</p>${problemList}`, rejectClose: false });
      return;
    }
    const summary = `<p>${L("Ready", { n: events.length, added, replaced })}</p>${problemList}<p class="hint">${L("UndoNote")}</p>`;
    const yes = await UkmDialog.confirm({
      window: { title: L("ImportTitle") },
      content: summary,
      yes: { label: L("ImportGo", { n: events.length }) },
      rejectClose: false
    });
    if (!yes) return;
    const result = await importCustomEvents(events);
    ui.notifications.info(L("Imported", { added: result.added, replaced: result.replaced }));
  }

  /** Turn one of the module's events off (never drawn) or back on. */
  static async #moduleOff(event, target) {
    const stock = getStockEvents().find((e) => e.id === target.dataset.eventId);
    if (!stock) return;
    const merged = getEvents().find((e) => e.id === stock.id);
    await setEventOff(stock, merged?.weight !== 0);
  }

  /** Put one of the module's events back as it shipped. */
  static async #moduleReset(event, target) {
    const merged = getEvents().find((e) => e.id === target.dataset.eventId);
    if (!merged) return;
    const yes = await UkmDialog.confirm({
      window: { title: game.i18n.localize("UKM.Custom.Module.Reset") },
      content: `<p>${game.i18n.format("UKM.Custom.Module.ResetConfirm", { name: Handlebars.escapeExpression(merged.name) })}</p>`,
      rejectClose: false
    });
    if (yes) await resetOverride(merged.id);
  }

  /** Put every module event back as it shipped (typed code: can't be undone). */
  static async #moduleResetAll() {
    const n = Object.keys(getOverrides()).length;
    const ok = await confirmWithCode({ title: game.i18n.localize("UKM.Custom.Module.ResetAll"), content: `<p>${game.i18n.format("UKM.Custom.Module.ResetAllConfirm", { n })}</p>` });
    if (ok) await game.settings.set(MODULE_ID, EVENT_OVERRIDES, {});
  }

  static async #customRemoveAll() {
    const n = getCustomEvents().length;
    const yes = await UkmDialog.confirm({
      window: { title: game.i18n.localize("UKM.Custom.Csv.RemoveAll") },
      content: `<p>${game.i18n.format("UKM.Custom.Csv.RemoveAllConfirm", { n })}</p>`,
      rejectClose: false
    });
    if (yes) await removeAllCustomEvents();
  }

  static async #customUndo() {
    if (await undoCustomBulk()) ui.notifications.info(game.i18n.localize("UKM.Custom.Csv.Undone"));
  }

  /** The Chronicle entry a button belongs to: its place in the log and its time, which guards against a log that moved. */
  static #logEntry(target) {
    const li = target.closest("[data-log-index]");
    if (!li) return null;
    const index = Number(li.dataset.logIndex);
    const time = Number(li.dataset.logTime);
    const entry = getRealm().log[index];
    return entry && entry.time === time ? { index, time, entry } : null;
  }

  /** The GM's form for a Chronicle entry: its text and how many days ago it happened. */
  static async #logForm(title, { text = "", daysAgo = 0 } = {}) {
    const L = (k) => game.i18n.localize(`UKM.Log.Edit.${k}`);
    const esc = Handlebars.escapeExpression;
    return UkmDialog.prompt({
      window: { title },
      content: `<div class="form-group stacked"><label>${L("Text")}</label><textarea name="text" rows="3">${esc(text)}</textarea></div>
        <div class="form-group"><label>${L("DaysAgo")}</label><input type="number" name="daysAgo" min="0" step="1" value="${daysAgo}"></div>
        <p class="hint">${L("DaysAgoHint")}</p>`,
      ok: { label: L("Save"), callback: (event, button) => ({ text: button.form.elements.text.value, daysAgo: Number(button.form.elements.daysAgo.value) || 0 }) },
      rejectClose: false
    });
  }

  static async #logEdit(event, target) {
    const found = KingdomManager.#logEntry(target);
    if (!found) return;
    const daysAgo = Math.max(0, Math.round((game.time.worldTime - found.time) / secondsPerDay()));
    const result = await KingdomManager.#logForm(game.i18n.localize("UKM.Log.Edit.EditTitle"), { text: KingdomManager.#instance?.#logText(found.entry) ?? found.entry.text ?? "", daysAgo });
    if (result) await sendRequest("gm", { op: "logEdit", index: found.index, time: found.time, text: result.text, daysAgo: result.daysAgo });
  }

  static async #logDelete(event, target) {
    const found = KingdomManager.#logEntry(target);
    if (found) await sendRequest("gm", { op: "logDelete", index: found.index, time: found.time });
  }

  static async #logAdd() {
    const result = await KingdomManager.#logForm(game.i18n.localize("UKM.Log.Edit.AddTitle"));
    if (result?.text?.trim()) await sendRequest("gm", { op: "logAdd", text: result.text, daysAgo: result.daysAgo });
  }

  static async #logClear() {
    const yes = await UkmDialog.confirm({
      window: { title: game.i18n.localize("UKM.Log.Edit.ClearTitle") },
      content: `<p>${game.i18n.localize("UKM.Log.Edit.ClearConfirm")}</p>`,
      rejectClose: false
    });
    if (yes) await sendRequest("gm", { op: "logClear" });
  }

  /** Mark a story event as happened without sending it, or undo the mark. */
  static async #storyDone(event, target) {
    const eventId = target.dataset.eventId;
    if (eventId) await sendRequest("gm", { op: "storyDone", eventId, done: target.dataset.done === "1" });
  }

  /** Put the event picked in the GM tab's list on its desk. */
  static async #deckEvent(event, target) {
    const eventId = target.closest("li")?.querySelector("select[name=ukm-deck-event]")?.value;
    if (eventId) await sendRequest("gm", { op: "deckEvent", eventId });
  }

  static async #drawMatter() {
    await sendRequest("gm", { op: "drawMatter" });
  }

  static #openSetup() {
    new SetupWizard().render(true);
  }

  /** 2.0 preview: copy the Kingmaker map into the kingdom's own hex record (asks first if there's one). */
  static async #mapCopy() {
    const realm = getRealm();
    if (Object.values(realm.map?.hexes ?? {}).some(Boolean)) {
      const ok = await confirmWithCode({ title: game.i18n.localize("UKM.Map.Copy"), content: `<p>${game.i18n.localize("UKM.Map.CopyAgain")}</p>` });
      if (!ok) return;
    }
    await sendRequest("gm", { op: "mapCopy" });
  }

  /** 2.0 preview: which map the kingdom reads. */
  static async #mapSource(event, target) {
    await sendRequest("gm", { op: "mapSource", source: target.dataset.source });
  }

  /** Load a map file onto the kingdom's own map, after showing what's in it and asking. */
  static async #mapLoadFile() {
    const file = await new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.addEventListener("change", () => resolve(input.files?.[0] ?? null));
      input.addEventListener("cancel", () => resolve(null));
      input.click();
    });
    if (!file) return;
    const L = (k, d) => (d ? game.i18n.format(`UKM.Map.File.${k}`, d) : game.i18n.localize(`UKM.Map.File.${k}`));
    let data = null;
    try {
      data = JSON.parse(await file.text());
    } catch {
      data = null;
    }
    const check = checkMapFile(data, ourMapScene());
    if (check.error) {
      ui.notifications.warn(game.i18n.localize(`UKM.Request.Reason.${check.error}`));
      return;
    }
    const content = `<p>${L("Holds", { hexes: check.hexes, zones: check.zones, claimed: check.claimed })}</p>
      ${check.differs ? `<p class="ukm-warning">${L("GridDiffers", { name: Handlebars.escapeExpression(data.scene?.name ?? "?") })}</p>` : ""}
      <p>${L("Replaces")}</p>
      ${check.claimed ? `<label class="ukm-hex-box"><input type="checkbox" name="claims" checked> ${L("Claims")}</label>` : ""}`;
    const go = await confirmWithCode({ title: L("LoadTitle"), content, okLabel: L("Load") });
    if (!go) return;
    const result = await sendRequest("gm", { op: "mapLoad", data, claims: go.claims ?? true });
    if (result?.ok) ui.notifications.info(L("Loaded", { n: result.hexes }));
  }

  /** The fog's colour and opacities, from the Fog section's boxes. */
  static async #mapFogSave(event, target) {
    const box = target.closest(".ukm-gm-map");
    const v = (name) => box?.querySelector(`[name=${name}]`)?.value;
    await sendRequest("gm", { op: "mapFog", fog: { color: v("fogColor"), gm: Number(v("fogGm")) / 100, partial: Number(v("fogPartial")) / 100, look: v("fogLook"), picture: v("fogPicture") ?? "" } });
  }

  /** Browse for the GM's own fog picture; it fills the field, and Save the fog keeps it. */
  static #mapFogPicture(event, target) {
    const field = target.closest(".ukm-file-field")?.querySelector("input[name=fogPicture]");
    const Picker = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    if (!field || !Picker) return;
    new Picker({ type: "image", current: field.value || KINGMAKER_FOG, callback: (path) => (field.value = path) }).render(true);
  }

  /** Reveal or hide the whole map, after the typed safety code. */
  static async #mapFogReset(event, target) {
    const start = target.dataset.start === "revealed" ? "revealed" : "hidden";
    const L = (k) => game.i18n.localize(`UKM.Map.Fog.${k}`);
    const ok = await confirmWithCode({ title: L(start === "revealed" ? "RevealAll" : "HideAll"), content: `<p>${L(start === "revealed" ? "RevealAllText" : "HideAllText")}</p>` });
    if (ok) await sendRequest("gm", { op: "mapFogReset", start });
  }

  /** Which folding sections (data-keep-open) the GM has open, kept across redraws. */
  static #openSections = new Set();

  /** Add a zone (no id) or change one: name, level and colour. */
  static async #zoneEdit(event, target) {
    const id = target.dataset.zone ?? null;
    const z = id ? listZones().find((x) => x.id === id) : { label: "", level: 1, color: "" };
    if (!z) return;
    const L = (k) => game.i18n.localize(`UKM.Map.Zones.${k}`);
    const esc = Handlebars.escapeExpression;
    const content = `<div class="ukm-terrain-form">
      <div class="form-group"><label>${L("Name")}</label><input type="text" name="label" value="${esc(z.label)}" maxlength="40"></div>
      <div class="form-group"><label>${L("Level")}</label><input type="number" name="level" min="0" max="25" step="1" value="${z.level}"></div>
      <div class="form-group"><label>${L("Color")}</label><input type="color" name="color" value="${esc(z.color || "#9e5ecf")}"></div>
      <p class="hint">${L("FormHint")}</p>
    </div>`;
    const data = await UkmDialog.prompt({
      window: { title: L(id ? "EditTitle" : "AddTitle") },
      content,
      ok: {
        label: L("Save"),
        callback: (ev, button) => {
          const f = button.form.elements;
          return { id, label: f.label.value, level: Number(f.level.value), color: f.color.value };
        }
      },
      rejectClose: false
    });
    if (data) await sendRequest("gm", { op: "zoneSave", ...data });
  }

  /** Add a terrain (no id) or change one: name, map colour, travel and town-view background. */
  static async #terrainEdit(event, target) {
    const id = target.dataset.terrain ?? null;
    const t = id ? getTerrains().find((x) => x.id === id) : { label: "", color: "#999999", travel: "open", look: "plains", builtin: false };
    if (!t) return;
    const L = (k) => game.i18n.localize(`UKM.Map.Terrains.${k}`);
    const esc = Handlebars.escapeExpression;
    const opts = (list, prefix, current) => list.map((v) => `<option value="${v}" ${v === current ? "selected" : ""}>${esc(L(`${prefix}.${v}`))}</option>`).join("");
    const content = `<div class="ukm-terrain-form">
      <div class="form-group"><label>${L("Name")}</label><input type="text" name="label" value="${esc(t.label)}" maxlength="40"></div>
      <div class="form-group"><label>${L("Color")}</label><input type="color" name="color" value="${esc(t.color)}"></div>
      <div class="form-group"><label>${L("TravelHead")}</label><select name="travel">${opts(TRAVEL, "Travel", t.travel)}</select></div>
      <div class="form-group"><label>${L("LookHead")}</label><select name="look">${opts(LOOKS, "Look", t.look)}</select></div>
      <p class="hint">${L("FormHint")}</p>
    </div>`;
    const data = await UkmDialog.prompt({
      window: { title: L(id ? "EditTitle" : "AddTitle") },
      content,
      ok: {
        label: L("Save"),
        callback: (ev, button) => {
          const f = button.form.elements;
          return { id, label: f.label.value, color: f.color.value, travel: f.travel.value, look: f.look.value };
        }
      },
      rejectClose: false
    });
    if (data) await sendRequest("gm", { op: "terrainSave", ...data });
  }

  /** Map-free mode: the GM's corrections to the kingdom's counts. */
  static async #mapCounts(event, target) {
    const box = target.closest(".ukm-gm-map");
    const counts = {};
    for (const input of box?.querySelectorAll("input[data-count]") ?? []) counts[input.dataset.count] = Number(input.value);
    const result = await sendRequest("gm", { op: "mapCounts", counts });
    if (result?.ok) ui.notifications.info(game.i18n.localize("UKM.Map.CountsSaved"));
  }

  /** Save the map's data to a file (read-only), for building and checking 2.0's own hex map. */
  static async #saveMapData() {
    const { exportMapData } = await import("../integrations/map.js");
    const data = exportMapData();
    if (!data) return ui.notifications.warn(game.i18n.localize("UKM.GmTab.MapDataNone"));
    const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
    save(JSON.stringify(data, null, 1), "application/json", "ukm-map-data.json");
    ui.notifications.info(game.i18n.format("UKM.GmTab.MapDataSaved", { n: Object.keys(data.state ?? {}).length }));
  }

  static #openImport() {
    new StoryImportApp().render(true);
  }

}

Hooks.on(`${MODULE_ID}.refresh`, () => KingdomManager.refresh());
