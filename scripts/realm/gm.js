import { MODULE_ID } from "../constants.js";
import { resourceDieValue } from "./rules.js";
import { drawAudience } from "./audiences.js";
import { createCard, drawMonthlyEvents, drawWeeklyMatter } from "./deck.js";
import { forceTrouble, troubleOptions } from "./troubles.js";
import { getEvents, getStoryEvents } from "../content/data.js";
import { setRevealed, syncPins } from "./pins.js";
import { finishRankUpNow } from "./ranks.js";
import { setFortified } from "./projects.js";
import { applyTrackStage, settlementHex, settlements } from "./settlements.js";
import { getKingdom } from "../integrations/party.js";
import { applyStartingPoint } from "./midcampaign.js";
import { completeGmTask, dismissCard, endCard, recordOutcome, rollCard } from "./resolve.js";
import { addLog, getRealm, updateRealm } from "./state.js";
import { chronicleTime } from "./time.js";

function drawnNotice(card) {
  return card ? game.i18n.format("UKM.Manager.MatterDrawn", { name: card.name }) : game.i18n.localize("UKM.Manager.MatterNone");
}

const OPS = {
  rollNow: async ({ cardId }) => {
    await rollCard(cardId);
    return {};
  },
  record: async ({ cardId, degree }) => {
    await recordOutcome(cardId, degree);
    return {};
  },
  endCard: async ({ cardId }) => {
    await endCard(cardId);
  },
  dismiss: async ({ cardId }) => {
    await dismissCard(cardId);
    return {};
  },
  reveal: async ({ cardId, revealed }) => {
    await setRevealed(cardId, !!revealed);
    return {};
  },
  task: async ({ taskId }) => {
    const task = getRealm().gmTasks.find((t) => t.id === taskId);
    if (task) await completeGmTask(taskId, !task.done);
    return {};
  },
  /** 2.0: copy the Kingmaker module's map into our own hex record (doesn't switch maps). */
  mapCopy: async () => {
    const { copyFromKingmaker } = await import("./hexmap-copy.js");
    return copyFromKingmaker();
  },

  /** 2.0: which map the kingdom uses, the Kingmaker module's or ours. */
  mapSource: async ({ source, sceneId }) => {
    const { setMapSource } = await import("./hexmap-copy.js");
    return setMapSource({ source, sceneId });
  },

  /** 2.0: throw away the kingdom's own map, to start again on another scene. */
  mapClear: async () => {
    const { clearOurMap } = await import("./hexmap-copy.js");
    return clearOurMap();
  },

  /** 2.0: the GM corrects map-free mode's counts. */
  mapCounts: async ({ counts }) => {
    const { setMapCounts } = await import("./hexmap-copy.js");
    return setMapCounts(counts ?? {});
  },

  /** 2.0: add or change a terrain on the map's list. */
  terrainSave: async (data) => {
    const { saveTerrain } = await import("./terrains.js");
    return saveTerrain(data);
  },

  /** 2.0: remove a GM's terrain, or put a built-in one back as it shipped. */
  terrainRemove: async ({ id }) => {
    const { removeTerrain } = await import("./terrains.js");
    return removeTerrain({ id });
  },

  /** 2.0: the fog of war's settings (on, starting fog, colour, opacities). */
  mapFog: async ({ fog }) => {
    const { fogSettings } = await import("../integrations/map-fog.js");
    const next = fogSettings({ map: { fog: { ...(getRealm().map?.fog ?? {}), ...(fog ?? {}) } } });
    await updateRealm((r) => {
      r.map = { ...(r.map ?? {}), fog: next };
    });
    Hooks.callAll(`${MODULE_ID}.mapChanged`);
    return { ok: true };
  },

  /** 2.0: reveal or hide the whole map: the starting fog is set, and every hex's explored state is cleared. */
  mapFogReset: async ({ start }) => {
    await updateRealm((r) => {
      const hexes = { ...(r.map?.hexes ?? {}) };
      for (const [k, h] of Object.entries(hexes)) if (h && h.exploration != null) hexes[k] = { ...h, exploration: null };
      r.map = { ...(r.map ?? {}), hexes, fog: { ...(r.map?.fog ?? {}), start: start === "revealed" ? "revealed" : "hidden" } };
    });
    Hooks.callAll(`${MODULE_ID}.mapChanged`);
    return { ok: true };
  },

  /** 2.0: load a map file onto the kingdom's own map. */
  mapLoad: async ({ data, claims }) => {
    const { loadOurMap } = await import("./hexmap-copy.js");
    return loadOurMap({ data, claims: claims !== false });
  },

  /** 2.0: add or change a zone on the kingdom's map. */
  zoneSave: async (data) => {
    const { saveZone } = await import("./zones.js");
    return saveZone(data);
  },

  /** 2.0: remove a zone; its hexes are left with none. */
  zoneRemove: async ({ id }) => {
    const { removeZone } = await import("./zones.js");
    return removeZone({ id });
  },

  /** 2.0: show or hide zone outlines on the kingdom's map. */
  mapShowZones: async ({ show }) => {
    await updateRealm((r) => {
      r.map = { ...(r.map ?? {}), showZones: !!show };
    });
    return { ok: true };
  },

  /** 2.0: show or hide terrain colours on the kingdom's map. */
  mapShowTerrain: async ({ show }) => {
    await updateRealm((r) => {
      r.map = { ...(r.map ?? {}), showTerrain: !!show };
    });
    return { ok: true };
  },

  /** 2.0: the GM edits hexes on our map (paint strokes and the inspect form). */
  mapEdit: async ({ keys, changes }) => {
    const { editHexes } = await import("./hexmap-copy.js");
    return editHexes({ keys, changes });
  },

  /** 2.0: the GM claims or unclaims a hex on our map. */
  mapClaim: async ({ hexKey, claimed }) => {
    const { setHexClaimed } = await import("./hexmap-copy.js");
    return setHexClaimed({ hexKey, claimed: !!claimed });
  },

  fortify: async ({ hexKey, on }) => {
    if (hexKey === undefined || hexKey === null) return { ok: false, reason: "Unknown" };
    await setFortified(hexKey, !!on);
    return {};
  },
  startingPoint: async ({ data }) => {
    await applyStartingPoint(data ?? {});
    return { notice: game.i18n.format("UKM.Start.Applied", { level: getKingdom()?.level ?? 1 }) };
  },
  /** The GM sets a track's stage by hand (free, no roll, no "when built" effects): for joining mid-campaign or fixing. */
  trackStage: async ({ settlementId, trackId, stage }) => {
    const settlement = settlements().find((s) => s.id === settlementId);
    if (!settlement) return { ok: false, reason: "Unknown" };
    const value = Math.max(-1, Math.min(4, Number(stage)));
    await updateRealm((realm) => applyTrackStage(realm, settlementId, trackId, value, null, { free: true }));
    return {};
  },
  settlement: async ({ settlementId, waterside, capital, remove, name }) => {
    if (name !== undefined) {
      const { renameSettlement } = await import("./settlements.js");
      return renameSettlement(settlementId, name);
    }
    let capitalName = null;
    await updateRealm((realm) => {
      const target = settlements(realm).find((s) => s.id === settlementId);
      if (!target) return;
      if (waterside !== undefined) target.waterside = !!waterside;
      if (capital) {
        for (const s of settlements(realm)) s.capital = s.id === settlementId;
        capitalName = target.name;
      }
      if (remove) {
        realm.settlements = settlements(realm).filter((s) => s.id !== settlementId);
        realm.settlementsStarted = true;
      }
    });
    const kingdom = getKingdom();
    if (remove && kingdom) await kingdom.update({ [`settlements.-=${settlementId}`]: null });
    if (capitalName && kingdom) await kingdom.update({ capital: capitalName });
    return {};
  },
  finishRankUp: async ({ projectId }) => {
    await finishRankUpNow(projectId);
    return {};
  },
  drawEvents: async () => {
    let drawn = [];
    await updateRealm((realm) => {
      drawn = drawMonthlyEvents(realm);
    });
    await syncPins();
    const key = drawn.length === 0 ? "DrawnNone" : drawn.length === 1 ? "DrawnOne" : "Drawn";
    return { notice: game.i18n.format(`UKM.Manager.${key}`, { count: drawn.length }) };
  },
  adjust: async ({ data }) => {
    const n = (v, fallback) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : fallback);
    const { RUIN_ABILITY } = await import("../constants.js");
    await updateRealm((realm) => {
      const k = realm.kingdom;
      realm.treasury = n(data.treasury, realm.treasury);
      k.unrest.value = Math.max(0, n(data.unrest, k.unrest.value));
      k.resources.fame.value = Math.max(0, Math.min(k.resources.fame.max ?? 3, n(data.fame, k.resources.fame.value)));
      for (const [ruin, ability] of Object.entries(RUIN_ABILITY)) {
        const given = data[ruin];
        const a = k.abilities?.[ability];
        if (!given || !a) continue;
        a.ruin.max = Math.max(1, n(given.max, a.ruin.max));
        a.ruin.value = Math.max(0, n(given.value, a.ruin.value));
        a.penalty = -Math.abs(n(given.penalty, a.penalty));
      }
      for (const [stat, given] of Object.entries(data.stats ?? {})) {
        const s = realm.stats[stat];
        if (!s) continue;
        s.rank = Math.max(0, Math.min(10, n(given.rank, s.rank)));
        s.points = Math.max(0, n(given.points, s.points));
      }
      for (const [seat, steps] of Object.entries(data.ambitions ?? {})) {
        realm.ambitions ??= {};
        realm.ambitions[seat] = Math.max(0, n(steps, realm.ambitions[seat] ?? 0));
      }
      for (const [seat, count] of Object.entries(data.seatRecord ?? {})) {
        realm.seatRecord ??= {};
        realm.seatRecord[seat] = Math.max(0, n(count, realm.seatRecord[seat] ?? 0));
      }
      // Trade agreements: add plain ones or drop the newest to reach the number given.
      const wanted = Math.max(0, n(data.trade, realm.tradeAgreements.length));
      while (realm.tradeAgreements.length > wanted) realm.tradeAgreements.pop();
      while (realm.tradeAgreements.length < wanted) realm.tradeAgreements.push({ id: foundry.utils.randomID(), name: game.i18n.localize("UKM.Adjust.TradeName"), weekly: Math.max(1, Math.round(resourceDieValue() / 2)) });
      addLog(realm, { type: "gm-adjust" });
    });
    return {};
  },
  drawTrouble: async ({ settlementId }) => {
    let card = null;
    await updateRealm((realm) => {
      card = forceTrouble(realm, settlementId, { hexOf: settlementHex });
    });
    await syncPins();
    if (card) return { notice: game.i18n.format("UKM.Trouble.Drawn", { name: card.name }) };
    const settlement = settlements().find((s) => s.id === settlementId);
    return { notice: game.i18n.localize(settlement && troubleOptions(settlement).length ? "UKM.Trouble.AllOut" : "UKM.Trouble.None") };
  },
  drawMatter: async () => {
    let card = null;
    await updateRealm((realm) => {
      card = drawWeeklyMatter(realm);
    });
    return { notice: drawnNotice(card) };
  },
  storyEvent: async ({ eventId }) => {
    const event = getStoryEvents().find((e) => e.id === eventId);
    if (!event) return { ok: false, reason: "Unknown" };
    let card = null;
    await updateRealm((realm) => {
      card = createCard(event);
      realm.cards.push(card);
      realm.storyDone = { ...(realm.storyDone ?? {}), [eventId]: game.time.worldTime };
      addLog(realm, { type: "event-drawn", card: card.id, seat: card.seat, text: card.name });
    });
    await syncPins();
    return { notice: drawnNotice(card) };
  },
  /** Chronicle: change an entry's text or date (days before today). index/time name the entry. */
  logEdit: async ({ index, time, text, daysAgo }) => {
    let found = false;
    await updateRealm((realm) => {
      const entry = realm.log[index];
      if (!entry || entry.time !== time) return;
      found = true;
      if (typeof text === "string" && text.trim()) {
        entry.text = text.trim();
        entry.type = "custom";
      }
      if (Number.isFinite(Number(daysAgo))) entry.time = chronicleTime(daysAgo);
      realm.log.sort((a, b) => a.time - b.time);
    });
    return found ? {} : { ok: false, reason: "Gone" };
  },
  /** Chronicle: remove one entry. */
  logDelete: async ({ index, time }) => {
    let found = false;
    await updateRealm((realm) => {
      if (realm.log[index]?.time !== time) return;
      realm.log.splice(index, 1);
      found = true;
    });
    return found ? {} : { ok: false, reason: "Gone" };
  },
  /** Chronicle: add the GM's own entry, dated some days before today. */
  logAdd: async ({ text, daysAgo }) => {
    if (typeof text !== "string" || !text.trim()) return { ok: false, reason: "Empty" };
    await updateRealm((realm) => {
      realm.log.push({ time: chronicleTime(daysAgo), type: "custom", text: text.trim() });
      realm.log.sort((a, b) => a.time - b.time);
    });
    return {};
  },
  /** Chronicle: wipe it, e.g. after testing. */
  logClear: async () => {
    await updateRealm((realm) => {
      realm.log = [];
    });
    return {};
  },
  /** Mark a story event as happened (it played out at the table) or undo that. */
  storyDone: async ({ eventId, done }) => {
    if (!getStoryEvents().some((e) => e.id === eventId)) return { ok: false, reason: "Unknown" };
    await updateRealm((realm) => {
      const marks = { ...(realm.storyDone ?? {}) };
      // Undo writes null rather than deleting: the realm is saved by merging, so a deleted key would come back.
      marks[eventId] = done ? game.time.worldTime : null;
      realm.storyDone = marks;
    });
    return {};
  },
  deckEvent: async ({ eventId }) => {
    const event = getEvents().find((e) => e.id === eventId);
    if (!event) return { ok: false, reason: "Unknown" };
    let card = null;
    await updateRealm((realm) => {
      card = createCard(event);
      realm.cards.push(card);
      addLog(realm, { type: "event-drawn", card: card.id, seat: card.seat, text: card.name });
    });
    await syncPins();
    return { notice: drawnNotice(card) };
  },
  drawAudience: async () => {
    let card = null;
    await updateRealm((realm) => {
      card = drawAudience(realm);
    });
    return { notice: drawnNotice(card) };
  }
};

/** GM-only actions from the Kingdom Manager, run by whichever window keeps the realm. */
export async function gmAction({ op, userId, ...payload }) {
  const user = game.users.get(userId) ?? game.user;
  if (!user.isGM) return { ok: false, reason: "NotGM" };
  const fn = OPS[op];
  if (!fn) return { ok: false, reason: "Unknown" };
  return { ok: true, ...(await fn(payload)) };
}
