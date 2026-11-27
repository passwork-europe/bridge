/*
 * Passwork Bridge — embed helper. Put an iframe of <bridge>/embed on your page and this script next to it:
 * the frame then takes exactly the height of the tool inside it, growing and shrinking as it changes.
 * It only reads height reports from this Bridge's own address and only resizes that Bridge's frames.
 * SPDX-License-Identifier: AGPL-3.0-only. Source: https://github.com/passwork-europe/bridge
 */
(function () {
  'use strict';
  var script = document.currentScript;
  if (!script || !script.src) return;
  var origin = new URL(script.src).origin;
  window.addEventListener('message', function (event) {
    if (event.origin !== origin) return;
    var data = event.data;
    // the same message name as HEIGHT_MESSAGE in src/lib/embed.ts
    if (!data || data.type !== 'passwork-bridge:height' || typeof data.height !== 'number' || !(data.height > 0)) return;
    var frames = document.getElementsByTagName('iframe');
    for (var i = 0; i < frames.length; i += 1) {
      if (frames[i].contentWindow === event.source) {
        frames[i].style.height = Math.min(Math.ceil(data.height), 4000) + 'px';
        return;
      }
    }
  });
})();
