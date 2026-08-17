/*
 * Generates the Chrome Web Store screenshots as 1280x800 HTML pages.
 *
 * The store wants 1280x800 or 640x400 PNGs. Rather than hand building mockups
 * that drift from the real interface, these pages are assembled from the same
 * popup and block screen source the extension ships, so a screenshot of them
 * is a screenshot of the real thing at the size the store demands.
 *
 * Open each file, then capture the 1280x800 frame.
 *
 *   node tools/make-store-assets.mjs
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "dist", "store");
const { DEFAULT_SETTINGS } = createRequire(import.meta.url)(
  join(ROOT, "src/rules.js")
);

const read = (relative) => readFileSync(join(ROOT, relative), "utf8");

/** Pull a backtick template out of src/content.js by constant name. */
function templateFrom(source, name) {
  const match = source.match(new RegExp("const " + name + " = `([\\s\\S]*?)`;"));
  if (!match) throw new Error(`could not find ${name} in content.js`);
  return match[1];
}

const content = read("src/content.js");
const overlayCss = templateFrom(content, "OVERLAY_CSS").replace(
  /:host/g,
  ".rb-host"
);
const markSvg = templateFrom(content, "MARK_SVG");
const overlayBody = content
  .match(/function overlayTemplate\(\) \{\s*return `([\s\S]*?)`;\s*\}/)[1]
  .replace("${MARK_SVG}", markSvg);

const FRAME = `
  html, body { margin: 0; padding: 0; }
  body {
    width: 1280px;
    height: 800px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
      Helvetica, Arial, sans-serif;
  }
`;

/* ------------------------------------------------------------------ *
 * Shot 1: the block screen
 * ------------------------------------------------------------------ */

const shotOne = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<title>Reel Blocker store shot 1</title>
<style>
${FRAME}
${overlayCss}
.rb-host { position: relative; width: 1280px; height: 800px; }
.sheet { position: absolute; }
</style></head>
<body><div class="rb-host">
${overlayBody
  .replace(
    '<p data-role="body"></p>',
    '<p data-role="body">Instagram reels are switched off. Stories, messages and posts from people you follow still work.</p>'
  )
  .replace(
    '<button class="ghost" data-role="home"></button>',
    '<button class="ghost" data-role="home">Open Instagram</button>'
  )
  .replace(
    '<p class="hint" data-role="hint"></p>',
    '<p class="hint" data-role="hint">Use the Reel Blocker icon in your browser toolbar to switch it off.</p>'
  )}
</div></body></html>
`;

/* ------------------------------------------------------------------ *
 * Shot 2: the popup, rendered from the real popup source
 * ------------------------------------------------------------------ */

// The mock renders the real shipped defaults rather than a hand written
// guess, so the store listing cannot show a state the extension never has.
const STORAGE_STUB = `
const bag = {
  reelBlockerSettings: ${JSON.stringify(DEFAULT_SETTINGS)},
  reelBlockerStats: { total: 214, today: 18, day: "" },
};
bag.reelBlockerStats.day = (() => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return now.getFullYear() + "-" + month + "-" + day;
})();
globalThis.chrome = {
  storage: {
    local: {
      get: async (key) => ({ [key]: bag[key] }),
      set: async (patch) => Object.assign(bag, patch),
    },
    onChanged: { addListener: () => {} },
  },
  runtime: { sendMessage: () => Promise.resolve() },
};
`;

// The popup is rendered as its own document and framed, rather than pasted
// into the shot. Its stylesheet targets body, h1 and h2 directly, so inlining
// it would repaint the surrounding copy as well.
const popupDocument = read("src/popup.html")
  .replace(
    '<link rel="stylesheet" href="popup.css" />',
    `<style>\n${read("src/popup.css")}\n</style>`
  )
  .replace(
    '<script src="rules.js"></script>',
    `<script>${STORAGE_STUB}</script>\n<script>${read("src/rules.js")}</script>`
  )
  .replace(
    '<script src="host-extension.js"></script>',
    `<script>${read("src/host-extension.js")}</script>`
  )
  .replace(
    '<script src="popup.js"></script>',
    `<script>${read("src/popup.js")}</script>`
  );

const shotTwo = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<title>Reel Blocker store shot 2</title>
<style>
${FRAME}
body {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #0f0f13;
}
.stage {
  display: flex;
  align-items: center;
  gap: 80px;
}
.copy { width: 460px; color: #f2f2f5; }
.copy h2 {
  margin: 0 0 16px;
  font-size: 40px;
  line-height: 1.12;
  font-weight: 650;
  letter-spacing: -0.022em;
}
.copy p {
  margin: 0;
  font-size: 18px;
  line-height: 1.6;
  color: #a3a3ad;
}
.popup-frame {
  width: 316px;
  height: 486px;
  border: 0;
  border-radius: 14px;
  box-shadow: 0 30px 70px rgba(0, 0, 0, 0.55);
  background: #ffffff;
  color-scheme: light;
}
</style></head>
<body>
  <div class="stage">
    <div class="copy">
      <h2>One switch. No reels.</h2>
      <p>Turn it off per site, or all at once. Stories, messages and posts
        from the people you follow are never touched.</p>
    </div>
    <iframe class="popup-frame" src="popup-preview.html" scrolling="no"
            title="Reel Blocker popup"></iframe>
  </div>
</body></html>
`;

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, "popup-preview.html"), popupDocument, "utf8");
writeFileSync(join(OUT_DIR, "shot-1-block-screen.html"), shotOne, "utf8");
writeFileSync(join(OUT_DIR, "shot-2-popup.html"), shotTwo, "utf8");
console.log("wrote dist/store/shot-1-block-screen.html");
console.log("wrote dist/store/shot-2-popup.html");

/* ------------------------------------------------------------------ *
 * Render them to PNG, which is what the store actually accepts.
 *
 * Headless Chrome is used rather than a screenshot tool so the output is
 * exactly 1280x800 every time, with no window chrome and no cropping by
 * hand. If Chrome is not installed the HTML is still there to capture
 * manually, so this is a convenience rather than a hard dependency.
 * ------------------------------------------------------------------ */

const CHROME =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PNG_DIR = join(OUT_DIR, "png");

if (!existsSync(CHROME)) {
  console.log("Chrome not found, skipping PNG render. Capture the HTML by hand.");
} else {
  mkdirSync(PNG_DIR, { recursive: true });
  for (const name of ["shot-1-block-screen", "shot-2-popup"]) {
    const png = join(PNG_DIR, `${name}.png`);
    execFileSync(
      CHROME,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        // shot 2 frames the popup from a sibling file.
        "--allow-file-access-from-files",
        `--screenshot=${png}`,
        "--window-size=1280,800",
        `file://${join(OUT_DIR, `${name}.html`)}`,
      ],
      { stdio: "ignore" }
    );
    console.log(`wrote dist/store/png/${name}.png`);
  }
}
