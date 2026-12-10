<p align="center"><img src="media/wordmark.png" alt="Ultimate Kingdom Manager" width="540"></p>

# Ultimate Kingdom Manager

**A full replacement for the Pathfinder 2e Kingmaker kingdom rules, for Foundry VTT.** It doesn't patch, fix or rebalance the book's kingdom turn the way rules fixes like Vance & Kerenshara's do. It throws the book's kingdom rules out entirely and replaces them with something that won't make your players want to quit: every player gets a desk, problems land on it with a deadline, once a month the council decides who deals with what, and your settlements grow while the party is off adventuring.

None of the book's kingdom turn is used: no Resource Points or Commodities phases, no activity list, no leadership activities, no kingdom feats. The module keeps its own kingdom instead, with realm stats that rank up, desks and cards, a treasury in BP, settlements that grow along tracks, and its own check math. It keeps the book's sixteen kingdom skill names (Arts, Wilderness and so on) so events read familiar, and it still uses the Kingmaker module's hex map, story and companions, so the adventure itself stays the same.

The kingdom rules in the Kingmaker hardcover are a monthly spreadsheet with dice. You stop the adventure, everyone pulls out their kingdom skills, somebody reads the activity list aloud for the fourth time, and an hour later the realm is slightly bigger and nobody remembers why. Worse, the kingdom only catches up to the party by grinding turns, so you get weeks of nothing but kingdom turns, and two or three sessions later you're doing it again. Here the kingdom runs alongside the adventure instead. Problems show up on your advisors' desks, you pick who deals with them, time passes and the result comes back.

Every seat on the council is a desk and every player sits at one. When something goes wrong in the realm a card lands on the right desk with a deadline. You can send a hero, which means one of the party rolls with their own skills, or you can delegate it to the companion advising that seat, who rolls their own check. Once a month a chat card calls the council to the desks, everyone picks who handles what, every advisor and hero gets one card, and the ruler submits the turn and all the rolls come back at once. It's a kingdom turn but a short one, a few minutes at the start of a session instead of an hour, and anything that turns up later in the month gets handled on the spot by whoever hasn't acted yet. Leave a card too long and it gets worse. The kingdom is always the party's level, income arrives weekly, events draw themselves each month, and the GM just lets the calendar move.

Settlements grow along tracks instead of a building grid. A capital can push toward markets or temples or walls, and each stage changes what the town can do and how it looks, with a pixel-art view of the town that fills in as you build. Reach the top of a track and you get a pinnacle.

<p align="center"><img src="media/panorama-growth.png" alt="One capital on the Settlements tab, growing from a village to a town, a city and a metropolis" width="860"></p>

The adventure's own kingdom events are in here too, sorted by chapter: Grigori stirring up the capital, the trolls, the werewolf, the bloom. The GM picks the chapter and puts them on the desks when the story calls for it, and if you own the official Kingmaker module the cards link straight to the right page of the adventure. GMs can write their own events with a form that explains every field, or fill in a spreadsheet and import a whole batch at once. Every settlement also shows up on the Stolen Lands map as a little hex token that grows with the town, and if you want your own look for the town view there's an art pack of every stock picture to repaint and load back in.

The rest is what makes ruling feel like ruling. Companions advise the seat they're suited to and warm up or cool off depending on how you treat them. Each seat has ambitions to chase and rank-up scenes when it gets there. The council votes on proposals. The ruler can issue decrees, hold court, and in a real mess step down and hand the crown to someone else, which clears the desks at a cost. Crown services let the party spend the treasury on themselves, a teleport between settlements or a raise dead from the temple, without turning kingdom money into magic items.

It keeps the kingdom's numbers itself instead of on the PF2e kingdom sheet, and it works off the Kingmaker hex map. Balanced for parties of four to six, and tested in simulated campaigns from level 1 to 20 with average, skilled and weak parties.

## Requirements

- Foundry VTT v13 or v14
- Pathfinder Second Edition system
- Recommended: **Pathfinder: Kingmaker** (the official module) with its adventure imported, for the region map, hex data and adventure links. Without it, the desks, cards and treasury still work, but nothing on the map does.
- Recommended: **socketlib**, so players can work their desks while the GM is connected.

## Installing

In Foundry, go to **Add-on Modules → Install Module** and paste this manifest URL:

```
https://github.com/Drxogs/ultimate-kingdom-manager/releases/latest/download/module.json
```

On The Forge, stop the server before checking for updates, then restart it.

Coming from a 0.x version? 1.0 starts fresh. The first time the GM loads a world that used the old version, the old kingdom is set aside (kept on the party actor, untouched) and Setup opens.

## Quick start for GMs

1. **Enable the module.** Setup opens the first time the GM logs in.
2. **Import the story text** when asked. It copies the adventure's regions, locations, kingdom events, quests and characters into GM-only journals, so cards can link to the right pages. Your own journals are never changed, and pages you edit are left alone on re-import.
3. **Run Setup:** the kingdom's name and ruler, your table's options, the capital, the founding focus (two realm stats that start at rank 1), and the six leadership seats. Each seat has a character who holds it and an advisor who works the cards you delegate. A seat with no companion gets a hired advisor until the party meets one.
4. **Point your players at the Player's Handbook** in the journal sidebar.

Time drives everything, so advance world time the way you normally do. Every week brings income, food, a little growth for every seat and a small desk matter. Every month brings the random events, troubles for settlements missing what they need, an audience, and the kingdom turn. The GM tab has the tools for everything else: editing the realm's numbers, drawing or picking events, and the adventure's story events by chapter.

The map stays yours. When a project finishes or an event changes the land, the module adds a GM task with a jump-to-hex button telling you what to mark with the Kingmaker hex tools. It never edits the map itself.

## In-game handbook

When the GM logs in, the module creates a **Kingdom Manager: Handbook** folder with a **Player's Handbook** everyone can read and a **GM's Handbook**. They're updated with the module; pages you've edited are left alone.

## Compatibility

This module replaces only the kingdom part of *PF2e – Kingdom Building, Camping & Weather*. Both can be active together for camping and weather; just don't use that module's kingdom sheet alongside this one.

## How this module was made

This module was written with **Claude**, an AI model made by Anthropic, working in Claude Code sessions. Claude wrote the code, the templates and styles, the original content (desk matters, rank-up scenes, audiences, seat ambitions, companion abilities, crown services) and the handbook text, and ran the balance simulations.

Drxogs came up with the idea of replacing the Kingmaker kingdom rules in Foundry, made the design and rules decisions, tests every release in Foundry, and maintains the project. Bug reports and feedback go to the [issue tracker](https://github.com/Drxogs/ultimate-kingdom-manager/issues).

The art is AI-generated too. The pixel art in the town view on the Settlements tab was made with PixelLab, an AI pixel-art tool, and the settlement tokens on the Stolen Lands map were made with Google Gemini; Claude put them together and cleaned them up. All of it is in the panorama art pack on each release if you'd rather use your own.

Commits made before v0.15.3 don't mark Claude's part; from v0.15.3 on, commits carry a co-author line.

## Legal

Not affiliated with Paizo.

This module uses trademarks and/or copyrights owned by Paizo Inc., used under Paizo's Community Use Policy ([paizo.com/licenses/communityuse](https://paizo.com/licenses/communityuse)). We are expressly prohibited from charging you to use or access this content. This module is not published, endorsed, or specifically approved by Paizo. For more information about Paizo Inc. and Paizo products, visit [paizo.com](https://paizo.com).

No adventure text is included. The story import copies text from your own licensed copy of the adventure into your world.
