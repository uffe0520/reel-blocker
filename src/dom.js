/*
 * Reel Blocker: DOM scrubbing helpers.
 *
 * Hiding is done by stamping a data attribute rather than touching inline
 * styles. A single CSS rule gated on html[data-rb="on"] does the actual
 * hiding, so flipping the master switch reveals everything again instantly
 * and nothing has to be walked back element by element.
 */
(function (root) {
  "use strict";

  const HIDDEN_ATTR = "data-rb-hidden";
  const MAX_CLIMB = 14;

  function isElement(node) {
    return Boolean(node) && node.nodeType === 1;
  }

  function markHidden(element) {
    if (!isElement(element) || element.hasAttribute(HIDDEN_ATTR)) return false;
    element.setAttribute(HIDDEN_ATTR, "1");
    return true;
  }

  /**
   * Walk up from `start` looking for ancestors that match one of `selectors`,
   * and return the outermost one found within MAX_CLIMB levels.
   *
   * Outermost rather than nearest matters on Facebook, where a reel link sits
   * inside a div[role="article"] which itself sits inside the feed unit
   * wrapper. Stopping at the inner match would leave the wrapper behind as an
   * empty shell complete with its own header and menu.
   *
   * The depth cap is the safety valve: if none of the selectors ever match,
   * nothing is hidden rather than the whole page going.
   */
  function climbToUnit(start, selectors) {
    if (!selectors.length) return null;
    let node = start;
    let depth = 0;
    let outermost = null;

    while (isElement(node) && depth < MAX_CLIMB) {
      if (node === document.body || node === document.documentElement) break;
      for (const selector of selectors) {
        try {
          if (node.matches(selector)) {
            outermost = node;
            break;
          }
        } catch (error) {
          // A malformed selector should never stop the rest of the pass.
        }
      }
      node = node.parentElement;
      depth += 1;
    }
    return outermost;
  }

  function queryAll(selector) {
    if (!selector) return [];
    try {
      return Array.from(document.querySelectorAll(selector));
    } catch (error) {
      return [];
    }
  }

  /**
   * Hide every reel unit currently in the document.
   * Returns the number of elements newly hidden by this pass.
   *
   * Two passes, because not every reel is linked as one. Instagram's Explore
   * grid links reels as /p/<code>/, identical to a photo post, and the only
   * thing telling them apart is the reel icon. Links alone would miss the
   * entire grid.
   */
  function scrub(site, zone) {
    if (!site) return 0;
    if (site.skipScrubZones.includes(zone)) return 0;

    let hidden = 0;

    for (const anchor of queryAll(site.linkSelector)) {
      const unit = climbToUnit(anchor, site.unitSelectors);
      // Falling back to the anchor keeps a stray reel thumbnail from showing
      // even when the surrounding container is not one we recognise.
      if (markHidden(unit || anchor)) hidden += 1;
    }

    for (const marker of queryAll(site.markerSelector)) {
      const unit = climbToUnit(marker, site.unitSelectors);
      // No fallback here. A marker on its own says "this is a reel" without
      // saying how much around it belongs to the reel, and hiding a bare icon
      // helps nobody. The reel icon in the sidebar is one such case.
      if (unit && markHidden(unit)) hidden += 1;
    }

    return hidden;
  }

  /** Pause and mute anything that is trying to play. */
  function silenceMedia() {
    const players = document.querySelectorAll("video, audio");
    for (const player of players) {
      try {
        player.autoplay = false;
        player.muted = true;
        if (!player.paused) player.pause();
      } catch (error) {
        // Cross origin or detached media, nothing useful to do.
      }
    }
  }

  root.ReelBlockerDom = Object.freeze({
    HIDDEN_ATTR,
    markHidden,
    climbToUnit,
    scrub,
    silenceMedia,
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
