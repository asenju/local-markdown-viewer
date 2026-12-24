(function (root, factory) {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const api = factory(isNode ? require("./vendor/markdown-it.min.js") : root.markdownit);
  if (isNode) {
    module.exports = api;
  }
  if (root) {
    root.MarkdownViewerCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (markdownIt) {
  "use strict";

  const md = createParser();

  function renderMarkdown(markdown, options = {}) {
    const frontmatter = extractFrontmatter(markdown);
    const env = {
      baseUrl: options.baseUrl || "file:///",
      footnoteIds: new Map(),
      footnotes: [],
      footnotesByLabel: new Map(),
      headingIds: new Map()
    };
    const sections = [];

    if (frontmatter.properties.length) {
      sections.push(renderProperties(frontmatter.properties));
    }
    sections.push(md.render(frontmatter.body, env).trimEnd());
    if (env.footnotes.length) {
      sections.push(renderFootnotes(env));
    }
    return sections.filter(Boolean).join("\n");
  }

  function extractFrontmatter(markdown) {
    const normalized = String(markdown).replace(/\r\n?/g, "\n");
    const lines = normalized.split("\n");
    if (lines[0]?.trim() !== "---") {
      return { body: normalized, properties: [] };
    }

    const closingIndex = lines.findIndex((line, index) => {
      return index > 0 && (line.trim() === "---" || line.trim() === "...");
    });
    if (closingIndex < 0) {
      return { body: normalized, properties: [] };
    }

    const properties = parseProperties(lines.slice(1, closingIndex));
    if (!properties.length) {
      return { body: normalized, properties: [] };
    }

    return {
      body: lines.slice(closingIndex + 1).join("\n"),
      properties
    };
  }

  function parseProperties(lines) {
    const properties = [];
    let current = null;

    lines.forEach((line) => {
      if (!line.trim() || /^\s*#/.test(line)) {
        return;
      }

      const property = line.match(/^([A-Za-z0-9_-][A-Za-z0-9 _-]*):(?:\s*(.*))?$/);
      if (property) {
        current = {
          key: property[1].trim(),
          value: parsePropertyValue(property[2] || "")
        };
        properties.push(current);
        return;
      }

      const listItem = line.match(/^\s+-\s+(.+)$/);
      if (listItem && current) {
        if (!Array.isArray(current.value)) {
          current.value = current.value === "" ? [] : [current.value];
        }
        current.value.push(parsePropertyValue(listItem[1]));
      }
    });

    return properties;
  }

  function parsePropertyValue(value) {
    const trimmed = String(value).trim();
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
      return trimmed.slice(1, -1);
    }
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      return trimmed.slice(1, -1)
        .split(",")
        .map((item) => parsePropertyValue(item))
        .filter((item) => item !== "");
    }
    if (/^(true|false)$/i.test(trimmed)) {
      return trimmed.toLowerCase() === "true";
    }
    if (/^-?(?:\d+|\d*\.\d+)$/.test(trimmed)) {
      return Number(trimmed);
    }
    return trimmed;
  }

  // markdown-it parses the document with raw HTML turned off. The rules below add
  // the syntax it does not have and write the viewer's own markup.
  function createParser() {
    const parser = markdownIt({ html: false });
    const { block, core, inline, renderer: { rules } } = parser;

    // safeUrl checks and normalizes every address when it is written out.
    parser.validateLink = () => true;
    parser.normalizeLink = parser.normalizeLinkText = (url) => url;
    parser.linkify.add("file:", { validate: matchFileUrl });

    inline.State = class extends inline.State {
      scanDelims(start, canSplitWord) {
        return allowCjkEmphasis(this.src, start, canSplitWord, super.scanDelims(start, canSplitWord));
      }
    };

    // markdown-it's own table rule is the first in its list.
    const [tableRule] = block.ruler.getRules("");
    block.ruler.at("table", (...args) => tableWithCodePipes(tableRule, ...args), { alt: ["paragraph", "reference"] });
    block.ruler.before("table", "math_block", mathBlock, { alt: ["paragraph", "reference", "blockquote", "list"] });
    block.ruler.before("blockquote", "callout", calloutBlock);
    block.ruler.before("reference", "footnote", footnoteBlock, { alt: ["paragraph", "reference"] });
    block.ruler.at("html_block", htmlBlock, { alt: ["paragraph", "reference", "blockquote"] });
    inline.ruler.at("linkify", bareUrl);
    inline.ruler.before("escape", "math_inline", mathInline);
    inline.ruler.after("image", "footnote_reference", footnoteReference);
    inline.ruler.at("html_inline", htmlInline);
    core.ruler.push("finish_tokens", finishTokens);

    rules.text = (tokens, index) => escapeHtml(tokens[index].content);
    rules.code_inline = (tokens, index) => `<code>${escapeHtml(tokens[index].content)}</code>`;
    rules.softbreak = () => " ";
    rules.hardbreak = () => "<br>";
    rules.s_open = () => "<del>";
    rules.s_close = () => "</del>";
    rules.link_open = (tokens, index, options, env) => {
      env.linkHref = safeUrl(tokens[index].attrGet("href"), env.baseUrl, true);
      return env.linkHref ? `<a href="${env.linkHref}">` : "";
    };
    rules.link_close = (tokens, index, options, env) => (env.linkHref ? "</a>" : "");
    rules.image = (tokens, index, options, env) => {
      return renderImage({ src: tokens[index].attrGet("src"), alt: plainText(tokens[index].children) }, env);
    };
    rules.html_tag = (tokens, index, options, env) => renderHtmlTag(tokens[index], env);
    rules.math_inline = (tokens, index) => renderMath(tokens[index].content, false);
    rules.math_block = (tokens, index) => `${renderMath(tokens[index].content, true)}\n`;
    rules.task_checkbox = (tokens, index) => `<input type="checkbox" disabled${tokens[index].meta.checked ? " checked" : ""}> `;
    rules.footnote_reference = (tokens, index) => renderFootnoteReference(tokens[index].meta);
    rules.fence = rules.code_block = (tokens, index) => {
      return renderCodeBlock(tokens[index].content.replace(/\n$/, ""), tokens[index].info.trim().split(/\s/)[0]);
    };
    rules.table_open = () => '<div class="mv-table-wrap">\n<table>\n';
    rules.table_close = () => "</table>\n</div>\n";
    rules.th_open = rules.td_open = renderCellStart;
    rules.callout_open = renderCalloutStart;
    rules.callout_body = renderCalloutBody;
    rules.callout_close = () => "</div></aside>\n";

    return parser;
  }

  function uniqueId(counts, baseId) {
    let id = baseId;
    while (counts.has(id)) {
      const suffix = counts.get(baseId) + 1;
      counts.set(baseId, suffix);
      id = `${baseId}-${suffix}`;
    }
    counts.set(id, 1);
    return id;
  }

  function lineText(state, line) {
    return state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
  }

  function isIndentedCode(state, line) {
    return state.sCount[line] - state.blkIndent >= 4;
  }

  // Finds the next closing marker. Remembering the last answer keeps a file full of
  // unclosed markers from being searched to its end for each one.
  function findMarker(state, marker, from) {
    const found = (state.foundMarkers ??= {})[marker];
    if (found && from >= found.from && (found.at < 0 || from <= found.at)) {
      return found.at;
    }
    const at = state.src.indexOf(marker, from);
    state.foundMarkers[marker] = { at, from };
    return at;
  }

  // Links a bare address at the start of the text or after a space, "(" or emphasis mark.
  function bareUrl(state, silent) {
    const { pos, src } = state;
    if (state.linkLevel || !src.startsWith("://", pos)) {
      return false;
    }
    const scheme = src.slice(Math.max(0, pos - 6), pos).match(/(?:^|[\s(*_~])(https?|file)$/i)?.[1];
    const link = scheme && state.md.linkify.matchAtStart(src.slice(pos - scheme.length, state.posMax));
    if (!link || (!silent && !state.pending.endsWith(scheme))) {
      return false;
    }
    // Closing emphasis marks such as ** stay outside the link.
    let end = link.url.length;
    while ("*_~".includes(link.url[end - 1])) {
      end -= 1;
    }
    const url = link.url.slice(0, end);
    if (!silent) {
      state.pending = state.pending.slice(0, -scheme.length);
      state.push("link_open", "a", 1).attrs = [["href", url]];
      state.push("text", "", 0).content = url;
      state.push("link_close", "a", -1);
    }
    state.pos += url.length - scheme.length;
    return true;
  }

  function matchFileUrl(text, position, linkify) {
    const pattern = new RegExp(`^//[^\\s/<>]*${linkify.re.src_path}`, "i");
    return text.slice(position).match(pattern)?.[0].length || 0;
  }

  // CommonMark needs a space or punctuation around some emphasis marks. Chinese,
  // Japanese and Korean text has no spaces, so **「強調」**です would show its asterisks.
  function allowCjkEmphasis(src, start, canSplitWord, run) {
    const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u;
    const before = src[start - 1] || " ";
    const after = src[start + run.length] || " ";
    if (canSplitWord && (cjk.test(before) || cjk.test(after))) {
      run.can_open = /\S/.test(after);
      run.can_close = /\S/.test(before);
    }
    return run;
  }

  // A pipe inside `code` ends the table cell in GitHub's rules, and the cells that no
  // longer fit are dropped. When a row has too many cells, keep its code together by
  // hiding those pipes behind \u0000, which markdown-it never leaves in the source.
  function tableWithCodePipes(tableRule, state, startLine, endLine, silent) {
    if (startLine + 2 > endLine || !/^[\s|:-]+$/.test(lineText(state, startLine + 1))) {
      return false;
    }
    const countCells = (row) => row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).length;
    const columns = countCells(lineText(state, startLine + 1));
    const rows = [];
    let changed = false;
    for (let line = startLine; line < endLine && !state.isEmpty(line); line += 1) {
      const row = lineText(state, line);
      const hidden = row.includes("`") && countCells(row) > columns
        ? row.replace(/(?<!`)(`+)(?!`).*?[^`]\1(?!`)/g, (code) => code.replace(/(?<!\\)\|/g, "\u0000"))
        : row;
      changed ||= hidden !== row;
      rows.push(hidden);
    }
    if (!changed) {
      return tableRule(state, startLine, endLine, silent);
    }

    // Parse a copy that holds only this table, so a long document is not copied for each one.
    const copy = Object.assign(Object.create(Object.getPrototypeOf(state)), state, {
      bMarks: [], eMarks: [], foundMarkers: {}, src: ""
    });
    rows.forEach((row, index) => {
      const line = startLine + index;
      copy.src += " ".repeat(state.tShift[line]);
      copy.bMarks[line] = copy.src.length - state.tShift[line];
      copy.src += row;
      copy.eMarks[line] = copy.src.length;
      copy.src += "\n";
    });
    const firstToken = state.tokens.length;
    const matched = tableRule(copy, startLine, startLine + rows.length, silent);
    if (matched && !silent) {
      state.line = copy.line;
      state.tokens.slice(firstToken).forEach((token) => {
        token.content = token.content.replace(/\u0000/g, "|");
      });
    }
    return matched;
  }

  function mathBlock(state, startLine, endLine, silent) {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    if (!state.src.startsWith("\\[", start) || findMarker(state, "\\]", start) < 0) {
      return false;
    }
    let line = startLine;
    while (line < endLine && !/\\\]\s*$/.test(lineText(state, line))) {
      line += 1;
      if (line < endLine && state.sCount[line] < state.blkIndent && !state.isEmpty(line)) {
        return false;
      }
    }
    if (line >= endLine) {
      return false;
    }
    if (!silent) {
      const token = state.push("math_block", "", 0);
      token.content = state.getLines(startLine, line + 1, state.blkIndent, false).trim().slice(2, -2).trim();
      state.line = line + 1;
    }
    return true;
  }

  function mathInline(state, silent) {
    const start = state.pos + 2;
    if (!state.src.startsWith("\\(", state.pos)) {
      return false;
    }
    const end = findMarker(state, "\\)", start + 1);
    if (end < 0 || end + 2 > state.posMax) {
      return false;
    }
    if (!silent) {
      state.push("math_inline", "", 0).content = state.src.slice(start, end);
    }
    state.pos = end + 2;
    return true;
  }

  function calloutBlock(state, startLine, endLine) {
    const callout = !isIndentedCode(state, startLine) &&
      lineText(state, startLine).match(/^(>\s?)\[!([A-Za-z0-9_-]+)\]([+-])?(.*)$/);
    if (!callout) {
      return false;
    }

    const type = normalizeCalloutType(callout[2]);
    const meta = { expanded: callout[3] !== "-", foldable: Boolean(callout[3]), type };
    state.push("callout_open", "", 1).meta = meta;
    const title = state.push("inline", "", 0);
    title.content = callout[4].trim() || calloutTitle(type);
    title.children = [];
    state.push("callout_body", "", 0).meta = meta;

    // With its title cut off, the rest is an ordinary quote.
    const quote = state.tokens.length;
    const lineEnd = state.eMarks[startLine];
    state.eMarks[startLine] = state.bMarks[startLine] + state.tShift[startLine] + callout[1].length;
    state.md.block.ruler.getRules("").some((rule) => rule(state, startLine, endLine, false));
    state.eMarks[startLine] = lineEnd;
    state.tokens[quote].hidden = true;
    state.tokens.at(-1).hidden = true;
    state.push("callout_close", "", -1);
    return true;
  }

  function footnoteBlock(state, startLine, endLine, silent) {
    const definition = !isIndentedCode(state, startLine) &&
      lineText(state, startLine).match(/^\[\^([^\]]+)\]:[ \t]*/);
    if (!definition) {
      return false;
    }
    if (silent) {
      return true;
    }

    const { env } = state;
    const label = definition[1].trim();
    const footnote = {
      id: uniqueId(env.footnoteIds, slugify(label) || "note"),
      index: env.footnotes.length + 1,
      references: [],
      tokens: []
    };
    env.footnotes.push(footnote);
    if (!env.footnotesByLabel.has(label)) {
      env.footnotesByLabel.set(label, footnote);
    }

    // Lines indented by two or more spaces belong to the footnote.
    const lineStart = [state.bMarks[startLine], state.tShift[startLine], state.sCount[startLine]];
    state.push("footnote_open", "", 1).meta = footnote;
    state.blkIndent += 2;
    state.bMarks[startLine] += state.tShift[startLine] + definition[0].length;
    state.tShift[startLine] = 0;
    state.sCount[startLine] = state.blkIndent;
    state.md.block.tokenize(state, startLine, endLine);
    state.blkIndent -= 2;
    [state.bMarks[startLine], state.tShift[startLine], state.sCount[startLine]] = lineStart;
    state.push("footnote_close", "", -1);
    return true;
  }

  function footnoteReference(state, silent) {
    if (state.linkLevel || !state.src.startsWith("[^", state.pos)) {
      return false;
    }
    const end = state.src.indexOf("]", state.pos);
    if (end < 0 || end >= state.posMax || end - state.pos > 1000) {
      return false;
    }
    const footnote = state.env.footnotesByLabel.get(state.src.slice(state.pos + 2, end).trim());
    if (!footnote) {
      return false;
    }
    if (!silent) {
      const token = state.push("footnote_reference", "", 0);
      token.content = state.src.slice(state.pos, end + 1);
      token.meta = { footnote };
    }
    state.pos = end + 1;
    return true;
  }

  // The only HTML the viewer accepts. A tag is never copied to the page: it is written
  // again from its name and the attributes read in renderHtmlTag.
  const HTML_TAG = /<(\/?)(img|picture|source|br|details|summary|kbd|sub|sup|p|div)((?:\s+[a-z][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?){0,50})\s*\/?>/iy;
  const HTML_ATTRIBUTE = /([a-z][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
  const HTML_BLOCK_START = /^<\/?(?:details|summary|p|div)(?:[\s/>]|$)/i;
  const BLOCK_TAGS = new Set(["details", "summary", "p", "div"]);
  const VOID_TAGS = new Set(["img", "source", "br"]);

  // Hides comments, which may contain blank lines, and starts a new paragraph at a block tag.
  function htmlBlock(state, startLine, endLine, silent) {
    const text = lineText(state, startLine);
    if (isIndentedCode(state, startLine) || !text.startsWith("<!--")) {
      return silent && HTML_BLOCK_START.test(text);
    }
    const end = findMarker(state, "-->", state.eMarks[startLine] - text.length + 2) + 3;
    let line = startLine;
    while (line < endLine && state.eMarks[line] < end) {
      line += 1;
    }
    const hasTextAfter = line < endLine && state.src.slice(end, state.eMarks[line]).trim();
    if (end < 3 || line >= endLine || (hasTextAfter && line === startLine)) {
      return false;
    }
    if (!silent) {
      state.line = hasTextAfter ? line : line + 1;
      if (hasTextAfter) {
        state.bMarks[line] = state.skipSpaces(end);
        state.tShift[line] = 0;
        state.sCount[line] = state.blkIndent;
      }
    }
    return true;
  }

  function htmlInline(state, silent) {
    const { pos, posMax, src } = state;
    if (src.startsWith("<!--", pos)) {
      const end = findMarker(state, "-->", pos + 2) + 3;
      if (end < 3 || end > posMax) {
        return false;
      }
      state.pos = end;
      return true;
    }

    HTML_TAG.lastIndex = pos;
    const tag = HTML_TAG.exec(src);
    if (!tag || HTML_TAG.lastIndex > posMax) {
      return false;
    }
    if (!silent) {
      const token = state.push("html_tag", "", 0);
      token.content = tag[0];
      token.meta = { attributes: tag[3], closing: Boolean(tag[1]), name: tag[2].toLowerCase(), paired: false };
    }
    state.pos = HTML_TAG.lastIndex;
    return true;
  }

  function finishTokens(state) {
    const { env, Token, tokens } = state;
    pairHtmlTags(tokens);

    const outputs = [[]];
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];
      const output = outputs.at(-1);
      if (token.type === "footnote_open") {
        outputs.push(token.meta.tokens);
        continue;
      }
      if (token.type === "footnote_close") {
        outputs.pop();
        continue;
      }
      if (token.type === "heading_open") {
        token.attrSet("id", uniqueId(env.headingIds, slugify(tokens[index + 1].content) || "section"));
      }
      if (token.type === "inline") {
        token.children.forEach(numberFootnoteReference);
      }
      if (token.type === "paragraph_open") {
        const [text, close] = tokens.slice(index + 1, index + 3);
        text.children.forEach(numberFootnoteReference);
        if (output.at(-1)?.type === "list_item_open") {
          addTaskCheckbox(text, Token);
        }
        splitParagraph(token, text, close, Token).forEach((part) => output.push(part));
        index += 2;
        continue;
      }
      output.push(token);
    }
    state.tokens = outputs[0];
  }

  function numberFootnoteReference(token) {
    if (token.type === "footnote_reference") {
      const { id, references } = token.meta.footnote;
      token.meta.id = references.length ? `fnref-${id}-${references.length + 1}` : `fnref-${id}`;
      references.push(token.meta.id);
    }
  }

  function addTaskCheckbox(text, Token) {
    const task = text.content.match(/^\[([ xX])\][ \t]+(?=\S)/);
    const first = text.children[0];
    if (!task || first?.type !== "text") {
      return;
    }
    const checkbox = new Token("task_checkbox", "", 0);
    checkbox.meta = { checked: task[1] !== " " };
    first.content = first.content.slice(task[0].length);
    text.children.unshift(checkbox);
  }

  // Finds the tags that open and close inside the same block or the same emphasis or
  // link. A tag without a partner stays text, so it cannot affect what follows it.
  function pairHtmlTags(tokens) {
    const openBlocks = [];
    tokens.forEach((token, index) => {
      if (token.type !== "inline") {
        if (!token.type.startsWith("paragraph_")) {
          trackNesting(openBlocks, token);
        }
        return;
      }

      const inParagraph = tokens[index - 1].type === "paragraph_open";
      const openInline = [];
      token.children.forEach((child) => {
        if (child.type !== "html_tag") {
          trackNesting(openInline, child);
          return;
        }
        const { closing, name } = child.meta;
        if (VOID_TAGS.has(name)) {
          child.meta.paired = !closing && (name !== "source" || isOpenTag(openInline.at(-1), "picture"));
        } else if (!BLOCK_TAGS.has(name)) {
          matchHtmlTag(openInline, child);
        } else if (inParagraph && !openInline.length &&
          (name !== "summary" || closing || isOpenTag(openBlocks.at(-1), "details"))) {
          matchHtmlTag(openBlocks, child);
        }
      });
    });
  }

  function isOpenTag(token, name) {
    return token?.type === "html_tag" && token.meta.name === name;
  }

  function trackNesting(open, token) {
    if (token.nesting === 1) {
      open.push(token);
    } else if (token.nesting === -1) {
      while (open.pop()?.type === "html_tag") {
        // Tags left open inside this element have no partner.
      }
    }
  }

  function matchHtmlTag(open, tag) {
    if (!tag.meta.closing) {
      open.push(tag);
      return;
    }
    // The limit keeps thousands of unclosed tags from slowing the page down.
    const limit = Math.max(0, open.length - 100);
    for (let index = open.length - 1; index >= limit && open[index].type === "html_tag"; index -= 1) {
      if (isOpenTag(open[index], tag.meta.name)) {
        open[index].meta.paired = true;
        tag.meta.paired = true;
        open.length = index;
        return;
      }
    }
  }

  // Block tags cannot sit inside <p>, so the text around them becomes separate paragraphs.
  function splitParagraph(open, text, close, Token) {
    const parts = [];
    let start = 0;
    const isBlank = (token) => token.type === "softbreak" || (token.type === "text" && /^[ \t]*$/.test(token.content));
    const addText = (end) => {
      let children = text.children.slice(start, end);
      const first = children.findIndex((token) => !isBlank(token));
      if (first < 0) {
        return;
      }
      children = children.slice(first, children.findLastIndex((token) => !isBlank(token)) + 1);
      const part = Object.assign(new Token("inline", "", 0), { children });
      const inSummary = isOpenTag(parts.at(-1), "summary") && !parts.at(-1).meta.closing;
      parts.push(...(inSummary ? [part] : [open, part, close]));
    };

    text.children.forEach((token, index) => {
      if (token.type === "html_tag" && token.meta.paired && BLOCK_TAGS.has(token.meta.name)) {
        addText(index);
        parts.push(token);
        start = index + 1;
      }
    });
    addText(text.children.length);
    return parts;
  }

  function renderHtmlTag({ content, meta: { attributes, closing, name, paired } }, env) {
    if (!paired) {
      return escapeHtml(content);
    }
    // These wrappers only carry alignment, which the viewer does not use.
    if (name === "p" || name === "div") {
      return "";
    }
    if (closing) {
      return `</${name}>`;
    }

    const values = readAttributes(attributes);
    if (name === "img") {
      return renderImage(values, env);
    }
    if (name === "source") {
      const srcset = safeSrcset(values.srcset, env.baseUrl);
      const media = values.media ? ` media="${escapeHtml(values.media)}"` : "";
      const type = values.type ? ` type="${escapeHtml(values.type)}"` : "";
      return srcset ? `<source srcset="${srcset}"${media}${type}>` : "";
    }
    return name === "details" && "open" in values ? "<details open>" : `<${name}>`;
  }

  function readAttributes(source) {
    const values = Object.create(null);
    for (const [, name, double, single, bare] of source.matchAll(HTML_ATTRIBUTE)) {
      const key = name.toLowerCase();
      if (!(key in values)) {
        // HTML has no backslash escapes, so only entities such as &amp; are decoded.
        values[key] = md.utils.unescapeAll((double ?? single ?? bare ?? "").replace(/\\/g, "\\\\"));
      }
    }
    return values;
  }

  function renderImage({ alt = "", height, src = "", srcset, width }, env) {
    const safeSrc = src && safeUrl(src, env.baseUrl);
    if (!safeSrc) {
      return escapeHtml(alt);
    }
    const safeSet = safeSrcset(srcset, env.baseUrl);
    const size = (name, value) => (/^\d+(?:px|%)?$/.test(value) ? ` ${name}="${value}"` : "");
    return `<img src="${safeSrc}"${safeSet ? ` srcset="${safeSet}"` : ""} alt="${escapeHtml(alt)}"${size("width", width)}${size("height", height)}>`;
  }

  function safeSrcset(value = "", baseUrl) {
    const words = value.trim().split(/\s+/);
    const candidates = [];
    for (let index = 0; index < words.length; index += 1) {
      const url = words[index].replace(/^,+/, "").replace(/,$/, "");
      const size = words[index].endsWith(",") ? null : words[index + 1]?.match(/^(\d+(?:\.\d+)?[wx]),?$/);
      const safe = url && safeUrl(url, baseUrl);
      if (safe) {
        candidates.push(size ? `${safe} ${size[1]}` : safe);
      }
      index += size ? 1 : 0;
    }
    return candidates.join(", ");
  }

  function plainText(tokens) {
    return tokens.map((token) => {
      if (token.type === "softbreak" || token.type === "hardbreak") {
        return " ";
      }
      return token.type === "image" ? plainText(token.children) : token.content;
    }).join("");
  }

  function renderCellStart(tokens, index) {
    const align = tokens[index].attrGet("style")?.match(/right|center/)?.[0];
    return `<${tokens[index].tag}${align ? ` class="mv-align-${align}"` : ""}>`;
  }

  function renderCalloutStart(tokens, index) {
    const { expanded, foldable, type } = tokens[index].meta;
    const title = foldable
      ? `<button class="mv-callout-title" type="button" data-callout-toggle aria-expanded="${expanded}">`
      : '<div class="mv-callout-title">';
    return `
      <aside class="mv-callout mv-callout-${type}" data-callout="${type}">
        ${title}
          <span class="mv-callout-marker" aria-hidden="true"></span>
          <span class="mv-callout-title-text">`;
  }

  function renderCalloutBody(tokens, index) {
    const { expanded, foldable } = tokens[index].meta;
    return `</span>
        ${foldable ? '<span class="mv-callout-chevron" aria-hidden="true"></span></button>' : "</div>"}
        <div class="mv-callout-body"${expanded ? "" : " hidden"}>`;
  }

  function renderFootnoteReference({ footnote, id }) {
    return `<sup class="mv-footnote-ref" id="${id}"><a href="#fn-${footnote.id}" role="doc-noteref" aria-label="Footnote ${footnote.index}">${footnote.index}</a></sup>`;
  }

  function renderProperties(properties) {
    const rows = properties.map(({ key, value }) => `
      <div class="mv-property-row">
        <dt>${escapeHtml(key)}</dt>
        <dd>${renderPropertyValue(value)}</dd>
      </div>
    `).join("");

    return `
      <section class="mv-properties" aria-label="Note properties">
        <p class="mv-properties-title">Properties</p>
        <dl>${rows}</dl>
      </section>
    `;
  }

  function renderPropertyValue(value) {
    if (Array.isArray(value)) {
      return `<ul class="mv-property-list">${value.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
    }
    if (typeof value === "boolean") {
      return `<span class="mv-property-boolean" data-value="${value}">${value ? "Yes" : "No"}</span>`;
    }
    if (typeof value === "number") {
      return `<span class="mv-property-number">${value}</span>`;
    }
    if (/^\d{4}-\d{2}-\d{2}(?:T[^\s]+)?$/.test(value)) {
      return `<time datetime="${escapeHtml(value)}">${escapeHtml(value)}</time>`;
    }
    return escapeHtml(value);
  }

  function renderFootnotes(env) {
    const headingId = uniqueId(env.headingIds, "footnotes");
    const items = env.footnotes.map((footnote) => {
      const backLinks = footnote.references.map((referenceId, index) => `
        <a class="mv-footnote-backref" href="#${referenceId}" aria-label="Return to reference ${index + 1} for footnote ${footnote.index}">↩</a>
      `).join("");
      return `
        <li id="fn-${footnote.id}">
          ${md.renderer.render(footnote.tokens, md.options, env).trimEnd()}
          ${backLinks ? `<span class="mv-footnote-backrefs">${backLinks}</span>` : ""}
        </li>
      `;
    }).join("");

    return `
      <section class="mv-footnotes" role="doc-endnotes" aria-label="Footnotes">
        <h2 id="${headingId}">Footnotes</h2>
        <ol>${items}</ol>
      </section>
    `;
  }

  const LANGUAGE_ALIASES = {
    bash: "shell",
    cjs: "javascript",
    html: "markup",
    js: "javascript",
    jsonc: "json",
    jsx: "javascript",
    md: "markdown",
    mjs: "javascript",
    py: "python",
    sh: "shell",
    ts: "typescript",
    tsx: "typescript",
    xhtml: "markup",
    xml: "markup",
    yml: "yaml"
  };

  const LANGUAGE_LABELS = {
    css: "CSS",
    javascript: "JavaScript",
    json: "JSON",
    markdown: "Markdown",
    markup: "HTML",
    python: "Python",
    shell: "Shell",
    sql: "SQL",
    text: "Plain text",
    typescript: "TypeScript",
    yaml: "YAML"
  };

  const TOKEN_RULES = {
    javascript: languageRules(
      /^(?:break|case|catch|class|const|continue|debugger|default|delete|do|else|export|extends|finally|for|from|function|get|if|import|in|instanceof|let|new|of|return|set|static|super|switch|this|throw|try|typeof|var|void|while|with|yield)\b/,
      /^(?:true|false|null|undefined|NaN|Infinity)\b/
    ),
    typescript: languageRules(
      /^(?:abstract|as|async|await|break|case|catch|class|const|constructor|continue|declare|default|delete|do|else|enum|export|extends|finally|for|from|function|get|if|implements|import|in|infer|instanceof|interface|keyof|let|namespace|new|of|private|protected|public|readonly|return|satisfies|set|static|super|switch|this|throw|try|type|typeof|var|void|while|with|yield)\b/,
      /^(?:true|false|null|undefined|NaN|Infinity)\b/
    ),
    json: [
      { className: "property", pattern: /^"(?:\\.|[^"\\])*"(?=\s*:)/ },
      { className: "string", pattern: /^"(?:\\.|[^"\\])*"/ },
      { className: "boolean", pattern: /^(?:true|false|null)\b/ },
      { className: "number", pattern: /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?\b/i },
      { className: "punctuation", pattern: /^[{}[\],:]/ }
    ],
    python: [
      { className: "comment", pattern: /^#.*/ },
      { className: "string", pattern: /^(?:[rubf]{0,2})(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/i },
      { className: "keyword", pattern: /^(?:and|as|assert|async|await|break|case|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|match|nonlocal|not|or|pass|raise|return|try|while|with|yield)\b/ },
      { className: "boolean", pattern: /^(?:True|False|None)\b/ },
      { className: "number", pattern: /^\b(?:0[xob][\da-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b/i },
      { className: "function", pattern: /^[A-Za-z_]\w*(?=\s*\()/ }
    ],
    shell: [
      { className: "comment", pattern: /^#.*/ },
      { className: "string", pattern: /^(?:"(?:\\.|[^"\\])*"|'[^']*')/ },
      { className: "variable", pattern: /^\$(?:[A-Za-z_]\w*|\{[^}]+\})/ },
      { className: "keyword", pattern: /^(?:case|do|done|elif|else|esac|fi|for|function|if|in|select|then|time|until|while)\b/ },
      { className: "number", pattern: /^\b\d+(?:\.\d+)?\b/ }
    ],
    sql: [
      { className: "comment", pattern: /^(?:--.*|\/\*[\s\S]*?\*\/)/ },
      { className: "string", pattern: /^(?:'(?:''|[^'])*'|"(?:""|[^"])*")/ },
      { className: "keyword", pattern: /^(?:alter|and|as|asc|begin|between|by|case|commit|create|cross|delete|desc|distinct|drop|else|end|except|exists|from|full|group|having|in|index|inner|insert|intersect|into|is|join|left|like|limit|not|null|on|or|order|outer|primary|references|right|rollback|select|set|table|then|union|unique|update|values|view|when|where|with)\b/i },
      { className: "number", pattern: /^\b\d+(?:\.\d+)?\b/ },
      { className: "function", pattern: /^[A-Za-z_]\w*(?=\s*\()/ }
    ],
    css: [
      { className: "comment", pattern: /^\/\*[\s\S]*?\*\// },
      { className: "string", pattern: /^(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/ },
      { className: "property", pattern: /^-{0,2}[A-Za-z][\w-]*(?=\s*:)/ },
      { className: "number", pattern: /^-?(?:\d*\.)?\d+(?:%|[a-z]+)?\b/i },
      { className: "selector", pattern: /^(?:[#.][A-Za-z_][\w-]*|@[A-Za-z-]+)/ },
      { className: "punctuation", pattern: /^[{}():;,]/ }
    ],
    markup: [
      { className: "comment", pattern: /^<!--[\s\S]*?-->/ },
      { className: "doctype", pattern: /^<!DOCTYPE[^>]*>/i },
      { className: "tag", pattern: /^<\/?[A-Za-z][^>]*>/ },
      { className: "entity", pattern: /^&(?:#\d+|#x[\da-f]+|[a-z]+);/i }
    ],
    markdown: [
      { className: "heading", pattern: /^#{1,6}(?=\s)/ },
      { className: "quote", pattern: /^>+(?=\s?)/ },
      { className: "list", pattern: /^(?:[-+*]|\d+\.)(?=\s)/ },
      { className: "code", pattern: /^`{1,3}[^`]*`{1,3}/ },
      { className: "strong", pattern: /^(?:\*\*[^*]+\*\*|__[^_]+__)/ },
      { className: "link", pattern: /^!?\[[^\]]*\]\([^)]+\)/ }
    ],
    yaml: [
      { className: "comment", pattern: /^#.*/ },
      { className: "string", pattern: /^(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*')/ },
      { className: "property", pattern: /^[A-Za-z0-9_.-]+(?=\s*:)/ },
      { className: "boolean", pattern: /^(?:true|false|null|yes|no|on|off)\b/i },
      { className: "number", pattern: /^-?\b\d+(?:\.\d+)?\b/ },
      { className: "punctuation", pattern: /^(?:---|\.\.\.|[-[\]{},>|])/ }
    ]
  };

  function languageRules(keywordPattern, booleanPattern) {
    return [
      { className: "comment", pattern: /^(?:\/\/.*|\/\*[\s\S]*?\*\/)/ },
      { className: "string", pattern: /^(?:`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/ },
      { className: "keyword", pattern: keywordPattern },
      { className: "boolean", pattern: booleanPattern },
      { className: "number", pattern: /^\b(?:0[xob][\da-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)n?\b/i },
      { className: "function", pattern: /^[A-Za-z_$][\w$]*(?=\s*\()/ }
    ];
  }

  function renderCodeBlock(code, rawLanguage) {
    const language = normalizeCodeLanguage(rawLanguage);
    const rules = TOKEN_RULES[language] || [];
    const highlightedLines = String(code).split("\n").map((line) => {
      return `<span class="mv-code-line">${highlightCodeLine(line, rules)}</span>`;
    }).join("\n");

    return `
      <div class="mv-code-block" data-code-language="${language}">
        <div class="mv-code-toolbar">
          <span class="mv-code-language">${LANGUAGE_LABELS[language] || calloutTitle(language)}</span>
          <button class="mv-code-copy" type="button" data-code-copy aria-live="polite">Copy</button>
        </div>
        <pre><code class="language-${language} mv-code-lines">${highlightedLines}</code></pre>
      </div>
    `;
  }

  function normalizeCodeLanguage(rawLanguage) {
    const sanitized = String(rawLanguage || "text").toLowerCase().replace(/[^a-z0-9_+-]/g, "");
    return LANGUAGE_ALIASES[sanitized] || sanitized || "text";
  }

  function highlightCodeLine(line, rules) {
    let html = "";
    let index = 0;

    while (index < line.length) {
      let token = null;
      for (const rule of rules) {
        const match = line.slice(index).match(rule.pattern);
        if (match?.[0]) {
          token = { className: rule.className, value: match[0] };
          break;
        }
      }

      if (token) {
        html += `<span class="mv-token mv-token-${token.className}">${escapeHtml(token.value)}</span>`;
        index += token.value.length;
      } else {
        html += escapeHtml(line[index]);
        index += 1;
      }
    }

    return html;
  }

  function normalizeCalloutType(value) {
    const type = value.toLowerCase();
    const aliases = {
      summary: "abstract",
      tldr: "abstract",
      hint: "tip",
      important: "tip",
      check: "success",
      done: "success",
      help: "question",
      faq: "question",
      caution: "warning",
      attention: "warning",
      fail: "failure",
      missing: "failure",
      error: "danger",
      cite: "quote"
    };
    const normalized = aliases[type] || type;
    const supported = new Set([
      "note", "abstract", "info", "todo", "tip", "success", "question",
      "warning", "failure", "danger", "bug", "example", "quote", "private"
    ]);
    return supported.has(normalized) ? normalized : "note";
  }

  function calloutTitle(type) {
    return type.charAt(0).toUpperCase() + type.slice(1);
  }

  function renderMath(expression, display) {
    const parser = {
      index: 0,
      source: String(expression).trim()
    };
    const body = parseMathSequence(parser, false);
    const wrapper = display ? "div" : "span";
    const className = display ? "mv-math-display" : "mv-math-inline";
    const displayAttribute = display ? ' display="block"' : "";
    return `<${wrapper} class="${className}" role="math"><math xmlns="http://www.w3.org/1998/Math/MathML"${displayAttribute} aria-label="${escapeHtml(parser.source)}"><mrow>${body}</mrow></math></${wrapper}>`;
  }

  function parseMathSequence(parser, stopAtBrace) {
    const nodes = [];

    while (parser.index < parser.source.length) {
      skipMathWhitespace(parser);
      if (stopAtBrace && parser.source[parser.index] === "}") {
        parser.index += 1;
        break;
      }
      if (parser.index >= parser.source.length) {
        break;
      }

      let base = parseMathAtom(parser);
      if (!base) {
        continue;
      }
      let subscript = "";
      let superscript = "";
      while (parser.source[parser.index] === "_" || parser.source[parser.index] === "^") {
        const operator = parser.source[parser.index];
        parser.index += 1;
        const script = parseMathScript(parser);
        if (operator === "_") {
          subscript = script;
        } else {
          superscript = script;
        }
      }
      if (subscript && superscript) {
        base = `<msubsup>${base}${subscript}${superscript}</msubsup>`;
      } else if (subscript) {
        base = `<msub>${base}${subscript}</msub>`;
      } else if (superscript) {
        base = `<msup>${base}${superscript}</msup>`;
      }
      nodes.push(base);
    }

    return nodes.join("");
  }

  function parseMathScript(parser) {
    skipMathWhitespace(parser);
    if (parser.source[parser.index] === "{") {
      parser.index += 1;
      return `<mrow>${parseMathSequence(parser, true)}</mrow>`;
    }
    return parseMathAtom(parser);
  }

  function parseMathAtom(parser) {
    const character = parser.source[parser.index];
    if (!character) {
      return "";
    }
    if (character === "{") {
      parser.index += 1;
      return `<mrow>${parseMathSequence(parser, true)}</mrow>`;
    }
    if (character === "\\") {
      return parseMathCommand(parser);
    }
    if (/\d/.test(character)) {
      const number = parser.source.slice(parser.index).match(/^\d+(?:\.\d+)?/)[0];
      parser.index += number.length;
      return `<mn>${number}</mn>`;
    }
    if (/\p{L}/u.test(character)) {
      parser.index += 1;
      return `<mi>${escapeHtml(character)}</mi>`;
    }

    parser.index += 1;
    return `<mo>${escapeHtml(character)}</mo>`;
  }

  function parseMathCommand(parser) {
    parser.index += 1;
    const commandMatch = parser.source.slice(parser.index).match(/^[A-Za-z]+/);
    if (!commandMatch) {
      const escapedCharacter = parser.source[parser.index] || "";
      parser.index += escapedCharacter ? 1 : 0;
      return escapedCharacter ? `<mo>${escapeHtml(escapedCharacter)}</mo>` : "";
    }

    const command = commandMatch[0];
    parser.index += command.length;
    if (command === "frac") {
      const numerator = parseMathArgument(parser);
      const denominator = parseMathArgument(parser);
      return `<mfrac><mrow>${numerator}</mrow><mrow>${denominator}</mrow></mfrac>`;
    }
    if (command === "sqrt") {
      return `<msqrt>${parseMathArgument(parser)}</msqrt>`;
    }

    const greekLetters = {
      alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ",
      eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ",
      nu: "ν", xi: "ξ", omicron: "ο", pi: "π", rho: "ρ", sigma: "σ",
      tau: "τ", upsilon: "υ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
      Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
      Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω"
    };
    if (greekLetters[command]) {
      return `<mi>${greekLetters[command]}</mi>`;
    }

    const operators = {
      approx: "≈", cdot: "·", ge: "≥", geq: "≥", in: "∈", infty: "∞",
      le: "≤", leq: "≤", mid: "|", mp: "∓", neq: "≠", notin: "∉",
      partial: "∂", pm: "±", prod: "∏", sum: "∑", times: "×", to: "→"
    };
    if (operators[command]) {
      return `<mo>${operators[command]}</mo>`;
    }

    return `<mtext>\\${escapeHtml(command)}</mtext>`;
  }

  function parseMathArgument(parser) {
    skipMathWhitespace(parser);
    if (parser.source[parser.index] === "{") {
      parser.index += 1;
      return parseMathSequence(parser, true);
    }
    return parseMathAtom(parser);
  }

  function skipMathWhitespace(parser) {
    while (/\s/.test(parser.source[parser.index] || "")) {
      parser.index += 1;
    }
  }

  function safeUrl(value, baseUrl, normalizeLine = false) {
    const raw = value.trim();
    try {
      const relativeLine = normalizeLine && /^file:/i.test(baseUrl) && /^[^/:]+\.(?:md|markdown|mdown|mkd):[1-9]\d*$/i.test(raw);
      const url = new URL(relativeLine ? `./${raw}` : raw, baseUrl);
      // Editor-style file.md:123 references must not become literal filenames.
      if (normalizeLine && url.protocol === "file:" && !url.hash && !url.search) {
        const line = url.pathname.match(/\.(?:md|markdown|mdown|mkd):([1-9]\d*)$/i);
        if (line) {
          url.pathname = url.pathname.slice(0, -line[1].length - 1);
          url.hash = `L${line[1]}`;
        }
      }
      if (["http:", "https:", "mailto:", "file:"].includes(url.protocol)) {
        return escapeHtml(url.href);
      }
    } catch {
      return "";
    }
    return "";
  }

  function slugify(value) {
    return escapeHtml(String(value).toLowerCase()
      .replace(/`([^`]+)`/g, "$1")
      .replace(/[^\p{L}\p{N}\p{M}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-"));
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  return {
    extractFrontmatter,
    renderMarkdown
  };
});
