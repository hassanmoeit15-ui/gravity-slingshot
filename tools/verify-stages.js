#!/usr/bin/env node
/**
 * Offline stage solver. Brute-forces launch angles/powers with the *same*
 * physics the game uses and reports the minimum number of launches needed to
 * collect every crystal (hazards ignored — they only add timing difficulty).
 * Used to prove every handcrafted stage is actually solvable within its
 * launch limit.   Usage: node tools/verify-stages.js
 */
global.window = global;
const path = require('path');
const load = (f) => require(path.join(__dirname, '..', 'www', 'js', f));
load('config.js'); load('physics.js'); load('entities.js'); load('levelgen.js');
const { C, U, Physics, Gen } = global.GS;

const ANGLE_STEP = (Math.PI * 2) / 150;
const POWERS = [0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
const NBINS = 12;

function simulate(planets, crystals, from, dirAng, power) {
  const core = { x: from.x, y: from.y, nx: from.nx, ny: from.ny, planet: from.planet };
  const ls = Physics.launchState(core, Math.cos(dirAng), Math.sin(dirAng), power);
  const b = { x: ls.x, y: ls.y, vx: ls.vx, vy: ls.vy, well: ls.well, wellMin: ls.wellMin, noBoost: ls.noBoost };
  let mask = 0;
  for (let i = 0; i < 700; i++) {
    Physics.step(b, planets, C.SIM_DT);
    for (let c = 0; c < crystals.length; c++) {
      if (mask & (1 << c)) continue;
      if (Math.hypot(b.x - crystals[c].x, b.y - crystals[c].y) < crystals[c].r + C.CORE_R) mask |= 1 << c;
    }
    const hit = Physics.collide(b, planets);
    if (hit) {
      if (hit.type === 'ice') { Physics.bounceIce(b, hit); continue; }
      const nx = (b.x - hit.x), ny = (b.y - hit.y), d = Math.hypot(nx, ny);
      return { landed: hit, nx: nx / d, ny: ny / d, mask, x: hit.x + (nx / d) * (hit.r + C.CORE_R), y: hit.y + (ny / d) * (hit.r + C.CORE_R) };
    }
    if (b.x < -60 || b.x > 540 || b.y > 914 || b.y < -60) return null;
  }
  return null;
}

let failed = false;
Gen.STAGES.forEach((stage, idx) => {
  const { world, start } = Gen.buildStage(idx);
  const planets = world.planets, crystals = world.crystals;
  const full = (1 << crystals.length) - 1;
  const bin = (nx, ny) => Math.round(((Math.atan2(ny, nx) + Math.PI) / (Math.PI * 2)) * NBINS) % NBINS;
  const key = (p, nx, ny, m) => planets.indexOf(p) + ':' + bin(nx, ny) + ':' + m;

  let frontier = [{ planet: start, x: start.x, y: start.y - start.r - C.CORE_R, nx: 0, ny: -1, mask: 0 }];
  const seen = new Set([key(start, 0, -1, 0)]);
  let solvedAt = -1, bestMask = 0;
  for (let depth = 1; depth <= stage.launches && solvedAt < 0; depth++) {
    const next = [];
    for (const s of frontier) {
      for (let a = 0; a < 150 && solvedAt < 0; a++) {
        for (const pw of POWERS) {
          const res = simulate(planets, crystals, s, a * ANGLE_STEP, pw);
          if (!res) continue;
          const mask = s.mask | res.mask;
          bestMask = Math.max(bestMask, mask);
          if (mask === full) { solvedAt = depth; break; }
          const k = key(res.landed, res.nx, res.ny, mask);
          if (!seen.has(k)) {
            seen.add(k);
            next.push({ planet: res.landed, x: res.x, y: res.y, nx: res.nx, ny: res.ny, mask });
          }
        }
      }
      if (solvedAt >= 0) break;
    }
    frontier = next;
    process.stdout.write(`  stage ${idx + 1} depth ${depth}: ${frontier.length} states\r`);
  }
  const got = [...Array(crystals.length).keys()].filter((i) => bestMask & (1 << i)).length;
  if (solvedAt > 0) {
    console.log(`Stage ${idx + 1} "${stage.name}": SOLVABLE in ${solvedAt} launches (limit ${stage.launches}, par ${stage.par})`);
  } else {
    failed = true;
    console.log(`Stage ${idx + 1} "${stage.name}": NOT solved within ${stage.launches} launches (best ${got}/${crystals.length} crystals)`);
    crystals.forEach((c, i) => { if (!(bestMask & (1 << i))) console.log(`    unreachable crystal #${i} at (${c.x}, ${c.y})`); });
  }
});
process.exit(failed ? 1 : 0);
