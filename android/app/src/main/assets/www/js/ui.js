/**
 * ui.js — DOM HUD and menus. Knows nothing about game rules; it renders what
 * game.js tells it and forwards button presses through the handlers object.
 */
(function () {
  'use strict';
  const GS = window.GS;
  const { C, Save } = GS;
  const $ = (id) => document.getElementById(id);

  const UI = (GS.UI = {});
  let H = {};
  let el = {};
  const last = {};     // cache of last HUD values, to avoid redundant DOM writes
  let toastTimer = 0;

  UI.init = function (handlers) {
    H = handlers;
    el = {
      hud: $('hud'), score: $('score'), best: $('best'), combo: $('combo'),
      energyWrap: $('energy-wrap'), energyFill: $('energy-fill'), energyCost: $('energy-cost'),
      launchWrap: $('launch-wrap'), pips: $('pips'), goal: $('goal'),
      menu: $('menu'), stages: $('stages'), pause: $('pause'), over: $('over'),
      tutorial: $('tutorial'), toast: $('toast'),
      btnMute: $('btn-mute'), btnMenuMute: $('btn-menu-mute'), btnHaptics: $('btn-haptics'),
      skinDot: $('skin-dot'), skinName: $('skin-name'), menuBest: $('menu-best'),
      stageList: $('stage-list'),
      overTitle: $('over-title'), overReason: $('over-reason'), overStars: $('over-stars'),
      overScore: $('over-score'), overBest: $('over-best'), btnNext: $('btn-next')
    };

    const tap = (id, fn) => {
      const b = $(id);
      b.addEventListener('click', (e) => { e.stopPropagation(); GS.Audio.init(); GS.Audio.click(); fn(); });
      // Swallow pointer events so UI taps never reach the game canvas.
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
    };
    tap('btn-endless', () => H.onEndless());
    tap('btn-stages', () => H.onStages());
    tap('btn-stages-back', () => H.onMenu());
    tap('btn-skin', () => { UI.refreshMenu(true); });
    tap('btn-menu-mute', () => H.onMute());
    tap('btn-mute', () => H.onMute());
    tap('btn-haptics', () => { Save.data.haptics = !Save.data.haptics; Save.save(); UI.refreshMenu(); GS.Haptics.vibrate(30); });
    tap('btn-pause', () => H.onPause());
    tap('btn-resume', () => H.onResume());
    tap('btn-pause-restart', () => H.onRestart());
    tap('btn-pause-menu', () => H.onMenu());
    tap('btn-restart', () => H.onRestart());
    tap('btn-next', () => H.onNext());
    tap('btn-over-menu', () => H.onMenu());

    UI.setMuted(GS.Audio.isMuted());
    UI.refreshMenu();
  };

  /** Show exactly one screen: 'menu' | 'stages' | 'pause' | 'over' | null */
  UI.show = function (name) {
    for (const k of ['menu', 'stages', 'pause', 'over']) el[k].classList.toggle('hidden', k !== name);
  };

  UI.showHUD = function (visible, mode) {
    el.hud.classList.toggle('hidden', !visible);
    el.energyWrap.classList.toggle('hidden', mode !== 'endless');
    el.launchWrap.classList.toggle('hidden', mode !== 'stage');
    el.goal.classList.toggle('hidden', mode !== 'stage');
    for (const k in last) delete last[k];
  };

  UI.setMuted = function (m) {
    el.btnMute.classList.toggle('muted', m);
    el.btnMenuMute.textContent = m ? 'SOUND OFF' : 'SOUND ON';
  };

  UI.refreshMenu = function (cycle) {
    if (cycle) GS.Save.cycleSkin();
    const skin = Save.skin();
    const rainbow = skin.color === 'rainbow';
    el.skinDot.style.background = rainbow ? 'linear-gradient(135deg,#ff6bd6,#7df9ff,#b6ff5c)' : skin.color;
    el.skinDot.style.color = rainbow ? '#c8a8ff' : skin.color;
    const unlockedCount = C.SKINS.filter((s) => Save.data.best >= s.unlock).length;
    const next = C.SKINS.find((s) => Save.data.best < s.unlock);
    el.skinName.textContent = skin.name + (next ? ' \u00b7 next @ ' + next.unlock : '');
    el.menuBest.textContent = Save.data.best;
    el.btnHaptics.textContent = Save.data.haptics ? 'HAPTICS ON' : 'HAPTICS OFF';
  };

  UI.buildStages = function () {
    el.stageList.innerHTML = '';
    const stars = Save.data.stageStars;
    GS.Gen.STAGES.forEach((s, i) => {
      const unlocked = i === 0 || stars[i - 1] > 0;
      const b = document.createElement('button');
      b.className = 'stage-card' + (unlocked ? '' : ' locked');
      const st = stars[i] || 0;
      b.innerHTML =
        '<div class="num">' + (unlocked ? i + 1 : '&#128274;') + '</div>' +
        '<div class="meta"><div class="nm">' + s.name.toUpperCase() + '</div>' +
        '<div class="sub">' + s.crystals.length + ' crystals &middot; ' + s.launches + ' launches</div></div>' +
        '<div class="st">' + starString(st) + '</div>';
      b.addEventListener('click', (e) => { e.stopPropagation(); GS.Audio.init(); GS.Audio.click(); H.onStage(i); });
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.stageList.appendChild(b);
    });
  };

  function starString(n) {
    let s = '';
    for (let i = 0; i < 3; i++) s += i < n ? '&#9733;' : '<span class="off">&#9733;</span>';
    return s;
  }

  /**
   * Per-frame HUD update.
   * h = { score, best, combo, energy, cost, low, launchesLeft, launchesMax, crystalsLeft, crystalsTotal, mode }
   */
  UI.setHUD = function (h) {
    if (last.score !== h.score) {
      if (last.score !== undefined && h.score > last.score) {
        el.score.classList.remove('bump'); void el.score.offsetWidth; el.score.classList.add('bump');
      }
      last.score = h.score; el.score.textContent = h.score;
    }
    if (last.best !== h.best) { last.best = h.best; el.best.textContent = h.best; }
    if (last.combo !== h.combo) {
      last.combo = h.combo;
      el.combo.textContent = 'x' + h.combo;
      el.combo.classList.toggle('on', h.combo > 1);
      if (h.combo > 1) { el.combo.classList.remove('pop'); void el.combo.offsetWidth; el.combo.classList.add('pop'); }
    }
    if (h.mode === 'endless') {
      const e = Math.round(h.energy);
      if (last.energy !== e) {
        last.energy = e;
        el.energyFill.style.width = (e / C.ENERGY_MAX) * 100 + '%';
        el.energyFill.classList.toggle('low', e < 22);
      }
      const c = Math.round(h.cost * 10) / 10;
      if (last.cost !== c) {
        last.cost = c;
        // translucent block at the right end of the filled bar = what the shot will burn
        const w = (c / C.ENERGY_MAX) * 100;
        el.energyCost.style.width = w + '%';
        el.energyCost.style.right = 100 - (h.energy / C.ENERGY_MAX) * 100 + '%';
      }
    } else {
      const key = h.launchesLeft + '/' + h.launchesMax;
      if (last.launch !== key) {
        last.launch = key;
        el.pips.innerHTML = '';
        for (let i = 0; i < h.launchesMax; i++) {
          const p = document.createElement('i');
          if (i >= h.launchesLeft) p.className = 'used';
          el.pips.appendChild(p);
        }
      }
      const g = 'CRYSTALS ' + (h.crystalsTotal - h.crystalsLeft) + ' / ' + h.crystalsTotal;
      if (last.goal !== g) { last.goal = g; el.goal.textContent = g; }
    }
  };

  UI.toast = function (str, color, ms) {
    el.toast.textContent = str;
    el.toast.style.color = color || '#fff';
    el.toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('on'), 1800);
  };

  UI.showTutorial = function (v) { el.tutorial.classList.toggle('hidden', !v); };

  /**
   * info = { win, title, reason, score, best, newBest, stars, canNext }
   */
  UI.showOver = function (info) {
    el.overTitle.textContent = info.title;
    el.overTitle.style.color = info.win ? '#63f5c0' : '#fff';
    el.overReason.textContent = info.reason || '';
    el.overScore.textContent = info.score;
    el.overBest.textContent = info.newBest ? 'NEW BEST!' : 'BEST ' + info.best;
    el.overStars.classList.toggle('hidden', info.stars === undefined);
    if (info.stars !== undefined) el.overStars.innerHTML = starString(info.stars);
    el.btnNext.classList.toggle('hidden', !info.canNext);
    UI.show('over');
  };
})();
