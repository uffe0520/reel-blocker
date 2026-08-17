# Publishing to the Chrome Web Store

Everything needed to submit, in the order the dashboard asks for it. Copy the
blocks below straight into the fields.

Build the upload package first:

```bash
./build.sh
```

That produces `dist/reel-blocker-chrome.zip`, which is what you upload, plus
the screenshot pages in `dist/store/`.

## Before you start

- A Google account, and a one time **$5 developer registration fee** at
  <https://chrome.google.com/webstore/devconsole>. There is no way around the
  fee, and it is charged once, not per extension.
- A public URL for the privacy policy. Done: the repo is public and the
  policy is live at
  <https://github.com/uffe0520/reel-blocker/blob/main/PRIVACY.md>
  (verified reachable, HTTP 200).

## Visibility: pick Unlisted

The dashboard offers Public, Unlisted and Private.

**Unlisted** is the right choice for sharing with friends. The extension is
fully installable by anyone with the link, installs like any normal extension
with no developer mode, and updates automatically, but it does not appear in
search or browse. You send people a link and that is the whole flow.

Public means it also shows up in store search, which invites support requests
from strangers for an extension that depends on Instagram not renaming things.
You can switch Unlisted to Public later without republishing.

Note that Unlisted still goes through Google's review. Expect a few days for a
first submission, faster for later updates.

## Listing fields

**Name**

```
Reel Blocker
```

**Summary** (132 characters maximum)

```
Blocks Instagram Reels, Facebook Reels and YouTube Shorts. Stories, messages and normal posts keep working.
```

**Category**

```
Workflow & Planning
```

**Language**

```
English (United States)
```

**Description**

```
Reel Blocker removes short video feeds and leaves the rest of the site alone.

You keep stories, direct messages, and posts from the people you follow. The
Reels tab disappears, reel links show a block screen instead of playing, and
reels mixed into your feed are removed as you scroll.

WHAT IT BLOCKS

Instagram: the Reels tab in the sidebar, reel permalinks, the Reels tab on
profiles, reels in your feed, and reel audio pages. The Explore page is also
blocked, because it is now almost entirely reels, and it can be switched back
on. Search and hashtag pages keep working either way.

Facebook: reel permalinks, the Reels entry in the sidebar, and the reels tray
that sits inside the news feed. Optionally Facebook Watch.

YouTube: the Shorts entry in the sidebar, Shorts shelves on the home page and
in search and subscriptions, and Shorts links themselves.

TikTok: the whole site, if you want it. Off by default.

WHAT IT LEAVES ALONE

Instagram stories, your inbox, and normal photo and video posts. Facebook's
news feed, groups and Messenger. Normal YouTube videos, playlists and
subscriptions. A reel someone sends you in a direct message stays readable,
because removing it would take the whole message with it.

CONTROL

One switch turns everything on and off, and there are separate switches per
site. Alt+Shift+R toggles it without opening the popup. The popup shows how
many reels have been blocked.

PRIVACY

No accounts, no analytics, no tracking, no servers. The extension makes no
network requests at all. The only thing it stores is your switch settings and
a local counter, both on your own device. Nothing you do on these sites is
recorded or sent anywhere.

HOW IT WORKS

The blocking does not rely on class names, which the big social sites rotate
constantly. It keys off URL paths, ARIA labels and element names, which change
far less often. If a site does change something and a reel slips through, it
can be fixed by updating one rule.

Open source under the MIT license.
```

## Privacy practices tab

This is where submissions get held up. Answer all of it.

**Single purpose description**

```
Hide short form video feeds, such as Instagram Reels, Facebook Reels and
YouTube Shorts, on the sites the user chooses.
```

**Justification for `storage`**

```
Stores the user's on/off switches and a local count of how many items have
been hidden. Both are kept in local extension storage on the user's own
device and are never transmitted.
```

**Justification for host access to instagram.com, facebook.com, fb.watch,
youtube.com and tiktok.com**

```
The extension must read the page structure on these specific sites to find
and hide reel and shorts elements: navigation entries, feed units and video
links. This is done locally in the page for the sole purpose of hiding those
elements. No page content is collected, stored or transmitted. The extension
requests access to no other domain.
```

**Are you using remote code?**

```
No. All code is included in the extension package.
```

**Data usage disclosures**

Tick nothing. The extension collects none of the listed categories: no
personally identifiable information, health, financial, authentication,
personal communications, location, web history, or user activity, and no
website content is collected.

Then certify all three statements: data is not sold to third parties, is not
used for purposes unrelated to the single purpose, and is not used to
determine creditworthiness or for lending.

**Privacy policy URL**

```
https://github.com/uffe0520/reel-blocker/blob/main/PRIVACY.md
```

## Screenshots

At least one is required, 1280x800 or 640x400 PNG. Two are rendered for you by
the build, already at exactly 1280x800:

```
dist/store/png/shot-1-block-screen.png
dist/store/png/shot-2-popup.png
```

Both are generated from the real popup and block screen source through headless
Chrome, so they show the actual interface at the exact size the store wants,
with no cropping needed. The popup shot renders the real shipped defaults, so it
cannot show a state the extension never has.

A stronger third screenshot, if you want one: a real Instagram feed with the
extension running, next to the same feed without it. That one has to be taken
by hand, and check it for anything personal before uploading.

## Store icon

`icons/icon-128.png`, already the right size.

## After it is published

You get a link like `https://chromewebstore.google.com/detail/<id>`. Send that
to your friends. They click Add to Chrome and that is it, no developer mode
and no zip files.

Updates: bump `version` in `manifest.json`, run `./build.sh`, upload the new
`dist/reel-blocker-chrome.zip` as a new package. Installed copies update
themselves within a day or so.
