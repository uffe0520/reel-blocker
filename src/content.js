/*
 * Reel Blocker: in-page runtime.
 *
 * Runs at document_start. Three layers, in order of how early they fire:
 *
 *   1. Static CSS shipped with the extension, gated on html[data-rb="on"],
 *      which this script stamps synchronously before the page paints. That
 *      kills nav entries and shelves with no flash of visible reels.
 *   2. A block screen for URLs that are a reel surface end to end.
 *   3. A scrubber that walks up from reel links to whole feed units and
 *      marks them hidden, for reels mixed into an otherwise normal feed.
 *
 * Storage and stats are reached only through ReelBlockerHost, so the same
 * file runs as a content script and as a userscript.
 */
(function () {
  "use strict";

  const Rules = globalThis.ReelBlockerRules;
  const Dom = globalThis.ReelBlockerDom;
  const Host = globalThis.ReelBlockerHost;
  if (!Rules || !Dom || !Host) return;

  const site = Rules.siteForUrl(location.href);
  if (!site) return;

  const root = document.documentElement;
  const OVERLAY_ID = "reel-blocker-overlay";

  const SCRUB_INTERVAL_MS = 250;
  const URL_POLL_MS = 350;
  const MEDIA_POLL_MS = 250;
  const STATS_FLUSH_MS = 3000;

  let settings = Rules.DEFAULT_SETTINGS;
  let verdict = Rules.evaluate(location.href, settings);
  let lastHref = location.href;
  let overlayHost = null;
  let pendingHidden = 0;
  let mediaTimer = null;

  /* ------------------------------------------------------------------ *
   * State application
   * ------------------------------------------------------------------ */

  function applyVerdict(next) {
    verdict = next;
    root.setAttribute("data-rb", next.active ? "on" : "off");
    root.setAttribute("data-rb-site", site.id);
    root.setAttribute("data-rb-zone", next.zone);

    if (next.active && next.blocked) {
      root.setAttribute("data-rb-blocked", "1");
      mountOverlay();
      startMediaSilencer();
    } else {
      root.removeAttribute("data-rb-blocked");
      unmountOverlay();
      stopMediaSilencer();
    }
  }

  function refresh() {
    applyVerdict(Rules.evaluate(location.href, settings));
    if (verdict.active && !verdict.blocked) runScrub();
  }

  /* ------------------------------------------------------------------ *
   * Scrubbing
   * ------------------------------------------------------------------ */

  let scrubQueued = false;
  let lastScrubAt = 0;

  function runScrub() {
    lastScrubAt = Date.now();
    scrubQueued = false;
    const hidden = Dom.scrub(site, verdict.zone);
    if (hidden > 0) pendingHidden += hidden;
  }

  function scheduleScrub() {
    if (!verdict.active || verdict.blocked || scrubQueued) return;
    scrubQueued = true;
    const wait = Math.max(0, SCRUB_INTERVAL_MS - (Date.now() - lastScrubAt));
    setTimeout(() => {
      if (scrubQueued) runScrub();
    }, wait);
  }

  /* ------------------------------------------------------------------ *
   * Media silencing
   *
   * The page keeps running behind the block screen, so a reel can still be
   * pushing audio at you. Hold everything paused for as long as we block.
   * ------------------------------------------------------------------ */

  function startMediaSilencer() {
    if (mediaTimer !== null) return;
    Dom.silenceMedia();
    mediaTimer = setInterval(Dom.silenceMedia, MEDIA_POLL_MS);
  }

  function stopMediaSilencer() {
    if (mediaTimer === null) return;
    clearInterval(mediaTimer);
    mediaTimer = null;
  }

  /* ------------------------------------------------------------------ *
   * Block screen
   * ------------------------------------------------------------------ */

  const OVERLAY_CSS = `
    :host { all: initial; }
    .sheet {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      box-sizing: border-box;
      --rb-bg: #0f0f13;
      background: var(--rb-bg);
      color: #f2f2f5;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
        Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .card {
      width: 100%;
      max-width: 420px;
      text-align: center;
    }
    .mark {
      width: 64px;
      height: 64px;
      margin: 0 auto 22px;
      display: block;
    }
    h1 {
      margin: 0 0 10px;
      font-size: 24px;
      font-weight: 650;
      letter-spacing: -0.01em;
    }
    p {
      margin: 0;
      font-size: 15px;
      line-height: 1.55;
      color: #a3a3ad;
    }
    .actions {
      margin-top: 28px;
      display: flex;
      gap: 10px;
      justify-content: center;
      flex-wrap: wrap;
    }
    button {
      appearance: none;
      border: 1px solid transparent;
      border-radius: 10px;
      padding: 11px 18px;
      font-size: 14px;
      font-weight: 550;
      font-family: inherit;
      cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease;
    }
    .primary { background: #f2f2f5; color: #0f0f13; }
    .primary:hover { background: #ffffff; }
    .ghost {
      background: transparent;
      color: #d4d4dc;
      border-color: #34343d;
    }
    .ghost:hover { border-color: #4c4c58; background: #1a1a20; }
    .hint {
      margin-top: 26px;
      font-size: 12.5px;
      color: #6e6e7a;
    }
    @media (prefers-color-scheme: light) {
      .sheet { --rb-bg: #fbfbfd; color: #16161a; }
      p { color: #6b6b76; }
      .primary { background: #16161a; color: #fbfbfd; }
      .primary:hover { background: #000000; }
      .ghost { color: #3f3f47; border-color: #dcdce3; }
      .ghost:hover { border-color: #c2c2cc; background: #f1f1f5; }
      .hint { color: #9494a0; }
    }
  `;

  // The slash is drawn twice: once fat in the sheet background colour to
  // punch a gap through the triangle, then thin on top. Same construction as
  // the toolbar icon in tools/make-icons.mjs.
  const MARK_SVG = `
    <svg class="mark" viewBox="0 0 64 64" fill="none" aria-hidden="true"
         xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="2" width="60" height="60" rx="16"
            stroke="currentColor" stroke-opacity="0.2" stroke-width="3"/>
      <path d="M26 21 44 32 26 43V21Z" fill="currentColor"
            fill-opacity="0.9"/>
      <path d="M14 50 50 14" stroke="var(--rb-bg)" stroke-width="11"
            stroke-linecap="round"/>
      <path d="M14 50 50 14" stroke="currentColor" stroke-width="4.5"
            stroke-linecap="round"/>
    </svg>
  `;

  function overlayTemplate() {
    return `
      <div class="sheet" role="dialog" aria-modal="true">
        <div class="card">
          ${MARK_SVG}
          <h1>Reels are blocked</h1>
          <p data-role="body"></p>
          <div class="actions">
            <button class="primary" data-role="back">Go back</button>
            <button class="ghost" data-role="home"></button>
          </div>
          <p class="hint" data-role="hint"></p>
        </div>
      </div>
    `;
  }

  function bodyCopy() {
    if (site.id === "tiktok") {
      return "TikTok is switched off while Reel Blocker is on.";
    }
    if (site.id === "youtube") {
      return "Shorts are switched off. Normal videos, subscriptions and search still work.";
    }
    return `${site.label} reels are switched off. Stories, messages and posts from people you follow still work.`;
  }

  function mountOverlay() {
    if (overlayHost && overlayHost.isConnected) return;

    overlayHost = document.createElement("div");
    overlayHost.id = OVERLAY_ID;
    const shadow = overlayHost.attachShadow({ mode: "open" });

    // Constructable stylesheets sidestep the host page content security
    // policy entirely. The style element is a fallback for older engines.
    let styled = false;
    if (typeof CSSStyleSheet === "function" && "replaceSync" in CSSStyleSheet.prototype) {
      try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(OVERLAY_CSS);
        shadow.adoptedStyleSheets = [sheet];
        styled = true;
      } catch (error) {
        styled = false;
      }
    }

    shadow.innerHTML = overlayTemplate();
    if (!styled) {
      const style = document.createElement("style");
      style.textContent = OVERLAY_CSS;
      shadow.prepend(style);
    }

    shadow.querySelector('[data-role="body"]').textContent = bodyCopy();
    shadow.querySelector('[data-role="hint"]').textContent = Host.toggleHint;

    const homeButton = shadow.querySelector('[data-role="home"]');
    homeButton.textContent = `Open ${site.label}`;
    homeButton.addEventListener("click", () => {
      location.assign(site.home);
    });

    shadow.querySelector('[data-role="back"]').addEventListener("click", () => {
      if (history.length > 1) history.back();
      else location.assign(site.home);
    });

    root.appendChild(overlayHost);
    Host.reportHidden(1);
  }

  function unmountOverlay() {
    if (!overlayHost) return;
    overlayHost.remove();
    overlayHost = null;
  }

  /* ------------------------------------------------------------------ *
   * Navigation interception
   * ------------------------------------------------------------------ */

  function anchorFromEvent(event) {
    const path =
      typeof event.composedPath === "function" ? event.composedPath() : [];
    for (const node of path) {
      if (node && node.nodeType === 1 && node.tagName === "A" && node.href) {
        return node;
      }
    }
    const target = event.target;
    return target && target.closest ? target.closest("a[href]") : null;
  }

  function onClickCapture(event) {
    if (!verdict.active || event.defaultPrevented || event.button !== 0) return;
    const anchor = anchorFromEvent(event);
    if (!anchor) return;
    if (!Rules.evaluate(anchor.href, settings).blocked) return;
    event.preventDefault();
    event.stopPropagation();
    Dom.markHidden(anchor);
  }

  function checkUrl() {
    if (location.href === lastHref) return;
    lastHref = location.href;
    refresh();
  }

  /* ------------------------------------------------------------------ *
   * Wiring
   * ------------------------------------------------------------------ */

  // Assume blocking is on until storage says otherwise. Guessing "on" means
  // the worst case is a brief flash of a hidden reel for someone who already
  // turned the blocker off, which is what they asked for anyway.
  applyVerdict(verdict);

  Host.read().then((stored) => {
    settings = stored;
    refresh();
  });

  Host.subscribe((next) => {
    settings = next;
    refresh();
  });

  const observer = new MutationObserver(() => {
    checkUrl();
    scheduleScrub();
  });
  observer.observe(root, { childList: true, subtree: true });

  window.addEventListener("popstate", checkUrl, true);
  window.addEventListener("hashchange", checkUrl, true);
  document.addEventListener("click", onClickCapture, true);
  setInterval(checkUrl, URL_POLL_MS);

  setInterval(() => {
    if (pendingHidden <= 0) return;
    Host.reportHidden(pendingHidden);
    pendingHidden = 0;
  }, STATS_FLUSH_MS);

  document.addEventListener("DOMContentLoaded", refresh);
  window.addEventListener("load", refresh);
})();
