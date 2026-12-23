/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

const api = globalThis.browser ?? globalThis.chrome;
const box = document.getElementById("slideshows");
api.storage.local.get("slideshows").then(({ slideshows = false }) => { box.checked = slideshows; });
box.addEventListener("change", () => api.storage.local.set({ slideshows: box.checked }));
