/* Offline cache for the PWA build. */
const V='gs-v1', F=['./','index.html','css/style.css','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','js/config.js','js/physics.js','js/fx.js','js/audio.js','js/entities.js','js/levelgen.js','js/render.js','js/ui.js','js/game.js','js/main.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F))));
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
