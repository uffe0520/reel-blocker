/*
 * Builds dist/probe.js, a console snippet that reports whether the rules
 * still match the site you are looking at.
 *
 * Reels moving to a new URL shape or a shelf getting a new element name is
 * the failure mode to expect, and it fails silently: reels just start showing
 * up again. The probe makes it loud by naming every selector that matched
 * nothing and every reel link the scrubber could not climb out of.
 *
 * It is fully self contained on purpose. Content scripts run in an isolated
 * world, so the extension's own globals are not reachable from the DevTools
 * console, which defaults to the page's main world. The probe therefore
 * carries its own copy of the rules, generated from src/rules.js so the two
 * cannot drift, and detects the extension through the data-rb attributes it
 * stamps on <html>, which do live in the shared DOM.
 *
 * Output is counts, tag names and URL shapes with the ids masked. No post
 * content, no usernames, nothing worth keeping private.
 *
 *   node tools/make-probe.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "dist", "probe.js");
const Rules = createRequire(import.meta.url)(join(ROOT, "src/rules.js"));

const STYLESHEETS = {
  instagram: "styles/instagram.css",
  facebook: "styles/facebook.css",
  youtube: "styles/youtube.css",
};

/** Pull the individual selectors out of a stylesheet, comments removed. */
function selectorsFrom(relativePath) {
  const css = readFileSync(join(ROOT, relativePath), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    ""
  );
  const selectors = [];
  for (const match of css.matchAll(/([^{}]+)\{[^}]*\}/g)) {
    for (const part of match[1].split(",")) {
      const trimmed = part.trim();
      if (trimmed) selectors.push(trimmed);
    }
  }
  return selectors;
}

const cssSelectors = Object.fromEntries(
  Object.entries(STYLESHEETS).map(([id, path]) => [id, selectorsFrom(path)])
);

// Regexes do not survive JSON, so they travel as source strings and are
// rebuilt inside the probe.
const sites = Rules.SITE_ORDER.map((id) => {
  const site = Rules.SITES[id];
  return {
    id: site.id,
    label: site.label,
    domains: site.domains,
    blockedPaths: site.blockedPaths.map((pattern) => pattern.source),
    zones: site.zones.map(([name, pattern]) => [name, pattern.source]),
    linkSelector: site.linkSelector,
    unitSelectors: site.unitSelectors,
    skipScrubZones: site.skipScrubZones,
  };
});

const probe = `
/*
 * Reel Blocker probe. Paste into the DevTools console on Instagram, Facebook
 * or YouTube while the extension is switched on, and read the report.
 *
 * Anything reported as "stale" is a selector that no longer matches, which is
 * the signal that the site changed and src/rules.js or styles/ needs updating.
 *
 * Self contained: it does not touch the extension's own code, only the
 * attributes it leaves on the page.
 */
(function () {
  "use strict";

  var SITES = ${JSON.stringify(sites, null, 2)};
  var CSS = ${JSON.stringify(cssSelectors, null, 2)};
  var MAX_CLIMB = 14;

  var host = location.hostname.toLowerCase();
  var site = SITES.filter(function (candidate) {
    return candidate.domains.some(function (domain) {
      return host === domain || host.endsWith("." + domain);
    });
  })[0];

  if (!site) {
    console.error("Reel Blocker has no rules for " + host);
    return;
  }

  var root = document.documentElement;
  var installed = root.hasAttribute("data-rb");

  var mask = function (href) {
    return String(href)
      .replace(location.origin, "")
      .replace(/\\?.*$/, "")
      .replace(/[A-Za-z0-9_-]{8,}/g, "<id>")
      .slice(0, 60);
  };

  var count = function (selector) {
    try {
      return document.querySelectorAll(selector).length;
    } catch (error) {
      return "BAD SELECTOR";
    }
  };

  var zone = "other";
  site.zones.some(function (entry) {
    if (new RegExp(entry[1]).test(location.pathname)) {
      zone = entry[0];
      return true;
    }
    return false;
  });

  var blocked = site.blockedPaths.some(function (source) {
    return new RegExp(source).test(location.pathname);
  });

  console.group("Reel Blocker probe: " + site.label);
  console.log("url shape       ", mask(location.pathname));
  console.log("extension seen  ", installed ? "yes" : "NO, is it enabled here?");
  console.log("data-rb         ", root.getAttribute("data-rb"));
  console.log("data-rb-site    ", root.getAttribute("data-rb-site"));
  console.log("data-rb-zone    ", root.getAttribute("data-rb-zone"), "(probe says " + zone + ")");
  console.log("is a reel page  ", blocked);

  // ---- stylesheet selectors -------------------------------------------
  var scoped = (CSS[site.id] || []).filter(function (selector) {
    return selector.indexOf('data-rb-site="' + site.id + '"') !== -1;
  });
  var stale = [];
  var live = [];
  scoped.forEach(function (selector) {
    var hits = count(selector);
    (hits === 0 ? stale : live).push(selector);
  });
  console.log(
    "static rules    ",
    live.length + " of " + scoped.length + " matched something here"
  );
  if (stale.length) {
    console.groupCollapsed(
      stale.length + " static rules matched nothing on this page"
    );
    stale.forEach(function (selector) {
      console.log(selector);
    });
    console.groupEnd();
  }

  // ---- the scrubber ----------------------------------------------------
  function climbToUnit(start) {
    if (!site.unitSelectors.length) return null;
    var node = start;
    var outermost = null;
    for (var depth = 0; node && depth < MAX_CLIMB; depth += 1) {
      if (node === document.body || node === root) break;
      for (var i = 0; i < site.unitSelectors.length; i += 1) {
        try {
          if (node.matches(site.unitSelectors[i])) {
            outermost = node;
            break;
          }
        } catch (error) {}
      }
      node = node.parentElement;
    }
    return outermost;
  }

  var anchors = site.linkSelector
    ? Array.prototype.slice.call(document.querySelectorAll(site.linkSelector))
    : [];
  console.log("reel links found", anchors.length, "via", site.linkSelector);

  var climbed = {};
  var orphans = [];
  anchors.forEach(function (anchor) {
    var unit = climbToUnit(anchor);
    if (unit) {
      var name = unit.tagName.toLowerCase();
      if (unit.hasAttribute("data-pagelet")) name += "[data-pagelet]";
      else if (unit.getAttribute("role")) {
        name += "[role=" + unit.getAttribute("role") + "]";
      }
      climbed[name] = (climbed[name] || 0) + 1;
    } else {
      orphans.push(mask(anchor.getAttribute("href") || ""));
    }
  });
  console.log("climbed to      ", climbed);
  console.log(
    "hidden right now",
    document.querySelectorAll("[data-rb-hidden]").length
  );

  if (orphans.length) {
    console.group(
      orphans.length +
        " reel links had no known container above them, so only the link " +
        "itself was hidden"
    );
    console.log(Array.from(new Set(orphans)).slice(0, 10));

    var sample = anchors.filter(function (anchor) {
      return !climbToUnit(anchor);
    })[0];
    if (sample) {
      var chain = [];
      var node = sample;
      for (var i = 0; node && i < 16; i += 1) {
        var descriptor = node.tagName.toLowerCase();
        ["role", "data-pagelet", "aria-label", "data-visualcompletion"].forEach(
          function (attribute) {
            var value = node.getAttribute && node.getAttribute(attribute);
            if (value) descriptor += "[" + attribute + "=" + value + "]";
          }
        );
        chain.push(descriptor);
        node = node.parentElement;
      }
      console.log("ancestry, innermost first:");
      console.log(chain.join("\\n"));
    }
    console.groupEnd();
  }

  console.groupEnd();

  return {
    site: site.id,
    installed: installed,
    staticRulesMatched: live.length,
    staticRulesTotal: scoped.length,
    staleRules: stale,
    reelLinks: anchors.length,
    climbedTo: climbed,
    orphanLinks: orphans.length,
    hiddenNow: document.querySelectorAll("[data-rb-hidden]").length
  };
})();
`.trimStart();

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, probe, "utf8");
console.log("wrote dist/probe.js");
