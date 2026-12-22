const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const content = readFileSync(join(root, "content.js"), "utf8");

test("loads the parser and shared viewer utilities before the content script", () => {
  assert.deepEqual(manifest.content_scripts[0].js, [
    "vendor/markdown-it.min.js",
    "markdown-core.js",
    "viewer-utils.js",
    "content.js"
  ]);
});

test("declares the reader controls and interaction hooks", () => {
  assert.match(content, /data-preferences-toggle/);
  assert.match(content, /data-search-toggle/);
  assert.match(content, /data-search-input/);
  assert.match(content, /mv-focus-mode/);
});

test("Find opens a collapsed callout only when moving to a match inside it", () => {
  const setActive = content.match(/function setActiveSearchMatch[\s\S]*?\n  \}\n/)?.[0] || "";
  const refresh = content.match(/function refreshSearchMatches[\s\S]*?\n  \}\n/)?.[0] || "";

  assert.match(setActive, /if \(shouldScroll\) \{[\s\S]*openCollapsedCallouts\(/);
  assert.doesNotMatch(refresh, /openCollapsedCallouts\(/);
});

test("uses the note's own H1 for the tab title before the file name", () => {
  assert.match(content, /document\.title = documentTitle \|\|/);
});

test("Reader controls polling with a labeled switch, visibility changes and a quiet status", () => {
  assert.match(content, /role="switch"[^>]*data-preference="autoRefresh"/);
  assert.match(content, /Auto-refresh/);
  assert.match(content, /control\.checked/);
  assert.match(content, /preferences\.autoRefresh && document\.visibilityState === "visible"/);
  assert.match(content, /addEventListener\("visibilitychange",/);
  assert.match(content, /sendMessage\(\{ type: "read-file", url: window\.location\.href \}\)/);
  assert.match(content, /role="status"/);
  assert.match(content, /File not found, waiting/);
  assert.match(content, /Updated \$/);
  assert.doesNotMatch(content, /!markdownSource\.trim\(\)/);
});

test("Find, heading jumps and refreshes handle details sections", () => {
  const openCallouts = content.match(/function openCollapsedCallouts[\s\S]*?\n  \}\n/)?.[0] || "";
  const move = content.match(/function moveToHeading[\s\S]*?\n  \}\n/)?.[0] || "";
  const foldable = content.match(/function foldableSections[\s\S]*?\n  \}\n/)?.[0] || "";

  assert.match(openCallouts, /openClosedDetails\(element\)/);
  assert.match(move, /openClosedDetails\(heading\.element\);\s*heading\.element\.scrollIntoView/);
  assert.match(foldable, /querySelectorAll\("details"\)/);
});
