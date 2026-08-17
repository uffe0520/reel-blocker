/*
 * Reel Blocker: userscript host adapter.
 *
 * Same interface as src/host-extension.js, backed by the Greasemonkey value
 * store when the manager provides one and by localStorage otherwise. This is
 * what makes the Safari build possible without Xcode: the Userscripts app
 * from the Mac App Store runs this file, and the content script above it is
 * byte for byte the same code the extension uses.
 *
 * Toggling happens through the manager menu or Alt + Shift + R, since a
 * userscript has no toolbar button of its own.
 */
(function (root) {
  "use strict";

  const Rules = root.ReelBlockerRules;
  const SETTINGS_KEY = "reelBlockerSettings";
  const STATS_KEY = "reelBlockerStats";

  const hasGm =
    typeof GM_getValue === "function" && typeof GM_setValue === "function";

  const listeners = [];
  let cached = null;

  function readRaw(key) {
    try {
      if (hasGm) return GM_getValue(key, null);
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : null;
    } catch (error) {
      return null;
    }
  }

  function writeRaw(key, value) {
    try {
      if (hasGm) GM_setValue(key, value);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // Private browsing or a storage quota. Blocking still works for the
      // rest of this page load, it just will not be remembered.
    }
  }

  function todayKey() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  }

  function readSettingsSync() {
    if (!cached) cached = Rules.normalize(readRaw(SETTINGS_KEY));
    return cached;
  }

  async function read() {
    return readSettingsSync();
  }

  async function write(next) {
    cached = Rules.normalize(next);
    writeRaw(SETTINGS_KEY, cached);
    for (const listener of listeners) listener(cached);
    return cached;
  }

  function subscribe(callback) {
    listeners.push(callback);
    window.addEventListener("storage", (event) => {
      if (event.key !== SETTINGS_KEY) return;
      cached = null;
      callback(readSettingsSync());
    });
  }

  async function readStats() {
    const stored = readRaw(STATS_KEY);
    const source = stored && typeof stored === "object" ? stored : {};
    const rolledOver = source.day !== todayKey();
    return {
      total: Number.isFinite(source.total) ? source.total : 0,
      today: rolledOver || !Number.isFinite(source.today) ? 0 : source.today,
      day: todayKey(),
    };
  }

  function reportHidden(count) {
    if (!count) return;
    readStats().then((current) => {
      writeRaw(STATS_KEY, {
        total: current.total + count,
        today: current.today + count,
        day: todayKey(),
      });
    });
  }

  async function toggle() {
    const current = await read();
    await write({ ...current, enabled: !current.enabled });
  }

  window.addEventListener(
    "keydown",
    (event) => {
      if (!event.altKey || !event.shiftKey || event.metaKey || event.ctrlKey) {
        return;
      }
      if (event.code !== "KeyR") return;
      event.preventDefault();
      toggle();
    },
    true
  );

  if (typeof GM_registerMenuCommand === "function") {
    GM_registerMenuCommand("Toggle Reel Blocker", toggle);
  }

  root.ReelBlockerHost = Object.freeze({
    kind: "userscript",
    toggleHint: "Press Alt + Shift + R to switch Reel Blocker off.",
    read,
    write,
    subscribe,
    readStats,
    reportHidden,
    toggle,
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
