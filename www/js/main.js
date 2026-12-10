/**
 * main.js — bootstrap. Everything else is wired inside game.js.
 */
(function () {
  'use strict';
  /** "Install on phone": native prompt where supported, else step-by-step hint. */
  function setupInstall() {
    var btn = document.getElementById('btn-install');
    var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    if (!btn || standalone) { if (btn) btn.classList.add('hidden'); return; }
    var inApp = /; wv\)|FBAN|FBAV|Instagram|Line\/|GSA\//.test(navigator.userAgent);
    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; });
    window.addEventListener('appinstalled', function () { btn.classList.add('hidden'); });
    btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      window.GS.Audio.init(); window.GS.Audio.click();
      if (deferred) { deferred.prompt(); deferred.userChoice.finally(function () { deferred = null; }); return; }
      var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      if (inApp) { window.GS.UI.toast('Open this link in Chrome (or Safari)\nthen tap INSTALL ON PHONE again', '#ff6fd8', 6000); return; }
      window.GS.UI.toast(ios
        ? 'iPhone: tap Share \u2B06\nthen "Add to Home Screen"'
        : 'Open the browser menu \u22EE\nthen "Install app" / "Add to Home screen"', '#ff6fd8', 5000);
    });
  }

  function boot() {
    window.GS.Game.init(document.getElementById('game'));
    setupInstall();
    // Offline support when served over http(s) (PWA). Ignored in the APK / file://.
    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* optional */ });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
