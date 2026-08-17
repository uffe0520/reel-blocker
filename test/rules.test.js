"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const Rules = require("../src/rules.js");

const ON = Rules.DEFAULT_SETTINGS;

function verdict(url, settings = ON) {
  return Rules.evaluate(url, settings);
}

function withSettings(overrides) {
  return Rules.normalize({ ...ON, ...overrides });
}

test("host matching", async (t) => {
  await t.test("matches bare and subdomain hosts", () => {
    assert.equal(Rules.siteForHost("instagram.com").id, "instagram");
    assert.equal(Rules.siteForHost("www.instagram.com").id, "instagram");
    assert.equal(Rules.siteForHost("m.facebook.com").id, "facebook");
    assert.equal(Rules.siteForHost("web.facebook.com").id, "facebook");
    assert.equal(Rules.siteForHost("m.youtube.com").id, "youtube");
  });

  await t.test("does not match lookalike hosts", () => {
    assert.equal(Rules.siteForHost("notinstagram.com"), null);
    assert.equal(Rules.siteForHost("instagram.com.evil.example"), null);
    assert.equal(Rules.siteForHost("example.com"), null);
  });

  await t.test("unparseable input is inert", () => {
    assert.equal(Rules.siteForUrl("not a url"), null);
    assert.equal(verdict("not a url").siteId, null);
    assert.equal(verdict(undefined).blocked, false);
  });
});

test("instagram", async (t) => {
  await t.test("blocks every reel surface", () => {
    const blocked = [
      "https://www.instagram.com/reels/",
      "https://www.instagram.com/reels",
      "https://www.instagram.com/reels/audio/1234567890/",
      "https://www.instagram.com/reel/C9xAbCdEfGh/",
      "https://www.instagram.com/uffegron/reels/",
      "https://instagram.com/uffegron/reels",
    ];
    for (const url of blocked) {
      assert.equal(verdict(url).blocked, true, url);
    }
  });

  await t.test("leaves stories, messages and posts alone", () => {
    const allowed = [
      "https://www.instagram.com/",
      "https://www.instagram.com/p/C9xAbCdEfGh/",
      "https://www.instagram.com/stories/somefriend/3210987654/",
      "https://www.instagram.com/direct/inbox/",
      "https://www.instagram.com/direct/t/1234567890/",
      "https://www.instagram.com/uffegron/",
      "https://www.instagram.com/uffegron/tagged/",
      "https://www.instagram.com/accounts/edit/",
    ];
    for (const url of allowed) {
      assert.equal(verdict(url).blocked, false, url);
    }
  });

  await t.test("tags zones so the inbox is never scrubbed", () => {
    assert.equal(verdict("https://www.instagram.com/direct/inbox/").zone, "direct");
    assert.equal(
      verdict("https://www.instagram.com/stories/x/1/").zone,
      "stories"
    );
    assert.equal(verdict("https://www.instagram.com/").zone, "feed");
    assert.equal(verdict("https://www.instagram.com/explore/").zone, "explore");
    assert.equal(verdict("https://www.instagram.com/uffegron/").zone, "other");
  });

  await t.test("the explore root is blocked by default", () => {
    // Measured on the live site at 19 of 20 tiles being reels, so this
    // defaults on. It is still a switch, not a hard rule.
    assert.equal(verdict("https://www.instagram.com/explore/").blocked, true);
    assert.equal(verdict("https://www.instagram.com/explore").blocked, true);
    assert.equal(
      verdict(
        "https://www.instagram.com/explore/",
        withSettings({ extras: { instagramExplore: false } })
      ).blocked,
      false
    );
  });

  await t.test("blocking explore does not take search and hashtags with it", () => {
    const on = withSettings({ extras: { instagramExplore: true } });
    assert.equal(verdict("https://www.instagram.com/explore/", on).blocked, true);
    const stillReachable = [
      "https://www.instagram.com/explore/tags/copenhagen/",
      "https://www.instagram.com/explore/search/keyword/",
      "https://www.instagram.com/explore/locations/",
    ];
    for (const url of stillReachable) {
      assert.equal(verdict(url, on).blocked, false, url);
    }
  });
});

test("facebook", async (t) => {
  await t.test("blocks reels", () => {
    const blocked = [
      "https://www.facebook.com/reel/1234567890",
      "https://www.facebook.com/reels/",
      "https://m.facebook.com/reel/9876543210",
    ];
    for (const url of blocked) {
      assert.equal(verdict(url).blocked, true, url);
    }
  });

  await t.test("leaves the feed, groups and messages alone", () => {
    const allowed = [
      "https://www.facebook.com/",
      "https://www.facebook.com/groups/123456/",
      "https://www.facebook.com/messages/t/123456/",
      "https://www.facebook.com/someone/posts/123456",
    ];
    for (const url of allowed) {
      assert.equal(verdict(url).blocked, false, url);
    }
  });

  await t.test("watch is opt in", () => {
    const url = "https://www.facebook.com/watch/";
    assert.equal(verdict(url).blocked, false);
    assert.equal(
      verdict(url, withSettings({ extras: { facebookWatch: true } })).blocked,
      true
    );
  });

  await t.test("marks the messages zone", () => {
    assert.equal(
      verdict("https://www.facebook.com/messages/t/123/").zone,
      "messages"
    );
  });
});

test("youtube", async (t) => {
  await t.test("blocks shorts only", () => {
    assert.equal(
      verdict("https://www.youtube.com/shorts/abcdefghijk").blocked,
      true
    );
    assert.equal(
      verdict("https://www.youtube.com/watch?v=abcdefghijk").blocked,
      false
    );
    assert.equal(verdict("https://www.youtube.com/").blocked, false);
    assert.equal(
      verdict("https://www.youtube.com/feed/subscriptions").blocked,
      false
    );
  });
});

test("tiktok", async (t) => {
  await t.test("is off by default", () => {
    assert.equal(verdict("https://www.tiktok.com/foryou").blocked, false);
    assert.equal(verdict("https://www.tiktok.com/foryou").active, false);
  });

  await t.test("blocks the whole site once switched on", () => {
    const settings = withSettings({ sites: { ...ON.sites, tiktok: true } });
    assert.equal(verdict("https://www.tiktok.com/", settings).blocked, true);
    assert.equal(
      verdict("https://www.tiktok.com/@someone/video/123", settings).blocked,
      true
    );
  });
});

test("switches", async (t) => {
  await t.test("the master switch overrides every site", () => {
    const off = withSettings({ enabled: false });
    assert.equal(verdict("https://www.instagram.com/reels/", off).blocked, false);
    assert.equal(verdict("https://www.instagram.com/reels/", off).active, false);
    assert.equal(verdict("https://www.facebook.com/reel/1", off).blocked, false);
  });

  await t.test("a per site switch only affects that site", () => {
    const settings = withSettings({
      sites: { ...ON.sites, instagram: false },
    });
    assert.equal(
      verdict("https://www.instagram.com/reels/", settings).blocked,
      false
    );
    assert.equal(
      verdict("https://www.facebook.com/reel/123", settings).blocked,
      true
    );
  });

  await t.test("an extra does nothing while its site is off", () => {
    const settings = withSettings({
      sites: { ...ON.sites, instagram: false },
      extras: { instagramExplore: true },
    });
    assert.equal(
      verdict("https://www.instagram.com/explore/", settings).blocked,
      false
    );
  });
});

test("normalize", async (t) => {
  await t.test("fills in defaults for missing input", () => {
    assert.deepEqual(Rules.normalize(undefined), Rules.normalize(null));
    assert.equal(Rules.normalize(null).enabled, true);
    assert.equal(Rules.normalize({}).sites.instagram, true);
    assert.equal(Rules.normalize({}).sites.tiktok, false);
  });

  await t.test("ignores values of the wrong type", () => {
    const result = Rules.normalize({
      enabled: "yes",
      sites: { instagram: "no", facebook: 0 },
      extras: "nope",
    });
    assert.equal(result.enabled, true);
    assert.equal(result.sites.instagram, true);
    assert.equal(result.sites.facebook, true);
    assert.equal(result.extras.instagramExplore, true);
  });

  await t.test("drops unknown keys", () => {
    const result = Rules.normalize({
      sites: { instagram: false, myspace: true },
      extras: { madeUp: true },
    });
    assert.equal("myspace" in result.sites, false);
    assert.equal("madeUp" in result.extras, false);
    assert.equal(result.sites.instagram, false);
  });

  await t.test("does not mutate its input", () => {
    const input = { enabled: false, sites: { instagram: false }, extras: {} };
    const snapshot = JSON.stringify(input);
    Rules.normalize(input);
    assert.equal(JSON.stringify(input), snapshot);
  });

  await t.test("evaluate accepts partial settings", () => {
    const result = Rules.evaluate("https://www.instagram.com/reels/", {
      enabled: true,
    });
    assert.equal(result.blocked, true);
  });
});

test("every site defines the shape the runtime expects", () => {
  for (const id of Rules.SITE_ORDER) {
    const site = Rules.SITES[id];
    assert.equal(site.id, id);
    assert.ok(site.label, `${id} needs a label`);
    assert.ok(site.shortLabel, `${id} needs a short label`);
    assert.ok(site.home.startsWith("https://"), `${id} needs a home URL`);
    assert.ok(Array.isArray(site.domains) && site.domains.length);
    assert.ok(Array.isArray(site.blockedPaths));
    assert.ok(Array.isArray(site.unitSelectors));
    assert.ok(Array.isArray(site.skipScrubZones));
    assert.equal(typeof site.linkSelector, "string");
    assert.equal(typeof site.markerSelector, "string");
    // A marker is useless without somewhere to climb to, because markers
    // deliberately have no fallback.
    if (site.markerSelector) {
      assert.ok(
        site.unitSelectors.length,
        `${id} has a marker but nowhere to climb to`
      );
    }
    assert.equal(typeof Rules.DEFAULT_SETTINGS.sites[id], "boolean");
  }

  for (const extra of Rules.EXTRAS) {
    assert.ok(Rules.SITES[extra.site], `${extra.id} points at a real site`);
    assert.equal(typeof Rules.DEFAULT_SETTINGS.extras[extra.id], "boolean");
    assert.ok(
      Object.prototype.hasOwnProperty.call(
        Rules.SITES[extra.site].extraBlocks,
        extra.id
      ),
      `${extra.id} has matching paths on ${extra.site}`
    );
  }
});
