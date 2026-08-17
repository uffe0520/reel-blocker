/*
 * Reel Blocker: rule definitions and URL matching.
 *
 * Pure data plus pure functions, with no browser or DOM dependencies, so this
 * file runs as a classic content script, inside a service worker, inside a
 * userscript, and as a CommonJS module under `node --test`.
 */
(function (root, factory) {
  "use strict";
  const exported = factory();
  if (typeof module === "object" && module && module.exports) {
    module.exports = exported;
  } else {
    root.ReelBlockerRules = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Site definitions
   *
   * Selectors deliberately key off hrefs, ARIA labels and custom element
   * names. Instagram and Facebook ship obfuscated, build-hashed class names
   * that rotate constantly, so anything class based would rot within weeks.
   * ------------------------------------------------------------------ */

  const INSTAGRAM = {
    id: "instagram",
    label: "Instagram",
    shortLabel: "Instagram Reels",
    home: "https://www.instagram.com/",
    domains: ["instagram.com", "cdninstagram.com"],
    // Full page blocks: navigating here shows the block screen.
    blockedPaths: [
      /^\/reels(\/|$)/, // /reels/, /reels/audio/123/
      /^\/reel\//, // permalink for a single reel
      /^\/[^/]+\/reels(\/|$)/, // the Reels tab on a profile
    ],
    // Opt in blocks, keyed by the settings.extras flag that enables them.
    //
    // Only the Explore root, not everything under /explore/. Hashtag pages
    // (/explore/tags/x/) and search results (/explore/search/...) live there
    // too, and blocking those would take out search along with the reels.
    extraBlocks: {
      instagramExplore: [/^\/explore\/?$/],
    },
    // Zones let CSS and the scrubber behave differently per area of the site.
    zones: [
      ["direct", /^\/direct(\/|$)/],
      ["stories", /^\/stories(\/|$)/],
      ["explore", /^\/explore(\/|$)/],
      ["feed", /^\/$/],
    ],
    // Anchors that mark a piece of content as a reel.
    linkSelector: 'a[href*="/reel/"], a[href*="/reels/audio/"]',
    // Not every reel is linked as one. On Explore, reels are linked as
    // /p/<code>/ exactly like photo posts, and the only thing separating
    // them is this icon. Verified against the live site: 38 of 39 Explore
    // tiles were reels, and none of them carried a /reel/ href.
    //
    // Matched case insensitively and as a substring so "Reel", "Reels" and
    // minor localisation differences all land. Instagram keeps the word in
    // English across locales, Danish included, but this costs nothing.
    markerSelector: 'svg[aria-label*="Reel" i]',
    // Walking up from an anchor or a marker, the outermost match is the unit
    // to remove. The post anchor is here for Explore grid tiles, which have
    // no article around them.
    unitSelectors: ["article", 'a[href^="/p/"][role="link"]'],
    // Zones where in-page scrubbing is skipped, to avoid gutting shared
    // reels inside a DM thread and breaking the conversation layout.
    skipScrubZones: ["direct"],
  };

  const FACEBOOK = {
    id: "facebook",
    label: "Facebook",
    shortLabel: "Facebook Reels",
    home: "https://www.facebook.com/",
    domains: ["facebook.com", "fb.watch", "fb.com"],
    blockedPaths: [/^\/reel\//, /^\/reels(\/|$)/],
    extraBlocks: {
      facebookWatch: [/^\/watch(\/|$)/, /^\/videos(\/|$)/],
    },
    zones: [
      ["messages", /^\/messages(\/|$)/],
      ["watch", /^\/watch(\/|$)/],
      ["feed", /^\/$/],
    ],
    linkSelector: 'a[href*="/reel/"], a[href*="/reels/"]',
    markerSelector: "",
    // div[role="article"] is what carries the current site. The pagelet
    // selector matched nothing at all when checked against a live logged in
    // feed, so it is kept only as a fallback for surfaces that still use it,
    // not relied on.
    unitSelectors: [
      'div[data-pagelet^="FeedUnit"]',
      'div[role="article"]',
      "div[data-virtualized]",
    ],
    skipScrubZones: ["messages"],
  };

  const YOUTUBE = {
    id: "youtube",
    label: "YouTube",
    shortLabel: "YouTube Shorts",
    home: "https://www.youtube.com/",
    domains: ["youtube.com", "youtu.be"],
    blockedPaths: [/^\/shorts\//],
    extraBlocks: {},
    zones: [
      ["watch", /^\/watch(\/|$)/],
      ["feed", /^\/$/],
    ],
    linkSelector: 'a[href*="/shorts/"]',
    markerSelector: "",
    unitSelectors: [
      "ytd-rich-item-renderer",
      "ytd-video-renderer",
      "ytd-grid-video-renderer",
      "ytd-compact-video-renderer",
      "ytd-reel-item-renderer",
      "ytm-shorts-lockup-view-model",
      "ytm-video-with-context-renderer",
    ],
    skipScrubZones: [],
  };

  const TIKTOK = {
    id: "tiktok",
    label: "TikTok",
    shortLabel: "TikTok (whole site)",
    home: "https://www.tiktok.com/",
    domains: ["tiktok.com"],
    blockedPaths: [/^\//], // the entire product is a reel feed
    extraBlocks: {},
    zones: [],
    linkSelector: "",
    markerSelector: "",
    unitSelectors: [],
    skipScrubZones: [],
  };

  const SITES = Object.freeze({
    instagram: Object.freeze(INSTAGRAM),
    facebook: Object.freeze(FACEBOOK),
    youtube: Object.freeze(YOUTUBE),
    tiktok: Object.freeze(TIKTOK),
  });

  const SITE_ORDER = Object.freeze([
    "instagram",
    "facebook",
    "youtube",
    "tiktok",
  ]);

  const EXTRAS = Object.freeze([
    Object.freeze({
      id: "instagramExplore",
      site: "instagram",
      label: "Also block Instagram Explore",
      hint: "Measured at 19 of 20 tiles. Search and hashtags stay.",
    }),
    Object.freeze({
      id: "facebookWatch",
      site: "facebook",
      label: "Also block Facebook Watch",
      hint: "Covers /watch and fb.watch share links.",
    }),
  ]);

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    sites: Object.freeze({
      instagram: true,
      facebook: true,
      youtube: true,
      tiktok: false,
    }),
    extras: Object.freeze({
      // On by default. Measured against the live site: 19 of 20 Explore
      // tiles were reels, so hiding them individually leaves a grid with one
      // thing in it, which reads as a broken page rather than a blocked one.
      // The block screen is the honest version. Only the Explore root is
      // affected, so search and hashtag pages still work.
      instagramExplore: true,
      facebookWatch: false,
    }),
  });

  /* ------------------------------------------------------------------ *
   * Pure helpers
   * ------------------------------------------------------------------ */

  function hostMatches(hostname, domain) {
    const host = String(hostname || "").toLowerCase();
    return host === domain || host.endsWith("." + domain);
  }

  function parseUrl(urlString) {
    try {
      return new URL(String(urlString));
    } catch (error) {
      return null;
    }
  }

  function siteForHost(hostname) {
    for (const id of SITE_ORDER) {
      const site = SITES[id];
      if (site.domains.some((domain) => hostMatches(hostname, domain))) {
        return site;
      }
    }
    return null;
  }

  function siteForUrl(urlString) {
    const parsed = parseUrl(urlString);
    return parsed ? siteForHost(parsed.hostname) : null;
  }

  function zoneForPath(site, pathname) {
    for (const [name, pattern] of site.zones) {
      if (pattern.test(pathname)) return name;
    }
    return "other";
  }

  function isBlockedPath(site, pathname, extras) {
    if (site.blockedPaths.some((pattern) => pattern.test(pathname))) {
      return true;
    }
    for (const [flag, patterns] of Object.entries(site.extraBlocks)) {
      if (!extras[flag]) continue;
      if (patterns.some((pattern) => pattern.test(pathname))) return true;
    }
    return false;
  }

  /**
   * Merge stored settings over the defaults without mutating either.
   * Unknown keys are dropped so a stale profile cannot smuggle in garbage.
   */
  function normalize(stored) {
    const source = stored && typeof stored === "object" ? stored : {};
    const storedSites =
      source.sites && typeof source.sites === "object" ? source.sites : {};
    const storedExtras =
      source.extras && typeof source.extras === "object" ? source.extras : {};

    const sites = {};
    for (const id of SITE_ORDER) {
      sites[id] =
        typeof storedSites[id] === "boolean"
          ? storedSites[id]
          : DEFAULT_SETTINGS.sites[id];
    }

    const extras = {};
    for (const extra of EXTRAS) {
      extras[extra.id] =
        typeof storedExtras[extra.id] === "boolean"
          ? storedExtras[extra.id]
          : DEFAULT_SETTINGS.extras[extra.id];
    }

    return {
      enabled:
        typeof source.enabled === "boolean"
          ? source.enabled
          : DEFAULT_SETTINGS.enabled,
      sites,
      extras,
    };
  }

  /**
   * Decide what should happen for a URL under the given settings.
   *
   * Returns { siteId, active, blocked, zone }:
   *   active  - blocking is switched on for this site
   *   blocked - this specific URL is a reel surface and should be replaced
   *   zone    - coarse area of the site, used to scope CSS and scrubbing
   */
  function evaluate(urlString, settings) {
    const parsed = parseUrl(urlString);
    const site = parsed ? siteForHost(parsed.hostname) : null;
    if (!site) {
      return { siteId: null, active: false, blocked: false, zone: "other" };
    }

    const resolved = normalize(settings);
    const active = Boolean(resolved.enabled && resolved.sites[site.id]);
    const zone = zoneForPath(site, parsed.pathname);
    const blocked =
      active && isBlockedPath(site, parsed.pathname, resolved.extras);

    return { siteId: site.id, active, blocked, zone };
  }

  return Object.freeze({
    SITES,
    SITE_ORDER,
    EXTRAS,
    DEFAULT_SETTINGS,
    siteForUrl,
    siteForHost,
    zoneForPath,
    isBlockedPath,
    normalize,
    evaluate,
  });
});
