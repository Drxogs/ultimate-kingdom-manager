import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { monthCardHtml, monthName } = await import(`${R}/realm/month-card.js`);

ok(monthName("1 Sarenith 4730 AR") === "Sarenith", "the month's name comes out of the date");
const html = monthCardHtml("1 Sarenith 4730 AR", [{ name: "Crisis of Faith" }, { name: "Crisis of Faith" }, { name: "Fever in the Low Streets" }, { name: "Protection Racket" }, { name: "The Salt <Seller>" }]);
ok(html.includes("Monthly Events") && html.includes("fa-chess-rook"), "titled Monthly Events with the manager's rook");
ok(html.includes("Sarenith") && html.includes("new challenges"), "says the first of the month brings new challenges");
ok((html.match(/<li>/g) ?? []).length === 2 && html.includes("Crisis of Faith") && html.includes("Fever in the Low Streets"), "names only two, each once");
ok(html.includes("and 2 more") && !html.includes("<Seller>"), "the rest are counted, and names can't break the card");
ok(html.includes('data-ukm-open="desks"'), "a button opens the Desks tab");
const quiet = monthCardHtml("1 Sarenith 4730 AR", []);
ok(quiet.includes("quietly") && !quiet.includes("<ul"), "a month with nothing new says so, with no list");
