const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const styles = readFileSync(join(__dirname, "..", "styles.css"), "utf8");

test("table-of-contents links wrap long titles inside the panel", () => {
  const linkRule = styles.match(/\.mv-toc-link\s*\{([^}]*)\}/)?.[1] || "";

  assert.match(linkRule, /overflow-wrap:\s*anywhere/);
  assert.match(linkRule, /white-space:\s*normal/);
  assert.match(linkRule, /min-width:\s*0/);
});

test("print mode removes viewer chrome and preserves the document", () => {
  const printRule = styles.match(/@media print\s*\{([\s\S]*)\}\s*$/)?.[1] || "";

  assert.match(printRule, /\.mv-toolbar/);
  assert.match(printRule, /\.mv-toc/);
  assert.match(printRule, /box-shadow:\s*none/);
  assert.match(printRule, /\.mv-document/);
  assert.match(printRule, /--mv-surface:\s*#ffffff/);
  assert.match(printRule, /--mv-text:\s*#111111/);
});

test("reserves a band under the fixed toolbar so text does not scroll beneath it", () => {
  assert.match(styles, /html\[data-markdown-viewer\]\s*\{\s*scroll-padding-top:\s*var\(--mv-chrome-height\)/);
  assert.match(styles, /body::before\s*\{[^}]*position:\s*fixed[^}]*height:\s*var\(--mv-chrome-height\)/);
  const printRule = styles.match(/@media print\s*\{([\s\S]*)\}\s*$/)?.[1] || "";
  assert.match(printRule, /body::before/);
});

test("rules that reach the page are scoped to files the viewer rendered", () => {
  // The stylesheet is injected into every file:// page, including HTML files and folder listings.
  const outsideMedia = styles.replace(/@media[^{]*\{[\s\S]*?\n\}/g, "");
  assert.doesNotMatch(outsideMedia, /(^|\n)\s*(html|body)\s*[,{]/);
  assert.doesNotMatch(styles, /(^|\n)\s*\*\s*\{/);
  assert.match(styles, /html\[data-markdown-viewer\] body\s*\{/);
});
