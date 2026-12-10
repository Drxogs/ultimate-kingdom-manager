import { ATTITUDES, FOUNDING_PICKS, HIRED_ADVISOR, MODULE_ID, REALM_STATS, SEATS } from "../constants.js";
import { getCompanions, orderSeats } from "../content/data.js";
import { inspectSources } from "../content/story-import.js";
import { getKingdom, getPlayerCharacters, syncKingdomLevel } from "../integrations/party.js";
import { getSetting, setSetting, SETTINGS } from "../settings.js";
import { applyFounding, foundingPicks, resetFounding } from "../realm/ranks.js";
import { getRealm } from "../realm/state.js";
import { StoryImportApp } from "./story-import-app.js";
import { MidCampaignApp } from "./midcampaign-app.js";
import { isKnownAdvisor } from "../realm/rules.js";
import { SHEET_CLASSES, UkmDialog, bannerContext } from "./dialog.js";
import { RULER_TITLE, rulerTitle } from "../realm/ruler-title.js";
import { kingmakerMapAvailable, kingmakerScene, mapSource } from "../integrations/map.js";
import { isHexScene } from "../realm/hexmap-copy.js";
import { sendRequest } from "../realm/requests.js";

/** The map the kingdom uses, as Setup's choice: "kingmaker", "ours:<scene id>" or "none". */
function currentMapChoice(realm = getRealm()) {
  const source = mapSource();
  if (source === "ours") return `ours:${realm.map?.sceneId ?? ""}`;
  return source;
}

function mapChoices() {
  const km = kingmakerScene();
  const choices = {
    kingmaker: game.i18n.localize(kingmakerMapAvailable() ? "UKM.Setup.MapKingmaker" : "UKM.Setup.MapKingmakerOff")
  };
  for (const scene of game.scenes.filter((s) => isHexScene(s))) {
    choices[`ours:${scene.id}`] = game.i18n.format(scene.id === km?.id ? "UKM.Setup.MapOursKingmaker" : "UKM.Setup.MapOurs", { scene: scene.name });
  }
  choices.none = game.i18n.localize("UKM.Setup.MapNone");
  return choices;
}

/** Switch to the map picked in Setup. Our map on the Kingmaker scene starts from a copy of Kingmaker's. */
async function applyMapChoice(choice) {
  if (!choice || choice === currentMapChoice()) return;
  const [source, sceneId] = String(choice).split(":");
  if (source === "ours") {
    let realm = getRealm();
    let hasHexes = Object.values(realm.map?.hexes ?? {}).some(Boolean);
    // The kingdom's map is on another scene: its hexes don't fit this one, so start again (after asking).
    if (hasHexes && realm.map?.sceneId && realm.map.sceneId !== sceneId) {
      const ok = await UkmDialog.confirm({
        window: { title: game.i18n.localize("UKM.Setup.MapHead") },
        content: `<p>${game.i18n.format("UKM.Setup.MapRestart", { old: game.scenes.get(realm.map.sceneId)?.name ?? "?", scene: game.scenes.get(sceneId)?.name ?? "?" })}</p>`,
        rejectClose: false
      });
      if (!ok) return;
      const cleared = await sendRequest("gm", { op: "mapClear" });
      if (!cleared?.ok) return;
      realm = getRealm();
      hasHexes = false;
    }
    if (!hasHexes && kingmakerMapAvailable() && kingmakerScene()?.id === sceneId) {
      const copied = await sendRequest("gm", { op: "mapCopy" });
      if (!copied?.ok) return;
    }
  }
  await sendRequest("gm", { op: "mapSource", source, sceneId: sceneId || null });
}

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class SetupWizard extends HandlebarsApplicationMixin(ApplicationV2) {
  #draft = null;

  constructor(options = {}) {
    const height = Math.min(760, Math.max(420, window.innerHeight - 80));
    super(foundry.utils.mergeObject({ position: { height } }, options));
  }

  static DEFAULT_OPTIONS = {
    id: "ukm-setup",
    tag: "form",
    classes: [...SHEET_CLASSES, "ukm-setup"],
    window: { title: "UKM.Setup.Title", icon: "fa-solid fa-crown", resizable: true },
    position: { width: 680, height: 720 },
    form: { handler: SetupWizard.#onSubmit, closeOnSubmit: true },
    actions: {
      openImport: SetupWizard.#openImport,
      resetFounding: SetupWizard.#resetFounding,
      addAdvisor: SetupWizard.#addAdvisor,
      foundCapital: SetupWizard.#foundCapital,
      removeAdvisor: SetupWizard.#removeAdvisor,
      editAdvisorSeats: SetupWizard.#editAdvisorSeats,
      openMidCampaign: () => new MidCampaignApp().render(true)
    }
  };

  static PARTS = {
    banner: { template: `modules/${MODULE_ID}/templates/common/banner.hbs` },
    form: { template: `modules/${MODULE_ID}/templates/setup/setup.hbs`, scrollable: [""] },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId === "banner") context.banner = bannerContext("UKM.Setup.Title");
    return context;
  }

  /** Ticking an advisor as known, or changing a seat's holder or advisor, redraws the seat lists straight away, keeping the rest of the form. */
  // Keep the scroll position across re-renders (ticking a box or changing an advisor's desks redraws the window).
  #scrollTop = 0;

  async _preRender(context, options) {
    await super._preRender?.(context, options);
    const body = this.element?.querySelector?.(".ukm-setup-body");
    if (body) this.#scrollTop = body.scrollTop;
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const body = this.element.querySelector(".ukm-setup-body");
    if (body && this.#scrollTop) body.scrollTop = this.#scrollTop;
    for (const box of this.element.querySelectorAll('input[name^="advisors."][name$=".known"], select[name^="seats."][name$=".holder"], select[name^="seats."][name$=".companion"]')) {
      box.addEventListener("change", () => {
        this.#draft = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
        this.render();
      });
    }
  }

  async _prepareContext() {
    const kingdom = getKingdom();
    const sources = inspectSources();
    const assignments = getSetting(SETTINGS.seatAssignments) ?? {};
    const characters = getPlayerCharacters();
    const companions = getCompanions();
    const actorChoices = Object.fromEntries(characters.map((a) => [a.uuid, a.name]));
    // Each seat offers only the companions suited to it (and a hired advisor). Someone already placed
    // in a seat they don't suit stays listed, marked, so the GM can see why they no longer count.
    const draftKnown = this.#draft?.advisors;
    const known = (id) => draftKnown?.[id]?.known ?? isKnownAdvisor(id);
    // Only advisors the party has met (the GM ticks Known below) are offered.
    const companionChoicesFor = (seat, current) => {
      const choices = Object.fromEntries(companions.filter((c) => c.seats?.includes(seat) && (known(c.id) || c.id === current)).map((c) => [c.id, c.name]));
      const misplaced = current && current !== HIRED_ADVISOR && !choices[current] ? companions.find((c) => c.id === current) : null;
      if (misplaced) choices[misplaced.id] = game.i18n.format("UKM.Setup.NotSuited", { name: misplaced.name });
      choices[HIRED_ADVISOR] = game.i18n.localize("UKM.Hired.Option");
      return choices;
    };
    const attitudes = getSetting(SETTINGS.companionAttitudes) ?? {};
    const attitudeChoices = Object.fromEntries(ATTITUDES.map((a) => [a, `UKM.Attitude.${a}`]));
    const draft = this.#draft;

    const seats = SEATS.map((seat) => {
      const leader = kingdom?.leadership?.[seat] ?? {};
      const assignment = assignments[seat] ?? {};
      const saved = draft?.seats?.[seat];
      const companion = saved?.companion ?? assignment.companion ?? "";
      return {
        seat,
        label: game.i18n.localize(`UKM.Seat.${seat}`),
        holder: saved?.holder ?? leader.uuid ?? "",
        companion,
        companionChoices: companionChoicesFor(seat, companion),
        supervisor: saved?.supervisor ?? assignment.supervisor ?? ""
      };
    });

    const pcIds = new Set(characters.map((a) => a.uuid));
    const picked = foundingPicks(getRealm());
    const statChoices = Object.fromEntries(
      Object.entries(REALM_STATS).map(([key, def]) => [
        key,
        `${game.i18n.localize(`UKM.Stat.${key}`)} (${def.skills.map((s) => game.i18n.localize(`UKM.Skill.${s}`)).join(", ")})`
      ])
    );

    return {
      sources,
      founding: {
        picked: picked.map((s) => game.i18n.localize(`UKM.Stat.${s}`)).join(", "),
        done: picked.length > 0,
        slots: Array.from({ length: FOUNDING_PICKS }, (_, i) => ({ index: i, number: i + 1, selected: draft?.founding?.[i] ?? "" })),
        choices: statChoices
      },
      kingdomActive: !!kingdom?.active,
      partyLevel: kingdom?.level ?? 1,
      suggestStart: (kingdom?.level ?? 1) >= 3 && !getRealm().startingPoint && Object.values(getRealm().stats).every((s) => s.rank === 0),
      storyImported: getSetting(SETTINGS.storyImported),
      tapTreasury: draft?.tapTreasury ?? getSetting(SETTINGS.tapTreasury),
      pinsShown: draft?.pinsShown ?? getSetting(SETTINGS.pinsShown),
      raiseDead: draft?.raiseDead ?? getSetting(SETTINGS.raiseDead),
      rollDice: draft?.rollDice ?? getSetting(SETTINGS.rollDice),
      councilVote: draft?.councilVote ?? getSetting(SETTINGS.councilVote),
      tapChoices: {
        approval: "UKM.Settings.TapTreasury.Approval",
        allowed: "UKM.Settings.TapTreasury.Allowed",
        disabled: "UKM.Settings.TapTreasury.Disabled"
      },
      seats: seats.map((row) => ({
        ...row,
        // A seat a character holds still wants an advisor: delegated work then has a second pair of hands.
        wantsAdvisor: !row.companion && Object.keys(row.companionChoices ?? {}).length > 1
      })),
      supervisorChoices: actorChoices,
      attitudeChoices,
      advisorRows: companions.map((c) => ({
        id: c.id,
        name: c.name,
        seats: c.seats.map((x) => game.i18n.localize(`UKM.Seat.${x}`)).join(", "),
        kind: game.i18n.localize(c.custom ? "UKM.Setup.AdvisorCustom" : c.npc ? "UKM.Setup.AdvisorNpc" : "UKM.Setup.AdvisorCompanion"),
        custom: !!c.custom,
        known: known(c.id),
        attitude: draft?.advisors?.[c.id]?.attitude ?? attitudes[c.id] ?? "friendly"
      })),
      seatChoices: Object.fromEntries(SEATS.map((x) => [x, `UKM.Seat.${x}`])),
      // Any NPC in the world can be added as an advisor: their names are offered as you type.
      advisorActorNames: [...new Set(game.actors.filter((a) => a.type === "npc" || (a.type === "character" && !pcIds.has(a.uuid))).map((a) => a.name))].sort((a, b) => a.localeCompare(b)),
      kingdomName: this.#draft?.kingdomName ?? kingdom?.name ?? "",
      ruler: this.#draft?.ruler ?? getRealm().kingdom?.ruler ?? "",
      rulerChoices: actorChoices,
      rulerTitle: this.#draft?.rulerTitle ?? rulerTitle(),
      capital: (getRealm().settlements ?? []).find((s) => s.capital)?.name ?? null,
      mapChoice: draft?.mapChoice ?? currentMapChoice(),
      mapChoices: mapChoices(),
      buttons: [{ type: "submit", icon: "fa-solid fa-check", label: "UKM.Setup.Save" }]
    };
  }

  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    await setSetting(SETTINGS.tapTreasury, data.tapTreasury);
    await setSetting(SETTINGS.pinsShown, !!data.pinsShown);
    await setSetting(SETTINGS.raiseDead, !!data.raiseDead);
    await setSetting(SETTINGS.rollDice, !!data.rollDice);
    await setSetting(SETTINGS.councilVote, !!data.councilVote);
    const title = String(data.rulerTitle ?? "").trim().slice(0, 40);
    if (title !== rulerTitle()) await game.settings.set(MODULE_ID, RULER_TITLE, title);
    if (data.advisors) {
      const attitudes = {};
      const known = {};
      for (const [id, row] of Object.entries(data.advisors)) {
        attitudes[id] = row.attitude;
        known[id] = !!row.known;
      }
      await setSetting(SETTINGS.companionAttitudes, attitudes);
      await setSetting(SETTINGS.knownAdvisors, known);
    }

    const assignments = {};
    const leadership = {};
    for (const seat of SEATS) {
      const row = data.seats?.[seat] ?? {};
      assignments[seat] = { companion: row.companion || null, supervisor: row.supervisor || null };
      leadership[`leadership.${seat}.uuid`] = row.holder || null;
      leadership[`leadership.${seat}.vacant`] = !row.holder && !row.companion;
    }
    await setSetting(SETTINGS.seatAssignments, assignments);

    const kingdom = getKingdom();
    if (kingdom) {
      // Saving Setup is what starts the kingdom: its name, its seats, and its level from the party.
      const name = String(data.kingdomName ?? "").trim().slice(0, 40) || kingdom.name || game.i18n.localize("UKM.Manager.Unnamed");
      // The ruler is a title for one player character, never an NPC (Realm Redesign).
      const ruler = getPlayerCharacters().some((a) => a.uuid === data.ruler) ? data.ruler : null;
      await kingdom.update({ ...leadership, name, ruler, active: true });
      await syncKingdomLevel();
      const capital = (getRealm().settlements ?? []).find((x) => x.capital);
      if (capital && data.capitalName !== undefined && String(data.capitalName).trim() && String(data.capitalName).trim() !== capital.name) {
        const { renameSettlement } = await import("../realm/settlements.js");
        const renamed = await renameSettlement(capital.id, data.capitalName);
        if (!renamed.ok) ui.notifications.warn(game.i18n.localize(`UKM.Request.Reason.${renamed.reason}`));
      }
      const picks = Object.values(data.founding ?? {}).filter(Boolean);
      if (picks.length === FOUNDING_PICKS && new Set(picks).size === FOUNDING_PICKS) await applyFounding(picks);
      else if (picks.length) ui.notifications.warn(game.i18n.localize("UKM.Setup.FoundingIncomplete"));
    }

    await applyMapChoice(data.mapChoice);
    await setSetting(SETTINGS.setupComplete, true);
    Hooks.callAll(`${MODULE_ID}.refresh`);
    ui.notifications.info(game.i18n.localize("UKM.Setup.Saved"));

    if (!getSetting(SETTINGS.storyImported) && inspectSources().adventureImported) {
      new StoryImportApp().render(true);
    }
  }

  static async #resetFounding() {
    const ok = await UkmDialog.confirm({
      window: { title: game.i18n.localize("UKM.Setup.Founding") },
      content: `<p>${game.i18n.localize("UKM.Setup.FoundingResetConfirm")}</p>`,
      rejectClose: false
    });
    if (!ok) return;
    this.#draft = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    await resetFounding();
    this.render();
  }

  /** Add an NPC of the GM's own as an advisor for one seat. Saved straight away; the rest of the form is kept. */
  static async #addAdvisor() {
    const draft = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    const name = String(draft.newAdvisor?.name ?? "").trim();
    const seat = draft.newAdvisor?.seat;
    if (!name || !seat) {
      ui.notifications.warn(game.i18n.localize("UKM.Setup.AdvisorNeedsName"));
      return;
    }
    const list = getSetting(SETTINGS.customAdvisors) ?? [];
    const id = `custom-${foundry.utils.randomID(8)}`;
    await setSetting(SETTINGS.customAdvisors, [...list, { id, name, seats: [seat] }]);
    delete draft.newAdvisor;
    this.#draft = draft;
    this.render();
  }

  /** Choose which desks an advisor suits: any advisor, the book's companions included. */
  static async #editAdvisorSeats(event, target) {
    const id = target.closest("[data-advisor]")?.dataset.advisor;
    const advisor = getCompanions().find((c) => c.id === id);
    if (!advisor) return;
    const draft = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    const esc = Handlebars.escapeExpression;
    const boxes = SEATS.map((s) => `<label class="ukm-seat-box"><input type="checkbox" name="${s}" ${advisor.seats?.includes(s) ? "checked" : ""}> ${esc(game.i18n.localize(`UKM.Seat.${s}`))}</label>`).join("");
    const book = advisor.custom ? "" : `<p class="hint">${game.i18n.format("UKM.Setup.AdvisorSeatsBook", { seats: (advisor.bookSeats ?? advisor.seats).map((s) => game.i18n.localize(`UKM.Seat.${s}`)).join(", ") })}</p>`;
    const picked = await UkmDialog.prompt({
      window: { title: game.i18n.format("UKM.Setup.AdvisorSeatsTitle", { name: advisor.name }) },
      content: `<p>${game.i18n.localize("UKM.Setup.AdvisorSeatsHint")}</p><div class="ukm-seat-boxes">${boxes}</div>${book}`,
      ok: { label: game.i18n.localize("UKM.Setup.AdvisorSeatsSave"), callback: (ev, button) => SEATS.filter((s) => button.form.elements[s]?.checked) },
      rejectClose: false
    });
    if (!picked) return;
    if (!picked.length) {
      ui.notifications.warn(game.i18n.localize("UKM.Setup.AdvisorSeatsNone"));
      return;
    }
    if (advisor.custom) {
      const list = (getSetting(SETTINGS.customAdvisors) ?? []).map((a) => (a.id === id ? { ...a, seats: orderSeats(picked, a.seats) } : a));
      await setSetting(SETTINGS.customAdvisors, list);
    } else {
      const overrides = { ...(getSetting(SETTINGS.advisorSeats) ?? {}) };
      const bookSeats = advisor.bookSeats ?? advisor.seats;
      // Ticking exactly the book's desks goes back to the book.
      if (picked.length === bookSeats.length && picked.every((s) => bookSeats.includes(s))) delete overrides[id];
      else overrides[id] = picked;
      await setSetting(SETTINGS.advisorSeats, overrides);
    }
    this.#draft = draft;
    this.render();
  }

  static async #removeAdvisor(event, target) {
    const id = target.closest("[data-advisor]")?.dataset.advisor;
    if (!id) return;
    const draft = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    await setSetting(SETTINGS.customAdvisors, (getSetting(SETTINGS.customAdvisors) ?? []).filter((a) => a.id !== id));
    for (const row of Object.values(draft.seats ?? {})) if (row.companion === id) row.companion = "";
    if (draft.advisors) delete draft.advisors[id];
    this.#draft = draft;
    this.render();
  }

  static async #foundCapital() {
    const { KingdomManager } = await import("./kingdom-manager.js");
    this.#draft = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    await KingdomManager.foundCapitalDialog();
    this.render();
  }

  static #openImport() {
    new StoryImportApp().render(true);
  }

}

Hooks.on(`${MODULE_ID}.refresh`, () => {
  const app = foundry.applications.instances.get("ukm-setup");
  if (app?.rendered) app.render();
});
