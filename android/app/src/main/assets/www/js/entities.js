/**
 * entities.js — game objects and how they draw themselves.
 *   Planet (standard / ice / unstable star), Crystal, Asteroid, Laser,
 *   plus drawCore() for the player's Energy Core.
 * Entities hold state only; physics lives in physics.js and rules in game.js.
 */
(function () {
  'use strict';
  const GS = window.GS;
  const { C, U } = GS;
  const TAU = U.TAU;

  let nextId = 1;
  const Ent = (GS.Ent = {});

  /* ================================================================== */
  /* Planet                                                               */
  /* ================================================================== */
  class Planet {
    constructor(o) {
      this.id = nextId++;
      this.x = o.x; this.y = o.y; this.r = o.r;
      this.type = o.type || 'standard';
      const T = C.PLANET[this.type];
      this.color = T.color;
      this.pull = T.pull;
      this.field = this.r * T.fieldMul + T.fieldAdd;   // gravity ring radius
      this.cLight = U.mix(this.color, '#ffffff', 0.55);
      this.cDark = U.mix(this.color, '#07031a', 0.66);
      this.isStart = !!o.start;
      this.visited = !!o.start;
      this.dead = false;
      this.fuse = -1;            // star countdown (seconds), -1 = not lit
      this.flash = 0;            // landing flash
      this.spin = Math.random() * TAU;
      this.craters = [];
      for (let i = 0; i < 4; i++) {
        this.craters.push({ a: Math.random() * TAU, d: 0.15 + Math.random() * 0.6, s: 0.1 + Math.random() * 0.18 });
      }
      this.blast = this.r + C.STAR_BLAST;
    }

    draw(ctx, t) {
      if (this.dead) return;
      const { x, y, r, color, field } = this;
      const lit = this.fuse >= 0;
      const warn = lit ? 0.5 + 0.5 * Math.sin(t * (10 + (C.STAR_FUSE - this.fuse) * 14)) : 0;

      ctx.save();
      ctx.translate(x, y);

      // --- gravity well: soft fill + dashed outer ring + inward-flowing rings
      const g = ctx.createRadialGradient(0, 0, r, 0, 0, field);
      g.addColorStop(0, U.rgba(color, 0.2));
      g.addColorStop(1, U.rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, field, 0, TAU); ctx.fill();

      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 9]);
      ctx.lineDashOffset = -t * 22;
      ctx.strokeStyle = U.rgba(color, 0.55);
      ctx.beginPath(); ctx.arc(0, 0, field, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);

      ctx.lineWidth = 1.2;
      for (let k = 0; k < 3; k++) {
        const ph = (t * 0.32 + k / 3) % 1;          // 0 outside -> 1 at surface
        const rr = field - (field - r * 1.1) * ph;
        ctx.strokeStyle = U.rgba(color, 0.32 * (1 - ph) * (ph < 0.1 ? ph * 10 : 1));
        ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
      }

      // --- blast warning for a lit star
      if (lit) {
        ctx.strokeStyle = 'rgba(255,80,80,' + (0.25 + warn * 0.45) + ')';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 8]);
        ctx.beginPath(); ctx.arc(0, 0, this.blast, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
      }

      // --- star corona
      ctx.globalCompositeOperation = 'lighter';
      if (this.type === 'star') {
        ctx.save();
        ctx.rotate(t * 0.6 + this.spin);
        ctx.fillStyle = U.rgba('#ffd27a', 0.55 + warn * 0.4);
        for (let i = 0; i < 10; i++) {
          ctx.rotate(TAU / 10);
          const len = r * (1.28 + 0.1 * Math.sin(t * 3 + i * 1.7) + warn * 0.25);
          ctx.beginPath();
          ctx.moveTo(r * 0.9, -r * 0.1); ctx.lineTo(len, 0); ctx.lineTo(r * 0.9, r * 0.1);
          ctx.fill();
        }
        ctx.restore();
      }
      GS.Sprites.drawGlow(ctx, 0, 0, r * 2.3, lit ? '#ff6a4a' : color, 0.55 + this.flash * 0.4 + warn * 0.3);
      ctx.globalCompositeOperation = 'source-over';

      // --- body
      const bg = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
      bg.addColorStop(0, lit ? U.mix(this.cLight, '#ff8866', warn * 0.7) : this.cLight);
      bg.addColorStop(0.55, color);
      bg.addColorStop(1, this.cDark);
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();

      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.clip();
      if (this.type === 'standard') {
        ctx.fillStyle = U.rgba(this.cDark, 0.35);
        for (const c of this.craters) {
          ctx.beginPath();
          ctx.arc(Math.cos(c.a + this.spin) * c.d * r, Math.sin(c.a + this.spin) * c.d * r, c.s * r, 0, TAU);
          ctx.fill();
        }
      } else if (this.type === 'ice') {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = this.spin + (i * TAU) / 6;
          ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = this.spin + (i * TAU) / 6;
          const px = Math.cos(a) * r * 0.55, py = Math.sin(a) * r * 0.55;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.stroke();
        // glint
        const sx = Math.sin(t * 1.4 + this.spin) * r * 0.5;
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(sx - 2, -r, 4, r * 2);
      } else {
        ctx.fillStyle = U.rgba('#ffffff', 0.18 + warn * 0.3);
        ctx.beginPath(); ctx.arc(-r * 0.2, -r * 0.2, r * 0.45, 0, TAU); ctx.fill();
      }
      ctx.restore();

      // --- rim light
      ctx.lineWidth = 2;
      ctx.strokeStyle = U.rgba(this.cLight, 0.8);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();

      // --- fuse countdown arc
      if (lit) {
        const k = U.clamp01(this.fuse / C.STAR_FUSE);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
      }
      ctx.restore();
      this.flash = Math.max(0, this.flash - 0.05);
    }
  }

  /* ================================================================== */
  /* Crystal                                                              */
  /* ================================================================== */
  class Crystal {
    constructor(x, y) {
      this.x = x; this.y = y;
      this.r = 16;                       // pickup radius (generous: feels good)
      this.alive = true;
      this.phase = Math.random() * TAU;
    }
    draw(ctx, t) {
      if (!this.alive) return;
      const bob = Math.sin(t * 2.2 + this.phase) * 3;
      const x = this.x, y = this.y + bob;
      ctx.globalCompositeOperation = 'lighter';
      GS.Sprites.drawGlow(ctx, x, y, 34, C.CRYSTAL_COLOR, 0.65 + 0.2 * Math.sin(t * 5 + this.phase));
      ctx.globalCompositeOperation = 'source-over';
      const sx = 0.55 + 0.45 * Math.abs(Math.cos(t * 1.6 + this.phase)); // fake 3D spin
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, 1);
      ctx.rotate(Math.PI / 4 * 0 + 0);
      const h = 14, w = 9;
      ctx.beginPath();
      ctx.moveTo(0, -h); ctx.lineTo(w, 0); ctx.lineTo(0, h); ctx.lineTo(-w, 0); ctx.closePath();
      const g = ctx.createLinearGradient(-w, -h, w, h);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, C.CRYSTAL_COLOR);
      g.addColorStop(1, '#a23dd0');
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(0, h); ctx.moveTo(-w, 0); ctx.lineTo(w, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }
  }

  /* ================================================================== */
  /* Asteroid (oscillating along a path)                                  */
  /* ================================================================== */
  class Asteroid {
    constructor(o) {
      this.kind = 'ast';
      this.cx = o.x; this.cy = o.y;
      this.ax = o.ax || 0; this.ay = o.ay || 0;       // oscillation amplitude
      this.sp = o.sp || 1; this.ph = o.ph || 0;
      this.r = o.r || 15;
      this.x = this.cx; this.y = this.cy;
      this.rot = Math.random() * TAU;
      this.near = -1;                                  // flight id of last near-miss
      this.verts = [];
      const n = 9;
      for (let i = 0; i < n; i++) this.verts.push(0.78 + Math.random() * 0.4);
      this.reach = Math.max(Math.abs(this.ax), Math.abs(this.ay)) + this.r;
    }
    update(t) {
      const s = Math.sin(t * this.sp + this.ph);
      this.x = this.cx + this.ax * s;
      this.y = this.cy + this.ay * s;
      this.rot += 0.012 * this.sp;
    }
    hits(b) { return Math.hypot(b.x - this.x, b.y - this.y) < this.r + C.CORE_R * 0.75; }
    nearMiss(b) { return Math.hypot(b.x - this.x, b.y - this.y) < this.r + C.CORE_R + 14; }
    draw(ctx) {
      const n = this.verts.length;
      ctx.globalCompositeOperation = 'lighter';
      GS.Sprites.drawGlow(ctx, this.x, this.y, this.r * 2.6, C.HAZARD_COLOR, 0.5);
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = this.rot + (i * TAU) / n;
        const px = this.x + Math.cos(a) * this.r * this.verts[i];
        const py = this.y + Math.sin(a) * this.r * this.verts[i];
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#1b0f2b'; ctx.fill();
      ctx.lineWidth = 2.4; ctx.strokeStyle = C.HAZARD_COLOR; ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,160,170,0.5)';
      ctx.beginPath(); ctx.arc(this.x - this.r * 0.25, this.y - this.r * 0.2, this.r * 0.3, 0, TAU); ctx.stroke();
    }
  }

  /* ================================================================== */
  /* Laser: 'gate' (two emitters, beam pulses on/off) or 'spin' (sweeper) */
  /* ================================================================== */
  class Laser {
    constructor(o) {
      this.kind = o.k === 'spin' ? 'spin' : 'gate';
      this.near = -1;
      if (this.kind === 'gate') {
        this.x1 = o.x1; this.y1 = o.y1; this.x2 = o.x2; this.y2 = o.y2;
        this.period = o.period || 2.6;
        this.duty = o.duty || 0.5;           // fraction of period that is ON
        this.ph = o.ph || 0;
        this.reach = Math.max(Math.hypot(this.x2 - this.x1, this.y2 - this.y1) / 2, 10);
        this.cx = (this.x1 + this.x2) / 2; this.cy = (this.y1 + this.y2) / 2;
      } else {
        this.cx = o.x; this.cy = o.y; this.len = o.len || 80;
        this.sp = o.sp || 1.2; this.ph = o.ph || 0;
        this.ang = this.ph;
        this.x1 = this.cx - Math.cos(this.ang) * this.len; this.y1 = this.cy - Math.sin(this.ang) * this.len;
        this.x2 = this.cx + Math.cos(this.ang) * this.len; this.y2 = this.cy + Math.sin(this.ang) * this.len;
        this.reach = this.len;
      }
      this.on = true; this.warn = false;
    }
    update(t) {
      if (this.kind === 'gate') {
        const k = (((t + this.ph) % this.period) + this.period) % this.period / this.period;
        this.on = k < this.duty;
        const toOn = (1 - k) * this.period;                // seconds until next ON
        this.warn = !this.on && toOn < 0.55;
      } else {
        this.ang = this.ph + t * this.sp;
        const c = Math.cos(this.ang) * this.len, s = Math.sin(this.ang) * this.len;
        this.x1 = this.cx - c; this.y1 = this.cy - s; this.x2 = this.cx + c; this.y2 = this.cy + s;
        this.on = true;
      }
    }
    hits(b) {
      return this.on && GS.Physics.distToSegment(b.x, b.y, this.x1, this.y1, this.x2, this.y2) < C.CORE_R * 0.75 + 2;
    }
    nearMiss(b) {
      return this.on && GS.Physics.distToSegment(b.x, b.y, this.x1, this.y1, this.x2, this.y2) < C.CORE_R + 12;
    }
    draw(ctx, t) {
      const col = C.HAZARD_COLOR;
      ctx.globalCompositeOperation = 'lighter';
      if (this.on) {
        const w = 1 + 0.12 * Math.sin(t * 40);
        ctx.strokeStyle = U.rgba(col, 0.28); ctx.lineWidth = 14 * w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(this.x1, this.y1); ctx.lineTo(this.x2, this.y2); ctx.stroke();
        ctx.strokeStyle = U.rgba('#ff9aa8', 0.9); ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(this.x1, this.y1); ctx.lineTo(this.x2, this.y2); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(this.x1, this.y1); ctx.lineTo(this.x2, this.y2); ctx.stroke();
      } else {
        ctx.setLineDash([4, 10]);
        ctx.strokeStyle = U.rgba(col, this.warn ? 0.35 + 0.5 * Math.abs(Math.sin(t * 22)) : 0.16);
        ctx.lineWidth = this.warn ? 3 : 1.5;
        ctx.beginPath(); ctx.moveTo(this.x1, this.y1); ctx.lineTo(this.x2, this.y2); ctx.stroke();
        ctx.setLineDash([]);
      }
      GS.Sprites.drawGlow(ctx, this.x1, this.y1, 20, col, this.on ? 0.9 : 0.4);
      GS.Sprites.drawGlow(ctx, this.x2, this.y2, 20, col, this.on ? 0.9 : 0.4);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#1b0f2b'; ctx.strokeStyle = col; ctx.lineWidth = 2;
      for (const p of this.kind === 'gate' ? [[this.x1, this.y1], [this.x2, this.y2]] : [[this.cx, this.cy]]) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, TAU); ctx.fill(); ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }
  }

  /* ================================================================== */
  /* Player core                                                          */
  /* ================================================================== */
  function createCore() {
    return {
      x: 0, y: 0, vx: 0, vy: 0, nx: 0, ny: -1,
      state: 'landed',          // 'landed' | 'flying' | 'dead'
      planet: null,
      well: null, wellMin: Infinity, noBoost: null, gT: 0,
      trail: [],                // recent positions for the ribbon
      squash: 0,
      hue: 0
    };
  }

  /** Draw the Energy Core, its ribbon trail and glow. */
  function drawCore(ctx, core, t, skin) {
    if (core.state === 'dead') return;
    const rainbow = skin.color === 'rainbow';
    const col = rainbow ? U.hsl(t * 120, 100, 65) : skin.color;
    const colHex = rainbow ? '#ffffff' : skin.color;

    // ribbon trail
    const T = core.trail;
    if (T.length > 2) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 1; i < T.length; i++) {
        const k = i / T.length;
        ctx.strokeStyle = rainbow ? U.hsl(t * 120 - (T.length - i) * 9, 100, 62, k * 0.7) : U.rgba(colHex, k * 0.7);
        ctx.lineWidth = 2 + k * 8;
        ctx.beginPath();
        ctx.moveTo(T[i - 1].x, T[i - 1].y); ctx.lineTo(T[i].x, T[i].y);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
      ctx.globalCompositeOperation = 'source-over';
    }

    const pulse = 1 + 0.08 * Math.sin(t * 9);
    const r = C.CORE_R;
    ctx.globalCompositeOperation = 'lighter';
    GS.Sprites.drawGlow(ctx, core.x, core.y, r * 4.2 * pulse, rainbow ? '#c8a8ff' : colHex, 0.95);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.translate(core.x, core.y);
    if (core.state === 'flying') ctx.rotate(Math.atan2(core.vy, core.vx));
    else ctx.rotate(Math.atan2(core.ny, core.nx) + Math.PI / 2);
    const sq = core.squash;
    ctx.scale(1 + sq * 0.5 + (core.state === 'flying' ? 0.18 : 0), 1 - sq * 0.4);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
    ctx.restore();
    core.squash *= 0.86;
  }

  /* ================================================================== */
  /* Factories from plain data (used by levelgen + stage definitions)     */
  /* ================================================================== */
  Ent.Planet = Planet;
  Ent.Crystal = Crystal;
  Ent.Asteroid = Asteroid;
  Ent.Laser = Laser;
  Ent.createCore = createCore;
  Ent.drawCore = drawCore;
  Ent.makeHazard = function (o) {
    return o.k === 'ast' ? new Asteroid(o) : new Laser(o);
  };
})();
