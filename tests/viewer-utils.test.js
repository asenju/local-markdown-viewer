const test = require("node:test");
const assert = require("node:assert/strict");
const utils = require("../viewer-utils.js");

test("normalizes reader preferences and falls back safely", () => {
  assert.deepEqual(utils.normalizePreferences({
    theme: "dark",
    textSize: "large",
    width: "wide"
  }), {
    theme: "dark",
    textSize: "large",
    width: "wide",
    autoRefresh: true
  });

  assert.deepEqual(utils.normalizePreferences({
    theme: "neon",
    textSize: "huge",
    width: "tiny"
  }), utils.DEFAULT_PREFERENCES);
});

test("auto-refresh defaults on for old settings and preserves an explicit off switch", () => {
  assert.equal(utils.normalizePreferences(null).autoRefresh, true);
  assert.equal(utils.normalizePreferences({ autoRefresh: "false" }).autoRefresh, true);
  assert.equal(utils.normalizePreferences({ autoRefresh: false }).autoRefresh, false);
});

test("wraps search result indexes in both directions", () => {
  assert.equal(utils.stepSearchIndex(0, 3, -1), 2);
  assert.equal(utils.stepSearchIndex(2, 3, 1), 0);
  assert.equal(utils.stepSearchIndex(1, 0, 1), -1);
});
