/**
 * What any map source does the same way: what a hex's features mean, and the realm's land counted from its
 * claimed hexes. Each hex is in the Kingmaker module's shape: { key, claimed, camp, commodity, features }.
 */

/** Which commodity each kind of work site works. */
export const CAMP_COMMODITY = { lumber: "lumber", quarry: "stone", mine: "ore" };

export const SETTLEMENT_FEATURES = ["village", "town", "city", "metropolis"];

export function hasFeature(hexState, type) {
  return (hexState.features ?? []).some((f) => f.type === type);
}

/** Farms, roads, camps, commodities (worked or not) and other features in the claimed hexes, counted. */
export function landSummaryOf(claimed) {
  const camps = {};
  const commodities = {};
  const idle = {};
  const features = {};
  for (const h of claimed) {
    if (h.camp) camps[h.camp] = (camps[h.camp] ?? 0) + 1;
    if (h.commodity) {
      commodities[h.commodity] = (commodities[h.commodity] ?? 0) + 1;
      if (!h.camp || CAMP_COMMODITY[h.camp] !== h.commodity) idle[h.commodity] = (idle[h.commodity] ?? 0) + 1;
    }
    for (const f of h.features ?? []) if (f?.type) features[f.type] = (features[f.type] ?? 0) + 1;
  }
  return { hexes: claimed.length, camps, commodities, idle, features };
}

/** The realm's size, farmland, roads, work sites and settlements, from its claimed hexes. */
export function summarizeOf(claimed) {
  const count = (type) => claimed.filter((h) => hasFeature(h, type)).length;
  const camps = (type) => claimed.filter((h) => h.camp === type);
  return {
    size: claimed.length,
    farmlands: count("farmland"),
    roads: count("road"),
    workSites: ["quarry", "mine", "lumber"].reduce((acc, type) => {
      const sites = camps(type);
      // Only a site on its own commodity (a mine on ore, a quarry on stone, a lumber camp on lumber) is on a resource.
      acc[type] = { total: sites.length, onResource: sites.filter((h) => h.commodity === CAMP_COMMODITY[type]).length };
      return acc;
    }, {}),
    settlements: claimed.filter((h) => SETTLEMENT_FEATURES.some((t) => hasFeature(h, t))).length
  };
}
