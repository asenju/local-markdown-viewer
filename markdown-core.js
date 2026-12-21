(function (root, factory) {
  "use strict";

  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MarkdownViewerCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function renderMarkdown(markdown, options = {}) {
    const frontmatter = extractFrontmatter(markdown);
    const footnoteData = extractFootnotes(frontmatter.body);
    const state = {
      baseUrl: options.baseUrl || "file:///",
      footnoteRefCounts: new Map(),
      footnotes: footnoteData.footnotes,
      headingIds: new Map()
    };
    const sections = [];

    if (frontmatter.properties.length) {
      sections.push(renderProperties(frontmatter.properties));
    }
    sections.push(renderBlocks(footnoteData.body, state));
    if (state.footnotes.length) {
      sections.push(renderFootnotes(state));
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

  function extractFootnotes(markdown) {
    const lines = String(markdown).replace(/\r\n?/g, "\n").split("\n");
    const bodyLines = [];
    const footnotes = [];
    const usedIds = new Map();
    let activeFence = null;
    let index = 0;

    while (index < lines.length) {
      const line = lines[index];
      const fence = matchFenceStart(line);
      if (fence && !activeFence) {
        activeFence = fence;
        bodyLines.push(line);
        index += 1;
        continue;
      }

      if (activeFence && isFenceClose(line, activeFence)) {
        activeFence = null;
        bodyLines.push(line);
        index += 1;
        continue;
      }

      const definition = !activeFence && line.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
      if (!definition) {
        bodyLines.push(line);
        index += 1;
        continue;
      }

      const content = [definition[2]];
      index += 1;
      while (index < lines.length) {
        const continuation = lines[index].match(/^(?: {2,}|\t)(.*)$/);
        if (!continuation) {
          break;
        }
        content.push(continuation[1]);
        index += 1;
      }

      const label = definition[1].trim();
      const baseId = slugify(label) || "note";
      const duplicateCount = usedIds.get(baseId) || 0;
      usedIds.set(baseId, duplicateCount + 1);
      footnotes.push({
        content: content.join("\n"),
        id: duplicateCount ? `${baseId}-${duplicateCount + 1}` : baseId,
        index: footnotes.length + 1,
        label,
        references: []
      });
      bodyLines.push("");
    }

    return { body: bodyLines.join("\n"), footnotes };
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

  function renderFootnotes(state) {
    const headingBaseId = "footnotes";
    const duplicateCount = state.headingIds.get(headingBaseId) || 0;
    state.headingIds.set(headingBaseId, duplicateCount + 1);
    const headingId = duplicateCount ? `${headingBaseId}-${duplicateCount + 1}` : headingBaseId;
    const items = state.footnotes.map((footnote) => {
      const backLinks = footnote.references.map((referenceId, index) => `
        <a class="mv-footnote-backref" href="#${referenceId}" aria-label="Return to reference ${index + 1} for footnote ${footnote.index}">↩</a>
      `).join("");
      return `
        <li id="fn-${footnote.id}">
          ${renderBlocks(footnote.content, state)}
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

  function renderBlocks(markdown, state) {
    const lines = String(markdown).replace(/\r\n?/g, "\n").split("\n");
    const blocks = [];
    let index = 0;

    while (index < lines.length) {
      const line = lines[index];

      if (!line.trim()) {
        index += 1;
        continue;
      }

      const fence = matchFenceStart(line);
      if (fence) {
        const codeLines = [];
        index += 1;
        while (index < lines.length && !isFenceClose(lines[index], fence)) {
          codeLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) {
          index += 1;
        }
        blocks.push(renderCodeBlock(codeLines.join("\n"), fence.language));
        continue;
      }

      const setext = lines[index + 1]?.match(/^\s*(=+|-+)\s*$/);
      if (setext && line.trim() && !isBlockBoundary(lines, index)) {
        const level = setext[1][0] === "=" ? 1 : 2;
        const title = line.trim();
        const baseId = slugify(title) || "section";
        const duplicateCount = state.headingIds.get(baseId) || 0;
        state.headingIds.set(baseId, duplicateCount + 1);
        const id = duplicateCount ? `${baseId}-${duplicateCount + 1}` : baseId;
        blocks.push(`<h${level} id="${id}">${renderInline(title, state)}</h${level}>`);
        index += 2;
        continue;
      }

      const displayMath = extractDisplayMath(lines, index);
      if (displayMath) {
        blocks.push(renderMath(displayMath.expression, true));
        index = displayMath.nextIndex;
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = heading[1].length;
        const baseId = slugify(heading[2]) || "section";
        const duplicateCount = state.headingIds.get(baseId) || 0;
        state.headingIds.set(baseId, duplicateCount + 1);
        const id = duplicateCount ? `${baseId}-${duplicateCount + 1}` : baseId;
        blocks.push(`<h${level} id="${id}">${renderInline(heading[2], state)}</h${level}>`);
        index += 1;
        continue;
      }

      if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
        blocks.push("<hr>");
        index += 1;
        continue;
      }

      if (isTableStart(lines, index)) {
        const tableRows = [lines[index]];
        const alignments = parseTableAlignments(lines[index + 1]);
        index += 2;
        while (index < lines.length && isTableRow(lines[index])) {
          tableRows.push(lines[index]);
          index += 1;
        }
        blocks.push(renderTable(tableRows, state, alignments));
        continue;
      }

      if (/^\s{0,3}>\s?/.test(line)) {
        const quoteLines = [];
        while (index < lines.length && /^\s{0,3}>\s?/.test(lines[index])) {
          quoteLines.push(lines[index].replace(/^\s{0,3}>\s?/, ""));
          index += 1;
        }
        blocks.push(renderBlockquote(quoteLines, state));
        continue;
      }

      if (isListItem(line)) {
        const listLines = [];
        const ordered = /^\s{0,3}\d+\.\s+/.test(line);
        while (index < lines.length && isListItem(lines[index])) {
          listLines.push(lines[index]);
          index += 1;
        }
        blocks.push(renderList(listLines, ordered, state));
        continue;
      }

      const paragraphLines = [line];
      index += 1;
      while (index < lines.length && lines[index].trim() && !isBlockBoundary(lines, index)) {
        paragraphLines.push(lines[index]);
        index += 1;
      }
      blocks.push(`<p>${renderParagraphLines(paragraphLines, state)}</p>`);
    }

    return blocks.join("\n");
  }

  function matchFenceStart(line) {
    const match = String(line).match(/^\s*(`{3,}|~{3,})(\S*)\s*$/);
    if (!match) {
      return null;
    }
    return {
      character: match[1][0],
      length: match[1].length,
      language: match[2]
    };
  }

  function isFenceClose(line, fence) {
    return new RegExp(`^\\s*${fence.character}{${fence.length},}\\s*$`).test(line);
  }

  function renderParagraphLines(lines, state) {
    return lines.map((line, index) => {
      const hardBreak = / {2,}$/.test(line) || /\\$/.test(line);
      const content = line.replace(/ {2,}$/, "").replace(/\\$/, "").trim();
      const separator = index === lines.length - 1 ? "" : hardBreak ? "<br>" : " ";
      return `${renderInline(content, state)}${separator}`;
    }).join("");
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

  function renderBlockquote(lines, state) {
    const callout = lines[0]?.match(/^\[!([A-Za-z0-9_-]+)\]([+-])?\s*(.*)$/);
    if (!callout) {
      return `<blockquote>${renderBlocks(lines.join("\n"), state)}</blockquote>`;
    }

    const type = normalizeCalloutType(callout[1]);
    const foldState = callout[2] || "";
    const expanded = foldState !== "-";
    const title = callout[3] || calloutTitle(type);
    const body = renderBlocks(lines.slice(1).join("\n"), state);
    const titleHtml = `
      <span class="mv-callout-marker" aria-hidden="true"></span>
      <span class="mv-callout-title-text">${renderInline(title, state)}</span>
      ${foldState ? '<span class="mv-callout-chevron" aria-hidden="true"></span>' : ""}
    `;
    const header = foldState ? `
      <button class="mv-callout-title" type="button" data-callout-toggle aria-expanded="${expanded}">
        ${titleHtml}
      </button>
    ` : `<div class="mv-callout-title">${titleHtml}</div>`;
    const hidden = expanded ? "" : " hidden";

    return `
      <aside class="mv-callout mv-callout-${type}" data-callout="${type}">
        ${header}
        <div class="mv-callout-body"${hidden}>${body}</div>
      </aside>
    `;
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

  function isBlockBoundary(lines, index) {
    const line = lines[index];
    return Boolean(matchFenceStart(line)) ||
      /^\s*\\\[/.test(line) ||
      /^(#{1,6})\s+/.test(line) ||
      /^\s{0,3}>/.test(line) ||
      /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line) ||
      isListItem(line) ||
      isTableStart(lines, index);
  }

  function extractDisplayMath(lines, startIndex) {
    const firstLine = lines[startIndex].trim();
    if (!firstLine.startsWith("\\[")) {
      return null;
    }

    const expressionLines = [];
    let index = startIndex;
    let remainder = firstLine.slice(2);
    while (index < lines.length) {
      const closingMatch = remainder.match(/^(.*?)\\\]\s*$/);
      if (closingMatch) {
        expressionLines.push(closingMatch[1]);
        return {
          expression: expressionLines.join("\n").trim(),
          nextIndex: index + 1
        };
      }
      expressionLines.push(remainder);
      index += 1;
      remainder = lines[index] || "";
    }

    return null;
  }

  function isListItem(line) {
    return /^\s{0,3}(?:[-+*]|\d+\.)\s+/.test(line);
  }

  function renderList(lines, ordered, state) {
    const tag = ordered ? "ol" : "ul";
    const items = lines.map((line) => {
      let text = line.replace(/^\s{0,3}(?:[-+*]|\d+\.)\s+/, "");
      const task = text.match(/^\[([ xX])\]\s+(.+)$/);
      if (task) {
        const checked = task[1].toLowerCase() === "x" ? " checked" : "";
        text = `<input type="checkbox" disabled${checked}> ${renderInline(task[2], state)}`;
      } else {
        text = renderInline(text, state);
      }
      return `<li>${text}</li>`;
    });
    return `<${tag}>${items.join("")}</${tag}>`;
  }

  function isTableStart(lines, index) {
    return isTableRow(lines[index]) && Boolean(lines[index + 1]?.match(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/));
  }

  function isTableRow(line) {
    return typeof line === "string" && line.includes("|") && line.trim().length > 1;
  }

  // ":---" left, "---:" right, ":---:" center; plain "---" keeps the default.
  function parseTableAlignments(separator) {
    return splitTableRow(separator || "").map((cell) => {
      const left = cell.startsWith(":");
      const right = cell.endsWith(":");
      if (left && right) return "center";
      if (right) return "right";
      return "";
    });
  }

  function renderTable(rows, state, alignments = []) {
    const headerCells = splitTableRow(rows[0]);
    const bodyRows = rows.slice(1).map(splitTableRow);
    const align = (index) => (alignments[index] ? ` class="mv-align-${alignments[index]}"` : "");
    return `
      <div class="mv-table-wrap">
        <table>
          <thead><tr>${headerCells.map((cell, i) => `<th${align(i)}>${renderInline(cell, state)}</th>`).join("")}</tr></thead>
          <tbody>${bodyRows.map((row) => `<tr>${row.map((cell, i) => `<td${align(i)}>${renderInline(cell, state)}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>
      </div>
    `;
  }

  function splitTableRow(row) {
    return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
  }

  function renderInline(text, state) {
    // Each finished piece of HTML is set aside behind a \u0000 placeholder and
    // put back at the end, so no later pattern can match inside a tag.
    const pieces = [];
    const setAside = (markup, plainText = "") => `\u0000${pieces.push({ markup, plainText }) - 1}\u0000`;
    const putBack = (value, pick) => value.replace(/\u0000(\d+)\u0000/g, (_, index) => pick(pieces[index]));

    let html = text.replace(/\u0000/g, "\uFFFD");
    html = html.replace(/`([^`]+)`/g, (_, code) => setAside(`<code>${escapeHtml(code)}</code>`, code));
    html = html.replace(/\\\((.+?)\\\)/g, (_, expression) => {
      const source = putBack(expression, (piece) => piece.plainText);
      return setAside(renderMath(source, false), source);
    });

    html = escapeHtml(html);
    html = html.replace(/!\[([^\]]*)\]\(([^)\s\u0000]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (match, alt, src) => {
      const safeSrc = safeUrl(src, state.baseUrl);
      const altText = putBack(alt, (piece) => escapeHtml(piece.plainText));
      return safeSrc ? setAside(`<img src="${safeSrc}" alt="${altText}">`) : match;
    });
    html = html.replace(/\[([^\]]+)\]\((?:&lt;([^\n\u0000]*?)&gt;|([^)\s\u0000]+))(?:\s+&quot;[^&]*&quot;)?\)/g, (_, label, bracketHref, href) => {
      const safeHref = safeUrl(bracketHref ?? href, state.baseUrl, true);
      return safeHref ? `${setAside(`<a href="${safeHref}">`)}${label}${setAside("</a>")}` : label;
    });
    html = html.replace(/(^|[\s(])((?:https?:\/\/|file:\/\/)[^\s<)\u0000]+)/g, (_, prefix, rawUrl) => {
      const [url, trailing] = splitTrailingPunctuation(rawUrl);
      const safeHref = safeUrl(url, state.baseUrl);
      return safeHref ? `${prefix}${setAside(`<a href="${safeHref}">${url}</a>`)}${trailing}` : `${prefix}${rawUrl}`;
    });
    html = html.replace(/\[\^([^\]]+)\]/g, (match, label) => {
      const reference = renderFootnoteReference(label, state);
      return reference ? setAside(reference) : match;
    });
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    // Underscores inside a word, as in snake_case_name, are not emphasis.
    html = html.replace(/(^|[^\p{L}\p{N}_])__([^_]+)__(?![\p{L}\p{N}_])/gu, "$1<strong>$2</strong>");
    html = html.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    html = html.replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, "$1<em>$2</em>");
    html = html.replace(/(^|[^\p{L}\p{N}_])_([^_\s][^_]*?)_(?![\p{L}\p{N}_])/gu, "$1<em>$2</em>");

    return putBack(html, (piece) => piece.markup);
  }

  // Sentence punctuation after a bare URL stays outside the link, so
  // "https://example.com." links to example.com. Closing emphasis marks such as
  // ** stay outside too. Escaped entities such as
  // &amp; keep their semicolon, and closing brackets are stripped only when
  // the URL has no matching opener.
  function splitTrailingPunctuation(url) {
    let end = url.length;
    while (end > 0) {
      const head = url.slice(0, end);
      const ch = head[end - 1];
      if (ch === ";" && /&(?:[a-z]+|#\d+);$/i.test(head)) {
        break;
      }
      if (".,;:!?*_~".includes(ch)) {
        end -= 1;
        continue;
      }
      if (ch === ")" || ch === "]") {
        const opener = ch === ")" ? "(" : "[";
        if (head.split(ch).length > head.split(opener).length) {
          end -= 1;
          continue;
        }
      }
      break;
    }
    return [url.slice(0, end), url.slice(end)];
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

  function renderFootnoteReference(label, state) {
    const footnote = state.footnotes.find((candidate) => candidate.label === label.trim());
    if (!footnote) {
      return "";
    }

    const count = (state.footnoteRefCounts.get(footnote.id) || 0) + 1;
    state.footnoteRefCounts.set(footnote.id, count);
    const referenceId = count === 1 ? `fnref-${footnote.id}` : `fnref-${footnote.id}-${count}`;
    footnote.references.push(referenceId);
    return `<sup class="mv-footnote-ref" id="${referenceId}"><a href="#fn-${footnote.id}" role="doc-noteref" aria-label="Footnote ${footnote.index}">${footnote.index}</a></sup>`;
  }

  function safeUrl(value, baseUrl, normalizeLine = false) {
    const raw = value.replace(/&amp;/g, "&").trim();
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
    extractFootnotes,
    renderMarkdown
  };
});
