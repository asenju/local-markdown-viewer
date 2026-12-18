const test = require("node:test");
const assert = require("node:assert/strict");

let core = {};
try {
  core = require("../markdown-core.js");
} catch {
  // Let the renderer assertions report a missing module.
}

const renderMarkdown = core.renderMarkdown || (() => "");

test("renders angle-bracket file links with spaces and parentheses in tables", () => {
  const html = renderMarkdown(`| File | Status |\n| --- | --- |\n| [Draft](</examples/Project Notes/draft (review).md>) | Ready |`);
  assert.match(html, /<table>/);
  assert.match(html, /<a href="file:\/\/\/examples\/Project%20Notes\/draft%20\(review\)\.md">Draft<\/a>/);
});

test("applies column alignment from the table separator row", () => {
  const html = renderMarkdown(`| Session | Distance | Note |\n| :--- | ---: | :---: |\n| Easy | 12 km | ok |`);
  assert.match(html, /<th>Session<\/th>/);
  assert.match(html, /<th class="mv-align-right">Distance<\/th>/);
  assert.match(html, /<td class="mv-align-right">12 km<\/td>/);
  assert.match(html, /<td class="mv-align-center">ok<\/td>/);
});

test("converts editor line suffixes on local Markdown links into URL fragments", () => {
  const html = renderMarkdown("[Section](</examples/Project Notes/draft.md:232>)");
  assert.match(html, /href="file:\/\/\/examples\/Project%20Notes\/draft\.md#L232"/);
  assert.match(renderMarkdown("[Relative](draft.md:12)", { baseUrl: "file:///notes/index.md" }), /href="file:\/\/\/notes\/draft\.md#L12"/);
  assert.match(renderMarkdown("[Web](https://example.com/draft.md:12)"), /href="https:\/\/example.com\/draft\.md:12"/);
});

test("keeps unsafe angle-bracket links inert and preserves link titles", () => {
  const html = renderMarkdown('[Unsafe](<javascript:alert(1)>) [Draft](<draft file.md> "Title")');
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /<a href="file:\/\/\/draft%20file.md">Draft<\/a>/);
});

test("exports a Markdown renderer", () => {
  assert.equal(typeof core.renderMarkdown, "function");
});

test("preserves the existing heading, task-list, and table rendering contract", () => {
  const html = renderMarkdown(`# Details

# Details

- [x] Complete

| Name | State |
| --- | --- |
| Reader | Ready |`);

  assert.match(html, /<h1 id="details">/);
  assert.match(html, /<h1 id="details-2">/);
  assert.match(html, /<input type="checkbox" disabled checked>/);
  assert.match(html, /<table>/);
});

test("renders tilde-fenced code blocks like backtick fences", () => {
  const html = renderMarkdown(`~~~javascript
const total = 2;
~~~`);

  assert.match(html, /class="mv-code-block"/);
  assert.match(html, /data-code-language="javascript"/);
  assert.match(html, /const/);
});

test("renders Setext headings", () => {
  const html = renderMarkdown(`Overview
========

Details
-------`);

  assert.match(html, /<h1 id="overview">Overview<\/h1>/);
  assert.match(html, /<h2 id="details">Details<\/h2>/);
});

test("preserves Markdown hard line breaks", () => {
  const html = renderMarkdown(`First line  
Second line
Third line\\
Fourth line`);

  assert.match(html, /First line<br>Second line Third line<br>Fourth line/);
});

test("creates readable unique IDs for Unicode headings", () => {
  const html = renderMarkdown(`# 日本語

# 日本語`);

  assert.match(html, /<h1 id="日本語">日本語<\/h1>/);
  assert.match(html, /<h1 id="日本語-2">日本語<\/h1>/);
  assert.doesNotMatch(html, /id="section"/);
});

test("renders leading YAML frontmatter as structured properties", () => {
  const html = renderMarkdown(`---
title: Research note
tags:
  - ai
  - markdown
reviewed: true
rating: 4.5
---

# Introduction

Body text.`);

  assert.match(html, /class="mv-properties"/);
  assert.match(html, /Research note/);
  assert.match(html, /class="mv-property-list"/);
  assert.match(html, />ai</);
  assert.match(html, />markdown</);
  assert.match(html, /class="mv-property-boolean"[^>]*>Yes</);
  assert.match(html, />4\.5</);
  assert.doesNotMatch(html, /<p>---<\/p>/);
  assert.match(html, /<h1 id="introduction">/);
});

test("renders a collapsed Obsidian callout with semantic type and toggle state", () => {
  const html = renderMarkdown(`> [!faq]- Why is this hidden?
> Because the answer is optional.`);

  assert.match(html, /class="mv-callout mv-callout-question"/);
  assert.match(html, /data-callout="question"/);
  assert.match(html, /data-callout-toggle/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /Why is this hidden\?/);
  assert.match(html, /class="mv-callout-body" hidden/);
  assert.match(html, /Because the answer is optional\./);
});

test("keeps private callouts as their own type instead of a plain note", () => {
  const html = renderMarkdown(`> [!private]- Price figures
> Keep these out of your answer.`);

  assert.match(html, /class="mv-callout mv-callout-private"/);
  assert.match(html, /data-callout="private"/);
  assert.match(html, /class="mv-callout-body" hidden/);
});

test("renders repeated footnote references with a definition and return links", () => {
  const html = renderMarkdown(`A supported claim[^source] and a repeated reference[^source].

[^source]: **Evidence** with \`inline code\`.`);

  assert.match(html, /class="mv-footnote-ref" id="fnref-source"/);
  assert.match(html, /class="mv-footnote-ref" id="fnref-source-2"/);
  assert.match(html, /href="#fn-source"/);
  assert.match(html, /class="mv-footnotes"/);
  assert.match(html, /<li id="fn-source">/);
  assert.match(html, /<strong>Evidence<\/strong>/);
  assert.match(html, /href="#fnref-source"/);
  assert.match(html, /href="#fnref-source-2"/);
  assert.doesNotMatch(html, /\[\^source\]:/);
});

test("renders highlighted code with a label, line numbers, and a copy control", () => {
  const html = renderMarkdown(`\`\`\`javascript
const total = 2;
// done
\`\`\``);

  assert.match(html, /class="mv-code-block"/);
  assert.match(html, /data-code-language="javascript"/);
  assert.match(html, /class="mv-code-language">JavaScript</);
  assert.match(html, /data-code-copy/);
  assert.match(html, /class="language-javascript mv-code-lines"/);
  assert.match(html, /class="mv-code-line"/);
  assert.match(html, /class="mv-token mv-token-keyword">const</);
  assert.match(html, /class="mv-token mv-token-number">2</);
  assert.match(html, /class="mv-token mv-token-comment">\/\/ done</);
});

test("keeps unknown code languages readable and escapes executable markup", () => {
  const html = renderMarkdown(`\`\`\`custom"><img
<script>alert("nope")</script>
\`\`\``);

  assert.match(html, /data-code-language="customimg"/);
  assert.match(html, /&lt;script&gt;alert\(&quot;nope&quot;\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test("does not extract footnote-like text from fenced code", () => {
  const html = renderMarkdown(`\`\`\`markdown
[^example]: This is sample syntax.
\`\`\``);

  assert.match(html, /\[\^example\]: This is sample syntax\./);
  assert.doesNotMatch(html, /class="mv-footnotes"/);
});

test("renders parenthesized LaTeX delimiters as inline MathML", () => {
  const html = renderMarkdown(String.raw`The variables \(y_0\) and \(z\) are latent.`);

  assert.equal((html.match(/class="mv-math-inline"/g) || []).length, 2);
  assert.match(html, /<msub><mi>y<\/mi><mn>0<\/mn><\/msub>/);
  assert.match(html, /<mi>z<\/mi>/);
  assert.doesNotMatch(html, /\\\(|\\\)/);
});

test("renders bracketed LaTeX as display MathML with common commands", () => {
  const html = renderMarkdown(String.raw`Before.

\[\frac{x^2}{\sqrt{y}} = \theta\]

After.`);

  assert.match(html, /class="mv-math-display"/);
  assert.match(html, /<math[^>]*display="block"/);
  assert.match(html, /<mfrac>/);
  assert.match(html, /<msup><mi>x<\/mi><mn>2<\/mn><\/msup>/);
  assert.match(html, /<msqrt><mi>y<\/mi><\/msqrt>/);
  assert.match(html, /<mi>θ<\/mi>/);
  assert.doesNotMatch(html, /\\\[|\\\]/);
});

test("starts a tilde or indented backtick fence right after paragraph text", () => {
  const tilde = renderMarkdown("Intro text\n~~~python\nx = 1\n~~~");
  assert.match(tilde, /<p>Intro text<\/p>/);
  assert.match(tilde, /class="mv-code-block" data-code-language="python"/);
  assert.doesNotMatch(tilde, /<p>[^<]*~~~/);

  const indented = renderMarkdown("Intro text\n  ```js\n  const a = 1;\n  ```");
  assert.match(indented, /<p>Intro text<\/p>/);
  assert.match(indented, /class="mv-code-block" data-code-language="javascript"/);
  assert.doesNotMatch(indented, /<p>[^<]*```/);
});

test("keeps trailing sentence punctuation outside bare URL links", () => {
  const html = renderMarkdown("See https://example.com. Also https://example.org/a?b=1, then https://example.net/x! Done");
  assert.match(html, /<a href="https:\/\/example\.com\/?">https:\/\/example\.com<\/a>\. Also/);
  assert.match(html, /<a href="https:\/\/example\.org\/a\?b=1">https:\/\/example\.org\/a\?b=1<\/a>, then/);
  assert.match(html, /<a href="https:\/\/example\.net\/x">https:\/\/example\.net\/x<\/a>! Done/);
});

test("strips an unbalanced closing bracket but keeps balanced ones and entities", () => {
  const unbalanced = renderMarkdown("[see https://example.com/page]");
  assert.match(unbalanced, /<a href="https:\/\/example\.com\/page">https:\/\/example\.com\/page<\/a>\]/);

  const balanced = renderMarkdown("Go to https://example.com/list[1] now");
  assert.match(balanced, />https:\/\/example\.com\/list\[1\]<\/a> now/);

  const entity = renderMarkdown("Query https://example.com/?a=1&b=2;");
  assert.match(entity, />https:\/\/example\.com\/\?a=1&amp;b=2<\/a>;/);
});
