# Reel Blocker

A browser extension that removes short video feeds and leaves the rest of the
site working. Instagram Reels, Facebook Reels, YouTube Shorts, and optionally
TikTok. One switch turns the whole thing on and off.

On Instagram you keep stories, direct messages, and posts from the people you
follow. The Reels tab disappears, reel permalinks show a block screen, and
reels mixed into the feed are removed as they arrive.

## What gets blocked

| Site | Blocked | Left alone |
|------|---------|------------|
| Instagram | `/reels/`, `/reel/…`, the Reels tab on profiles, reels in the feed, reel audio pages | Stories, `/direct/` inbox and threads, `/p/` posts, profiles, search |
| Facebook | `/reel/…`, `/reels/`, the Reels rail entry, the reels tray in the feed | News feed, groups, `/messages/`, photos, events |
| YouTube | `/shorts/…`, the Shorts sidebar entry, Shorts shelves on home, search and subscriptions | Normal videos, playlists, subscriptions, search |
| TikTok | The entire site, off by default | Nothing, it is all one reel feed |

Two extras are off by default and can be switched on in the popup:

- **Instagram Explore**, which is mostly reels now.
- **Facebook Watch**, covering `/watch` and `fb.watch` share links.

## Install

Run the build first. It runs the tests, generates the icons, and writes
everything into `dist/`.

```bash
./build.sh
```

### Chrome, Edge, Brave, Arc

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick `dist/chrome`.

To give it to someone else, that route will not do: Chrome blocks sideloaded
`.crx` files and "Load unpacked" needs developer mode. Publish it to the Chrome
Web Store as an **unlisted** item instead, which installs from a link like any
normal extension. [STORE.md](STORE.md) has the listing copy, the permission
justifications and the steps.

### Firefox

Temporary install, gone when Firefox restarts:

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and pick `dist/firefox/manifest.json`.

Then grant host access, which Firefox does not give automatically under
Manifest V3: click the extensions puzzle icon, open the Reel Blocker menu, and
choose **Always Allow on instagram.com**, and the same for facebook.com and
youtube.com. Without this the content scripts never run.

That install disappears when Firefox quits. Release Firefox only runs signed
add-ons, and `xpinstall.signatures.required` is ignored there, so it only helps
on Developer Edition, Nightly and ESR.

For a permanent install on release Firefox, sign it as an **unlisted** add-on.
Unlisted means it is signed for your own use and never appears in the public
add-ons directory.

1. Create an API key at
   <https://addons.mozilla.org/developers/addon/api/key/>.
2. Copy `.env.local.example` to `.env.local` and paste both values in. That
   file is gitignored and the credentials never leave the machine.
3. Run the signing build:

```bash
./build.sh firefox-sign
```

The signed `.xpi` lands in `signed/`, deliberately outside `dist/`, which every
build wipes. A signature costs a network round trip and burns a version number
Mozilla will never accept again, so it is not disposable build output.

Open the `.xpi` with Firefox to install it permanently. Host permissions still
have to be granted the same way as above.

Mozilla accepts each version number once, so signing again means bumping
`version` in `manifest.json` first. The build checks `signed/` and stops before
the upload if the version has already been used.

### Safari

Safari cannot load an unpacked extension. There are two routes, and the second
one works right now on this machine.

**Route A, the real extension.** Needs the full Xcode, not the Command Line
Tools:

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
./build.sh safari
```

That writes an Xcode project to `dist/safari`. Open it, run it once to
register the extension, then in Safari enable **Develop → Allow Unsigned
Extensions** and tick Reel Blocker under **Settings → Extensions**. The
unsigned-extensions setting resets every time Safari restarts unless you sign
the app with a developer certificate.

**Route B, the userscript.** No Xcode, no signing, and it survives restarts:

1. Install [Userscripts](https://apps.apple.com/app/userscripts/id1463298887)
   from the Mac App Store, which is free and open source.
2. Enable it in **Safari → Settings → Extensions** and point it at a folder.
3. Copy `dist/reel-blocker.user.js` into that folder.

The userscript is built from the same source files as the extension, so the
blocking behaves identically. The difference is the interface: there is no
toolbar popup, so you toggle with **Alt + Shift + R** or the Userscripts menu,
and the per-site switches keep whatever the defaults are.

The same file also works in Tampermonkey or Violentmonkey on any browser, which
is a useful fallback if a Chrome or Firefox install ever gets awkward.

## Using it

- Click the toolbar icon for the on/off switch, the per-site switches and a
  count of what has been blocked.
- **Alt + Shift + R** toggles everything without opening the popup.
- The toolbar badge reads `off` while blocking is paused.

## How it works

Three layers, in the order they fire:

1. **Static CSS**, shipped with the extension and gated on an attribute the
   content script stamps on `<html>` before the page paints. This removes nav
   entries, tabs and shelves with no flash of visible reels. Turning the
   blocker off removes that one attribute and everything reappears at once.
2. **A block screen** for URLs that are a reel surface end to end. The page
   below stays hidden and any video that tries to start is paused and muted, so
   a reel cannot keep playing audio behind the overlay.
3. **A scrubber** for reels mixed into an otherwise normal feed. It finds links
   to `/reel/` or `/shorts/`, walks up to the enclosing post container, and
   marks it hidden. It runs on a mutation observer, so reels loaded by infinite
   scroll are caught as they arrive.

No selector keys off a class name. Instagram and Facebook ship build-hashed
class names that rotate every few weeks, so everything here uses URL paths,
ARIA labels, roles and custom element names instead. The URL shapes (`/reels/`,
`/reel/`, `/shorts/`) have been stable for years and are the part least likely
to break.

Nothing leaves the machine. The only permission requested is `storage`, for the
switches and the counter.

## Deliberate exceptions

- **Instagram DMs and Facebook Messenger threads are not scrubbed.** A reel
  someone sends you stays as an ordinary link. Removing it would take the whole
  message row with it and leave a hole in the conversation.
- **Instagram Explore leaves gaps** when Explore itself is not blocked. Reel
  tiles are removed from the grid and the surrounding layout does not reflow.
  Switch on "Also block Instagram Explore" if that bothers you.

## Development

```bash
npm test              # 30 tests over the URL matching rules
npm run icons         # regenerate the PNGs from tools/make-icons.mjs
npm run userscript    # rebuild dist/reel-blocker.user.js
npm run probe         # rebuild dist/probe.js
./build.sh            # tests, icons, and all three builds
```

`test/dom.test.html` covers what `node --test` cannot: open it in any browser
and it runs the scrubber against Instagram-shaped, Facebook-shaped and
YouTube-shaped fixtures in a real layout tree, then checks every shipped
selector parses and hits what it should. Green is a pass.

There is no bundler and there are no dependencies. `src/rules.js` is written to
load as a plain script in the browser, inside a service worker, inside a
userscript, and as a CommonJS module under `node --test`.

### Layout

```
manifest.json          Chrome and Safari manifest; build.sh derives the Firefox one
src/rules.js           site definitions and URL matching, pure and fully tested
src/dom.js             hiding and climb-to-container helpers
src/content.js         the in-page runtime, shared by both builds
src/host-extension.js  storage and stats via the WebExtension APIs
src/host-userscript.js the same interface via GM_setValue or localStorage
src/background.js      defaults, keyboard shortcut, badge, counter
src/popup.*            the toolbar popup
styles/*.css           per-site static hiding rules
tools/                 icon and userscript generators
test/                  node --test suite
```

### When a site changes

This fails silently. Instagram renames something, a selector stops matching,
and reels quietly start appearing again with nothing in a log to say so. The
probe makes it loud:

```bash
npm run probe
```

Copy `dist/probe.js` into the DevTools console on any supported site while the
extension is on. It reports which selectors matched nothing, how many reel
links the scrubber found, which containers it climbed to, and, when a reel link
has no recognised container above it, the ancestry of one example so you can
see what the new wrapper is called. It reports counts, tag names and URL shapes
with the ids masked, so there is nothing personal in the output.

Everything about
what counts as a reel lives in `src/rules.js`, one object per site:

- `blockedPaths` are the URLs that get the block screen.
- `linkSelector` finds links that mark content as a reel.
- `unitSelectors` are the containers the scrubber climbs to from such a link.
- `skipScrubZones` are areas to leave alone, such as the Instagram inbox.

Add a case to `test/rules.test.js` first, watch it fail, then fix the rule.
Static hiding of nav entries and shelves lives in `styles/<site>.css`.

Adding a whole new site means one object in `src/rules.js`, one stylesheet, and
one `content_scripts` entry in `manifest.json`. The popup builds its rows from
the rule definitions, so the new site appears there on its own.
