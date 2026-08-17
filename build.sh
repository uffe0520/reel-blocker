#!/usr/bin/env bash
#
# Reel Blocker build.
#
#   ./build.sh            everything that can be built without Xcode
#   ./build.sh safari     additionally generate the Safari Xcode project
#
# Outputs land in dist/.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST="$ROOT/dist"
APP_NAME="Reel Blocker"
BUNDLE_ID="dk.uffe.reelblocker"

cd "$ROOT"

say() { printf '\n\033[1m%s\033[0m\n' "$1"; }

say "Tests"
node --test 'test/*.test.js'

say "Icons"
node tools/make-icons.mjs

rm -rf "$DIST"
mkdir -p "$DIST"

# --------------------------------------------------------------------
# Chrome, Edge, Brave, Arc and any other Chromium browser
# --------------------------------------------------------------------
say "Chrome build"
CHROME="$DIST/chrome"
mkdir -p "$CHROME"
cp -R src styles icons manifest.json "$CHROME/"
# The userscript adapter is only for the userscript build.
rm -f "$CHROME/src/host-userscript.js"
( cd "$CHROME" && zip -qr "$DIST/reel-blocker-chrome.zip" . )
echo "dist/chrome and dist/reel-blocker-chrome.zip"

# --------------------------------------------------------------------
# Firefox
#
# Firefox MV3 uses an event page with a scripts array rather than a service
# worker, and needs an add-on id. The manifest is derived from the Chrome one
# so the two can never drift apart.
# --------------------------------------------------------------------
say "Firefox build"
FIREFOX="$DIST/firefox"
mkdir -p "$FIREFOX"
cp -R src styles icons "$FIREFOX/"
rm -f "$FIREFOX/src/host-userscript.js"

node -e '
const fs = require("node:fs");
const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
manifest.background = {
  scripts: ["src/rules.js", "src/host-extension.js", "src/background.js"],
};
manifest.browser_specific_settings = {
  gecko: {
    id: "reel-blocker@uffe.local",
    // 121 is where Firefox shipped the :has() selector the styles rely on.
    strict_min_version: "121.0",
  },
};
fs.writeFileSync("dist/firefox/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
'
( cd "$FIREFOX" && zip -qr "$DIST/reel-blocker-firefox.zip" . )
echo "dist/firefox and dist/reel-blocker-firefox.zip"

# --------------------------------------------------------------------
# Chrome Web Store screenshot pages, built from the real popup and block
# screen source so they cannot drift from the shipped interface
# --------------------------------------------------------------------
say "Store assets"
node tools/make-store-assets.mjs
cp "$DIST/reel-blocker-chrome.zip" "$DIST/store/"
echo "dist/store, see STORE.md for the submission steps"

# --------------------------------------------------------------------
# Probe: a console snippet that reports whether the rules still match
# --------------------------------------------------------------------
say "Probe build"
node tools/make-probe.mjs
node --check "$DIST/probe.js"
echo "dist/probe.js"

# --------------------------------------------------------------------
# Userscript: the no-Xcode route for Safari, and a fallback everywhere else
# --------------------------------------------------------------------
say "Userscript build"
node tools/make-userscript.mjs
node --check "$DIST/reel-blocker.user.js"
echo "dist/reel-blocker.user.js"

# --------------------------------------------------------------------
# Safari
# --------------------------------------------------------------------
if [ "${1:-}" = "safari" ]; then
  say "Safari build"
  if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
    cat >&2 <<'MSG'
safari-web-extension-converter was not found.

It ships with the full Xcode, not the Command Line Tools. Install Xcode from
the App Store, then run:

  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer

Until then use dist/reel-blocker.user.js with the Userscripts app instead.
MSG
    exit 1
  fi

  xcrun safari-web-extension-converter "$DIST/chrome" \
    --project-location "$DIST/safari" \
    --app-name "$APP_NAME" \
    --bundle-identifier "$BUNDLE_ID" \
    --macos-only \
    --copy-resources \
    --no-prompt \
    --no-open \
    --force
  echo "dist/safari, open the Xcode project and run it once"
fi

# --------------------------------------------------------------------
# Firefox signing
#
# Release Firefox only installs signed add-ons, and the signature check
# cannot be turned off there. Signing as "unlisted" gets a permanent .xpi
# without publishing anything to the public add-ons directory.
#
# Credentials come from .env.local, which is gitignored. See README.
# --------------------------------------------------------------------
if [ "${1:-}" = "firefox-sign" ]; then
  say "Firefox signing"

  if [ ! -f "$ROOT/.env.local" ]; then
    cat >&2 <<'MSG'
.env.local is missing.

Create an API key at https://addons.mozilla.org/developers/addon/api/key/
then write the two values into .env.local at the repo root:

  AMO_JWT_ISSUER=user:12345678:123
  AMO_JWT_SECRET=<the long secret string>

The file is gitignored. Nothing needs to be pasted anywhere else.
MSG
    exit 1
  fi

  # shellcheck disable=SC1091
  set -a && . "$ROOT/.env.local" && set +a

  if [ -z "${AMO_JWT_ISSUER:-}" ] || [ -z "${AMO_JWT_SECRET:-}" ]; then
    echo "AMO_JWT_ISSUER and AMO_JWT_SECRET must both be set in .env.local" >&2
    exit 1
  fi

  # Mozilla accepts each version number once. Catch the clash here rather
  # than after the upload round trip.
  VERSION="$(node -p "require('$ROOT/manifest.json').version")"
  if ls "$ROOT/signed/"*"-$VERSION.xpi" >/dev/null 2>&1; then
    echo "Version $VERSION is already signed:" >&2
    ls "$ROOT/signed/"*"-$VERSION.xpi" >&2
    echo "Bump \"version\" in manifest.json before signing again." >&2
    exit 1
  fi

  # Signed builds land outside dist/, which every build wipes. A signature
  # costs a network round trip and burns a version number that Mozilla will
  # never accept again, so these are not disposable build output.
  npx --yes web-ext sign \
    --source-dir "$DIST/firefox" \
    --artifacts-dir "$ROOT/signed" \
    --channel unlisted \
    --api-key "$AMO_JWT_ISSUER" \
    --api-secret "$AMO_JWT_SECRET"

  echo "signed .xpi is in signed/, open it with Firefox to install"
fi

say "Done"
