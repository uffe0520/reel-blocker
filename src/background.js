/*
 * Reel Blocker: background worker.
 *
 * Deliberately thin. Blocking happens in the content script, so this handles
 * only first run defaults, the keyboard shortcut, the toolbar badge and the
 * counter the popup shows.
 */
(function (root) {
  "use strict";

  // Chrome and Safari run this as a service worker and need the shared
  // modules pulled in. Firefox lists them in manifest background.scripts,
  // where importScripts does not exist.
  if (typeof importScripts === "function") {
    importScripts("/src/rules.js", "/src/host-extension.js");
  }

  const Rules = root.ReelBlockerRules;
  const Host = root.ReelBlockerHost;
  const api = Host.api;

  const BADGE_OFF_TEXT = "off";
  const BADGE_OFF_COLOR = "#6b6b76";

  async function paintBadge(settings) {
    if (!api.action || !api.action.setBadgeText) return;
    const resolved = settings || (await Host.read());
    try {
      await api.action.setBadgeText({
        text: resolved.enabled ? "" : BADGE_OFF_TEXT,
      });
      if (api.action.setBadgeBackgroundColor) {
        await api.action.setBadgeBackgroundColor({ color: BADGE_OFF_COLOR });
      }
    } catch (error) {
      // Badge support varies by browser. Never let it break the worker.
    }
  }

  async function toggleEnabled() {
    const current = await Host.read();
    const next = await Host.write({ ...current, enabled: !current.enabled });
    await paintBadge(next);
  }

  api.runtime.onInstalled.addListener(async () => {
    // Writing the normalized defaults once makes later reads cheap and gives
    // the popup something concrete to render on a fresh profile.
    const current = await Host.read();
    await Host.write(current);
    await paintBadge(current);
  });

  if (api.runtime.onStartup) {
    api.runtime.onStartup.addListener(() => {
      paintBadge(null);
    });
  }

  if (api.commands && api.commands.onCommand) {
    api.commands.onCommand.addListener((command) => {
      if (command === "toggle-blocking") toggleEnabled();
    });
  }

  api.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== "reel-blocker:hidden") return;
    Host.bumpStats(message.count);
  });

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[Host.SETTINGS_KEY]) return;
    paintBadge(Rules.normalize(changes[Host.SETTINGS_KEY].newValue));
  });

  paintBadge(null);
})(typeof globalThis !== "undefined" ? globalThis : this);
