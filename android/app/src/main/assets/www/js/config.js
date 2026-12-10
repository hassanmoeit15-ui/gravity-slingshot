/**
 * config.js — constants, math/colour utilities and persistent save data.
 * Everything else in the game reads from GS.C (constants), GS.U (utils)
 * and GS.Save (localStorage wrapper).
 */
(function () {
  'use strict';
  const GS = (window.GS = window.GS || {});

  /* ------------------------------------------------------------------ */
  /* Tunable constants                                                    */
  /* ------------------------------------------------------------------ */
  GS.C = {
    // Design resolution (portrait). The renderer scales this to fit any screen.
    W: 480,
    H: 854,

    CORE_R: 9,              // energy core radius
    SIM_DT: 1 / 120,        // fixed physics step (seconds)

    // Slingshot input (world pixels of drag)
    MAX_DRAG: 150,
    MIN_DRAG: 16,
    MIN_LAUNCH: 260,        // launch speed at 0 power (px/s)
    MAX_LAUNCH: 780,        // launch speed at full power
    MAX_SPEED: 1100,        // hard speed cap

    // Gravity wells
    SLING_BOOST: 0.18,      // max extra speed fraction from a close tangential exit
    SLING_RANGE: 2.4,       // closest approach (x planet radius) that counts as a sling
    ICE_MULT: 1.4,          // ice planets re-launch at 1.4x speed
    ICE_MIN_SPEED: 340,

    // Bullet time while aiming
    SLOW_MO: 0.15,

    // Energy (Endless mode). Launch cost scales with power: efficient slings win.
    ENERGY_MAX: 100,
    COST_MIN: 6,
    COST_RANGE: 24,
    REFUEL_NEW: 30,         // first landing on a planet
    REFUEL_REPEAT: 12,      // landing on a planet again
    REFUEL_STAR: 22,
    CRYSTAL_ENERGY: 12,

    // Unstable star
    STAR_FUSE: 2.0,
    STAR_BLAST: 115,        // extra radius beyond the star body that kills

    // Planet archetypes. pull = surface acceleration (px/s^2)
    PLANET: {
      standard: { color: '#63f5c0', pull: 3000, fieldMul: 2.7, fieldAdd: 36 },
      ice:      { color: '#8bd3ff', pull: 2500, fieldMul: 2.5, fieldAdd: 34 },
      star:     { color: '#ffb347', pull: 3300, fieldMul: 2.6, fieldAdd: 34 }
    },

    CRYSTAL_COLOR: '#ff6fd8',
    HAZARD_COLOR: '#ff4d6d',

    // Cosmetic core trails, unlocked by best Endless score
    SKINS: [
      { id: 'cyan',  name: 'Cyan Comet',    color: '#7df9ff', unlock: 0 },
      { id: 'pink',  name: 'Pink Pulsar',   color: '#ff7ad9', unlock: 1500 },
      { id: 'lime',  name: 'Lime Nova',     color: '#b6ff5c', unlock: 3000 },
      { id: 'gold',  name: 'Golden Quasar', color: '#ffd34d', unlock: 5000 },
      { id: 'rainbow', name: 'Prism Core',  color: 'rainbow', unlock: 8000 }
    ]
  };

  /* ------------------------------------------------------------------ */
  /* Utilities                                                            */
  /* ------------------------------------------------------------------ */
  const rgbCache = {};
  const U = (GS.U = {
    TAU: Math.PI * 2,
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    clamp01: (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
    lerp: (a, b, t) => a + (b - a) * t,
    dist: (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay),

    /** Seeded PRNG (mulberry32) so procedural levels are reproducible. */
    mulberry32(seed) {
      let a = seed >>> 0;
      return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },

    hexToRgb(hex) {
      let c = rgbCache[hex];
      if (!c) {
        const n = parseInt(hex.slice(1), 16);
        c = rgbCache[hex] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      }
      return c;
    },
    rgba(hex, a) {
      const c = U.hexToRgb(hex);
      return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
    },
    /** Mix two hex colours, t=0 -> a, t=1 -> b. */
    mix(a, b, t) {
      const x = U.hexToRgb(a), y = U.hexToRgb(b);
      const r = Math.round(x[0] + (y[0] - x[0]) * t);
      const g = Math.round(x[1] + (y[1] - x[1]) * t);
      const bl = Math.round(x[2] + (y[2] - x[2]) * t);
      return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
    },
    hsl(h, s, l, a) {
      return 'hsla(' + (h % 360) + ',' + s + '%,' + l + '%,' + (a === undefined ? 1 : a) + ')';
    },
    easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
    easeOutBack(t) {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
  });

  /* ------------------------------------------------------------------ */
  /* Save data (localStorage with graceful fallback)                      */
  /* ------------------------------------------------------------------ */
  const KEY = 'gravity-slingshot-v1';
  const defaults = {
    best: 0,                 // Endless best score
    bestHeight: 0,
    stageStars: [0, 0, 0, 0, 0],
    stageBest: [0, 0, 0, 0, 0],
    muted: false,
    haptics: true,
    tutorialSeen: false,
    skin: 'cyan',
    plays: 0
  };
  let data = Object.assign({}, defaults);
  try {
    const raw = window.localStorage && window.localStorage.getItem(KEY);
    if (raw) data = Object.assign({}, defaults, JSON.parse(raw));
  } catch (e) { /* private mode etc. — run without persistence */ }

  GS.Save = {
    data,
    save() {
      try { window.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
    },
    skin() {
      return GS.C.SKINS.find((s) => s.id === data.skin) || GS.C.SKINS[0];
    },
    isSkinUnlocked(s) { return data.best >= s.unlock; },
    cycleSkin() {
      const list = GS.C.SKINS.filter((s) => data.best >= s.unlock);
      const i = list.findIndex((s) => s.id === data.skin);
      data.skin = list[(i + 1) % list.length].id;
      GS.Save.save();
      return GS.Save.skin();
    }
  };

  /** Tiny haptics helper (Android WebView / Chrome support navigator.vibrate). */
  GS.Haptics = {
    vibrate(ms) {
      if (GS.Save.data.haptics && navigator.vibrate) {
        try { navigator.vibrate(ms); } catch (e) { /* ignore */ }
      }
    }
  };
})();
