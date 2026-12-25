const test = require("node:test");
const assert = require("node:assert/strict");

const { renderMarkdown } = require("../markdown-core.js");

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

test("keeps heading links distinct when a title includes a generated suffix", () => {
  const html = renderMarkdown("# Notes\n# Notes 2\n# Notes\n# Notes 3\n# Notes");
  const ids = [...html.matchAll(/<h1 id="([^"]+)">/g)].map((match) => match[1]);
  assert.deepEqual(ids, ["notes", "notes-2", "notes-3", "notes-3-2", "notes-4"]);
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

// Removes every complete tag. A "<" left behind means generated HTML landed
// inside another tag's attribute.
function attributeNames(html) {
  const names = new Set();
  const rest = html.replace(/<\/?[a-z][a-z0-9]*((?:\s+[a-z-]+(?:="[^"<>]*")?)*)\s*>/gi, (_, attributes) => {
    for (const [, name] of attributes.matchAll(/([a-z-]+)(?:="[^"]*")?/gi)) names.add(name);
    return "";
  });
  assert.doesNotMatch(rest, /[<>]/, html);
  return names;
}

test("keeps a URL in image alt text as plain text", () => {
  const html = renderMarkdown("![see https://example.com/ data-probe=1 x](a.png)");
  assert.equal(html, '<p><img src="file:///a.png" alt="see https://example.com/ data-probe=1 x"></p>');
});

test("keeps code and math in image alt text as plain text", () => {
  const html = renderMarkdown(String.raw`![a ${"`\"b\"`"} \(x\) c](a.png)`);
  assert.equal(html, '<p><img src="file:///a.png" alt="a &quot;b&quot; x c"></p>');
});

test("does not expand a footnote marker inside a link address", () => {
  const html = renderMarkdown("[x](https://example.com/#[^n])\n\n[^n]: note");
  assert.match(html, /<a href="https:\/\/example\.com\/#\[\^n\]">x<\/a>/);
  attributeNames(html);
});

test("shows dollar patterns in code and math literally", () => {
  assert.equal(renderMarkdown("a `$'` b `$&` c `$1`"), "<p>a <code>$&#39;</code> b <code>$&amp;</code> c <code>$1</code></p>");
  const math = renderMarkdown("[a](https://example.com/) \\(x $' y\\) and \\(x $` y\\)");
  assert.match(math, /aria-label="x \$&#39; y"/);
  assert.match(math, /aria-label="x \$` y"/);
  attributeNames(math);
});

test("ignores placeholder characters typed into the document", () => {
  const html = renderMarkdown("`real` \u00000\u0000 \u0000CODE0\u0000");
  assert.equal(html, "<p><code>real</code> \uFFFD0\uFFFD \uFFFDCODE0\uFFFD</p>");
});

// Every choice of three positions determines the fourth by modular addition.
// Run all four-way combinations with MARKDOWN_EXHAUSTIVE=1.
function* markupCases(parts) {
  const exhaustive = process.env.MARKDOWN_EXHAUSTIVE === "1" ||
    ["push", "schedule", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME);
  for (const [i, a] of parts.entries()) {
    for (const [j, b] of parts.entries()) {
      for (const [k, c] of parts.entries()) {
        if (exhaustive) {
          for (const d of parts) yield [a, b, c, d];
        } else {
          yield [a, b, c, parts[(i + j + k) % parts.length]];
        }
      }
    }
  }
}

test("never nests generated HTML inside an attribute", () => {
  const parts = [
    "![", "[", "](a_b_c.png)", "](<a b.md>)", "](https://example.com/_a_*b*#[^n])", "[^n]",
    " https://example.com/ data-probe=1 ", "`$'`", "`\"$`\"`", String.raw`\(x "$'\)`, String.raw`\(`, String.raw`\)`,
    "**", "_", "~~", "`", '"', "<b data-probe=1>"
  ];
  for (const [a, b, c, d] of markupCases(parts)) {
    const html = renderMarkdown(`x ${a}${b}${c}${d}\n\n[^n]: note`);
    assert.equal(attributeNames(html).has("data-probe"), false, html);
    assert.equal(html.includes("\u0000"), false, html);
  }
});

test("keeps underscores in links, images, bare URLs, and names", () => {
  assert.equal(renderMarkdown("[my_cool_file.md](docs/my_cool_file.md)"), '<p><a href="file:///docs/my_cool_file.md">my_cool_file.md</a></p>');
  assert.equal(renderMarkdown("![shot](my_cool_image.png)"), '<p><img src="file:///my_cool_image.png" alt="shot"></p>');
  assert.equal(renderMarkdown("https://example.com/my_cool_file"), '<p><a href="https://example.com/my_cool_file">https://example.com/my_cool_file</a></p>');
  assert.equal(renderMarkdown("snake_case_name and my__other__name"), "<p>snake_case_name and my__other__name</p>");
});

test("still applies emphasis around words, links, and bare URLs", () => {
  assert.equal(renderMarkdown("_one_ (_two_) __three__ **_four_** __init__.py"), "<p><em>one</em> (<em>two</em>) <strong>three</strong> <strong><em>four</em></strong> <strong>init</strong>.py</p>");
  assert.equal(renderMarkdown("_[a **b**](c.md)_"), '<p><em><a href="file:///c.md">a <strong>b</strong></a></em></p>');
  assert.equal(renderMarkdown("**See https://example.com/a**"), '<p><strong>See <a href="https://example.com/a">https://example.com/a</a></strong></p>');
  assert.equal(renderMarkdown("[![alt](a.png)](https://example.com)"), '<p><a href="https://example.com/"><img src="file:///a.png" alt="alt"></a></p>');
});

const compact = (markdown, options) => renderMarkdown(markdown, options).replace(/>\s+</g, "><");

test("nests lists and keeps wrapped lines in their item", () => {
  assert.equal(compact("- a\n    - b\n        - c\n- d\n  wrapped\n- e"),
    "<ul><li>a\n<ul><li>b\n<ul><li>c</li></ul></li></ul></li><li>d wrapped</li><li>e</li></ul>");
  assert.match(compact("- a\n  - [x] b"), /<li>a\n<ul><li><input type="checkbox" disabled checked> b<\/li><\/ul><\/li>/);
});

test("keeps a code block inside its numbered step and continues the numbers", () => {
  const html = compact("1. one\n\n   ```js\n   x\n   ```\n2. two\n\nText\n\n3. three");
  assert.match(html, /^<ol><li><p>one<\/p><div class="mv-code-block" data-code-language="javascript">.*?<\/div><\/li><li><p>two<\/p><\/li><\/ol>/s);
  assert.match(html, /<ol start="3"><li>three<\/li><\/ol>$/);
});

test("uses the first word after a fence as the language", () => {
  const html = renderMarkdown('```js title="app.js" {1,3}\nconst a = 1;\n```\n\n# After');
  assert.match(html, /data-code-language="javascript"/);
  assert.doesNotMatch(html, /title=/);
  assert.match(html, /<h1 id="after">After<\/h1>$/);
});

test("resolves reference links and images and hides their definitions", () => {
  assert.equal(renderMarkdown('[text][ref], [ref] and ![alt][ref]\n\n[ref]: docs/a_b_c.md "Title"'),
    '<p><a href="file:///docs/a_b_c.md">text</a>, <a href="file:///docs/a_b_c.md">ref</a> and <img src="file:///docs/a_b_c.md" alt="alt"></p>');
  assert.match(renderMarkdown("Text[^1]\n\n[^1]: See [r].\n\n[r]: https://example.com/"), /See <a href="https:\/\/example\.com\/">r<\/a>\./);
});

test("treats a backslash before punctuation as an escape", () => {
  assert.equal(renderMarkdown(String.raw`\*x\* \_y\_ \[z\] \<kbd> 1\. \\`), "<p>*x* _y_ [z] &lt;kbd&gt; 1. \\</p>");
});

test("keeps escaped pipes and pipes in code inside their table cell", () => {
  const cells = (row, header = "| a | b |") => {
    const html = compact(`${header}\n| --- | --- |\n${row}`);
    return [...html.matchAll(/<t[hd]>(.*?)<\/t[hd]>/g)].map((match) => match[1]);
  };
  assert.deepEqual(cells(String.raw`| x \| y | z |`), ["a", "b", "x | y", "z"]);
  assert.deepEqual(cells("| `x|y` | ``p|`q`` |"), ["a", "b", "<code>x|y</code>", "<code>p|`q</code>"]);
  assert.deepEqual(cells(String.raw`| ${"`x\\|y`"} | z |`), ["a", "b", "<code>x|y</code>", "z"]);
  assert.deepEqual(cells("| c | d |", "| `a|b` | b |"), ["<code>a|b</code>", "b", "c", "d"]);
  assert.deepEqual(cells("| `x|y` | z | extra |"), ["a", "b", "<code>x|y</code>", "z"]);
  // Valid rows keep GitHub's cell boundaries.
  assert.deepEqual(cells("| ` | ` |"), ["a", "b", "`", "`"]);
  assert.match(renderMarkdown("| a |\n| --- |\n| `x|y` |\n\nAfter `p|q`"), /<p>After <code>p\|q<\/code><\/p>$/);
});

test("rebuilds the HTML tags READMEs commonly use", () => {
  const base = { baseUrl: "file:///repo/README.md" };
  assert.equal(renderMarkdown(`<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dark.png 1x, docs/dark@2x.png 2x">
  <img src="docs/light.png?a=1&amp;b=2" width="450" alt="A &quot;b&quot;" class="x" loading=lazy>
</picture>`, base), '<p><picture> <source srcset="file:///repo/docs/dark.png 1x, file:///repo/docs/dark@2x.png 2x" media="(prefers-color-scheme: dark)"> ' +
    '<img src="file:///repo/docs/light.png?a=1&amp;b=2" alt="A &quot;b&quot;" width="450"> </picture></p>');
  assert.equal(renderMarkdown("<KBD>Ctrl</KBD> H<sub>2</sub>O x<sup>2</sup> a<br/>b"),
    "<p><kbd>Ctrl</kbd> H<sub>2</sub>O x<sup>2</sup> a<br>b</p>");
  assert.equal(compact('<p align="center">\n  <img src="a.png">\n</p>\n\n<div align="center">\n\n# Title\n\n</div>', base),
    '<p><img src="file:///repo/a.png" alt=""></p><h1 id="title">Title</h1>');
});

test("renders details with Markdown inside", () => {
  assert.equal(compact("<details>\n<summary>**More**</summary>\n\n- a\n- b\n</details>\n\nAfter"),
    "<details><summary><strong>More</strong></summary><ul><li>a</li><li>b</li></ul></details><p>After</p>");
  assert.equal(compact("<details open><summary>s</summary>x</details>"), "<details open><summary>s</summary><p>x</p></details>");
  assert.equal(compact("<details>\n<summary>a</summary>\n\n<details>\n<summary>b</summary>\n\nx\n\n</details>\n</details>"),
    "<details><summary>a</summary><details><summary>b</summary><p>x</p></details></details>");
});

test("hides HTML comments but not comments inside code", () => {
  assert.equal(renderMarkdown("a <!-- b --> c\n\n<!--\none\n\n# two\n-->\nd\n\n<!-- e -->"), "<p>a  c</p>\n<p>d</p>");
  assert.equal(renderMarkdown("`<!-- a -->`"), "<p><code>&lt;!-- a --&gt;</code></p>");
  assert.match(renderMarkdown("```\n<!-- a -->\n```"), /&lt;!-- a --&gt;/);
  assert.equal(renderMarkdown("a\n\n<!-- open\n\n# b"), '<p>a</p>\n<p>&lt;!-- open</p>\n<h1 id="b">b</h1>');
});

test("shows tags without a partner as text and leaves the rest of the page alone", () => {
  assert.equal(compact("<details>\n\ntext\n\n# After"), '<p>&lt;details&gt;</p><p>text</p><h1 id="after">After</h1>');
  assert.equal(compact("- <details>\n- b\n\n</details>\n\nafter"), "<ul><li>&lt;details&gt;</li><li>b</li></ul><p>&lt;/details&gt;</p><p>after</p>");
  assert.equal(renderMarkdown("<sup>a **b</sup> c**\n\nafter</kbd>"), "<p>&lt;sup&gt;a <strong>b&lt;/sup&gt; c</strong></p>\n<p>after&lt;/kbd&gt;</p>");
  assert.equal(renderMarkdown("Use the <div> element, </summary> or <source srcset=a.png>"),
    "<p>Use the &lt;div&gt; element, &lt;/summary&gt; or &lt;source srcset=a.png&gt;</p>");
  assert.equal(renderMarkdown('<script>x</script> <a href="b">c</a> <h1>d</h1>'),
    "<p>&lt;script&gt;x&lt;/script&gt; &lt;a href=&quot;b&quot;&gt;c&lt;/a&gt; &lt;h1&gt;d&lt;/h1&gt;</p>");
});

test("drops event handlers, unsafe addresses and attribute breakouts", () => {
  const allowed = new Set([
    "id", "href", "src", "srcset", "alt", "media", "type", "width", "height", "open", "start", "class", "role", "aria-label", "aria-hidden"
  ]);
  for (const markdown of [
    '<img src="a.png" onerror="alert(1)" onload=alert(1) style="x">',
    "<img src='x\"onerror=alert(1) y=\"'>",
    '<img src="a.png" alt="&quot; onerror=&quot;alert(1)">',
    '<img src="a.png" width="1&quot; onerror=&quot;alert(1)" height="1 onload=alert(1)">',
    '<img src="javascript:alert(1)" alt="j"> <img src="data:text/html,<script>alert(1)</script>" alt="d">',
    '<img src=" java&#115;cript:alert(1)">',
    '<picture><source srcset="javascript:alert(1) 1x, data:text/html,x 2x" onload="alert(1)"><img src="a.png"></picture>',
    '<picture><source srcset="a.png 1x" media="&quot; onload=&quot;alert(1)" type="$&amp;$\'"><img src="a.png"></picture>',
    '<details open ontoggle="alert(1)"><summary onclick="alert(1)">s</summary>x</details>',
    '<kbd onclick="alert(1)">k</kbd><sub onmouseover=alert(1)>s</sub><br onclick="alert(1)">',
    '<img src="a.png" / onerror="alert(1)"> <img/onerror=alert(1) src=x> <img src="a.png" "onerror=alert(1)">',
    "[a](javascript:alert(1)) [b](<data:text/html,x>) ![c](javascript:alert(1)) ![d](vbscript:x) <javascript:alert(1)>",
    "[a][x] [b][y] ![c][x]\n\n[x]: javascript:alert(1)\n[y]: data:text/html,<script>alert(1)</script>",
    `[a](b.md "x' onclick='alert(1)") [a](b.md 'x" onclick="alert(1)') ![a](b.png "$&$'\\" onerror=alert(1)")`,
    '[a](https://example.com/"onclick="alert(1)) ![a](x"onerror="alert(1).png)',
    '![see https://example.com/ onerror=alert(1) x](a.png) <img src="a.png" alt="https://example.com/ onerror=alert(1)">',
    '![<img src=x onerror=alert(1)> `"` <kbd>](a.png)',
    "> [!note]- <img src=x onerror=alert(1)> \"onclick=alert(1)\n> x"
  ]) {
    const html = renderMarkdown(markdown);
    for (const name of attributeNames(html.replace(/ data-callout-toggle| data-callout="note"| aria-expanded="false"/g, ""))) {
      assert.ok(allowed.has(name) || name === "hidden", `${name} in ${html}`);
    }
    assert.doesNotMatch(html, /(?:href|src|srcset)="[^"]*(?:javascript|vbscript|data):/i, html);
  }
});

test("balances nested tags and strips event handlers across mixed markup", () => {
  const parts = [
    "<details>", "</details>", "<summary>", "</summary>", "<kbd>", "</kbd>", "<picture>", "</picture>", '<img src="a" onerror="x">',
    "<p>", "</p>", "<!--", "-->", "**", "[", "](b)", "\n\n", "\n- ", "\n> ", "`"
  ];
  const isBalanced = (html) => {
    const open = [];
    for (const [, close, name] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)[^>]*>/g)) {
      if (["img", "br", "source", "input"].includes(name)) continue;
      if (!close) open.push(name);
      else if (open.pop() !== name) return false;
    }
    return !open.length;
  };
  for (const [a, b, c, d] of markupCases(parts)) {
    const markdown = `${a}w${b}x${c}y${d}z`;
    const html = renderMarkdown(markdown);
    assert.equal(attributeNames(html).has("onerror"), false, html);
    assert.ok(isBalanced(html), `${markdown}\n${html}`);
  }
});

test("applies emphasis next to Chinese, Japanese and Korean punctuation", () => {
  assert.equal(renderMarkdown("これは**「重要」**です。**注意：**必ず"), "<p>これは<strong>「重要」</strong>です。<strong>注意：</strong>必ず</p>");
});

test("links only addresses that start with a scheme", () => {
  assert.equal(renderMarkdown("README.md example.com ~~https://example.com/a~~ file:///a/b_c_d.md."),
    '<p>README.md example.com <del><a href="https://example.com/a">https://example.com/a</a></del> <a href="file:///a/b_c_d.md">file:///a/b_c_d.md</a>.</p>');
});
