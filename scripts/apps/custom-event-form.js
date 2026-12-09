import { KINGDOM_SKILLS, MODULE_ID, RUINS, SEATS } from "../constants.js";
import { DEGREES, MODS, PLACEMENTS, WEIGHTS, buildCustomEvent, formFromEvent, getCustomEvents, saveCustomEvent } from "../content/custom-events.js";
import { SHEET_CLASSES, bannerContext } from "./dialog.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const DIFFICULTY = { [-2]: "veryEasy", [-1]: "easy", 0: "even", 1: "hard", 2: "veryHard", 3: "veryHard" };

/** The GM's form for making or changing one of their own kingdom events. */
export class CustomEventForm extends HandlebarsApplicationMixin(ApplicationV2) {
  #eventId = null;
  #draft = null;

  constructor({ eventId = null, ...options } = {}) {
    const height = Math.min(820, Math.max(460, window.innerHeight - 80));
    super(foundry.utils.mergeObject({ position: { height } }, options));
    this.#eventId = eventId;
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
    form: { template: `modules/${MODULE_ID}/templates/setup/custom-event.hbs`, scrollable: [".ukm-setup-body"] },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId === "banner") context.banner = bannerContext(this.#eventId ? "UKM.Custom.EditTitle" : "UKM.Custom.Title");
    return context;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const event = this.#eventId ? getCustomEvents().find((e) => e.id === this.#eventId) : null;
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
      placements: pick(Object.keys(PLACEMENTS), (v) => L(`UKM.Custom.Place.${v}`), form.placement),
      ruins: pick(RUINS, (v) => L(`UKM.Ruin.${v}`), ""),
      results: DEGREES.map((degree) => ({
        degree,
        label: L(`UKM.Degree.${degree}`),
        hint: L(`UKM.Custom.ResultHint.${degree}`),
        r: form.results[degree],
        ruins: pick(RUINS, (v) => L(`UKM.Ruin.${v}`), form.results[degree].ruinType)
      })),
      buttons: [{ type: "submit", icon: "fa-solid fa-floppy-disk", label: "UKM.Custom.Save" }]
    };
  }

  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const built = buildCustomEvent(data, this.#eventId);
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
