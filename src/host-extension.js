/*
 * Reel Blocker: WebExtension host adapter.
 *
 * content.js talks to storage and stats only through ReelBlockerHost, so the
 * same content script also runs unchanged as a userscript (see
 * src/host-userscript.js) for browsers where loading an extension is painful.
 *
 * Loaded by the content scripts, the popup and the background worker.
 */
(function (root) {
  "use strict";

  const api = root.browser || root.chrome;
  const Rules = root.ReelBlockerRules;

  const SETTINGS_KEY = "reelBlockerSettings";
  const STATS_KEY = "reelBlockerStats";

  const EMPTY_STATS = Object.freeze({ total: 0, today: 0, day: "" });

  function todayKey() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  }

  function normalizeStats(stored) {
    const source = stored && typeof stored === "object" ? stored : {};
    const day = typeof source.day === "string" ? source.day : "";
    const rolledOver = day !== todayKey();
    return {
      total: Number.isFinite(source.total) ? source.total : 0,
      today: rolledOver ? 0 : Number.isFinite(source.today) ? source.today : 0,
      day: todayKey(),
    };
  }

  async function read() {
    try {
      const bag = await api.storage.local.get(SETTINGS_KEY);
      return Rules.normalize(bag[SETTINGS_KEY]);
    } catch (error) {
      return Rules.normalize(null);
    }
  }

  async function write(next) {
    const merged = Rules.normalize(next);
    await api.storage.local.set({ [SETTINGS_KEY]: merged });
    return merged;
  }

  function subscribe(callback) {
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes[SETTINGS_KEY]) return;
      callback(Rules.normalize(changes[SETTINGS_KEY].newValue));
    });
  }

  async function readStats() {
    try {
      const bag = await api.storage.local.get(STATS_KEY);
      return normalizeStats(bag[STATS_KEY]);
    } catch (error) {
      return { ...EMPTY_STATS, day: todayKey() };
    }
  }

  async function bumpStats(count) {
    const amount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
    if (!amount) return;
    const current = await readStats();
    const next = {
      total: current.total + amount,
      today: current.today + amount,
      day: todayKey(),
    };
    await api.storage.local.set({ [STATS_KEY]: next });
  }

  function reportHidden(count) {
    if (!count) return;
    try {
      const sending = api.runtime.sendMessage({
        type: "reel-blocker:hidden",
        count,
      });
      // Chrome resolves with undefined when no listener replied. Swallow it.
      if (sending && typeof sending.catch === "function") sending.catch(() => {});
    } catch (error) {
      // The worker may be asleep or the context torn down. Stats are cosmetic.
    }
  }

  root.ReelBlockerHost = Object.freeze({
    kind: "extension",
    toggleHint: "Use the Reel Blocker icon in your browser toolbar to switch it off.",
    api,
    SETTINGS_KEY,
    STATS_KEY,
    read,
    write,
    subscribe,
    readStats,
    bumpStats,
    reportHidden,
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
