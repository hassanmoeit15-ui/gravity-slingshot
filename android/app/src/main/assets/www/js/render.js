/**
 * render.js — all canvas drawing. Reads game state, never mutates it.
 *   - responsive fit of the 480x854 design box to any screen
 *   - parallax neon-space background
 *   - world pass (planets, crystals, hazards, core, aim line, FX)
 *   - screen-space overlays (danger edges, bullet-time vignette, flash)
 */
(function () {
  'use strict';
  const GS = window.GS;
  const { C, U, FX, Ent } = GS;
  const TAU = U.TAU;

  let canvas, ctx;
  const V = { scale: 1, offX: 0, offY: 0, cw: 1, ch: 1, dpr: 1 };
  let bgGrad = null, vignette = null;
  const stars = [];

  function initStars() {
    stars.length = 0;
    for (let layer = 0; layer < 3; layer++) {
      const n = [70, 50, 28][layer];
      for (let i = 0; i < n; i++) {
        stars.push({
          x: Math.random(), y: Math.random(), layer,
          s: [1, 1.6, 2.4][layer], tw: Math.random() * TAU,
          c: ['#9aa8ff', '#ffffff', '#ffc2f2'][(Math.random() * 3) | 0]
        });
      }
    }
  }

  const Render = (GS.Render = {
    V,
    init(c) {
      canvas = c;
      ctx = canvas.getContext('2d', { alpha: false });
      initStars();
      Render.resize();
    },

    resize() {
      const rect = canvas.getBoundingClientRect();
      V.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.max(1, Math.round(rect.width * V.dpr));
      canvas.height = Math.max(1, Math.round(rect.height * V.dpr));
      V.cw = canvas.width; V.ch = canvas.height;
      V.scale = Math.min(V.cw / C.W, V.ch / C.H);
      V.offX = (V.cw - C.W * V.scale) / 2;
      V.offY = (V.ch - C.H * V.scale) / 2;

      bgGrad = ctx.createLinearGradient(0, 0, 0, V.ch);
      bgGrad.addColorStop(0, '#03010c');
      bgGrad.addColorStop(0.55, '#0a0524');
      bgGrad.addColorStop(1, '#150a3c');
      vignette = ctx.createRadialGradient(V.cw / 2, V.ch / 2, Math.min(V.cw, V.ch) * 0.25, V.cw / 2, V.ch / 2, Math.max(V.cw, V.ch) * 0.75);
      vignette.addColorStop(0, 'rgba(10,20,60,0)');
      vignette.addColorStop(1, 'rgba(2,0,12,0.85)');
    },

    /** Visible world rectangle for a given camera Y (top of the design box). */
    visible(camY) {
      return {
        x0: -V.offX / V.scale, x1: (V.cw - V.offX) / V.scale,
        y0: camY - V.offY / V.scale, y1: camY + (V.ch - V.offY) / V.scale
      };
    },

    /** Screen delta (CSS px) -> world delta. */
    cssToWorld(d) { return (d * V.dpr) / V.scale; },

    drawBackground(camY, t) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, V.cw, V.ch);

      // soft nebula blobs, slow parallax
      ctx.globalCompositeOperation = 'lighter';
      const neb = [
        ['#5b2bd6', 0.22, 0.2, 0.65, 0.05], ['#d62b9a', 0.8, 0.55, 0.6, 0.07], ['#2b7dd6', 0.3, 0.9, 0.7, 0.04]
      ];
      for (const n of neb) {
        const y = (((n[2] * V.ch - camY * n[4] * V.scale) % (V.ch * 1.4)) + V.ch * 1.4) % (V.ch * 1.4) - V.ch * 0.2;
        const r = n[3] * V.cw;
        GS.Sprites.drawGlow(ctx, n[1] * V.cw, y, r, n[0], 0.13);
      }
      ctx.globalCompositeOperation = 'source-over';

      // star layers
      const par = [0.04, 0.1, 0.2];
      for (const s of stars) {
        const py = (((s.y * V.ch - camY * par[s.layer] * V.scale) % V.ch) + V.ch) % V.ch;
        const a = 0.45 + 0.4 * Math.sin(t * 1.6 + s.tw);
        ctx.globalAlpha = a * (0.5 + s.layer * 0.25);
        ctx.fillStyle = s.c;
        const sz = s.s * V.dpr;
        ctx.fillRect(s.x * V.cw, py, sz, sz);
      }
      ctx.globalAlpha = 1;
    },

    /**
     * Draw a full frame.
     * S = game state, see game.js. Needs: camY, t, planets, crystals, hazards,
     * core, aim, timeScale, mode, dangerEdges
     */
    draw(S) {
      const t = S.t;
      Render.drawBackground(S.camY, S.clock);

      const sh = FX.shakeOffset(V.scale);
      ctx.setTransform(V.scale, 0, 0, V.scale, V.offX + sh.x, V.offY - S.camY * V.scale + sh.y);
      const vis = Render.visible(S.camY);
      const y0 = vis.y0 - 160, y1 = vis.y1 + 160;

      // Stage playfield outline (subtle) so the box edges read as "space".
      for (const p of S.planets) { if (p.y > y0 - p.field && p.y < y1 + p.field) p.draw(ctx, S.clock); }
      for (const c of S.crystals) { if (c.y > y0 && c.y < y1) c.draw(ctx, S.clock); }
      for (const h of S.hazards) { if (h.cy > y0 - 200 && h.cy < y1 + 200) h.draw(ctx, S.clock); }

      if (S.core) Ent.drawCore(ctx, S.core, S.clock, S.skin);

      if (S.aim && S.aim.active) Render.drawAim(S);

      FX.draw(ctx);

      // ----- screen space overlays
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (S.timeScale < 0.95) {
        ctx.globalAlpha = (1 - S.timeScale) * 0.9;
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, V.cw, V.ch);
        ctx.globalAlpha = 1;
      }
      if (S.danger > 0.01) Render.drawDanger(S);
      if (FX.flash > 0.01) {
        ctx.globalAlpha = Math.min(0.6, FX.flash);
        ctx.fillStyle = FX.flashColor;
        ctx.fillRect(0, 0, V.cw, V.ch);
        ctx.globalAlpha = 1;
      }
    },

    /** Slingshot band, power ring and dotted trajectory prediction. */
    drawAim(S) {
      const a = S.aim, core = S.core;
      if (!core || core.state !== 'landed') return;
      const skinCol = S.skin.color === 'rainbow' ? '#ffffff' : S.skin.color;
      const len = a.len;                       // clamped drag length (world px)
      const ux = a.ux, uy = a.uy;              // unit vector of the *launch* direction
      const limited = a.limited;               // power capped by low energy
      const col = limited ? '#ff6b7a' : skinCol;

      ctx.globalCompositeOperation = 'lighter';
      // elastic band: from the pulled-back handle to the core
      const hx = core.x - ux * len, hy = core.y - uy * len;
      ctx.lineCap = 'round';
      ctx.strokeStyle = U.rgba(col, 0.35); ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(core.x, core.y); ctx.stroke();
      ctx.strokeStyle = U.rgba('#ffffff', 0.8); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(core.x, core.y); ctx.stroke();
      GS.Sprites.drawGlow(ctx, hx, hy, 22, col, 0.85);

      // power ring
      ctx.strokeStyle = U.rgba(col, 0.9); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(core.x, core.y, 21, -Math.PI / 2, -Math.PI / 2 + TAU * a.power); ctx.stroke();
      ctx.strokeStyle = U.rgba(col, 0.2); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(core.x, core.y, 21, 0, TAU); ctx.stroke();

      // dotted prediction
      const pr = a.pred;
      if (pr) {
        const pts = pr.pts, n = pts.length / 2;
        for (let i = 0; i < n; i++) {
          const k = 1 - i / n;
          const r = 1.6 + k * 2.6;
          GS.Sprites.drawGlow(ctx, pts[i * 2], pts[i * 2 + 1], r * 2.4, col, 0.25 + k * 0.7);
          ctx.fillStyle = U.rgba('#ffffff', 0.3 + k * 0.6);
          ctx.beginPath(); ctx.arc(pts[i * 2], pts[i * 2 + 1], r * 0.7, 0, TAU); ctx.fill();
        }
        // ice bounce markers
        for (let i = 0; i < pr.bounces.length; i += 2) {
          GS.Sprites.drawGlow(ctx, pr.bounces[i], pr.bounces[i + 1], 26, '#8bd3ff', 0.9);
        }
        // landing target
        if (pr.end === 'land' && n > 0) {
          const ex = pts[(n - 1) * 2], ey = pts[(n - 1) * 2 + 1];
          const pulse = 1 + 0.15 * Math.sin(S.clock * 9);
          ctx.strokeStyle = U.rgba('#ffffff', 0.9); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(ex, ey, 9 * pulse, 0, TAU); ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';
      ctx.globalCompositeOperation = 'source-over';
    },

    /** Red glow at screen edges when the core is near a lethal boundary. */
    drawDanger(S) {
      const e = S.dangerEdges, a = S.danger;
      const w = V.cw * 0.16, h = V.ch * 0.14;
      const mk = (x0, y0, x1, y1, ex) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(255,40,80,' + Math.min(0.5, a * ex) + ')');
        g.addColorStop(1, 'rgba(255,40,80,0)');
        return g;
      };
      if (e.l > 0) { ctx.fillStyle = mk(0, 0, w, 0, e.l); ctx.fillRect(0, 0, w, V.ch); }
      if (e.r > 0) { ctx.fillStyle = mk(V.cw, 0, V.cw - w, 0, e.r); ctx.fillRect(V.cw - w, 0, w, V.ch); }
      if (e.b > 0) { ctx.fillStyle = mk(0, V.ch, 0, V.ch - h, e.b); ctx.fillRect(0, V.ch - h, V.cw, h); }
      if (e.t > 0) { ctx.fillStyle = mk(0, 0, 0, h, e.t); ctx.fillRect(0, 0, V.cw, h); }
    }
  });
})();
