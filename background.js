"use strict";

importScripts("viewer-utils.js");

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "read-file") {
    return;
  }

  const url = message.url;
  if (sender?.id !== chrome.runtime.id ||
    typeof sender.url !== "string" ||
    !MarkdownViewerUtils.isMarkdownFile(url) ||
    sender.url.split("#")[0] !== url.split("#")[0]) {
    sendResponse({ error: "File access denied" });
    return;
  }

  readFile(url.split("#")[0]).then(sendResponse);
  return true;
});

async function readFile(url) {
  try {
    const response = await fetch(url, { cache: "no-store", redirect: "error" });
    if (response.ok) {
      return { text: await response.text() };
    }
  } catch {
    // File access may be unavailable, or the file may be between saves.
  }
  return { error: "Could not read file" };
}
