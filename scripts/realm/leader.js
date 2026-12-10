import { MODULE_ID } from "../constants.js";

const CHANNEL = `module.${MODULE_ID}`;
const HEARTBEAT = 30000;
// A window that misses two heartbeats is gone (a closed tab doesn't always get to say goodbye).
const EXPIRES = 75000;
const SETTLE = 1500;

const me = { id: foundry.utils.randomID(16), start: 0 };
const peers = new Map();
let settled = null;

function announce(type) {
  game.socket.emit(CHANNEL, { type, id: me.id, start: me.start, userId: game.user.id });
}

/**
 * The same GM can have the world open in more than one tab or browser. Only
 * the oldest of those windows runs the kingdom, so nothing happens twice.
 */
export function startLeader() {
  me.start = Date.now();
  game.socket.on(CHANNEL, (message) => {
    if (!["leader-hello", "leader-here", "leader-bye"].includes(message?.type)) return;
    if (message.type === "leader-bye") peers.delete(message.id);
    else peers.set(message.id, { ...message, seen: Date.now() });
    if (message.type === "leader-hello") announce("leader-here");
  });
  announce("leader-hello");
  setInterval(() => announce("leader-here"), HEARTBEAT);
  window.addEventListener("beforeunload", () => announce("leader-bye"));
  settled = new Promise((resolve) => setTimeout(resolve, SETTLE));
  return settled;
}

export function leaderSettled() {
  return settled ?? Promise.resolve();
}

/** The window we were waiting on didn't answer: forget this GM's other windows and take over. */
export function takeOver() {
  for (const [id, peer] of peers) if (peer.userId === game.user.id) peers.delete(id);
}

export function isLeader() {
  if (!game.user.isActiveGM) return false;
  const now = Date.now();
  for (const [id, peer] of peers) {
    if (now - peer.seen > EXPIRES) {
      peers.delete(id);
      continue;
    }
    if (peer.userId !== game.user.id) continue;
    if (peer.start < me.start || (peer.start === me.start && peer.id < me.id)) return false;
  }
  return true;
}
