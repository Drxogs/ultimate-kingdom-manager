/**
 * 2.0: the "Kingdom hexes" toggle in the token controls. While the kingdom's own map is on screen it takes
 * the place of the Kingmaker module's "Toggle Hex Controls" (which edits Kingmaker's records, not ours):
 * everyone can turn it on and click a hex to see its card. Anywhere else, Kingmaker's tool is left alone.
 */
import { MODULE_ID } from "../constants.js";
import { mapSource, ourMapScene, quietKingmakerMap } from "./map.js";
import { isViewing, setViewing } from "./map-border.js";
import { takeOverHexTool } from "./hex-card.js";
import { MAP_CHANGED } from "./hexmap.js";

let reported = false;

function onOurMapScene() {
  const scene = ourMapScene();
  return mapSource() === "ours" && !!scene && globalThis.canvas?.scene?.id === scene.id;
}

function addTool(controls) {
  const tools = controls?.tokens?.tools;
  if (!tools) return;
  if (!onOurMapScene()) {
    if (isViewing()) setViewing(false);
    quietKingmakerMap(false);
    return;
  }
  quietKingmakerMap(true);
  const hidden = takeOverHexTool(tools, {
    name: "ukmHexes",
    title: "UKM.Map.Card.Tool",
    icon: "fa-solid fa-map-location-dot",
    toggle: true,
    active: isViewing(),
    visible: true,
    hideZoneGlow: true,
    onChange: (event, active) => setViewing(active)
  });
  if (!reported) {
    reported = true;
    console.log(`${MODULE_ID} | kingdom map: ${hidden ? `hid the token tool "${hidden}" and put Kingdom hexes in its place` : "no Kingmaker hex tool found; Kingdom hexes added"}`);
  }
}

/** Redraw the controls when the map or scene changes, so the right tool shows. */
function refreshControls() {
  try {
    ui.controls?.render?.({ reset: true });
  } catch {
    ui.controls?.render?.();
  }
}

export function registerMapControls() {
  // After everything is ready, so this runs after the Kingmaker module adds its tool.
  Hooks.once("ready", () => {
    Hooks.on("getSceneControlButtons", addTool);
    refreshControls();
  });
  Hooks.on("canvasReady", () => {
    if (game.ready) refreshControls();
  });
  // The map in use can change on anyone's screen (a realm update): swap the tools when it does.
  let last = null;
  const check = () => {
    const now = onOurMapScene();
    if (now !== last && game.ready) refreshControls();
    last = now;
  };
  Hooks.on(MAP_CHANGED, check);
  Hooks.on(`${MODULE_ID}.refresh`, check);
}
