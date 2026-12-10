/**
 * game.js — rules, state machine, input and the main loop.
 *
 * States: menu -> playing -> (dying | winning) -> over, plus paused.
 * Physics runs on a fixed 120 Hz step scaled by the bullet-time factor, so
 * slow motion is smooth and the simulation is deterministic.
 */
(function () {
  'use strict';
  const GS = window.GS;
  const { C, U, Physics, FX, Audio, Gen, UI, Save, Ent, Render } = GS;

  const Game = (GS.Game = {});

  /** Single mutable game state, read by the renderer. */
  const S = (Game.S = {
    state: 'menu',            // menu | playing | paused | dying | winning | over
    mode: null,               // 'endless' | 'stage'
    stageIndex: 0,
    planets: [], crystals: [], hazards: [],
    core: null,
    t: 0,                     // world time (scaled by bullet time)
    clock: 0,                 // wall-clock time for pure visuals
    camY: 0, camTarget: 0,
    bonus: 0, height: 0, score: 0,
    combo: 1, flightCrystals: 0, flightId: 0,
    energy: C.ENERGY_MAX,
    launchesLeft: 0, launchesMax: 0,
    crystalsLeft: 0, crystalsTotal: 0,
    timeScale: 1,
    aim: { dragging: false, active: false, valid: false, sx: 0, sy: 0, dx: 0, dy: 0, ux: 0, uy: -1, len: 0, power: 0, limited: false, cost: 0, pred: null },
    skin: Save.skin(),
    danger: 0, dangerEdges: { l: 0, r: 0, t: 0, b: 0 },
    gen: null,
    landedTime: 0, overTimer: 0, reason: '', failTitle: 'GAME OVER',
    menuAngle: 0
  });

  let canvas, lastTime = 0, acc = 0, pruneTick = 0, fuseTick = 0;

  /* ================================================================== */
  /* Run setup                                                            */
  /* ================================================================== */
  function resetRun(mode) {
    S.mode = mode;
    S.t = 0; S.camY = 0; S.camTarget = 0;
    S.bonus = 0; S.height = 0; S.score = 0;
    S.combo = 1; S.flightCrystals = 0; S.flightId = 0;
    S.energy = C.ENERGY_MAX;
    S.timeScale = 1; acc = 0;
    S.landedTime = 0; S.overTimer = 0; S.reason = '';
    S.danger = 0;
    S.aim.dragging = S.aim.active = S.aim.valid = false;
    S.skin = Save.skin();
    S.core = Ent.createCore();
    FX.reset();
    Audio.humStop();
  }

  function placeCoreOn(planet, angle) {
    const c = S.core;
    c.state = 'landed'; c.planet = planet;
    c.nx = Math.cos(angle); c.ny = Math.sin(angle);
    c.x = planet.x + c.nx * (planet.r + C.CORE_R);
    c.y = planet.y + c.ny * (planet.r + C.CORE_R);
    c.vx = c.vy = 0; c.trail.length = 0;
    c.well = null; c.noBoost = null;
  }

  Game.startEndless = function () {
    resetRun('endless');
    S.planets = []; S.crystals = []; S.hazards = [];
    S.gen = Gen.createEndless((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    const start = S.gen.init(S);
    placeCoreOn(start, -Math.PI / 2);
    S.state = 'playing';
    UI.show(null); UI.showHUD(true, 'endless');
    Save.data.plays++; Save.save();
    UI.showTutorial(!Save.data.tutorialSeen);
  };

  Game.startStage = function (i) {
    resetRun('stage');
    S.stageIndex = i;
    const b = Gen.buildStage(i);
    S.planets = b.world.planets; S.crystals = b.world.crystals; S.hazards = b.world.hazards;
    S.gen = null;
    S.launchesMax = S.launchesLeft = b.stage.launches;
    S.crystalsTotal = S.crystalsLeft = S.crystals.length;
    placeCoreOn(b.start, -Math.PI / 2);
    S.state = 'playing';
    UI.show(null); UI.showHUD(true, 'stage');
    UI.toast(b.stage.name.toUpperCase(), '#7df9ff');
    UI.showTutorial(!Save.data.tutorialSeen && i === 0);
  };

  Game.restart = function () {
    if (S.mode === 'stage') Game.startStage(S.stageIndex); else Game.startEndless();
  };

  Game.toMenu = function () {
    S.state = 'menu'; S.mode = null;
    S.aim.dragging = S.aim.active = false;
    Audio.humStop();
    buildMenuScene();
    UI.showHUD(false); UI.showTutorial(false);
    UI.refreshMenu(); UI.show('menu');
  };

  function buildMenuScene() {
    FX.reset();
    S.camY = 0; S.timeScale = 1;
    S.planets = [
      new Ent.Planet({ x: 240, y: 600, r: 48, type: 'standard' }),
      new Ent.Planet({ x: 85, y: 330, r: 30, type: 'ice' }),
      new Ent.Planet({ x: 395, y: 230, r: 26, type: 'star' })
    ];
    S.crystals = [new Ent.Crystal(170, 450), new Ent.Crystal(330, 380), new Ent.Crystal(250, 300)];
    S.hazards = [];
    S.core = Ent.createCore();
    S.core.state = 'flying';
    S.menuAngle = 0;
  }

  Game.pause = function () {
    if (S.state !== 'playing') return;
    S.state = 'paused'; S.aim.dragging = S.aim.active = false;
    Audio.humStop();
    UI.show('pause');
  };
  Game.resume = function () {
    if (S.state !== 'paused') return;
    S.state = 'playing'; UI.show(null);
  };

  /* ================================================================== */
  /* Gameplay events                                                      */
  /* ================================================================== */
  function popup(x, y, str, color, size) { FX.text(x, y - 18, str, color, size); }

  const COMBO_WORDS = { 3: 'TRIPLE!', 4: 'QUAD!', 5: 'MEGA COMBO!', 6: 'ULTRA!', 8: 'GODLIKE!', 10: 'COSMIC!' };

  function smashCrystal(cr) {
    const c = S.core;
    cr.alive = false;
    const combo = S.combo;
    const pts = 100 * combo;
    S.bonus += pts;
    S.flightCrystals++;
    S.combo++;

    FX.burst(cr.x, cr.y, 22 + combo * 2, { colors: [C.CRYSTAL_COLOR, '#ffffff', '#ffd0f4'], speed: 320, life: 0.8, size: 3.2 });
    FX.ring(cr.x, cr.y, C.CRYSTAL_COLOR, 56 + combo * 5, 0.45, 3);
    FX.shake(Math.min(0.55, 0.2 + combo * 0.04));
    Audio.shatter(combo);
    GS.Haptics.vibrate(combo >= 3 ? 35 : 18);

    popup(cr.x, cr.y, '+' + pts, '#ffffff', 20 + Math.min(combo, 8) * 2);
    if (COMBO_WORDS[combo]) {
      FX.text(c.x, c.y - 62, COMBO_WORDS[combo], combo >= 5 ? '#ffd34d' : C.CRYSTAL_COLOR, 26);
    }
    if (combo >= 3) FX.hitStop(45 + Math.min(combo, 9) * 9);
    if (combo >= 5) FX.flashScreen(0.22, '#ff9be8');

    if (S.mode === 'endless') {
      S.energy = Math.min(C.ENERGY_MAX, S.energy + C.CRYSTAL_ENERGY);
    } else {
      S.crystalsLeft--;
      if (S.crystalsLeft <= 0) winStage();
    }
  }

  function onSling(ev) {
    const c = S.core;
    const pts = Math.round(20 + 40 * ev.close);
    S.bonus += pts;
    Audio.sling();
    FX.ring(c.x, c.y, '#ffffff', 50, 0.35, 2);
    FX.burst(c.x, c.y, 10, { color: '#ffffff', speed: 200, life: 0.4, size: 2.5 });
    popup(c.x, c.y, 'SLINGSHOT +' + pts, '#7df9ff', 17);
    GS.Haptics.vibrate(14);
  }

  function landOn(p) {
    const c = S.core;
    let nx = c.x - p.x, ny = c.y - p.y;
    const d = Math.hypot(nx, ny) || 1;
    nx /= d; ny /= d;
    c.state = 'landed'; c.planet = p;
    c.nx = nx; c.ny = ny;
    c.x = p.x + nx * (p.r + C.CORE_R);
    c.y = p.y + ny * (p.r + C.CORE_R);
    c.vx = c.vy = 0;
    c.well = null; c.noBoost = null;
    c.squash = 1; p.flash = 1;
    c.trail.length = 0;
    S.landedTime = 0;

    Audio.humStop(); Audio.land();
    GS.Haptics.vibrate(12);
    FX.burst(c.x, c.y, 12, { color: p.cLight, speed: 150, life: 0.5, size: 2.5, angle: Math.atan2(ny, nx), spread: 2.2 });
    FX.ring(c.x, c.y, p.color, 40, 0.4, 2.5);
    FX.shake(0.12);

    // Combo survives only if this flight smashed at least one crystal.
    if (S.flightCrystals === 0) S.combo = 1;
    S.flightCrystals = 0;

    // First time on a planet: bonus score + bigger refuel.
    const firstTime = !p.visited;
    if (firstTime) {
      p.visited = true;
      S.bonus += 50;
      popup(c.x, c.y - 14, 'NEW PLANET +50', '#63f5c0', 15);
    }
    if (S.mode === 'endless') {
      const gain = p.type === 'star' ? C.REFUEL_STAR : firstTime ? C.REFUEL_NEW : C.REFUEL_REPEAT;
      S.energy = Math.min(C.ENERGY_MAX, S.energy + gain);
      popup(c.x + 30, c.y + 6, '+' + gain + ' ENERGY', '#7df9ff', 13);
    }
    if (p.type === 'star' && p.fuse < 0) {
      p.fuse = C.STAR_FUSE; fuseTick = 0;
      UI.toast('UNSTABLE! LAUNCH NOW', '#ffb347');
    }
  }

  function bounceOnIce(p) {
    const c = S.core;
    Physics.bounceIce(c, p);
    Audio.bounce(); p.flash = 1;
    FX.ring(c.x, c.y, '#8bd3ff', 60, 0.4, 3);
    FX.burst(c.x, c.y, 16, { colors: ['#8bd3ff', '#ffffff'], speed: 260, life: 0.5, size: 2.8 });
    FX.shake(0.14);
    S.bonus += 30;
    popup(c.x, c.y, 'ICE BOOST +30', '#8bd3ff', 16);
    GS.Haptics.vibrate(18);
  }

  function explodeStar(p) {
    p.dead = true;
    FX.burst(p.x, p.y, 60, { colors: ['#ffb347', '#ff6a4a', '#ffffff', '#ffd27a'], speed: 520, life: 1.0, size: 4.5 });
    FX.ring(p.x, p.y, '#ffb347', p.blast * 1.2, 0.7, 5);
    FX.ring(p.x, p.y, '#ffffff', p.blast * 0.8, 0.45, 3);
    FX.shake(0.9); FX.hitStop(80); FX.flashScreen(0.45, '#ffcf8a');
    Audio.explosion(true);
    GS.Haptics.vibrate([40, 30, 80]);
    const c = S.core;
    if (c.state !== 'dead' && S.state === 'playing') {
      if (Math.hypot(c.x - p.x, c.y - p.y) < p.blast) dieNow('UNSTABLE STAR EXPLODED');
    }
  }

  function dieNow(reason) {
    if (S.state !== 'playing') return;
    const c = S.core;
    S.state = 'dying'; S.reason = reason; S.overTimer = 0.9;
    S.failTitle = S.mode === 'stage' ? 'STAGE FAILED' : 'GAME OVER';
    c.state = 'dead';
    S.aim.dragging = S.aim.active = false;
    FX.burst(c.x, c.y, 50, { colors: [S.skin.color === 'rainbow' ? '#c8a8ff' : S.skin.color, '#ffffff', '#ff6b7a'], speed: 420, life: 1.0, size: 4 });
    FX.ring(c.x, c.y, '#ffffff', 90, 0.55, 4);
    FX.shake(0.85); FX.hitStop(70); FX.flashScreen(0.4, '#ff5a7a');
    Audio.explosion(false); Audio.over();
    GS.Haptics.vibrate([60, 40, 100]);
  }

  function winStage() {
    if (S.state !== 'playing') return;
    S.state = 'winning'; S.overTimer = 1.2;
    const leftover = S.launchesLeft * 150;
    S.bonus += leftover;
    const c = S.core;
    FX.burst(c.x, c.y, 80, { colors: ['#63f5c0', '#ff6fd8', '#ffd34d', '#7df9ff', '#ffffff'], speed: 520, life: 1.4, size: 4, grav: 120 });
    FX.ring(c.x, c.y, '#63f5c0', 140, 0.8, 5);
    FX.flashScreen(0.35, '#b6ffe8');
    Audio.win();
    if (leftover) popup(c.x, c.y - 40, 'LAUNCH BONUS +' + leftover, '#ffd34d', 18);
    GS.Haptics.vibrate([30, 30, 30, 30, 90]);
  }

  function finishRun() {
    S.state = 'over';
    const score = S.score;
    if (S.mode === 'endless') {
      const newBest = score > Save.data.best;
      if (newBest) Save.data.best = score;
      Save.data.bestHeight = Math.max(Save.data.bestHeight, S.height);
      Save.save();
      UI.showOver({ title: 'GAME OVER', reason: S.reason, score, best: Save.data.best, newBest });
    } else if (S.core.state !== 'dead') {
      // stage cleared
      const used = S.launchesMax - S.launchesLeft;
      const par = Gen.STAGES[S.stageIndex].par;
      const stars = used <= par ? 3 : used <= par + 1 ? 2 : 1;
      const i = S.stageIndex;
      Save.data.stageStars[i] = Math.max(Save.data.stageStars[i] || 0, stars);
      const newBest = score > (Save.data.stageBest[i] || 0);
      if (newBest) Save.data.stageBest[i] = score;
      Save.save();
      UI.buildStages();
      UI.showOver({
        win: true, title: 'STAGE CLEAR', reason: 'LAUNCHES USED ' + used + ' / PAR ' + par,
        score, best: Save.data.stageBest[i], newBest, stars, canNext: i < Gen.STAGES.length - 1
      });
    } else {
      const i = S.stageIndex;
      UI.showOver({ title: 'STAGE FAILED', reason: S.reason, score, best: Save.data.stageBest[i] || 0, newBest: false });
    }
  }

  /* ================================================================== */
  /* Aiming & launching                                                   */
  /* ================================================================== */
  function canAim() {
    const c = S.core;
    if (S.state !== 'playing' || !c || c.state !== 'landed') return false;
    return S.mode === 'endless' ? S.energy >= C.COST_MIN : S.launchesLeft > 0;
  }

  /** Recompute power, direction and the dotted prediction from the drag. */
  function updateAim() {
    const a = S.aim, c = S.core;
    if (!a.dragging || !canAim()) { a.active = false; return; }
    const lenRaw = Math.hypot(a.dx, a.dy);
    a.valid = lenRaw >= C.MIN_DRAG;
    a.active = a.valid;
    if (!a.valid) return;
    // pull back = launch the opposite way
    a.ux = -a.dx / lenRaw; a.uy = -a.dy / lenRaw;
    let power = U.clamp01(lenRaw / C.MAX_DRAG);
    a.limited = false;
    if (S.mode === 'endless') {
      const maxPow = U.clamp01((S.energy - C.COST_MIN) / C.COST_RANGE);
      if (power > maxPow) { power = maxPow; a.limited = true; }
      a.cost = Physics.launchCost(power);
    } else a.cost = 0;
    a.power = power;
    a.len = Math.max(power * C.MAX_DRAG, 8);

    const ls = Physics.launchState(c, a.ux, a.uy, power);
    const vis = Render.visible(S.camY);
    a.pred = Physics.predict(ls, S.planets, 300, 4, {
      x0: vis.x0 - 60, x1: vis.x1 + 60, y1: vis.y1 + 60, y0: S.mode === 'stage' ? vis.y0 - 60 : -1e9
    });
  }

  function launch() {
    const a = S.aim, c = S.core;
    if (!a.active || !canAim()) return;
    const ls = Physics.launchState(c, a.ux, a.uy, a.power);
    c.x = ls.x; c.y = ls.y; c.vx = ls.vx; c.vy = ls.vy;
    c.well = ls.well; c.wellMin = ls.wellMin; c.noBoost = ls.noBoost;
    c.state = 'flying'; c.trail.length = 0; c.squash = 0.8;
    S.flightId++; S.flightCrystals = 0;
    if (S.mode === 'endless') S.energy = Math.max(0, S.energy - Physics.launchCost(a.power));
    else S.launchesLeft--;

    Audio.humStart(); Audio.whoosh(a.power);
    GS.Haptics.vibrate(16);
    FX.burst(c.x, c.y, 14, { color: '#ffffff', speed: 240, life: 0.45, size: 3, angle: Math.atan2(-ls.dy, -ls.dx), spread: 1.4 });
    FX.shake(0.06 + 0.12 * a.power);
    if (!Save.data.tutorialSeen) { Save.data.tutorialSeen = true; Save.save(); UI.showTutorial(false); }
    a.dragging = a.active = a.valid = false;
  }

  /* ================================================================== */
  /* Simulation                                                           */
  /* ================================================================== */
  function simStep(dt) {
    S.t += dt;
    for (let i = 0; i < S.hazards.length; i++) S.hazards[i].update(S.t);
    const c = S.core;
    if (!c || c.state !== 'flying') return;

    Physics.step(c, S.planets, dt);
    if (c.slingEvent) { onSling(c.slingEvent); c.slingEvent = null; }

    for (let i = 0; i < S.crystals.length; i++) {
      const cr = S.crystals[i];
      if (!cr.alive) continue;
      const dx = c.x - cr.x, dy = c.y - cr.y, rr = cr.r + C.CORE_R;
      if (dx * dx + dy * dy < rr * rr) smashCrystal(cr);
    }

    const hit = Physics.collide(c, S.planets);
    if (hit) {
      if (hit.type === 'ice') bounceOnIce(hit); else landOn(hit);
      return;
    }

    if (S.state === 'playing') {
      for (let i = 0; i < S.hazards.length; i++) {
        const h = S.hazards[i];
        if (h.hits(c)) { dieNow('HIT A HAZARD'); return; }
        if (h.near !== S.flightId && h.nearMiss(c)) {
          h.near = S.flightId; S.bonus += 25;
          popup(c.x, c.y, 'CLOSE CALL +25', '#ff9aa8', 15);
        }
      }
    }
  }

  function frameUpdate(dt, wdt) {
    const c = S.core;
    const vis = Render.visible(S.camY);

    // star fuses tick in real time so bullet time can't be abused
    for (const p of S.planets) {
      if (p.fuse >= 0 && !p.dead) {
        p.fuse -= dt;
        fuseTick -= dt;
        if (fuseTick <= 0) { Audio.fuse(); fuseTick = 0.25 * Math.max(0.35, p.fuse / C.STAR_FUSE); }
        if (p.fuse <= 0) explodeStar(p);
      }
    }

    if (c.state === 'flying') {
      c.trail.push({ x: c.x, y: c.y });
      if (c.trail.length > 26) c.trail.shift();
      const rainbow = S.skin.color === 'rainbow';
      FX.puff(c.x, c.y, rainbow ? ['#ff6bd6', '#7df9ff', '#b6ff5c', '#ffd34d'][(Math.random() * 4) | 0] : S.skin.color, 5);
      Audio.humSet(c.gT || 0);

      // out of bounds
      if (S.state === 'playing') {
        const m = 40;
        if (c.x < vis.x0 - m || c.x > vis.x1 + m || c.y > vis.y1 + m || (S.mode === 'stage' && c.y < vis.y0 - m)) {
          dieNow('LOST IN SPACE');
        }
      }
      // edge danger glow
      const e = S.dangerEdges, R = 100;
      e.l = U.clamp01(1 - (c.x - vis.x0) / R); e.r = U.clamp01(1 - (vis.x1 - c.x) / R);
      e.b = U.clamp01(1 - (vis.y1 - c.y) / R);
      e.t = S.mode === 'stage' ? U.clamp01(1 - (c.y - vis.y0) / R) : 0;
      S.danger = Math.max(e.l, e.r, e.b, e.t);
    } else {
      S.danger = Math.max(0, S.danger - dt * 3);
      if (c.state === 'landed' && S.state === 'playing') {
        S.landedTime += dt;
        if (S.mode === 'endless' && S.energy < C.COST_MIN && S.landedTime > 0.6) dieNow('OUT OF ENERGY');
        if (S.mode === 'stage' && S.launchesLeft <= 0 && S.crystalsLeft > 0 && S.landedTime > 0.7) dieNow('OUT OF LAUNCHES');
      }
    }

    // endless: height score, camera, generation, pruning
    if (S.mode === 'endless' && c.state !== 'dead') {
      S.height = Math.max(S.height, Math.floor((Gen.START_Y - c.y) / 8));
      const visH = vis.y1 - vis.y0;
      const want = c.y - visH * 0.58 + (S.camY - vis.y0);   // camY is the design-box top, vis.y0 the screen top
      S.camTarget = Math.min(S.camTarget, want);
      S.camY += (S.camTarget - S.camY) * Math.min(1, dt * 4.5);
      S.gen.extend(S, vis.y0 - 1500);
      if (++pruneTick % 45 === 0) pruneWorld(vis.y1 + 600);
    }
    S.score = Math.floor(S.bonus + S.height);
  }

  function pruneWorld(limitY) {
    const keep = (arr, yOf) => { for (let i = arr.length - 1; i >= 0; i--) if (yOf(arr[i]) > limitY) arr.splice(i, 1); };
    keep(S.planets, (p) => (p === S.core.planet ? -1e9 : p.y));
    keep(S.crystals, (q) => q.y);
    keep(S.hazards, (h) => h.cy);
  }

  function updateMenuScene(dt) {
    const c = S.core, p = S.planets[0];
    S.menuAngle += dt * 1.15;
    const rad = p.r + C.CORE_R + 38 + Math.sin(S.clock * 0.7) * 6;
    c.x = p.x + Math.cos(S.menuAngle) * rad;
    c.y = p.y + Math.sin(S.menuAngle) * rad;
    c.vx = -Math.sin(S.menuAngle); c.vy = Math.cos(S.menuAngle);
    c.trail.push({ x: c.x, y: c.y });
    if (c.trail.length > 34) c.trail.shift();
    S.skin = Save.skin();
    FX.update(dt);
  }

  function update(dt) {
    S.clock += dt;
    if (S.state === 'menu') { updateMenuScene(dt); return; }
    if (S.state === 'paused' || S.state === 'over') { FX.update(dt * 0.5); return; }

    // hit-stop: freeze the world for a few frames on big combos
    if (FX.hitstop > 0) { FX.hitstop -= dt; FX.update(dt * 0.12); return; }

    // bullet time while aiming, gentle slow-mo on death/win
    const aiming = S.aim.dragging && canAim();
    const target = aiming ? C.SLOW_MO : S.state === 'dying' ? 0.35 : S.state === 'winning' ? 0.4 : 1;
    S.timeScale += (target - S.timeScale) * Math.min(1, dt * (aiming ? 14 : 8));
    const wdt = dt * S.timeScale;

    if (aiming) updateAim(); else S.aim.active = false;

    acc += wdt;
    let steps = 0;
    while (acc >= C.SIM_DT && steps < 24) { simStep(C.SIM_DT); acc -= C.SIM_DT; steps++; }
    if (steps >= 24) acc = 0;

    frameUpdate(dt, wdt);
    FX.update(Math.max(wdt, dt * 0.35));

    if (S.state === 'dying' || S.state === 'winning') {
      S.overTimer -= dt;
      if (S.overTimer <= 0) finishRun();
    }
  }

  /* ================================================================== */
  /* Input (one-finger drag anywhere)                                     */
  /* ================================================================== */
  let activePointer = null;

  function onPointerDown(e) {
    Audio.init();
    if (activePointer !== null) return;
    if (S.state !== 'playing' || !canAim()) return;
    e.preventDefault();
    activePointer = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const a = S.aim;
    a.dragging = true; a.sx = e.clientX; a.sy = e.clientY; a.dx = a.dy = 0;
    if (!Save.data.tutorialSeen) UI.showTutorial(false);
  }
  function onPointerMove(e) {
    if (e.pointerId !== activePointer) return;
    const a = S.aim;
    a.dx = Render.cssToWorld(e.clientX - a.sx);
    a.dy = Render.cssToWorld(e.clientY - a.sy);
  }
  function onPointerUp(e) {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    const a = S.aim;
    if (a.dragging) { updateAim(); launch(); }
    a.dragging = a.active = false;
  }
  function onPointerCancel(e) {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    S.aim.dragging = S.aim.active = false;
  }

  /* ================================================================== */
  /* Boot                                                                 */
  /* ================================================================== */
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);

    if (S.state === 'playing' || S.state === 'dying' || S.state === 'winning' || S.state === 'paused' || S.state === 'over') {
      if (S.mode) {
        const best = S.mode === 'endless' ? Math.max(Save.data.best, S.score) : Save.data.stageBest[S.stageIndex] || 0;
        UI.setHUD({
          mode: S.mode, score: S.score, best: Math.max(best, S.mode === 'stage' ? S.score : 0), combo: S.combo,
          energy: S.energy, cost: S.aim.active ? S.aim.cost : 0,
          launchesLeft: S.launchesLeft, launchesMax: S.launchesMax,
          crystalsLeft: S.crystalsLeft, crystalsTotal: S.crystalsTotal
        });
      }
    }
    Render.draw(S);
    requestAnimationFrame(loop);
  }

  Game.init = function (canvasEl) {
    canvas = canvasEl;
    Render.init(canvas);
    window.addEventListener('resize', Render.resize);
    window.addEventListener('orientationchange', () => setTimeout(Render.resize, 150));

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('visibilitychange', () => { if (document.hidden) Game.pause(); });
    window.addEventListener('blur', () => { S.aim.dragging = S.aim.active = false; activePointer = null; });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'r' || e.key === 'R') { if (S.mode) Game.restart(); }
      else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { S.state === 'paused' ? Game.resume() : Game.pause(); }
      else if (e.key === 'm' || e.key === 'M') { Audio.setMuted(!Audio.isMuted()); UI.setMuted(Audio.isMuted()); }
    });

    UI.init({
      onEndless: () => Game.startEndless(),
      onStages: () => { UI.buildStages(); UI.show('stages'); },
      onStage: (i) => Game.startStage(i),
      onMenu: () => Game.toMenu(),
      onRestart: () => Game.restart(),
      onNext: () => Game.startStage(Math.min(Gen.STAGES.length - 1, S.stageIndex + 1)),
      onPause: () => Game.pause(),
      onResume: () => Game.resume(),
      onMute: () => { Audio.setMuted(!Audio.isMuted()); UI.setMuted(Audio.isMuted()); }
    });

    Game.toMenu();
    lastTime = performance.now();
    requestAnimationFrame(loop);
  };
})();
