/**
 * levelgen.js — level content.
 *   1. Endless Climb: a seeded procedural generator that streams planet
 *      clusters upward forever and ramps difficulty with height.
 *   2. Stage Mode: five handcrafted levels (data only).
 *
 * Both fill a "world" object: { planets[], crystals[], hazards[] }.
 * Design coordinates are in a 480x854 box, y grows downward, so "up the
 * screen" means decreasing y.
 */
(function () {
  'use strict';
  const GS = window.GS;
  const { C, U, Ent } = GS;
  const W = C.W;

  const Gen = (GS.Gen = {});

  /* ================================================================== */
  /* Endless generator                                                    */
  /* ================================================================== */
  Gen.START_Y = 700;

  /** Difficulty 0..1 from climbed height (px). Reaches 1 at ~9000 px. */
  Gen.difficulty = (height) => U.clamp01(height / 9000);

  Gen.createEndless = function (seed) {
    const rnd = U.mulberry32(seed);
    const R = (a, b) => a + (b - a) * rnd();
    const st = { last: null, lastType: 'standard', count: 0 };

    const diffAt = (y) => Gen.difficulty(Gen.START_Y - y);

    /** True if a circle at (x,y,rad) keeps `pad` clear of every planet. */
    function clear(world, x, y, rad, pad) {
      for (const p of world.planets) {
        if (Math.abs(p.y - y) > 400) continue;
        if (Math.hypot(p.x - x, p.y - y) < p.r + rad + pad) return false;
      }
      return true;
    }

    function addCrystals(world, a, p, d) {
      // Straight-line crystals between the two planets (jittered sideways).
      const roll = rnd();
      const n = roll < 0.25 ? 0 : roll < 0.65 ? 1 : roll < 0.92 ? 2 : 3;
      const dx = p.x - a.x, dy = p.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len, py = dx / len;
      for (let i = 0; i < n; i++) {
        const t = 0.28 + (0.44 * (i + rnd() * 0.6)) / Math.max(1, n);
        const off = R(-48, 48);
        const x = a.x + dx * t + px * off, y = a.y + dy * t + py * off;
        if (x > 24 && x < W - 24 && clear(world, x, y, 16, 6)) world.crystals.push(new Ent.Crystal(x, y));
      }
      // An orbit arc around the new planet rewards curving through its well.
      if (rnd() < 0.3 + 0.1 * d) {
        const base = Math.atan2(a.y - p.y, a.x - p.x) + (rnd() < 0.5 ? 1 : -1) * R(0.9, 1.5);
        const rad = p.r + (p.field - p.r) * 0.5;
        for (let i = 0; i < 4; i++) {
          const ang = base + (i - 1.5) * 0.34;
          const x = p.x + Math.cos(ang) * rad, y = p.y + Math.sin(ang) * rad;
          if (x > 24 && x < W - 24) world.crystals.push(new Ent.Crystal(x, y));
        }
      }
    }

    function addHazard(world, a, p, d) {
      if (rnd() > 0.1 + 0.55 * d || d < 0.03) return;
      const dx = p.x - a.x, dy = p.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len, py = dx / len;
      const t = R(0.38, 0.62);
      const side = R(-45, 45);
      const cx = a.x + dx * t + px * side, cy = a.y + dy * t + py * side;
      const roll = rnd();
      let h;
      if (d > 0.4 && roll < 0.28) {
        h = { k: 'spin', x: cx, y: cy, len: R(52, 72), sp: R(0.9, 1.6) * (rnd() < 0.5 ? 1 : -1), ph: R(0, 6) };
        h.reach = h.len;
      } else if (d > 0.18 && roll < 0.55) {
        const half = R(70, 100);
        const gx = U.clamp(cx, half + 20, W - half - 20);
        h = { k: 'gate', x1: gx - half, y1: cy, x2: gx + half, y2: cy, period: R(2.2, 3), duty: R(0.4, 0.55), ph: R(0, 3) };
        h.reach = half;
      } else {
        const amp = R(55, 95);
        h = { k: 'ast', x: cx, y: cy, ax: amp * (rnd() < 0.7 ? 1 : 0.4), ay: amp * 0.25 * (rnd() < 0.5 ? 1 : -1),
          sp: R(0.8, 1.5) * (1 + 0.35 * d), ph: R(0, 6), r: R(12, 19) };
        h.reach = amp + h.r;
      }
      // keep hazards away from planet surfaces so landings stay fair
      for (const q of world.planets) {
        if (Math.abs(q.y - cy) > 300) continue;
        if (Math.hypot(q.x - cx, q.y - cy) < h.reach + q.r + 22) return;
      }
      world.hazards.push(Ent.makeHazard(h));
    }

    function addSegment(world) {
      const last = st.last;
      const d = diffAt(last.y);
      let p = null;
      for (let attempt = 0; attempt < 8 && !p; attempt++) {
        const gap = R(170, 232) * (1 + 0.22 * d);
        let ang = R(-0.95, 0.95);
        const r = R(26, 40) * (1 - 0.18 * d);
        const margin = r + 34;
        let x = last.x + Math.sin(ang) * gap;
        const y = last.y - Math.cos(ang) * gap;
        if (x < margin || x > W - margin) x = last.x - Math.sin(ang) * gap;
        x = U.clamp(x, margin, W - margin);
        if (!clear(world, x, y, r, 28)) continue;

        // Type roll. Special planets are always followed by a standard one.
        let type = 'standard';
        if (st.count >= 3 && (st.lastType === 'standard' || rnd() < 0.25)) {
          const ps = U.lerp(0.74, 0.46, d), pi = U.lerp(0.16, 0.3, d);
          const roll = rnd();
          type = roll < ps ? 'standard' : roll < ps + pi ? 'ice' : 'star';
          if (st.lastType === 'star' && type === 'star') type = 'standard';
        }
        p = new Ent.Planet({ x, y, r, type });
      }
      if (!p) { // extremely crowded: force a simple standard planet straight up
        p = new Ent.Planet({ x: U.clamp(last.x, 70, W - 70), y: last.y - 210, r: 30, type: 'standard' });
      }
      world.planets.push(p);

      // After an ice planet, drop a standard "catch" planet beside it so a
      // bounced core always has somewhere safe to land.
      if (p.type === 'ice') {
        const dir = p.x < W / 2 ? 1 : -1;
        const sx = p.x + dir * R(135, 175), sy = p.y + R(-70, 30);
        if (sx > 50 && sx < W - 50 && clear(world, sx, sy, 28, 26)) {
          world.planets.push(new Ent.Planet({ x: sx, y: sy, r: R(24, 30), type: 'standard' }));
        }
      }

      addCrystals(world, last, p, d);
      addHazard(world, last, p, d);
      st.last = p; st.lastType = p.type; st.count++;
    }

    return {
      /** Seed the world with the start planet and the first screens. */
      init(world) {
        const start = new Ent.Planet({ x: W / 2, y: Gen.START_Y, r: 38, type: 'standard', start: true });
        world.planets.push(start);
        st.last = start;
        this.extend(world, -1700);
        return start;
      },
      /** Generate content until the world reaches up to topY. */
      extend(world, topY) {
        let guard = 0;
        while (st.last.y > topY && guard++ < 60) addSegment(world);
      }
    };
  };

  /* ================================================================== */
  /* Stage mode: five handcrafted levels                                  */
  /* ================================================================== */
  Gen.STAGES = [
    {
      name: 'First Light',
      hint: 'Curve through the rings to grab every crystal',
      launches: 5, par: 4,
      planets: [
        { x: 240, y: 730, r: 36, type: 'standard', start: true },
        { x: 110, y: 470, r: 32, type: 'standard' },
        { x: 350, y: 250, r: 32, type: 'standard' }
      ],
      crystals: [[170, 600], [230, 380], [410, 290]],
      hazards: []
    },
    {
      name: 'Ice Slide',
      hint: 'Ice planets bounce you onward at 1.4x speed',
      launches: 4, par: 3,
      planets: [
        { x: 110, y: 740, r: 34, type: 'standard', start: true },
        { x: 370, y: 520, r: 34, type: 'ice' },
        { x: 120, y: 320, r: 32, type: 'standard' },
        { x: 360, y: 140, r: 28, type: 'standard' }
      ],
      crystals: [[260, 650], [245, 430], [260, 240], [280, 160]],
      hazards: []
    },
    {
      name: 'Rockfall',
      hint: 'Time your shot past the drifting asteroids',
      launches: 6, par: 5,
      planets: [
        { x: 240, y: 750, r: 36, type: 'standard', start: true },
        { x: 100, y: 550, r: 30, type: 'standard' },
        { x: 380, y: 440, r: 30, type: 'standard' },
        { x: 190, y: 220, r: 32, type: 'standard' }
      ],
      crystals: [[170, 660], [250, 520], [300, 330], [250, 175], [90, 330]],
      hazards: [
        { k: 'ast', x: 240, y: 600, ax: 90, ay: 0, sp: 1.1, ph: 0, r: 15 },
        { k: 'ast', x: 290, y: 330, ax: 100, ay: 20, sp: 1.3, ph: 2, r: 17 }
      ]
    },
    {
      name: 'Unstable Ground',
      hint: 'Stars explode 2 seconds after you land. Keep moving!',
      launches: 5, par: 4,
      planets: [
        { x: 120, y: 750, r: 34, type: 'standard', start: true },
        { x: 340, y: 590, r: 34, type: 'star' },
        { x: 130, y: 400, r: 30, type: 'standard' },
        { x: 350, y: 215, r: 30, type: 'star' }
      ],
      crystals: [[240, 700], [240, 500], [240, 300], [405, 245], [80, 320]],
      hazards: [
        { k: 'gate', x1: 140, y1: 490, x2: 340, y2: 490, period: 2.8, duty: 0.45, ph: 0 }
      ]
    },
    {
      name: 'Gauntlet',
      hint: 'Everything at once. Plan every launch.',
      launches: 7, par: 5,
      planets: [
        { x: 240, y: 770, r: 36, type: 'standard', start: true },
        { x: 90, y: 590, r: 28, type: 'standard' },
        { x: 380, y: 510, r: 32, type: 'ice' },
        { x: 130, y: 330, r: 30, type: 'star' },
        { x: 360, y: 210, r: 28, type: 'standard' },
        { x: 150, y: 90, r: 26, type: 'standard' }
      ],
      crystals: [[165, 690], [240, 560], [250, 420], [250, 250], [270, 120], [60, 440], [420, 340]],
      hazards: [
        { k: 'spin', x: 240, y: 440, len: 60, sp: 1.3, ph: 0 },
        { k: 'ast', x: 240, y: 170, ax: 80, ay: 0, sp: 1.4, ph: 1, r: 14 },
        { k: 'gate', x1: 150, y1: 660, x2: 330, y2: 660, period: 2.6, duty: 0.4, ph: 1 }
      ]
    }
  ];

  /** Build a fresh world object from stage data. Returns { world, start }. */
  Gen.buildStage = function (index) {
    const s = Gen.STAGES[index];
    const world = { planets: [], crystals: [], hazards: [] };
    let start = null;
    for (const p of s.planets) {
      const pl = new Ent.Planet(p);
      if (p.start) start = pl;
      world.planets.push(pl);
    }
    for (const c of s.crystals) world.crystals.push(new Ent.Crystal(c[0], c[1]));
    for (const h of s.hazards) world.hazards.push(Ent.makeHazard(h));
    return { world, start, stage: s };
  };
})();
