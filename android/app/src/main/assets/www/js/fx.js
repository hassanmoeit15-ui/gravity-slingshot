/**
 * fx.js — game-feel layer: glow sprites, particles, shockwave rings,
 * floating score text, trauma-based screen shake, hit-stop and screen flash.
 * Purely visual state; the game decides *when* to trigger each effect.
 */
(function () {
  'use strict';
  const GS = window.GS;
  const { U } = GS;

  /* ---------- Cached radial glow sprites (fast additive blobs) ---------- */
  const glowCache = {};
  GS.Sprites = {
    glow(color) {
      let c = glowCache[color];
      if (!c) {
        c = document.createElement('canvas');
        c.width = c.height = 96;
        const g = c.getContext('2d');
        const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
        grad.addColorStop(0, U.rgba(color, 1));
        grad.addColorStop(0.25, U.rgba(color, 0.55));
        grad.addColorStop(0.6, U.rgba(color, 0.14));
        grad.addColorStop(1, U.rgba(color, 0));
        g.fillStyle = grad;
        g.fillRect(0, 0, 96, 96);
        glowCache[color] = c;
      }
      return c;
    },
    /** Draw a glow blob centred at x,y with the given radius. */
    drawGlow(ctx, x, y, radius, color, alpha) {
      ctx.globalAlpha = alpha === undefined ? 1 : alpha;
      ctx.drawImage(GS.Sprites.glow(color), x - radius, y - radius, radius * 2, radius * 2);
      ctx.globalAlpha = 1;
    }
  };

  const MAX_PARTS = 700;

  const FX = (GS.FX = {
    parts: [],
    rings: [],
    texts: [],
    trauma: 0,       // 0..1 screen shake
    hitstop: 0,      // seconds of world freeze remaining
    flash: 0,        // white screen flash 0..1
    flashColor: '#ffffff',

    reset() {
      FX.parts.length = 0; FX.rings.length = 0; FX.texts.length = 0;
      FX.trauma = 0; FX.hitstop = 0; FX.flash = 0;
    },

    /** Generic particle burst. */
    burst(x, y, n, o) {
      o = o || {};
      const speed = o.speed || 220, life = o.life || 0.7, size = o.size || 3;
      for (let i = 0; i < n && FX.parts.length < MAX_PARTS; i++) {
        const a = o.angle !== undefined ? o.angle + (Math.random() - 0.5) * (o.spread || U.TAU) : Math.random() * U.TAU;
        const s = speed * (0.25 + Math.random() * 0.75);
        const col = o.colors ? o.colors[(Math.random() * o.colors.length) | 0] : o.color || '#ffffff';
        FX.parts.push({
          x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
          life: life * (0.5 + Math.random() * 0.5), max: life,
          size: size * (0.5 + Math.random()), color: col,
          drag: o.drag === undefined ? 1.8 : o.drag, grav: o.grav || 0
        });
      }
    },

    /** Soft glowing trail puff (called every frame while flying). */
    puff(x, y, color, size) {
      if (FX.parts.length >= MAX_PARTS) return;
      FX.parts.push({
        x: x + (Math.random() - 0.5) * 3, y: y + (Math.random() - 0.5) * 3,
        vx: (Math.random() - 0.5) * 18, vy: (Math.random() - 0.5) * 18,
        life: 0.45, max: 0.45, size: size || 5, color, drag: 2.5, grav: 0
      });
    },

    ring(x, y, color, maxR, life, width) {
      FX.rings.push({ x, y, color, r: 4, maxR, life: life || 0.5, t: 0, width: width || 3 });
    },

    text(x, y, str, color, size) {
      FX.texts.push({ x, y, str, color: color || '#fff', size: size || 20, t: 0, life: 1.0 });
    },

    shake(amount) { FX.trauma = Math.min(1, FX.trauma + amount); },
    hitStop(ms) { FX.hitstop = Math.max(FX.hitstop, ms / 1000); },
    flashScreen(a, color) { FX.flash = Math.max(FX.flash, a); FX.flashColor = color || '#ffffff'; },

    /** Current screen-shake offset in device pixels. */
    shakeOffset(scale) {
      if (FX.trauma <= 0.001) return { x: 0, y: 0 };
      const m = FX.trauma * FX.trauma * 22 * scale;
      return { x: (Math.random() * 2 - 1) * m, y: (Math.random() * 2 - 1) * m };
    },

    update(dt) {
      FX.trauma = Math.max(0, FX.trauma - dt * 1.9);
      FX.flash = Math.max(0, FX.flash - dt * 3.2);
      const P = FX.parts;
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i];
        p.life -= dt;
        if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
        const d = Math.max(0, 1 - p.drag * dt);
        p.vx *= d; p.vy = p.vy * d + p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      const R = FX.rings;
      for (let i = R.length - 1; i >= 0; i--) {
        const r = R[i];
        r.t += dt;
        if (r.t >= r.life) { R.splice(i, 1); continue; }
        r.r = U.lerp(4, r.maxR, U.easeOutCubic(r.t / r.life));
      }
      const T = FX.texts;
      for (let i = T.length - 1; i >= 0; i--) {
        const t = T[i];
        t.t += dt;
        if (t.t >= t.life) T.splice(i, 1);
      }
    },

    /** Draw world-space effects (call with the world transform active). */
    draw(ctx) {
      ctx.globalCompositeOperation = 'lighter';
      const P = FX.parts;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        const k = p.life / p.max;
        const r = p.size * (0.4 + k * 1.2);
        GS.Sprites.drawGlow(ctx, p.x, p.y, r * 2.2, p.color, k * 0.9);
      }
      for (let i = 0; i < FX.rings.length; i++) {
        const r = FX.rings[i];
        const k = 1 - r.t / r.life;
        ctx.strokeStyle = U.rgba(r.color, k * 0.85);
        ctx.lineWidth = r.width * (0.4 + k);
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, U.TAU); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < FX.texts.length; i++) {
        const t = FX.texts[i];
        const k = t.t / t.life;
        const pop = k < 0.15 ? U.easeOutBack(k / 0.15) : 1;
        ctx.globalAlpha = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
        ctx.font = '800 ' + Math.round(t.size * pop) + 'px "Trebuchet MS",system-ui,sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(5,3,20,0.8)';
        ctx.strokeText(t.str, t.x, t.y - k * 46);
        ctx.fillStyle = t.color;
        ctx.fillText(t.str, t.x, t.y - k * 46);
      }
      ctx.globalAlpha = 1;
    }
  });
})();
