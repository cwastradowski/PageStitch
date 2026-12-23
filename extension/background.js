/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

const api = globalThis.browser ?? globalThis.chrome;
const LIMITS = [5, 10, 25, 50, 100];
const SECONDS = [0, 1, 2, 4, 5, 10, 15, 30, 60, 120];
const t = (key, ...args) => api.i18n.getMessage(key, args.map(String));

async function buildMenu() {
  const { slideshows = false } = await api.storage.local.get("slideshows");
  await api.contextMenus.removeAll();
  const add = item => api.contextMenus.create(item, () => void api.runtime.lastError);
  // Only web links can be followed.
  const link = { contexts: ["link"], targetUrlPatterns: ["http://*/*", "https://*/*"] };

  add({ ...link, id: "all", title: t("menu_all") });
  for (const n of LIMITS) add({ ...link, id: `limit_${n}`, title: t("menu_limit", n) });
  if (slideshows) {
    add({ ...link, id: "slides", title: t("menu_slides") });
    for (const s of SECONDS) {
      add({ ...link, id: `slide_${s}`, parentId: "slides", title: s ? t("menu_seconds", s) : t("menu_immediately") });
    }
  }
  const running = await runningTabs();
  add({ id: "stop", title: t("menu_stop"), contexts: ["all"], visible: running.length > 0 });
}

const runningTabs = async () => (await api.storage.session.get("running")).running ?? [];

// One change at a time, so quick updates cannot overwrite each other.
let queue = Promise.resolve();
function markRunning(tabId, isRunning) {
  queue = queue.then(async () => {
    const before = await runningTabs();
    if (before.includes(tabId) === isRunning) return;
    const running = before.filter(id => id !== tabId);
    if (isRunning) running.push(tabId);
    await api.storage.session.set({ running });
    await api.contextMenus.update("stop", { visible: running.length > 0 });
  }).catch(console.error);
}

function optionsFor(id, linkUrl) {
  const number = Number(id.split("_")[1] ?? 0);
  const slideshow = id.startsWith("slide_");
  return { linkUrl, slideshow, limit: slideshow ? 0 : number, seconds: slideshow ? number : 0 };
}

async function onMenu(info, tab) {
  try {
    if (info.menuItemId === "stop") {
      await api.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: () => globalThis.PageStitch?.stop(),
      });
      return;
    }
    const target = { tabId: tab.id, frameIds: [info.frameId ?? 0] };
    await api.scripting.executeScript({ target, files: ["finder.js", "stitcher.js"] });
    await api.scripting.executeScript({
      target,
      func: options => { globalThis.PageStitch.start(options); },
      args: [optionsFor(info.menuItemId, info.linkUrl)],
    });
  } catch (error) {
    console.error("PageStitch cannot run on this page:", error);
  }
}

api.runtime.onInstalled.addListener(buildMenu);
api.runtime.onStartup.addListener(buildMenu);
api.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && "slideshows" in changes) buildMenu();
});
api.contextMenus.onClicked.addListener(onMenu);
api.runtime.onMessage.addListener((message, sender) => {
  if (sender.tab && typeof message.running === "boolean") markRunning(sender.tab.id, message.running);
});
api.tabs.onRemoved.addListener(id => markRunning(id, false));
api.tabs.onUpdated.addListener((id, change) => {
  if (change.status === "loading") markRunning(id, false);
});
