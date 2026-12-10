# Gravity Slingshot
Portrait neon-space physics arcade. Drag anywhere, release to launch.

- `www/` – the game (HTML5, no dependencies). Open `www/index.html` or `GravitySlingshot-single.html`.
- `android/` – WebView wrapper. Build APK: `cd android && gradle assembleDebug` (needs Android SDK) → `app/build/outputs/apk/debug/`. Or open the folder in Android Studio → Build → Build APK(s).
- `tools/verify-stages.js` – brute-force solver proving each stage is solvable.

Modules: config (constants) · physics (gravity math) · entities (planets/crystals/hazards + drawing) · levelgen (endless + 5 stages) · audio (Web Audio) · fx (particles, shake, hit-stop) · render · ui · game.
