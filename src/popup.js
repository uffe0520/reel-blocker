/*
 * Reel Blocker: toolbar popup.
 *
 * Rows are generated from the rule definitions so adding a site to
 * src/rules.js is enough to make it appear here.
 */
(function () {
  "use strict";

  const Rules = globalThis.ReelBlockerRules;
  const Host = globalThis.ReelBlockerHost;

  const masterInput = document.getElementById("master");
  const statusText = document.getElementById("status");
  const sitesList = document.getElementById("sites");
  const extrasList = document.getElementById("extras");
  const statsText = document.getElementById("stats");

  let settings = Rules.DEFAULT_SETTINGS;
  const siteInputs = new Map();
  const extraInputs = new Map();

  function buildRow({ id, label, hint }) {
    const row = document.createElement("li");
    row.className = "row";

    const text = document.createElement("div");
    text.className = "row-text";

    const labelEl = document.createElement("span");
    labelEl.className = "row-label";
    labelEl.textContent = label;
    text.appendChild(labelEl);

    if (hint) {
      const hintEl = document.createElement("span");
      hintEl.className = "row-hint";
      hintEl.textContent = hint;
      text.appendChild(hintEl);
    }

    const toggle = document.createElement("label");
    toggle.className = "switch";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = `toggle-${id}`;
    const track = document.createElement("span");
    track.className = "track";
    toggle.append(input, track);

    labelEl.setAttribute("id", `label-${id}`);
    input.setAttribute("aria-labelledby", `label-${id}`);

    row.append(text, toggle);
    return { row, input };
  }

  function renderRows() {
    for (const siteId of Rules.SITE_ORDER) {
      const site = Rules.SITES[siteId];
      const { row, input } = buildRow({
        id: siteId,
        label: site.shortLabel,
      });
      input.addEventListener("change", () => {
        save({
          ...settings,
          sites: { ...settings.sites, [siteId]: input.checked },
        });
      });
      siteInputs.set(siteId, { input, row });
      sitesList.appendChild(row);
    }

    for (const extra of Rules.EXTRAS) {
      const { row, input } = buildRow(extra);
      input.addEventListener("change", () => {
        save({
          ...settings,
          extras: { ...settings.extras, [extra.id]: input.checked },
        });
      });
      extraInputs.set(extra.id, { input, row, site: extra.site });
      extrasList.appendChild(row);
    }
  }

  function paint(next) {
    settings = next;
    masterInput.checked = next.enabled;
    statusText.textContent = next.enabled
      ? "Blocking is on"
      : "Blocking is paused";

    for (const [siteId, entry] of siteInputs) {
      entry.input.checked = next.sites[siteId];
      entry.input.disabled = !next.enabled;
      entry.row.classList.toggle("muted", !next.enabled);
    }

    for (const [extraId, entry] of extraInputs) {
      // An extra is meaningless while its parent site is not being blocked.
      const parentOn = next.enabled && next.sites[entry.site];
      entry.input.checked = next.extras[extraId];
      entry.input.disabled = !parentOn;
      entry.row.classList.toggle("muted", !parentOn);
    }
  }

  async function save(next) {
    paint(Rules.normalize(next));
    await Host.write(next);
  }

  async function paintStats() {
    const stats = await Host.readStats();
    if (stats.total <= 0) {
      statsText.textContent = "Nothing blocked yet";
      return;
    }
    const today = stats.today.toLocaleString();
    const total = stats.total.toLocaleString();
    statsText.textContent = `${today} blocked today, ${total} all time`;
  }

  masterInput.addEventListener("change", () => {
    save({ ...settings, enabled: masterInput.checked });
  });

  renderRows();

  Host.read().then(paint);
  Host.subscribe(paint);
  paintStats();
})();
