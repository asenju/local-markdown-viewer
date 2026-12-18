const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const manifest = require("../manifest.json");

function worker(fetch) {
  const file = manifest.background?.service_worker;
  assert.ok(file, "the manifest registers a worker");
  let listener;
  const runtime = {
    id: "viewer",
    onMessage: { addListener(fn) { listener = fn; } }
  };
  const context = vm.createContext({ chrome: { runtime }, fetch, URL, importScripts: load });
  function load(name) {
    vm.runInContext(readFileSync(join(__dirname, "..", name), "utf8"), context, { filename: name });
  }
  load(file);
  return (url, sender = { id: runtime.id, url }, type = "read-file") => new Promise((resolve) => {
    const pending = listener({ type, url }, sender, resolve);
    if (pending !== true) resolve(undefined);
  });
}

test("the worker reads only the sender's Markdown file and ignores fragments", async () => {
  const reads = [];
  const request = worker(async (url, options) => {
    reads.push([url, options.cache]);
    return { ok: true, text: async () => "# Current" };
  });
  for (const extension of ["md", "MARKDOWN", "mdown", "mkd", "%6Dd"]) {
    const url = "file:///notes/my%20file." + extension + "?v=1";
    const reply = await request(url + "#new", { id: "viewer", url: url + "#old" });
    assert.equal(reply.text, "# Current");
    assert.deepEqual(reads.at(-1), [url, "no-store"]);
  }
  assert.equal(reads.length, 5);
});

test("bad senders, different paths or queries, and non-Markdown URLs never reach fetch", async () => {
  let reads = 0;
  const request = worker(() => { reads++; });
  const url = "file:///notes/a.md";
  for (const sender of [
    {}, { id: "other", url }, { url }, { id: "viewer" },
    { id: "viewer", url: "file:///notes/b.md" }, { id: "viewer", url: url + "?other" },
    { id: "viewer", url: "chrome-extension://viewer/popup.html" }
  ]) {
    assert.ok((await request(url, sender)).error);
  }
  for (const invalid of [
    "https://example.org/a.md", "file:///a.md.txt", "file:///a.txt#.md", "file:///a.txt?fake=.md",
    "file:///bad%zz.md", "file:///a.md/", "file:a.md", "relative.md", null, 42
  ]) {
    assert.ok((await request(invalid)).error);
  }
  assert.equal(await request(url, undefined, "unrelated"), undefined);
  assert.equal(reads, 0);
});

test("the worker reports failed reads without returning an error page or leaking exception details", async () => {
  for (const fetch of [
    async () => ({ ok: false, text: async () => "error page" }),
    async () => { throw new Error("sensitive path"); },
    async () => ({ ok: true, text: async () => { throw new Error("sensitive path"); } })
  ]) {
    const reply = await worker(fetch)("file:///notes/a.md");
    assert.ok(reply.error);
    assert.doesNotMatch(reply.error, /sensitive path/);
    assert.equal(reply.text, undefined);
  }
});
