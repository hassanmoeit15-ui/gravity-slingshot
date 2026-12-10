/**
 * audio.js — 100% procedural Web Audio. No sample files.
 *   whoosh   launch (filtered noise sweep + rising sine)
 *   hum      continuous gravity hum whose pitch/volume follows the pull
 *   chime    crystal shatter (pentatonic note climbs with the combo)
 *   explosion unstable star / death
 *   bounce, land, sling, click, win, over
 * Browsers require a user gesture to start audio, so init() is called on the
 * first pointer event.
 */
(function () {
  'use strict';
  const GS = window.GS;

  let ctx = null, master = null, noiseBuf = null;
  let hum = null;
  let muted = !!GS.Save.data.muted;

  // C-major pentatonic, in semitones above C5 — keeps combos sounding musical.
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const C5 = 523.25;
  const semi = (n) => C5 * Math.pow(2, n / 12);

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.8;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      // 1 second of white noise, reused by every noise-based effect
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
  }

  function ok() { return ctx && !muted && ctx.state !== 'closed'; }

  /** Envelope helper: quick attack, exponential decay. */
  function env(g, t, peak, attack, decay) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function tone(type, f0, f1, t, dur, peak, dest) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env(g, t, peak, 0.008, dur);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(t, dur, peak, type, f0, f1, q) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = type; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env(g, t, peak, 0.01, dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.05);
  }

  const A = (GS.Audio = {
    init,
    isMuted: () => muted,
    setMuted(m) {
      muted = !!m;
      GS.Save.data.muted = muted; GS.Save.save();
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.02);
      if (muted) A.humStop();
    },

    whoosh(power) {
      if (!ok()) return;
      const t = ctx.currentTime;
      noise(t, 0.38, 0.35 + power * 0.25, 'bandpass', 280, 2600 + power * 1500, 1.4);
      tone('sine', 180, 520 + power * 500, t, 0.3, 0.16);
    },

    /** Start the gravity hum (oscillators run until humStop). */
    humStart() {
      if (!ok() || hum) return;
      const t = ctx.currentTime;
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      o1.type = 'sine'; o2.type = 'triangle';
      o1.frequency.value = 62; o2.frequency.value = 93;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 400;
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(master);
      o1.start(t); o2.start(t);
      hum = { o1, o2, g, lp };
    },
    /** level 0..1 — call every frame while flying. */
    humSet(level) {
      if (!hum || !ctx) return;
      const t = ctx.currentTime;
      hum.g.gain.setTargetAtTime(level * level * 0.22 + 0.0001, t, 0.05);
      hum.o1.frequency.setTargetAtTime(58 + level * 70, t, 0.06);
      hum.o2.frequency.setTargetAtTime(88 + level * 105, t, 0.06);
      hum.lp.frequency.setTargetAtTime(300 + level * 900, t, 0.06);
    },
    humStop() {
      if (!hum || !ctx) { hum = null; return; }
      const h = hum; hum = null;
      const t = ctx.currentTime;
      h.g.gain.setTargetAtTime(0.0001, t, 0.05);
      h.o1.stop(t + 0.3); h.o2.stop(t + 0.3);
    },

    chime(combo) {
      if (!ok()) return;
      const t = ctx.currentTime;
      const n = SCALE[Math.min(SCALE.length - 1, Math.max(0, combo - 1))];
      const f = semi(n);
      tone('sine', f, f, t, 0.55, 0.28);
      tone('sine', f * 2, f * 2, t, 0.4, 0.1);
      tone('triangle', f * 3.01, f * 3.01, t + 0.02, 0.25, 0.05);
    },
    shatter(combo) {
      if (!ok()) return;
      const t = ctx.currentTime;
      noise(t, 0.18, 0.28, 'highpass', 3000, 6500, 0.8);
      tone('square', 1400, 300, t, 0.1, 0.05);
      A.chime(combo);
    },
    sling() {
      if (!ok()) return;
      const t = ctx.currentTime;
      tone('sawtooth', 220, 880, t, 0.22, 0.08);
      noise(t, 0.2, 0.14, 'bandpass', 600, 3200, 2);
    },
    bounce() {
      if (!ok()) return;
      const t = ctx.currentTime;
      tone('sine', 880, 1500, t, 0.18, 0.25);
      tone('triangle', 1760, 2400, t, 0.1, 0.08);
    },
    land() {
      if (!ok()) return;
      const t = ctx.currentTime;
      tone('sine', 190, 55, t, 0.22, 0.4);
      noise(t, 0.1, 0.12, 'lowpass', 900, 150, 0.7);
    },
    fuse() {
      if (!ok()) return;
      tone('square', 1200, 1200, ctx.currentTime, 0.05, 0.06);
    },
    explosion(big) {
      if (!ok()) return;
      const t = ctx.currentTime;
      noise(t, big ? 1.0 : 0.7, 0.7, 'lowpass', 2200, 70, 0.8);
      tone('sine', 120, 28, t, big ? 0.9 : 0.6, 0.7);
      tone('sawtooth', 300, 40, t, 0.4, 0.12);
    },
    over() {
      if (!ok()) return;
      const t = ctx.currentTime;
      A.humStop();
      tone('sawtooth', 440, 90, t, 0.8, 0.16);
      noise(t, 0.5, 0.2, 'lowpass', 1500, 100, 0.8);
    },
    win() {
      if (!ok()) return;
      const t = ctx.currentTime;
      [0, 4, 7, 12, 16].forEach((n, i) => {
        const f = semi(n);
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.value = f;
        env(g, t + i * 0.09, 0.22, 0.01, 0.5);
        o.connect(g); g.connect(master);
        o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.6);
      });
    },
    click() {
      if (!ok()) return;
      tone('square', 660, 880, ctx.currentTime, 0.06, 0.07);
    }
  });
})();
