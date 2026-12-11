/**
 * The module's dialogs, dressed like the Kingdom Manager (parchment, red serif headings, sheet buttons).
 * Same calls as foundry's DialogV2; this only adds the look.
 */
import { getKingdom } from "../integrations/party.js";

const { DialogV2 } = foundry.applications.api;

export const SHEET_CLASSES = ["ukm", "ukm-sheet", "themed", "theme-light"];

const dress = (config = {}) => ({ ...config, classes: [...(config.classes ?? []), ...SHEET_CLASSES, "ukm-dialog"] });

export const UkmDialog = {
  wait: (config) => DialogV2.wait(dress(config)),
  confirm: (config) => DialogV2.confirm(dress(config)),
  prompt: (config) => DialogV2.prompt(dress(config))
};

/** A short code to type before something that can't be undone: four letters, no look-alikes (I, L, O). */
export function safetyCode(rand = Math.random) {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ";
  return Array.from({ length: 4 }, () => letters[Math.floor(rand() * letters.length)]).join("");
}

/**
 * Ask before something that can't be undone, and make the GM type a short code first, so it can't be
 * clicked by accident. content is the dialog's HTML; extra form fields in it come back in the result.
 * Returns the form's values (an object) when the code matched, or null.
 */
export async function confirmWithCode({ title, content, okLabel }) {
  const code = safetyCode();
  const L = (k, d) => (d ? game.i18n.format(`UKM.Safety.${k}`, d) : game.i18n.localize(`UKM.Safety.${k}`));
  const result = await UkmDialog.prompt({
    window: { title },
    content: `${content}<p class="ukm-safety">${L("Type", { code: `<strong>${code}</strong>` })}</p><input type="text" name="ukmSafetyCode" autocomplete="off" maxlength="8">`,
    ok: {
      label: okLabel ?? L("Go"),
      callback: (ev, button) => {
        const values = Object.fromEntries(new FormData(button.form).entries());
        for (const box of button.form.querySelectorAll("input[type=checkbox]")) values[box.name] = box.checked;
        return values;
      }
    },
    rejectClose: false
  });
  if (!result) return null;
  if (String(result.ukmSafetyCode ?? "").trim().toUpperCase() !== code) {
    ui.notifications.warn(L("Wrong"));
    return null;
  }
  delete result.ukmSafetyCode;
  return result;
}

/** The banner across the top of the module's windows: the kingdom's crest and name, and what the window is for. */
export function bannerContext(titleKey) {
  // The same kingdom (and name) the Kingdom Manager's header shows.
  const kingdom = getKingdom();
  return {
    title: game.i18n.localize(titleKey),
    subtitle: kingdom?.name || "",
    img: kingdom?.img || game.actors?.party?.img || "icons/svg/castle.svg"
  };
}
