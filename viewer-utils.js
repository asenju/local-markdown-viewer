(function (root, factory) {
  "use strict";

  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MarkdownViewerUtils = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULT_PREFERENCES = Object.freeze({
    theme: "system",
    textSize: "default",
    width: "standard",
    autoRefresh: true
  });

  const THEMES = new Set(["system", "light", "dark"]);
  const TEXT_SIZES = new Set(["small", "default", "large"]);
  const WIDTHS = new Set(["standard", "wide"]);

  function normalizePreferences(value) {
    const input = value && typeof value === "object" ? value : {};
    return {
      theme: THEMES.has(input.theme) ? input.theme : DEFAULT_PREFERENCES.theme,
      textSize: TEXT_SIZES.has(input.textSize) ? input.textSize : DEFAULT_PREFERENCES.textSize,
      width: WIDTHS.has(input.width) ? input.width : DEFAULT_PREFERENCES.width,
      autoRefresh: typeof input.autoRefresh === "boolean" ? input.autoRefresh : DEFAULT_PREFERENCES.autoRefresh
    };
  }

  function isMarkdownFile(url) {
    if (typeof url !== "string" || !/^file:\/\//i.test(url)) {
      return false;
    }
    try {
      const path = decodeURIComponent(new URL(url).pathname).toLowerCase();
      return [".md", ".markdown", ".mdown", ".mkd"].some((extension) => path.endsWith(extension));
    } catch {
      return false;
    }
  }

  function createAutoRefresh({ read, getText, onChange, onWaiting }, timers = globalThis) {
    let active = false;
    let unavailable = false;
    let hasRead = false;
    let waiting = false;
    let timer;
    let generation = 0;

    async function poll(started) {
      let reply;
      try {
        reply = await read();
      } catch {
        // A missing worker or a rejected message is also a failed read.
      }
      if (started !== generation) {
        return;
      }

      const failed = typeof reply?.text !== "string";
      if (failed && !hasRead) {
        unavailable = true;
        return;
      }
      if (waiting !== failed) {
        waiting = failed;
        onWaiting(waiting);
      }
      if (!failed) {
        hasRead = true;
        if (reply.text !== getText()) {
          onChange(reply.text);
        }
      }
      timer = timers.setTimeout(() => poll(started), failed ? 5000 : 1000);
    }

    return function setActive(enabled) {
      if (unavailable || active === enabled) {
        return;
      }
      active = enabled;
      // Discard replies still in flight across a hide/show or preference change.
      generation += 1;
      timers.clearTimeout(timer);
      if (active) {
        return poll(generation);
      }
      if (waiting) {
        waiting = false;
        onWaiting(false);
      }
    };
  }

  function captureScrollAnchor(headings, scrollY, maxScroll) {
    const nearest = headings.reduce((best, heading) => {
      return !best || Math.abs(heading.top) < Math.abs(best.top) ? heading : best;
    }, null);
    return {
      id: nearest?.id,
      top: nearest?.top,
      ratio: maxScroll > 0 ? scrollY / maxScroll : 0
    };
  }

  function restoreScrollPosition(anchor, headings, scrollY, maxScroll) {
    const heading = headings.find((item) => item.id === anchor.id);
    const target = heading ? scrollY + heading.top - anchor.top : anchor.ratio * maxScroll;
    return Math.max(0, Math.min(maxScroll, target));
  }

  function matchCalloutStates(previous, current) {
    const groups = new Map();
    const key = (item) => JSON.stringify([item.type, item.title]);
    for (const item of previous) {
      const id = key(item);
      if (!groups.has(id)) groups.set(id, { saved: [], pending: [] });
      groups.get(id).saved.push(item);
    }

    // Match unchanged bodies first so a new callout with the same title keeps its default.
    const states = current.map((item, index) => {
      const group = groups.get(key(item));
      if (!group) return undefined;
      const match = group.saved.findIndex((old) => old.text === item.text);
      if (match >= 0) return group.saved.splice(match, 1)[0].expanded;
      group.pending.push(index);
      return undefined;
    });
    for (const { saved, pending } of groups.values()) {
      if (saved.length === pending.length) {
        pending.forEach((index, i) => { states[index] = saved[i].expanded; });
      }
    }
    return states;
  }

  function stepSearchIndex(current, total, direction) {
    if (!total) {
      return -1;
    }
    return (current + direction + total) % total;
  }

  return {
    DEFAULT_PREFERENCES,
    normalizePreferences,
    isMarkdownFile,
    createAutoRefresh,
    captureScrollAnchor,
    restoreScrollPosition,
    matchCalloutStates,
    stepSearchIndex
  };
});
