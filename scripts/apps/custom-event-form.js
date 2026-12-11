import { KINGDOM_SKILLS, MODULE_ID, RUINS, SEATS } from "../constants.js";
import { BONUS_TARGETS, DEGREES, GOODS, MODS, PLACEMENTS, WEIGHTS, buildCustomEvent, formFromEvent, getCustomEvents, saveCustomEvent } from "../content/custom-events.js";
import { describeEffect } from "../realm/effects.js";
import { getEvents, getStory } from "../content/data.js";
import { overrideFromBuilt, placementKeyOf, saveOverride } from "../content/event-overrides.js";
import { SHEET_CLASSES, bannerContext } from "./dialog.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const DIFFICULTY = { [-2]: "veryEasy", [-1]: "easy", 0: "even", 1: "hard", 2: "veryHard", 3: "veryHard" };

/** The GM's form for making or changing one of their own kingdom events. */
export class CustomEventForm extends HandlebarsApplicationMixin(ApplicationV2) {
  #eventId = null;
  /** Editing one of the module's own events (its id), not one of the GM's. */
  #stockId = null;
  #draft = null;

  constructor({ eventId = null, stockId = null, ...options } = {}) {
    const height = Math.min(820, Math.max(460, window.innerHeight - 80));
    super(foundry.utils.mergeObject({ position: { height } }, options));
    this.#eventId = eventId;
    this.#stockId = stockId;
  }

  /** The event being edited, as it reads now: one of the GM's, or a module event with any changes and its stories. */
  #current() {
    if (this.#stockId) {
      const e = getEvents().find((x) => x.id === this.#stockId);
      if (!e) return null;
      return { ...e, placementKey: placementKeyOf(e.placement), stories: Object.fromEntries(DEGREES.map((d) => [d, getStory(e.id, d) ?? ""])) };
    }
    return this.#eventId ? getCustomEvents().find((e) => e.id === this.#eventId) : null;
  }

  static DEFAULT_OPTIONS = {
    id: "ukm-custom-event",
    tag: "form",
    classes: [...SHEET_CLASSES, "ukm-setup", "ukm-custom-event"],
    window: { title: "UKM.Custom.Title", icon: "fa-solid fa-feather", resizable: true },
    position: { width: 720, height: 780 },
    form: { handler: CustomEventForm.#onSubmit, closeOnSubmit: false }
  };

  static PARTS = {
    banner: { template: `modules/${MODULE_ID}/templates/common/banner.hbs` },
    form: { template: `modules/${MODULE_ID}/templates/setup/custom-event.hbs`, scrollable: [""] },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId === "banner") context.banner = bannerContext(this.#stockId ? "UKM.Custom.StockTitle" : this.#eventId ? "UKM.Custom.EditTitle" : "UKM.Custom.Title");
    return context;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const event = this.#current();
    const form = this.#draft ?? formFromEvent(event);
    const L = (k) => game.i18n.localize(k);
    const pick = (values, label, selected) => values.map((v) => ({ value: v, label: label(v), selected: String(v) === String(selected) }));
    return {
      ...context,
      form,
      kinds: pick(["problem", "opportunity"], (v) => L(`UKM.Custom.Kind.${v}`), form.kind),
      seats: pick(SEATS, (v) => L(`UKM.Seat.${v}`), form.seat),
      skills1: pick(KINGDOM_SKILLS, (v) => L(`UKM.Skill.${v}`), form.skill1),
      skills2: pick(KINGDOM_SKILLS, (v) => L(`UKM.Skill.${v}`), form.skill2),
      mods: pick(MODS, (v) => `${L(`UKM.Difficulty.${DIFFICULTY[v]}`)} (${v > 0 ? "+" : ""}${v})`, form.mod),
      weights: pick(WEIGHTS, (v) => L(`UKM.Custom.Weight.${v}`), form.weight),
      placements: pick([...(this.#stockId ? ["stock"] : []), ...Object.keys(PLACEMENTS)], (v) => L(`UKM.Custom.Place.${v}`), form.placement),
      stock: !!this.#stockId,
      ruins: pick(RUINS, (v) => L(`UKM.Ruin.${v}`), ""),
      results: DEGREES.map((degree) => ({
        degree,
        label: L(`UKM.Degree.${degree}`),
        hint: L(`UKM.Custom.ResultHint.${degree}`),
        r: { ...form.results[degree], lockedText: (form.results[degree].locked ?? []).map((e) => describeEffect(e)) },
        ruins: pick(RUINS, (v) => L(`UKM.Ruin.${v}`), form.results[degree].ruinType),
        ruins2: pick(RUINS, (v) => L(`UKM.Ruin.${v}`), form.results[degree].ruin2Type),
        bonusTos: pick(BONUS_TARGETS, (v) => (v === "events" ? L("UKM.Custom.EveryCheck") : game.i18n.has(`UKM.Stat.${v}`) ? L(`UKM.Stat.${v}`) : L(`UKM.Skill.${v}`)), form.results[degree].bonusTo),
        goodsKinds: pick(GOODS, (v) => L(`UKM.Custom.Goods.${v}`), form.results[degree].goodsKind)
      })),
      buttons: [{ type: "submit", icon: "fa-solid fa-floppy-disk", label: "UKM.Custom.Save" }]
    };
  }

  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const built = buildCustomEvent(data, this.#eventId);
    if (built.ok && this.#stockId) {
      await saveOverride(this.#stockId, overrideFromBuilt(built.event, data.placement === "stock" ? "stock" : built.event.placementKey));
      ui.notifications.info(game.i18n.format("UKM.Custom.Saved", { name: built.event.name }));
      this.close();
      return;
    }
    if (!built.ok) {
      this.#draft = { ...formFromEvent(null), ...data, results: { ...formFromEvent(null).results, ...(data.results ?? {}) } };
      const names = built.problems.map((p) => {
        const [degree, field] = p.split(".");
        return field ? `${game.i18n.localize(`UKM.Degree.${degree}`)}: ${game.i18n.localize(`UKM.Custom.Field.${field}`)}` : game.i18n.localize(`UKM.Custom.Field.${p}`);
      });
      ui.notifications.warn(game.i18n.format("UKM.Custom.Problems", { list: names.join(", ") }));
      return;
    }
    await saveCustomEvent(built.event);
    ui.notifications.info(game.i18n.format("UKM.Custom.Saved", { name: built.event.name }));
    this.close();
  }
}
