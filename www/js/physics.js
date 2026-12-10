/**
 * physics.js — pure gravity / orbital math. No DOM, no rendering.
 * The same functions drive the live simulation, the trajectory prediction
 * line and the offline stage solver (tools/verify-stages.js), so what the
 * dotted line shows is exactly what will happen.
 *
 * A "body" is any object with { x, y, vx, vy } plus optional tracking fields
 * (well, wellMin, noBoost) used for the slingshot-boost mechanic.
 */
(function () {
  'use strict';
  const GS = window.GS;
  const { C, U } = GS;

  const Physics = (GS.Physics = {});
  const _a = { ax: 0, ay: 0, t: 0, dom: null };

  /**
   * Gravity acceleration at (x,y) summed over every live planet.
   * Each planet pulls like an inverse-square field that fades smoothly to
   * zero at the edge of its visible gravity ring, so wells feel local and
   * paths curve smoothly instead of snapping.
   * Returns a shared scratch object {ax, ay, t (0..1 strongest well), dom}.
   */
  Physics.accel = function (x, y, planets, out) {
    out = out || _a;
    let ax = 0, ay = 0, maxA = 0, t = 0, dom = null;
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      if (p.dead) continue;
      const dx = p.x - x, dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      const f = p.field;
      if (d2 >= f * f) continue;
      const dd = Math.sqrt(d2) || 0.001;
      const d = Math.max(dd, p.r * 0.8);
      const fall = (f - d) / (f - p.r);
      const tt = fall < 0 ? 0 : fall > 1 ? 1 : fall;
      const k = p.r / d;
      const a = p.pull * k * k * tt;
      ax += (dx / dd) * a;
      ay += (dy / dd) * a;
      if (a > maxA) { maxA = a; dom = p; }
      if (tt > t) t = tt;
    }
    out.ax = ax; out.ay = ay; out.t = t; out.dom = dom;
    return out;
  };

  /**
   * Advance a body by dt. Semi-implicit Euler (stable for orbits at 120 Hz).
   * Also implements the slingshot boost: when a body exits a well it passed
   * close to, it gains speed proportional to how tight the pass was.
   */
  Physics.step = function (b, planets, dt) {
    const a = Physics.accel(b.x, b.y, planets, _a);
    b.vx += a.ax * dt;
    b.vy += a.ay * dt;
    let sp2 = b.vx * b.vx + b.vy * b.vy;
    if (sp2 > C.MAX_SPEED * C.MAX_SPEED) {
      const k = C.MAX_SPEED / Math.sqrt(sp2);
      b.vx *= k; b.vy *= k;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.gT = a.t; // strongest well intensity -> drives the audio hum

    const dom = a.dom;
    if (dom !== b.well) {
      const w = b.well;
      if (w && !w.dead) {
        if (w === b.noBoost) {
          b.noBoost = null; // leaving the planet we launched from is not a sling
        } else if (b.wellMin < w.r * C.SLING_RANGE) {
          const close = U.clamp01(1 - (b.wellMin - w.r) / (w.r * (C.SLING_RANGE - 1)));
          const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
          const ns = Math.min(C.MAX_SPEED, sp * (1 + C.SLING_BOOST * close));
          const k = ns / (sp || 1);
          b.vx *= k; b.vy *= k;
          b.slingEvent = { planet: w, gain: ns - sp, close };
        }
      }
      b.well = dom;
      b.wellMin = dom ? Math.hypot(dom.x - b.x, dom.y - b.y) : Infinity;
    } else if (dom) {
      const d = Math.hypot(dom.x - b.x, dom.y - b.y);
      if (d < b.wellMin) b.wellMin = d;
    }
  };

  /** First live planet whose surface the body is touching, or null. */
  Physics.collide = function (b, planets) {
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      if (p.dead) continue;
      const dx = b.x - p.x, dy = b.y - p.y;
      const rr = p.r + C.CORE_R;
      if (dx * dx + dy * dy < rr * rr) return p;
    }
    return null;
  };

  /** Ice planet: reflect off the surface and re-launch at 1.4x speed. */
  Physics.bounceIce = function (b, p) {
    let nx = b.x - p.x, ny = b.y - p.y;
    const d = Math.hypot(nx, ny) || 1;
    nx /= d; ny /= d;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
    let sp = Math.hypot(b.vx, b.vy) || 1;
    const ns = Math.min(C.MAX_SPEED, Math.max(sp * C.ICE_MULT, C.ICE_MIN_SPEED));
    b.vx *= ns / sp; b.vy *= ns / sp;
    // guarantee a clean exit so the body can't re-collide next step
    const out = b.vx * nx + b.vy * ny;
    if (out < 120) { b.vx += nx * (120 - out); b.vy += ny * (120 - out); }
    b.x = p.x + nx * (p.r + C.CORE_R + 1.5);
    b.y = p.y + ny * (p.r + C.CORE_R + 1.5);
    b.well = p; b.wellMin = p.r + C.CORE_R; b.noBoost = p;
  };

  /**
   * Convert a pull-back aim direction + power (0..1) into a launch state.
   * Aiming into the planet is mirrored outward so the core never tunnels.
   * `core` must carry the surface normal (nx, ny) and position.
   */
  Physics.launchState = function (core, dirx, diry, power) {
    let dx = dirx, dy = diry;
    let l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const dot = dx * core.nx + dy * core.ny;
    if (dot < 0.1) {
      dx += (0.1 - dot) * core.nx;
      dy += (0.1 - dot) * core.ny;
      l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
    }
    const sp = U.lerp(C.MIN_LAUNCH, C.MAX_LAUNCH, power);
    return {
      x: core.x, y: core.y, vx: dx * sp, vy: dy * sp,
      well: core.planet, wellMin: core.planet.r + C.CORE_R, noBoost: core.planet,
      dx, dy
    };
  };

  /** Energy cost of a launch at the given power. */
  Physics.launchCost = function (power) {
    return C.COST_MIN + C.COST_RANGE * power;
  };

  /**
   * Simulate a launch ahead of time and return points for the dotted line.
   * Planet-only (hazards are timing-dependent, so the player must read those).
   * Ice bounces are followed so the player can plan chained slings.
   * @returns {{pts:number[], end:string, endPlanet:object|null, bounces:number[]}}
   */
  Physics.predict = function (start, planets, maxSteps, stride, bounds) {
    const b = {
      x: start.x, y: start.y, vx: start.vx, vy: start.vy,
      well: start.well, wellMin: start.wellMin, noBoost: start.noBoost
    };
    const pts = [], bounces = [];
    let end = 'time', endPlanet = null;
    for (let i = 0; i < maxSteps; i++) {
      Physics.step(b, planets, C.SIM_DT);
      const hit = Physics.collide(b, planets);
      if (hit) {
        if (hit.type === 'ice') {
          Physics.bounceIce(b, hit);
          bounces.push(b.x, b.y);
        } else {
          pts.push(b.x, b.y);
          end = 'land'; endPlanet = hit;
          break;
        }
      }
      if (bounds && (b.x < bounds.x0 || b.x > bounds.x1 || b.y > bounds.y1 || b.y < bounds.y0)) {
        end = 'out';
        break;
      }
      if (i % stride === 0) pts.push(b.x, b.y);
    }
    return { pts, end, endPlanet, bounces };
  };

  /** Distance from point to segment (used for laser collisions). */
  Physics.distToSegment = function (px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const l2 = abx * abx + aby * aby || 1;
    let t = ((px - ax) * abx + (py - ay) * aby) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
  };
})();
