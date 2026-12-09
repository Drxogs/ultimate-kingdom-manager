/**
 * The first-of-the-month chat card: a short note that the month has turned, naming a couple of the new
 * cards, with a button that opens the Kingdom Manager on the Desks tab. Its only job is to send people there.
 */
import { MODULE_ID } from "../constants.js";
import { getKingdom } from "../integrations/party.js";
import { formatDate } from "./time.js";

const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const SHOWN = 2;

/** The month's name from a date like "1 Sarenith 4730 AR", or the whole date if it isn't that shape. */
export function monthName(date) {
  return String(date).match(/^\d+\s+([^\d\s]+)/)?.[1] ?? String(date);
}

/** The card's HTML. drawn: the cards that just came in. */
export function monthCardHtml(date, drawn = []) {
  const i18n = game.i18n;
  const names = [...new Set(drawn.map((c) => c.name).filter(Boolean))];
  const text = names.length
    ? i18n.format("UKM.Month.Text", { month: esc(monthName(date)) })
    : i18n.format("UKM.Month.Quiet", { month: esc(monthName(date)) });
  const shown = names.slice(0, SHOWN).map((n) => `<li>${esc(n)}</li>`);
  if (names.length > SHOWN) shown.push(`<li class="ukm-month-more">${i18n.format("UKM.Month.More", { n: names.length - SHOWN })}</li>`);
  const list = shown.length ? `<ul class="ukm-month-list">${shown.join("")}</ul>` : "";
  return `<div class="ukm-chat ukm-month"><h3><i class="fa-solid fa-chess-rook"></i> ${i18n.localize("UKM.Month.Title")}</h3><p>${text}</p>${list}<button type="button" class="ukm-month-open" data-ukm-open="desks"><i class="fa-solid fa-chess-rook"></i> ${i18n.localize("UKM.Month.Open")}</button></div>`;
}

/** Post the card. Run by the leader GM when the month turns. */
export async function announceMonth(drawn = [], now = game.time.worldTime) {
  await ChatMessage.create({
    speaker: { alias: getKingdom()?.name || game.i18n.localize("UKM.Manager.Unnamed") },
    content: monthCardHtml(formatDate(now), drawn),
    flags: { [MODULE_ID]: { month: true } }
  });
}

/** Buttons in chat that open the Kingdom Manager on a tab. Anyone can press them. */
export function bindOpenButtons(html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  root?.querySelectorAll?.("[data-ukm-open]").forEach((button) => {
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      const { KingdomManager } = await import("../apps/kingdom-manager.js");
      const app = KingdomManager.open();
      const tab = button.dataset.ukmOpen;
      const show = () => app.changeTab?.(tab, "primary", { force: true });
      if (app.rendered) show();
      else Hooks.once("renderKingdomManager", show);
    });
  });
}
