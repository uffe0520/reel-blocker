/*
 * Cases for test/dom.test.html.
 *
 * Two things are checked here that node --test cannot reach:
 *   1. The scrubber picks the right container to hide, in a real layout tree.
 *   2. Every selector in the shipped stylesheets parses and hits what it is
 *      meant to hit, including the :has() rules.
 *
 * All four stylesheets are loaded at once here, which is also how the
 * userscript build ships them, so this doubles as a check that the per site
 * scoping keeps one site's rules off another site's pages.
 */
(function () {
  "use strict";

  const Rules = globalThis.ReelBlockerRules;
  const Dom = globalThis.ReelBlockerDom;

  const results = document.getElementById("results");
  const summary = document.getElementById("summary");
  const fixtures = document.getElementById("fixtures");
  const root = document.documentElement;

  let passed = 0;
  let failed = 0;
  let list = null;

  function section(title) {
    const heading = document.createElement("h2");
    heading.textContent = title;
    list = document.createElement("ul");
    list.style.margin = "0";
    list.style.padding = "0";
    results.append(heading, list);
  }

  function check(name, condition) {
    const item = document.createElement("li");
    item.className = condition ? "ok" : "bad";
    item.textContent = `${condition ? "pass" : "FAIL"}  ${name}`;
    list.appendChild(item);
    if (condition) passed += 1;
    else failed += 1;
  }

  /** Put fixtures on the page as if the content script had stamped the root. */
  function mount(siteId, zone, html) {
    fixtures.innerHTML = html;
    root.setAttribute("data-rb", "on");
    root.setAttribute("data-rb-site", siteId);
    root.setAttribute("data-rb-zone", zone);
  }

  function hidden(id) {
    const element = document.getElementById(id);
    if (!element) return "missing";
    return element.hasAttribute(Dom.HIDDEN_ATTR);
  }

  function invisible(id) {
    const element = document.getElementById(id);
    if (!element) return "missing";
    return getComputedStyle(element).display === "none";
  }

  /* ---------------------------------------------------------------- *
   * Instagram: the feed
   * ---------------------------------------------------------------- */
  section("Instagram feed scrubbing");

  mount(
    "instagram",
    "feed",
    `
    <main>
      <article id="ig-post">
        <a href="/uffegron/">uffegron</a>
        <a href="/p/CabcDEF123/">2 h</a>
        <span>A normal photo post</span>
      </article>
      <article id="ig-reel">
        <a href="/someone/">someone</a>
        <a href="/reel/CxyzUVW789/">1 d</a>
        <a href="/reels/audio/1234567890/">Original audio</a>
      </article>
      <article id="ig-reel-absolute">
        <a href="https://www.instagram.com/reel/CdefGHI456/">shared reel</a>
      </article>
    </main>
  `
  );
  Dom.scrub(Rules.SITES.instagram, "feed");

  check("a reel in the feed is hidden", hidden("ig-reel") === true);
  check(
    "a reel linked by absolute URL is hidden",
    hidden("ig-reel-absolute") === true
  );
  check("a normal photo post survives", hidden("ig-post") === false);
  check("the hidden reel has display none", invisible("ig-reel") === true);
  check("the surviving post is still visible", invisible("ig-post") === false);

  /* ---------------------------------------------------------------- *
   * Instagram: Explore, where there is no article to climb to
   * ---------------------------------------------------------------- */
  section("Instagram explore grid");

  // Shaped after the live Explore grid: reel tiles are linked as /p/<code>/
  // exactly like photo posts, and the reel icon is the only thing telling
  // them apart. Anything keyed purely on /reel/ hrefs misses all of them.
  mount(
    "instagram",
    "explore",
    `
    <div id="ig-explore-grid">
      <div>
        <a id="ig-explore-post" href="/p/Cggg111/" role="link">
          <div><img alt="a photo" /></div>
        </a>
      </div>
      <div>
        <a id="ig-explore-reel" href="/p/Chhh222/" role="link">
          <div><svg aria-label="Reel" role="img"></svg></div>
        </a>
      </div>
      <div>
        <a id="ig-explore-old-reel" href="/reel/Ciii333/" role="link">
          <div><img alt="a reel" /></div>
        </a>
      </div>
    </div>
  `
  );
  Dom.scrub(Rules.SITES.instagram, "explore");

  check(
    "a reel tile linked as /p/ is caught by the reel icon",
    hidden("ig-explore-reel") === true
  );
  check(
    "a reel tile linked as /reel/ is still caught",
    hidden("ig-explore-old-reel") === true
  );
  check("a photo tile survives", hidden("ig-explore-post") === false);
  check(
    "the grid container is never taken out",
    hidden("ig-explore-grid") === false
  );

  /* ---------------------------------------------------------------- *
   * A marker with no container above it must not hide anything
   * ---------------------------------------------------------------- */
  section("Marker safety");

  mount(
    "instagram",
    "feed",
    `
    <div id="ig-nav-holder">
      <a id="ig-nav-reels-link" href="/reels/">
        <svg id="ig-nav-reel-icon" aria-label="Reels" role="img"></svg>
      </a>
    </div>
  `
  );
  Dom.scrub(Rules.SITES.instagram, "feed");

  check(
    "a bare reel icon is not hidden on its own",
    hidden("ig-nav-reel-icon") === false
  );
  check(
    "and it does not drag a container down with it",
    hidden("ig-nav-holder") === false
  );
  check(
    "the nav link is still hidden, by CSS",
    invisible("ig-nav-reels-link") === true
  );

  /* ---------------------------------------------------------------- *
   * Instagram: the inbox is deliberately left alone
   * ---------------------------------------------------------------- */
  section("Instagram inbox exemption");

  mount(
    "instagram",
    "direct",
    `
    <div id="ig-thread">
      <div id="ig-message">
        <a id="ig-shared-reel" href="/reel/Ciii333/">a reel a friend sent</a>
      </div>
    </div>
  `
  );
  const directHidden = Dom.scrub(Rules.SITES.instagram, "direct");

  check("scrub does nothing in the inbox", directHidden === 0);
  check("a shared reel stays in the thread", hidden("ig-shared-reel") === false);
  check(
    "no stylesheet hides the shared reel either",
    invisible("ig-shared-reel") === false
  );

  /* ---------------------------------------------------------------- *
   * Facebook: climbing past the inner article to the whole feed unit
   * ---------------------------------------------------------------- */
  section("Facebook feed scrubbing");

  mount(
    "facebook",
    "feed",
    `
    <div id="fb-feed">
      <div data-pagelet="FeedUnit_0" id="fb-post-unit">
        <div role="article" id="fb-post-article">
          <a href="/someone/posts/123456">a normal status</a>
        </div>
      </div>
      <div data-pagelet="FeedUnit_1" id="fb-reel-unit">
        <div role="article" id="fb-reel-article">
          <a href="/reel/987654321">watch this reel</a>
        </div>
      </div>
    </div>
  `
  );
  Dom.scrub(Rules.SITES.facebook, "feed");

  check(
    "the whole feed unit is hidden, not just the inner article",
    hidden("fb-reel-unit") === true
  );
  check("a normal post unit survives", hidden("fb-post-unit") === false);
  check("the feed container survives", hidden("fb-feed") === false);

  /* ---------------------------------------------------------------- *
   * Facebook: Messenger threads are left alone
   * ---------------------------------------------------------------- */
  section("Messenger exemption");

  mount(
    "facebook",
    "messages",
    `
    <div id="fb-thread">
      <a id="fb-shared-reel" href="/reel/55555">a reel a friend sent</a>
    </div>
  `
  );
  const messagesHidden = Dom.scrub(Rules.SITES.facebook, "messages");

  check("scrub does nothing in Messenger", messagesHidden === 0);
  check(
    "the shared reel link stays visible",
    invisible("fb-shared-reel") === false
  );

  /* ---------------------------------------------------------------- *
   * YouTube
   * ---------------------------------------------------------------- */
  section("YouTube shorts scrubbing");

  mount(
    "youtube",
    "feed",
    `
    <div id="yt-grid">
      <ytd-rich-item-renderer id="yt-video">
        <a href="/watch?v=abcdefghijk">a normal video</a>
      </ytd-rich-item-renderer>
      <ytd-rich-item-renderer id="yt-short">
        <ytm-shorts-lockup-view-model id="yt-short-lockup">
          <a href="/shorts/abcdefghijk">a short</a>
        </ytm-shorts-lockup-view-model>
      </ytd-rich-item-renderer>
    </div>
  `
  );
  Dom.scrub(Rules.SITES.youtube, "feed");

  check(
    "the whole grid cell is hidden, not the inner lockup",
    hidden("yt-short") === true
  );
  check("a normal video survives", hidden("yt-video") === false);

  /* ---------------------------------------------------------------- *
   * The climb depth cap
   * ---------------------------------------------------------------- */
  section("Climb safety");

  mount(
    "instagram",
    "feed",
    `<article id="ig-far-article">${"<div>".repeat(20)}` +
      `<a id="ig-far-link" href="/reel/Cjjj444/">deeply buried</a>` +
      `${"</div>".repeat(20)}</article>`
  );
  Dom.scrub(Rules.SITES.instagram, "feed");

  check(
    "a container further up than the depth cap is not hidden",
    hidden("ig-far-article") === false
  );
  check("the link itself is hidden instead", hidden("ig-far-link") === true);

  /* ---------------------------------------------------------------- *
   * The stylesheets
   * ---------------------------------------------------------------- */
  section("Stylesheet selectors");

  let ruleCount = 0;
  const unparseable = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch (error) {
      continue;
    }
    for (const rule of rules) {
      if (!rule.selectorText) continue;
      for (const selector of rule.selectorText.split(",")) {
        const trimmed = selector.trim();
        if (!trimmed) continue;
        ruleCount += 1;
        try {
          document.querySelector(trimmed);
        } catch (error) {
          unparseable.push(trimmed);
        }
      }
    }
  }

  check(`all ${ruleCount} stylesheet selectors parse`, unparseable.length === 0);
  for (const selector of unparseable) check(`  unparseable: ${selector}`, false);
  check("the stylesheets actually loaded", ruleCount > 20);

  /* ---------------------------------------------------------------- *
   * Static hiding, one site at a time
   * ---------------------------------------------------------------- */
  const CHROME_FIXTURE = `
    <div id="chrome-fixtures">
      <a id="ig-nav-reels" href="/reels/">Reels</a>
      <a id="ig-profile-reels" href="/uffegron/reels/">Reels tab</a>
      <a id="ig-nav-home" href="/">Home</a>
      <a id="ig-post-link" href="/p/Ckkk555/">A post</a>
      <div aria-label="Reels" id="fb-reels-rail">Reels rail</div>
      <ytd-reel-shelf-renderer id="yt-shelf">Shorts shelf</ytd-reel-shelf-renderer>
      <ytd-guide-entry-renderer id="yt-guide-shorts">
        <a href="/shorts">Shorts</a>
      </ytd-guide-entry-renderer>
      <ytd-guide-entry-renderer id="yt-guide-home">
        <a href="/">Home</a>
      </ytd-guide-entry-renderer>
    </div>
  `;

  section("Static hiding on Instagram");
  mount("instagram", "feed", CHROME_FIXTURE);
  check("the reels nav entry is hidden", invisible("ig-nav-reels") === true);
  check("the profile Reels tab is hidden", invisible("ig-profile-reels") === true);
  check("the home nav entry survives", invisible("ig-nav-home") === false);
  check("a normal post link survives", invisible("ig-post-link") === false);
  check(
    "Facebook rules do not leak onto Instagram",
    invisible("fb-reels-rail") === false
  );
  check(
    "YouTube rules do not leak onto Instagram",
    invisible("yt-shelf") === false
  );

  section("Static hiding on Facebook");
  mount("facebook", "feed", CHROME_FIXTURE);
  check("the reels rail is hidden", invisible("fb-reels-rail") === true);
  check(
    "Instagram rules do not leak onto Facebook",
    invisible("ig-profile-reels") === false
  );

  // Shaped after the live top bar, where the Reels tab is a list item
  // wrapping the link. Hiding only the link left a 130x56 hole.
  mount(
    "facebook",
    "feed",
    `
    <div role="navigation" aria-label="Facebook">
      <ul>
        <li id="fb-nav-home-item"><a href="/" role="link">Home</a></li>
        <li id="fb-nav-reels-item">
          <span><div><a href="/reel/?s=tab" role="link" aria-label="Reels"></a></div></span>
        </li>
      </ul>
    </div>
  `
  );
  check(
    "the whole nav list item goes, not just the link",
    invisible("fb-nav-reels-item") === true
  );
  check("other nav items survive", invisible("fb-nav-home-item") === false);

  section("Static hiding on YouTube");
  mount("youtube", "feed", CHROME_FIXTURE);
  check("the shorts shelf is hidden", invisible("yt-shelf") === true);
  check(
    "the shorts sidebar entry is hidden",
    invisible("yt-guide-shorts") === true
  );
  check("the home sidebar entry survives", invisible("yt-guide-home") === false);
  check(
    "Instagram rules do not leak onto YouTube",
    invisible("ig-nav-reels") === false
  );

  section("Master switch");
  mount("youtube", "feed", CHROME_FIXTURE);
  root.setAttribute("data-rb", "off");
  check("switching off reveals the shorts shelf", invisible("yt-shelf") === false);
  mount("instagram", "feed", CHROME_FIXTURE);
  root.setAttribute("data-rb", "off");
  check(
    "switching off reveals the reels nav entry",
    invisible("ig-nav-reels") === false
  );

  /* ---------------------------------------------------------------- *
   * Report
   * ---------------------------------------------------------------- */
  fixtures.innerHTML = "";
  summary.textContent = failed
    ? `${failed} failed, ${passed} passed`
    : `all ${passed} passed`;
  summary.className = failed ? "bad" : "ok";
  globalThis.__reelBlockerTestResult = { passed, failed };
})();
