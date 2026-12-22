(function () {
  "use strict";

  const ICONS = {
    close: `
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="m5.5 5.5 9 9m0-9-9 9" />
      </svg>
    `,
    link: `
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M8.25 11.75 6.5 13.5a2.475 2.475 0 0 1-3.5-3.5l2.25-2.25a2.475 2.475 0 0 1 3.5 0" />
        <path d="m11.75 8.25 1.75-1.75A2.475 2.475 0 0 1 17 10l-2.25 2.25a2.475 2.475 0 0 1-3.5 0" />
        <path d="m7.5 12.5 5-5" />
      </svg>
    `,
    up: `
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="m5 11.5 5-5 5 5M10 7v7" />
      </svg>
    `
  };

  if (document.documentElement.dataset.markdownViewer === "ready") {
    return;
  }

  const markdownCore = window.MarkdownViewerCore;
  const viewerUtils = window.MarkdownViewerUtils;
  if (!markdownCore?.renderMarkdown || !viewerUtils?.isMarkdownFile) {
    console.error("Local Markdown Viewer could not load its renderer and utilities.");
    return;
  }
  if (!viewerUtils.isMarkdownFile(window.location.href)) {
    return;
  }

  const sourceNode = document.body && (document.body.querySelector("pre") || document.body);
  let markdownSource = sourceNode?.textContent || "";
  const { normalizePreferences, DEFAULT_PREFERENCES: defaultPreferences, stepSearchIndex } = viewerUtils;

  document.documentElement.dataset.markdownViewer = "ready";

  const app = document.createElement("main");
  app.className = "mv-shell";

  const toolbar = document.createElement("div");
  toolbar.className = "mv-toolbar";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Markdown viewer controls");
  toolbar.innerHTML = `
    <span class="mv-refresh-status" role="status" data-refresh-status></span>
    <button class="mv-button mv-button-active" type="button" data-view="rendered" aria-pressed="true">Rendered</button>
    <button class="mv-button" type="button" data-view="source" aria-pressed="false">Markdown</button>
    <button class="mv-button" type="button" data-toc-toggle aria-expanded="true" aria-controls="mv-toc">Contents</button>
    <button class="mv-button" type="button" data-search-toggle aria-expanded="false" aria-controls="mv-search">Find</button>
    <button class="mv-button" type="button" data-preferences-toggle aria-expanded="false" aria-controls="mv-preferences">Reader</button>
    <button class="mv-button" type="button" data-copy aria-live="polite">Copy</button>
  `;

  const preferencesPanel = document.createElement("div");
  preferencesPanel.className = "mv-panel mv-preferences-panel";
  preferencesPanel.id = "mv-preferences";
  preferencesPanel.hidden = true;
  preferencesPanel.setAttribute("role", "dialog");
  preferencesPanel.setAttribute("aria-label", "Reader settings");
  preferencesPanel.innerHTML = `
    <div class="mv-panel-heading">
      <p>Reader settings</p>
      <button class="mv-panel-close" type="button" data-settings-close aria-label="Close reader settings">Done</button>
    </div>
    <label class="mv-setting-row">
      <span>Theme</span>
      <select data-preference="theme">
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
    <label class="mv-setting-row">
      <span>Text size</span>
      <select data-preference="textSize">
        <option value="small">Small</option>
        <option value="default">Default</option>
        <option value="large">Large</option>
      </select>
    </label>
    <label class="mv-setting-row">
      <span>Page width</span>
      <select data-preference="width">
        <option value="standard">Standard</option>
        <option value="wide">Wide</option>
      </select>
    </label>
    <label class="mv-setting-row mv-refresh-setting">
      <span>
        <span id="mv-refresh-label">Auto-refresh</span>
        <small id="mv-refresh-help">Check for edits while this tab is visible.</small>
      </span>
      <input class="mv-switch" type="checkbox" role="switch" data-preference="autoRefresh"
        aria-labelledby="mv-refresh-label" aria-describedby="mv-refresh-help">
    </label>
    <button class="mv-panel-action" type="button" data-focus-toggle aria-pressed="false">Focus mode</button>
  `;
  toolbar.append(preferencesPanel);

  const searchPanel = document.createElement("div");
  searchPanel.className = "mv-panel mv-search-panel";
  searchPanel.id = "mv-search";
  searchPanel.hidden = true;
  searchPanel.setAttribute("role", "search");
  searchPanel.innerHTML = `
    <div class="mv-search-row">
      <label class="mv-search-input-label" for="mv-search-input">Find in note</label>
      <button class="mv-panel-close" type="button" data-search-close aria-label="Close search">Close</button>
    </div>
    <div class="mv-search-controls">
      <input id="mv-search-input" type="search" data-search-input autocomplete="off" spellcheck="false" placeholder="Search this note">
      <span class="mv-search-status" data-search-status aria-live="polite">Type to search</span>
      <button class="mv-search-step" type="button" data-search-prev aria-label="Previous match">↑</button>
      <button class="mv-search-step" type="button" data-search-next aria-label="Next match">↓</button>
    </div>
  `;
  toolbar.append(searchPanel);

  const header = document.createElement("header");
  header.className = "mv-file-header";

  const fileName = decodeURIComponent(window.location.pathname.split("/").pop() || "Markdown file");
  const filePath = decodeURIComponent(window.location.pathname || "");
  const rendered = document.createElement("article");
  rendered.className = "mv-document";
  const source = document.createElement("pre");
  source.className = "mv-source";
  source.hidden = true;

  let headings = [];
  let hasTableOfContents = false;

  let preferences = normalizePreferences(defaultPreferences);
  let focusMode = false;
  const searchState = {
    query: "",
    matches: [],
    activeIndex: -1,
    activeShown: false
  };

  const layout = document.createElement("div");
  layout.className = "mv-layout";

  const toc = document.createElement("aside");
  toc.className = "mv-toc";
  toc.id = "mv-toc";
  toc.setAttribute("aria-label", "Table of contents");
  const tocBackdrop = document.createElement("button");
  tocBackdrop.className = "mv-toc-backdrop";
  tocBackdrop.type = "button";
  tocBackdrop.tabIndex = -1;
  tocBackdrop.setAttribute("aria-label", "Close table of contents");
  tocBackdrop.setAttribute("data-toc-close", "");

  const progress = document.createElement("div");
  progress.className = "mv-progress";
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-label", "Reading progress");
  progress.setAttribute("aria-valuemin", "0");
  progress.setAttribute("aria-valuemax", "100");
  progress.innerHTML = '<span class="mv-progress-bar"></span><span class="mv-progress-label" aria-hidden="true">0% read</span>';
  const progressLabel = progress.querySelector(".mv-progress-label");

  const backToTop = document.createElement("button");
  backToTop.className = "mv-back-to-top";
  backToTop.type = "button";
  backToTop.setAttribute("aria-label", "Back to top");
  backToTop.innerHTML = `${ICONS.up}<span>Top</span>`;

  app.append(header, rendered, source);
  layout.append(toc, app);
  document.body.replaceChildren(progress, toolbar, tocBackdrop, layout, backToTop);

  const refreshStatus = toolbar.querySelector("[data-refresh-status]");
  const tocToggle = toolbar.querySelector("[data-toc-toggle]");
  const searchToggle = toolbar.querySelector("[data-search-toggle]");
  const preferencesToggle = toolbar.querySelector("[data-preferences-toggle]");
  const focusToggle = preferencesPanel.querySelector("[data-focus-toggle]");
  const searchInput = searchPanel.querySelector("[data-search-input]");
  const searchStatus = searchPanel.querySelector("[data-search-status]");
  const searchPrevious = searchPanel.querySelector("[data-search-prev]");
  const searchNext = searchPanel.querySelector("[data-search-next]");
  let activeTocLink = null;
  const useTocDrawer = () => window.matchMedia("(max-width: 1279px)").matches;
  let statusTimer;
  const setRefreshActive = viewerUtils.createAutoRefresh({
    read: () => chrome.runtime.sendMessage({ type: "read-file", url: window.location.href }),
    getText: () => markdownSource,
    onChange: refreshDocument,
    onWaiting: (waiting) => showRefreshStatus(waiting ? "File not found, waiting" : "")
  });

  renderDocument(markdownSource);
  applyPreferences(preferences);
  loadPreferences().then((storedPreferences) => {
    applyPreferences(storedPreferences);
    document.addEventListener("visibilitychange", syncAutoRefresh);
    syncAutoRefresh();
  });

  function syncAutoRefresh() {
    setRefreshActive(preferences.autoRefresh && document.visibilityState === "visible");
    if (!preferences.autoRefresh) {
      showRefreshStatus("");
    }
  }

  function showRefreshStatus(message, duration) {
    window.clearTimeout(statusTimer);
    refreshStatus.textContent = message;
    if (duration) {
      statusTimer = window.setTimeout(() => {
        refreshStatus.textContent = "";
      }, duration);
    }
  }

  function renderDocument(text) {
    rendered.innerHTML = markdownCore.renderMarkdown(text, {
      baseUrl: window.location.href
    });

    headings = Array.from(rendered.querySelectorAll("h1, h2, h3, h4, h5, h6")).map((heading) => ({
      element: heading,
      id: heading.id,
      level: Number(heading.tagName.slice(1)),
      title: heading.textContent.trim()
    }));
    addHeadingPermalinks(headings);

    markdownSource = text;
    source.textContent = text;
    const wordCount = countWords(markdownSource);
    const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));

    // A note with its own H1 keeps the file details to one line; otherwise the file name is the title.
    const documentTitle = headings.find((heading) => heading.level === 1)?.title || "";
    const fileMeta = `${wordCount.toLocaleString()} words, ${readingMinutes} min read`;
    header.classList.toggle("mv-file-header-compact", Boolean(documentTitle));
    header.innerHTML = documentTitle ? `
      <p class="mv-file-meta" title="${escapeHtml(filePath)}"><span class="mv-file-name">${escapeHtml(fileName)}</span> · ${fileMeta}</p>
    ` : `
      <p class="mv-file-kicker">Local Markdown</p>
      <h1>${escapeHtml(fileName)}</h1>
      <p class="mv-file-path">${escapeHtml(filePath)}</p>
      <p class="mv-file-meta">${fileMeta}</p>
    `;
    document.title = documentTitle || fileName.replace(/\.(md|markdown|mdown|mkd)$/i, "");
    updateTableOfContents();
  }

  function headingPositions() {
    if (rendered.hidden) return [];
    const positions = [];
    for (const { id, element } of headings) {
      const rect = element.getBoundingClientRect();
      if (rect.height) positions.push({ id, top: rect.top });
    }
    return positions;
  }

  function foldableSections() {
    const callouts = Array.from(rendered.querySelectorAll("[data-callout-toggle]"), (toggle) => {
      const callout = toggle.closest(".mv-callout");
      const body = callout.querySelector(".mv-callout-body");
      return {
        type: callout.dataset.callout,
        title: toggle.querySelector(".mv-callout-title-text").textContent,
        text: body.textContent,
        expanded: !body.hidden,
        setExpanded(expanded) {
          toggle.setAttribute("aria-expanded", String(expanded));
          body.hidden = !expanded;
        }
      };
    });
    const details = Array.from(rendered.querySelectorAll("details"), (element) => ({
      type: "details",
      title: element.querySelector("summary")?.textContent,
      text: element.textContent,
      expanded: element.open,
      setExpanded(expanded) {
        element.open = expanded;
      }
    }));
    return [...callouts, ...details];
  }

  function refreshDocument(text) {
    const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight;
    const anchor = viewerUtils.captureScrollAnchor(headingPositions(), window.scrollY, maxScroll());
    const previous = foldableSections();
    renderDocument(text);

    const current = foldableSections();
    viewerUtils.matchCalloutStates(previous, current).forEach((expanded, index) => {
      if (expanded !== undefined) current[index].setExpanded(expanded);
    });
    if (!searchPanel.hidden) {
      refreshSearchMatches(true);
    }

    const top = viewerUtils.restoreScrollPosition(anchor, headingPositions(), window.scrollY, maxScroll());
    window.scrollTo({ top, behavior: "instant" });
    updateReadingState();
    showRefreshStatus(`Updated ${new Date().toTimeString().slice(0, 8)}`, 3000);
  }

  function setPreferencesPanelOpen(open) {
    if (open) {
      setSearchPanelOpen(false, false);
    }
    preferencesPanel.hidden = !open;
    preferencesToggle.setAttribute("aria-expanded", String(open));
    if (open) {
      preferencesPanel.querySelector("select")?.focus();
    }
  }

  function setSearchPanelOpen(open, restoreFocus = true) {
    if (open) {
      setPreferencesPanelOpen(false);
    }
    searchPanel.hidden = !open;
    searchToggle.setAttribute("aria-expanded", String(open));
    if (open) {
      searchInput.focus();
      searchInput.select();
      refreshSearchMatches();
    } else {
      clearSearchHighlights();
      searchInput.value = "";
      updateSearchStatus();
      if (restoreFocus) {
        searchToggle.focus({ preventScroll: true });
      }
    }
  }

  function applyPreferences(nextPreferences) {
    preferences = normalizePreferences(nextPreferences);
    const root = document.documentElement;
    if (preferences.theme === "system") {
      root.removeAttribute("data-mv-theme");
    } else {
      root.dataset.mvTheme = preferences.theme;
    }
    document.body.dataset.mvTextSize = preferences.textSize;
    document.body.dataset.mvWidth = preferences.width;
    preferencesPanel.querySelectorAll("[data-preference]").forEach((control) => {
      const value = preferences[control.dataset.preference];
      if (control.type === "checkbox") {
        control.checked = value;
      } else {
        control.value = value;
      }
    });
  }

  function setFocusMode(enabled) {
    focusMode = Boolean(enabled);
    document.body.classList.toggle("mv-focus-mode", focusMode);
    focusToggle.setAttribute("aria-pressed", String(focusMode));
    focusToggle.textContent = focusMode ? "Exit focus mode" : "Focus mode";
  }

  function loadPreferences() {
    const storage = globalThis.chrome?.storage?.local;
    if (storage?.get) {
      return new Promise((resolve) => {
        storage.get("localMarkdownViewer.preferences", (result) => {
          resolve(normalizePreferences(result?.["localMarkdownViewer.preferences"]));
        });
      });
    }

    try {
      const stored = window.localStorage.getItem("localMarkdownViewer.preferences");
      return Promise.resolve(normalizePreferences(stored ? JSON.parse(stored) : null));
    } catch {
      return Promise.resolve(normalizePreferences(defaultPreferences));
    }
  }

  function savePreferences(nextPreferences) {
    const normalized = normalizePreferences(nextPreferences);
    const storage = globalThis.chrome?.storage?.local;
    if (storage?.set) {
      return new Promise((resolve) => {
        storage.set({ "localMarkdownViewer.preferences": normalized }, resolve);
      });
    }

    try {
      window.localStorage.setItem("localMarkdownViewer.preferences", JSON.stringify(normalized));
    } catch {
      // file:// localStorage can be unavailable; the setting still applies for this page.
    }
    return Promise.resolve();
  }

  function setTableOfContentsOpen(open) {
    const shouldOpen = hasTableOfContents && open;
    document.body.classList.toggle("mv-toc-open", shouldOpen);
    tocToggle.setAttribute("aria-expanded", String(shouldOpen));
    syncTableOfContentsAccessibility();
    if (shouldOpen) {
      window.requestAnimationFrame(scrollActiveTocLinkIntoView);
    }
  }

  function syncTableOfContentsAccessibility() {
    const exposed = document.body.classList.contains("mv-toc-open") &&
      !document.body.classList.contains("mv-source-mode");
    toc.inert = !exposed;
    toc.setAttribute("aria-hidden", String(!exposed));
  }

  toolbar.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) {
      return;
    }

    if (button.dataset.view) {
      const showSource = button.dataset.view === "source";
      rendered.hidden = showSource;
      source.hidden = !showSource;
      document.body.classList.toggle("mv-source-mode", showSource);
      tocToggle.hidden = showSource || !hasTableOfContents;
      syncTableOfContentsAccessibility();
      toolbar.querySelectorAll("[data-view]").forEach((viewButton) => {
        const isActive = viewButton === button;
        viewButton.classList.toggle("mv-button-active", isActive);
        viewButton.setAttribute("aria-pressed", String(isActive));
      });
      if (!searchPanel.hidden) {
        refreshSearchMatches();
      }
      return;
    }

    if (button.hasAttribute("data-search-toggle")) {
      setSearchPanelOpen(searchPanel.hidden);
      return;
    }

    if (button.hasAttribute("data-preferences-toggle")) {
      setPreferencesPanelOpen(preferencesPanel.hidden);
      return;
    }

    if (button.hasAttribute("data-toc-toggle")) {
      setTableOfContentsOpen(!document.body.classList.contains("mv-toc-open"));
      return;
    }

    if (button.hasAttribute("data-copy")) {
      const originalLabel = button.textContent;
      try {
        await copyToClipboard(markdownSource);
        button.textContent = "Copied";
      } catch {
        button.textContent = "Copy failed";
      } finally {
        window.setTimeout(() => {
          button.textContent = originalLabel;
        }, 1400);
      }
    }
  });

  preferencesPanel.addEventListener("change", (event) => {
    const control = event.target.closest("[data-preference]");
    if (!control) {
      return;
    }
    const value = control.type === "checkbox" ? control.checked : control.value;
    applyPreferences({ ...preferences, [control.dataset.preference]: value });
    syncAutoRefresh();
    savePreferences(preferences);
  });

  preferencesPanel.addEventListener("click", (event) => {
    if (event.target.closest("[data-settings-close]")) {
      setPreferencesPanelOpen(false);
      preferencesToggle.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest("[data-focus-toggle]")) {
      setFocusMode(!focusMode);
    }
  });

  searchInput.addEventListener("input", () => refreshSearchMatches());
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      stepActiveSearchMatch(event.shiftKey ? -1 : 1);
    }
  });
  searchPanel.addEventListener("click", (event) => {
    if (event.target.closest("[data-search-close]")) {
      setSearchPanelOpen(false);
      return;
    }
    if (event.target.closest("[data-search-prev]")) {
      stepActiveSearchMatch(-1);
    }
    if (event.target.closest("[data-search-next]")) {
      stepActiveSearchMatch(1);
    }
  });

  document.body.addEventListener("click", async (event) => {
    const tocClose = event.target.closest("[data-toc-close]");
    if (tocClose) {
      setTableOfContentsOpen(false);
      tocToggle.focus({ preventScroll: true });
      return;
    }

    const calloutToggle = event.target.closest("[data-callout-toggle]");
    if (calloutToggle) {
      const calloutBody = calloutToggle.closest(".mv-callout")?.querySelector(".mv-callout-body");
      if (calloutBody) {
        const expanded = calloutToggle.getAttribute("aria-expanded") !== "true";
        calloutToggle.setAttribute("aria-expanded", String(expanded));
        calloutBody.hidden = !expanded;
      }
      return;
    }

    const codeCopy = event.target.closest("[data-code-copy]");
    if (codeCopy) {
      const code = codeCopy.closest(".mv-code-block")?.querySelector("code");
      if (!code) {
        return;
      }
      const originalLabel = codeCopy.textContent;
      try {
        await copyToClipboard(code.textContent);
        codeCopy.textContent = "Copied";
      } catch {
        codeCopy.textContent = "Copy failed";
      } finally {
        window.setTimeout(() => {
          codeCopy.textContent = originalLabel;
        }, 1400);
      }
      return;
    }

    const headingLink = event.target.closest("[data-heading-link]");
    if (headingLink) {
      const headingId = headingLink.getAttribute("data-heading-link");
      const link = `${window.location.href.split("#")[0]}#${encodeURIComponent(headingId)}`;
      const label = headingLink.getAttribute("aria-label");
      try {
        await copyToClipboard(link);
        window.history.replaceState(null, "", `#${encodeURIComponent(headingId)}`);
        headingLink.classList.add("mv-heading-link-copied");
        headingLink.setAttribute("aria-label", "Link copied");
      } catch {
        headingLink.setAttribute("aria-label", "Could not copy link");
      } finally {
        window.setTimeout(() => {
          headingLink.classList.remove("mv-heading-link-copied");
          headingLink.setAttribute("aria-label", label);
        }, 1400);
      }
    }
  });

  toc.addEventListener("click", (event) => {
    if (event.target.closest("a") && useTocDrawer()) {
      setTableOfContentsOpen(false);
    }
  });

  backToTop.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });

  document.addEventListener("keydown", (event) => {
    const isEditable = event.target?.closest?.("input, textarea, select, [contenteditable=\"true\"]");
    const hasModifier = event.metaKey || event.ctrlKey;
    if (!isEditable && hasModifier && event.shiftKey && event.key.toLowerCase() === "f") {
      event.preventDefault();
      setSearchPanelOpen(true);
      return;
    }
    if (!isEditable && !hasModifier && event.key === "/") {
      event.preventDefault();
      setSearchPanelOpen(true);
      return;
    }
    if (!isEditable && event.altKey && event.key === "ArrowDown") {
      event.preventDefault();
      moveToHeading(1);
      return;
    }
    if (!isEditable && event.altKey && event.key === "ArrowUp") {
      event.preventDefault();
      moveToHeading(-1);
      return;
    }
    if (event.key === "Escape" && !searchPanel.hidden) {
      setSearchPanelOpen(false);
      return;
    }
    if (event.key === "Escape" && !preferencesPanel.hidden) {
      setPreferencesPanelOpen(false);
      preferencesToggle.focus({ preventScroll: true });
      return;
    }
    if (event.key === "Escape" && focusMode) {
      setFocusMode(false);
      return;
    }
    if (event.key === "Escape" &&
      document.body.classList.contains("mv-toc-open") &&
      !document.body.classList.contains("mv-source-mode")) {
      setTableOfContentsOpen(false);
      tocToggle.focus({ preventScroll: true });
    }
  });

  let scrollFrame = 0;
  function updateReadingState() {
    scrollFrame = 0;
    const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const percent = Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100));
    const roundedPercent = Math.round(percent);
    progress.style.setProperty("--mv-reading-progress", `${percent}%`);
    progress.setAttribute("aria-valuenow", String(roundedPercent));
    progress.setAttribute("aria-valuetext", `${roundedPercent}% read`);
    progressLabel.textContent = `${roundedPercent}% read`;
    backToTop.classList.toggle("mv-back-to-top-visible", window.scrollY > 520);
    document.body.classList.toggle("mv-scrolled", window.scrollY > 4);

    const atPageEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const currentHeading = atPageEnd ? headings.at(-1) : headings.reduce((active, heading) => {
      return heading.element.getBoundingClientRect().top <= 150 ? heading : active;
    }, headings[0]);
    let nextActiveTocLink = null;
    toc.querySelectorAll("a").forEach((link) => {
      const active = currentHeading && link.getAttribute("href") === `#${currentHeading.id}`;
      link.classList.toggle("mv-toc-active", Boolean(active));
      if (active) {
        nextActiveTocLink = link;
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });

    if (nextActiveTocLink !== activeTocLink) {
      activeTocLink = nextActiveTocLink;
      scrollActiveTocLinkIntoView();
    }
  }

  function scrollActiveTocLinkIntoView() {
    if (!activeTocLink ||
      !document.body.classList.contains("mv-toc-open") ||
      document.body.classList.contains("mv-source-mode")) {
      return;
    }
    activeTocLink.scrollIntoView({ block: "nearest", inline: "nearest", container: "nearest" });
  }

  function clearSearchHighlights() {
    document.querySelectorAll("mark[data-mv-search-hit]").forEach((hit) => {
      hit.replaceWith(document.createTextNode(hit.textContent || ""));
    });
    rendered.normalize();
    source.normalize();
    searchState.matches = [];
    searchState.activeIndex = -1;
  }

  // Keep links and formatting intact: each logical hit may have text in several elements.
  function findTextMatches(root, query) {
    const matches = [];
    let parts = [];
    let text = "";
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const expression = new RegExp(literal, "giu");

    function finishBlock() {
      let first = 0;
      for (const match of text.matchAll(expression)) {
        const start = match.index;
        const end = start + match[0].length;
        while (first < parts.length && parts[first].end <= start) first++;
        const pieces = [];
        for (let i = first; i < parts.length && parts[i].start < end; i++) {
          const part = parts[i];
          pieces.push({
            node: part.node,
            start: Math.max(start, part.start) - part.start,
            end: Math.min(end, part.end) - part.start
          });
        }
        matches.push(pieces);
      }
      parts = [];
      text = "";
    }

    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.length) {
          parts.push({ node, start: text.length, end: text.length + node.length });
          text += node.data;
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.matches('br, button, input, textarea, select, [aria-hidden="true"]')) {
        finishBlock();
        return;
      }
      const block = node.matches("p, div, section, article, h1, h2, h3, h4, h5, h6, li, th, td, pre, blockquote, figcaption, hr, details, summary");
      if (block) finishBlock();
      for (const child of node.childNodes) visit(child);
      if (block) finishBlock();
    }

    visit(root);
    finishBlock();
    return matches;
  }

  function refreshSearchMatches(preserveIndex = false) {
    const previousIndex = preserveIndex ? searchState.activeIndex : -1;
    clearSearchHighlights();
    const query = searchInput.value.trim();
    searchState.query = query;
    if (!query) {
      updateSearchStatus();
      return;
    }

    const root = document.body.classList.contains("mv-source-mode") ? source : rendered;
    const groups = findTextMatches(root, query);
    // Split text nodes in reverse order so earlier offsets stay valid.
    searchState.matches = groups.map(() => []);
    for (let index = groups.length - 1; index >= 0; index--) {
      for (const piece of groups[index]) {
        const range = document.createRange();
        range.setStart(piece.node, piece.start);
        range.setEnd(piece.node, piece.end);
        const mark = document.createElement("mark");
        mark.className = "mv-search-hit";
        mark.dataset.mvSearchHit = "";
        range.surroundContents(mark);
        searchState.matches[index].push(mark);
      }
    }
    const keepIndex = previousIndex >= 0 && previousIndex < searchState.matches.length;
    searchState.activeIndex = keepIndex ? previousIndex : searchState.matches.length ? 0 : -1;
    searchState.activeShown = keepIndex && searchState.activeShown;
    updateSearchStatus();
    setActiveSearchMatch(searchState.activeIndex, false);
  }

  function updateSearchStatus() {
    const total = searchState.matches.length;
    if (!searchState.query) {
      searchStatus.textContent = "Type to search";
    } else if (!total) {
      searchStatus.textContent = "No matches";
    } else {
      searchStatus.textContent = `${searchState.activeIndex + 1} of ${total}`;
    }
    searchPrevious.disabled = total < 2;
    searchNext.disabled = total < 2;
  }

  function setActiveSearchMatch(index, shouldScroll = true) {
    if (index < 0 || index >= searchState.matches.length) {
      updateSearchStatus();
      return;
    }
    searchState.activeIndex = index;
    searchState.matches.forEach((pieces, matchIndex) => {
      for (const mark of pieces) mark.classList.toggle("mv-search-hit-active", matchIndex === index);
    });
    updateSearchStatus();
    if (shouldScroll) {
      searchState.activeShown = true;
      const firstMark = searchState.matches[index][0];
      openCollapsedCallouts(firstMark);
      firstMark.scrollIntoView({
        block: "center",
        behavior: prefersReducedMotion() ? "auto" : "smooth"
      });
    }
  }

  // Opens only on explicit navigation, so typing a query never expands private notes.
  function openCollapsedCallouts(element) {
    let body = element.closest(".mv-callout-body[hidden]");
    while (body) {
      body.hidden = false;
      body.closest(".mv-callout")?.querySelector("[data-callout-toggle]")?.setAttribute("aria-expanded", "true");
      body = body.parentElement?.closest(".mv-callout-body[hidden]");
    }
    openClosedDetails(element);
  }

  // Chrome cannot scroll to anything inside a closed <details>.
  function openClosedDetails(element) {
    let details = element.closest("details");
    while (details) {
      details.open = true;
      details = details.parentElement.closest("details");
    }
  }

  function stepActiveSearchMatch(direction) {
    if (!searchState.matches.length) {
      return;
    }
    // Typing marks the first match without scrolling; the first Enter goes there instead of past it.
    if (direction > 0 && searchState.activeIndex >= 0 && !searchState.activeShown) {
      setActiveSearchMatch(searchState.activeIndex);
      return;
    }
    const current = searchState.activeIndex < 0
      ? direction > 0 ? -1 : 0
      : searchState.activeIndex;
    const next = stepSearchIndex(current, searchState.matches.length, direction);
    setActiveSearchMatch(next);
  }

  function moveToHeading(direction) {
    if (!headings.length) {
      return;
    }
    const currentIndex = headings.reduce((active, heading, index) => {
      return heading.element.getBoundingClientRect().top <= 150 ? index : active;
    }, 0);
    const nextIndex = Math.min(headings.length - 1, Math.max(0, currentIndex + direction));
    const heading = headings[nextIndex];
    openClosedDetails(heading.element);
    heading.element.scrollIntoView({
      block: "start",
      behavior: prefersReducedMotion() ? "auto" : "smooth"
    });
    window.history.replaceState(null, "", `#${encodeURIComponent(heading.id)}`);
  }

  window.addEventListener("scroll", () => {
    if (!scrollFrame) {
      scrollFrame = window.requestAnimationFrame(updateReadingState);
    }
  }, { passive: true });
  window.addEventListener("resize", updateReadingState, { passive: true });
  updateReadingState();

  if (window.location.hash) {
    window.requestAnimationFrame(() => {
      const targetId = decodeURIComponent(window.location.hash.slice(1));
      document.getElementById(targetId)?.scrollIntoView();
    });
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch {
        // Some file:// pages expose the API but still reject writes. Use the DOM fallback below.
      }
    }

    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.setAttribute("readonly", "");
    textArea.style.position = "fixed";
    textArea.style.top = "-9999px";
    document.body.append(textArea);
    textArea.select();

    try {
      const copied = document.execCommand("copy");
      if (!copied) {
        throw new Error("Copy command was rejected.");
      }
    } finally {
      textArea.remove();
    }
  }


  function countWords(value) {
    const matches = value.trim().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu);
    return matches ? matches.length : 0;
  }

  function addHeadingPermalinks(headings) {
    headings.forEach(({ element, id, title }) => {
      const button = document.createElement("button");
      button.className = "mv-heading-link";
      button.type = "button";
      button.setAttribute("data-heading-link", id);
      button.setAttribute("aria-label", `Copy link to ${title}`);
      button.innerHTML = ICONS.link;
      element.append(button);
    });
  }

  function updateTableOfContents() {
    const links = headings.map(({ id, level, title }) => `
      <a class="mv-toc-link mv-toc-level-${level}" href="#${id}">${escapeHtml(title)}</a>
    `).join("");

    toc.innerHTML = `
      <div class="mv-toc-heading">
        <p>On this page</p>
        <button class="mv-icon-button" type="button" data-toc-close aria-label="Close table of contents">${ICONS.close}</button>
      </div>
      <nav>${links || '<p class="mv-toc-empty">No sections</p>'}</nav>
    `;
    const open = hasTableOfContents ? document.body.classList.contains("mv-toc-open") : !useTocDrawer();
    hasTableOfContents = headings.length > 1;
    tocToggle.hidden = rendered.hidden || !hasTableOfContents;
    document.body.classList.toggle("mv-has-toc", hasTableOfContents);
    setTableOfContentsOpen(open);
  }

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
})();
