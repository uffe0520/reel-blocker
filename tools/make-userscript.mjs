/*
 * Bundles the same source files the extension uses into a single userscript.
 *
 * This is the Safari path that needs no Xcode: install the free Userscripts
 * app from the Mac App Store, drop this file in, done. It also works in
 * Tampermonkey and Violentmonkey on any browser.
 *
 *   node tools/make-userscript.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "dist", "reel-blocker.user.js");

const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8"));

// The same host list the extension declares, so the two builds never drift.
// WebExtension match patterns and userscript @match patterns share a syntax.
const MATCHES = manifest.host_permissions;

const SOURCES = [
  "src/rules.js",
  "src/dom.js",
  "src/host-userscript.js",
  "src/content.js",
];

const STYLES = [
  "styles/common.css",
  "styles/instagram.css",
  "styles/facebook.css",
  "styles/youtube.css",
];

const banner = [
  "// ==UserScript==",
  "// @name         Reel Blocker",
  "// @namespace    reel-blocker",
  `// @version      ${manifest.version}`,
  `// @description  ${manifest.description}`,
  "// @author       Reel Blocker",
  "// @run-at       document-start",
  "// @grant        GM_getValue",
  "// @grant        GM_setValue",
  "// @grant        GM_registerMenuCommand",
  ...MATCHES.map((pattern) => `// @match        ${pattern}`),
  "// ==/UserScript==",
  "",
].join("\n");

function read(relative) {
  return readFileSync(join(ROOT, relative), "utf8");
}

// A userscript has no manifest to declare CSS, so the stylesheets ride along
// as a single injected <style> element.
const css = STYLES.map((file) => `/* ${file} */\n${read(file)}`).join("\n");

const styleInjector = `
(function () {
  "use strict";
  var css = ${JSON.stringify(css)};
  function inject() {
    if (document.getElementById("reel-blocker-styles")) return;
    var style = document.createElement("style");
    style.id = "reel-blocker-styles";
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }
  inject();
  document.addEventListener("DOMContentLoaded", inject);
})();
`;

const body = SOURCES.map((file) => `/* ===== ${file} ===== */\n${read(file)}`);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  [banner, styleInjector, ...body].join("\n"),
  "utf8"
);

console.log(`wrote dist/reel-blocker.user.js (${SOURCES.length} modules)`);
