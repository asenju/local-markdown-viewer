const test = require("node:test");
const assert = require("node:assert/strict");
const utils = require("../viewer-utils.js");

function setup(responses) {
  const changes = [];
  const waiting = [];
  let text = "original";
  let reads = 0;
  let timer = null;
  const clock = {
    setTimeout(callback, delay) {
      assert.equal(timer, null, "only one poll may be scheduled");
      timer = { callback, delay };
      return timer;
    },
    clearTimeout(handle) {
      if (handle === timer) timer = null;
    }
  };
  const setActive = utils.createAutoRefresh({
    read() {
      const response = responses[reads++];
      if (response instanceof Error) throw response;
      return typeof response === "function" ? response() : response;
    },
    getText: () => text,
    onChange(next) {
      changes.push(next);
      text = next;
    },
    onWaiting: (value) => waiting.push(value)
  }, clock);
  return {
    setActive, changes, waiting,
    get reads() { return reads; },
    get delay() { return timer?.delay; },
    tick() {
      const { callback } = timer;
      timer = null;
      return callback();
    }
  };
}

test("polls once per second and only renders changes, including an empty file", async () => {
  const page = setup([{ text: "original" }, { text: "edited" }, { text: "edited" }, { text: "" }]);
  await page.setActive(true);
  assert.deepEqual(page.changes, []);
  assert.equal(page.delay, 1000);
  await page.tick();
  await page.tick();
  await page.tick();
  assert.deepEqual(page.changes, ["edited", ""]);
  assert.deepEqual(page.waiting, []);
  assert.equal(page.delay, 1000);
});

test("hidden or disabled tabs cancel the timer and resume with one immediate read", async () => {
  const page = setup([{ text: "first edit" }, { text: "while hidden" }]);
  await page.setActive(false);
  assert.equal(page.reads, 0);
  await page.setActive(true);
  await page.setActive(true);
  assert.deepEqual(page.changes, ["first edit"]);
  page.setActive(false);
  assert.equal(page.delay, undefined);
  await page.setActive(true);
  assert.deepEqual(page.changes, ["first edit", "while hidden"]);
  assert.equal(page.delay, 1000);
});

test("a read from before a pause cannot overwrite a newer result or schedule another poll", async () => {
  let resolve;
  const pending = new Promise((done) => { resolve = done; });
  const page = setup([pending, { text: "latest" }]);
  const first = page.setActive(true);
  assert.equal(page.delay, undefined);
  page.setActive(false);
  await page.setActive(true);
  resolve({ text: "late" });
  await first;
  assert.deepEqual(page.changes, ["latest"]);
  assert.equal(page.delay, 1000);
});

test("a failed first read silently stops polling for this page", async () => {
  for (const failure of [new Error("unavailable"), { error: "denied" }, undefined]) {
    const page = setup([failure]);
    await page.setActive(true);
    page.setActive(false);
    await page.setActive(true);
    assert.equal(page.reads, 1);
    assert.equal(page.delay, undefined);
    assert.deepEqual(page.changes, []);
    assert.deepEqual(page.waiting, []);
  }
});

test("read errors keep the last rendering and retry every five seconds until recovery", async () => {
  const page = setup([
    { text: "original" }, { error: "missing" }, () => Promise.reject(new Error("missing")),
    { text: "original" }, { error: "missing" }, { text: "back" }
  ]);
  await page.setActive(true);
  await page.tick();
  assert.equal(page.delay, 5000);
  await page.tick();
  assert.equal(page.delay, 5000);
  assert.deepEqual(page.waiting, [true]);
  await page.tick();
  assert.equal(page.delay, 1000);
  assert.deepEqual(page.changes, []);
  assert.deepEqual(page.waiting, [true, false]);
  await page.tick();
  await page.tick();
  assert.deepEqual(page.changes, ["back"]);
  assert.deepEqual(page.waiting, [true, false, true, false]);
  assert.equal(page.delay, 1000);
});

test("the nearest heading keeps its signed viewport offset even if the page already shifted", () => {
  const anchor = utils.captureScrollAnchor([
    { id: "first", top: -400 }, { id: "near", top: -28 }, { id: "next", top: 42 }
  ], 500, 2000);
  assert.equal(utils.restoreScrollPosition(anchor, [{ id: "near", top: 72 }], 540, 3000), 640);
  const below = utils.captureScrollAnchor([{ id: "a", top: -90 }, { id: "b", top: 30 }], 500, 1000);
  assert.equal(utils.restoreScrollPosition(below, [{ id: "b", top: -20 }], 500, 900), 450);
});

test("missing headings and source view use the scroll ratio, clamped to the new range", () => {
  const anchor = utils.captureScrollAnchor([{ id: "gone", top: 20 }], 250, 1000);
  assert.equal(utils.restoreScrollPosition(anchor, [{ id: "other", top: 50 }], 100, 2000), 500);
  assert.equal(utils.restoreScrollPosition(utils.captureScrollAnchor([], 200, 400), [], 0, 900), 450);
  assert.equal(utils.restoreScrollPosition(utils.captureScrollAnchor([], 0, 0), [], 0, 700), 0);
  assert.equal(utils.restoreScrollPosition(anchor, [{ id: "gone", top: 800 }], 50, 600), 600);
  assert.equal(utils.restoreScrollPosition(anchor, [{ id: "gone", top: -100 }], 10, 0), 0);
});

test("callout state follows type and title across edits, insertions and reordering", () => {
  const before = [
    { type: "note", title: "Details", text: "old", expanded: true },
    { type: "tip", title: "Tip", text: "tip", expanded: false }
  ];
  const after = [
    { type: "private", title: "Details", text: "old" },
    { type: "tip", title: "Tip", text: "tip" },
    { type: "note", title: "Details", text: "new" }
  ];
  assert.deepEqual(utils.matchCalloutStates(before, after), [undefined, false, true]);
});

test("repeated callout titles favor matching bodies and leave new items at their defaults", () => {
  const note = (text, expanded) => ({ type: "private", title: "Private", text, expanded });
  const before = [note("A", true), note("B", false)];
  assert.deepEqual(utils.matchCalloutStates(before, [note("new"), note("B"), note("A")]), [undefined, false, true]);
  assert.deepEqual(utils.matchCalloutStates(before, [note("B"), note("edited A")]), [false, true]);
  assert.deepEqual(utils.matchCalloutStates(before, [note("unknown")]), [undefined]);
});
