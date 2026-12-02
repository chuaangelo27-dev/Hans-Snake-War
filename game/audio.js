/* Hans Snake War — procedural music + sound effects (Web Audio, no files) */
'use strict';
(function (global) {
  let ctx = null, master, comp, musicBus, sfxBus, musicFilter, verbSend, verb;
  let musicOn = true, sfxOn = true;
  let track = null, nextTrack = 'menu', step = 0, nextTime = 0, timer = null, intensity = 0, bar = 0;
  let noiseBuf = null, boostNode = null, eatCombo = 0, lastEatT = 0;

  const A4 = 440, mtof = (m) => A4 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
    try { ctx = new (global.AudioContext || global.webkitAudioContext)(); } catch (e) { return null; }
    master = ctx.createGain(); master.gain.value = 0.9;
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    musicFilter = ctx.createBiquadFilter(); musicFilter.type = 'lowpass'; musicFilter.frequency.value = 18000;
    musicBus = ctx.createGain(); musicBus.gain.value = musicOn ? 0.55 : 0;
    musicBus.connect(musicFilter); musicFilter.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = sfxOn ? 0.9 : 0; sfxBus.connect(master);
    // simple feedback-delay "reverb" for space
    verb = ctx.createDelay(1); verb.delayTime.value = 0.23;
    const fb = ctx.createGain(); fb.gain.value = 0.32; const vf = ctx.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 2400;
    verb.connect(vf); vf.connect(fb); fb.connect(verb); vf.connect(musicBus);
    verbSend = ctx.createGain(); verbSend.gain.value = 0.35; verbSend.connect(verb);
    // white noise buffer
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    nextTime = ctx.currentTime + 0.1;
    timer = setInterval(scheduler, 25);
    return ctx;
  }

  // ---------- instruments ----------
  function env(g, t, a, peak, dec, sus, rel, len) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * sus), t + a + dec);
    g.gain.setValueAtTime(Math.max(0.0001, peak * sus), t + len);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + rel);
  }
  function noise(t, dur, type, freq, q, vol, dest) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
    return { s, f, g };
  }
  function kick(t, v) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.4);
  }
  function snare(t, v) {
    noise(t, 0.18, 'bandpass', 1900, 0.8, v, musicBus);
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    g.gain.setValueAtTime(v * 0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1); o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.12);
    const s = noise(t, 0.12, 'highpass', 3000, 0.5, v * 0.25, verbSend);
  }
  function hat(t, v, open) { noise(t, open ? 0.22 : 0.045, 'highpass', 8000, 0.7, v, musicBus); }
  function bass(t, note, len, v) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = mtof(note); o2.frequency.value = mtof(note - 12);
    f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(260 + intensity * 500, t); f.frequency.exponentialRampToValueAtTime(900 + intensity * 900, t + 0.03); f.frequency.exponentialRampToValueAtTime(220, t + len);
    env(g, t, 0.005, v, 0.08, 0.6, 0.05, len);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(musicBus);
    o.start(t); o2.start(t); o.stop(t + len + 0.1); o2.stop(t + len + 0.1);
  }
  function pad(t, notes, len, v) {
    for (const n of notes) for (const det of [-8, 8]) {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = det;
      f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 0.5;
      env(g, t, len * 0.3, v, len * 0.2, 0.8, len * 0.4, len * 0.6);
      o.connect(f); f.connect(g); g.connect(musicBus); g.connect(verbSend);
      o.start(t); o.stop(t + len * 1.1);
    }
  }
  function pluck(t, note, v, type, dest) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.value = mtof(note);
    f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.2);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(f); f.connect(g); g.connect(dest || musicBus); g.connect(verbSend);
    o.start(t); o.stop(t + 0.3);
  }
  function lead(t, note, len, v) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = mtof(note); o2.frequency.value = mtof(note); o2.detune.value = 7;
    lfo.frequency.value = 5.5; lg.gain.value = 6; lfo.connect(lg); lg.connect(o.detune); lg.connect(o2.detune);
    f.type = 'lowpass'; f.frequency.value = 2600; f.Q.value = 2;
    env(g, t, 0.02, v, 0.1, 0.7, 0.12, len);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(musicBus); g.connect(verbSend);
    o.start(t); o2.start(t); lfo.start(t); o.stop(t + len + 0.2); o2.stop(t + len + 0.2); lfo.stop(t + len + 0.2);
  }

  // ---------- songs (A minor) ----------
  // chord roots per bar + pad voicings
  const MENU = {
    bpm: 92,
    chords: [[57, [69, 72, 76, 79]], [53, [65, 69, 72, 76]], [48, [67, 72, 76, 79]], [52, [67, 71, 74, 76]]], // Am7 Fmaj7 Cmaj7 Em7
    arp: [0, 2, 1, 3, 2, 1, 3, 2]
  };
  const BATTLE = {
    bpm: 128,
    chords: [[45, [69, 72, 76]], [41, [65, 69, 72]], [48, [67, 72, 76]], [43, [67, 71, 74]]], // Am F C G
    bassPat: [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
    bassOct: [0, 0, 12, 0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 7, 0, 12],
    // lead melody: [step, note, lengthInSteps] over 4 bars (64 steps)
    melody: [[0, 76, 3], [3, 79, 3], [6, 81, 2], [8, 79, 4], [12, 76, 4], [16, 77, 3], [19, 76, 3], [22, 72, 2], [24, 74, 6], [32, 72, 3], [35, 76, 3], [38, 79, 2], [40, 84, 4], [44, 83, 4], [48, 81, 6], [54, 79, 2], [56, 76, 8]]
  };

  function scheduleStep(t, s) {
    if (track === 'menu') {
      const sl = 60 / MENU.bpm / 4, b = Math.floor(s / 16) % 4, c = MENU.chords[b], i = s % 16;
      if (i === 0) { pad(t, c[1], sl * 16, 0.035); bass(t, c[0] - 12, sl * 7, 0.11); }
      if (i === 8) bass(t, c[0] - 12, sl * 6, 0.08);
      if (i % 2 === 0) pluck(t, c[1][MENU.arp[(i / 2) % 8]] + 12, 0.045, 'triangle');
      if (i === 4 || i === 12) hat(t, 0.025, true);
      if (i % 4 === 2) hat(t, 0.02);
    } else if (track === 'battle') {
      const B = BATTLE, sl = 60 / B.bpm / 4, b = Math.floor(s / 16) % 4, c = B.chords[b], i = s % 16, s64 = s % 64;
      // drums
      if (i % 4 === 0) kick(t, 0.85);
      if (intensity > 0.6 && (i === 14)) kick(t, 0.5);
      if (i === 4 || i === 12) snare(t, 0.38);
      if (i % 2 === 1 || intensity > 0.3) hat(t, i % 2 ? 0.07 : 0.035, i === 14);
      // bass
      if (B.bassPat[i]) bass(t, c[0] + B.bassOct[i], sl * 0.9, 0.16);
      // pad on bar start
      if (i === 0) pad(t, c[1], sl * 16, 0.022);
      // arp
      if (i % 2 === 0 || intensity > 0.5) pluck(t, c[1][(i >> (intensity > 0.5 ? 0 : 1)) % c[1].length] + 12, 0.035, 'square');
      // lead melody every other 4-bar phrase
      if (Math.floor(s / 64) % 2 === 1) for (const m of B.melody) if (m[0] === s64) lead(t, m[1], m[2] * sl, 0.05);
    }
  }
  function scheduler() {
    if (!ctx) return;
    const bpm = track === 'battle' ? BATTLE.bpm : MENU.bpm;
    const sl = 60 / bpm / 4;
    if (nextTime < ctx.currentTime - 0.2) nextTime = ctx.currentTime + 0.05; // resynced after suspend
    while (nextTime < ctx.currentTime + 0.15) {
      if (step % 16 === 0 && nextTrack !== track) { track = nextTrack; step = 0; }
      if (track && musicOn) scheduleStep(nextTime, step);
      nextTime += sl; step++;
    }
  }

  // ---------- sound effects ----------
  const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
  function sfxTone(f0, f1, dur, type, vol, delay) {
    const t = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.03);
  }
  const sfx = {
    eat(big) {
      if (!ctx || !sfxOn) return;
      const now = ctx.currentTime;
      if (now - lastEatT < 0.04) return;
      eatCombo = now - lastEatT < 0.6 ? Math.min(PENTA.length - 1, eatCombo + 1) : 0; lastEatT = now;
      const note = 72 + PENTA[eatCombo];
      pluck(now, note, 0.09, 'sine', sfxBus);
      if (big) { pluck(now + 0.05, note + 7, 0.06, 'triangle', sfxBus); pluck(now + 0.1, note + 12, 0.05, 'triangle', sfxBus); }
    },
    boostStart() {
      if (!ctx || !sfxOn || boostNode) return;
      const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.25);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.08);
      s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t);
      sfxTone(110, 220, 0.18, 'sawtooth', 0.05);
      boostNode = { s, g, f };
    },
    boostStop() {
      if (!boostNode) return;
      const t = ctx.currentTime, b = boostNode; boostNode = null;
      b.f.frequency.setTargetAtTime(300, t, 0.05); b.g.gain.setTargetAtTime(0.0001, t, 0.06); b.s.stop(t + 0.3);
    },
    kill() {
      if (!ctx || !sfxOn) return;
      const t = ctx.currentTime;
      [69, 72, 76, 81].forEach((n, i) => pluck(t + i * 0.06, n, 0.1, 'square', sfxBus));
      noise(t, 0.3, 'lowpass', 600, 1, 0.25, sfxBus);
      sfxTone(90, 40, 0.3, 'sine', 0.4);
    },
    die() {
      if (!ctx || !sfxOn) return;
      sfxTone(440, 40, 1.0, 'sawtooth', 0.12);
      sfxTone(330, 30, 1.1, 'square', 0.06, 0.05);
      noise(ctx.currentTime, 0.6, 'lowpass', 900, 0.8, 0.35, sfxBus);
      sfxTone(70, 30, 0.6, 'sine', 0.5);
    },
    distantDeath(vol) { if (!ctx || !sfxOn || vol < 0.03) return; noise(ctx.currentTime, 0.35, 'lowpass', 400, 0.7, 0.3 * vol, sfxBus); sfxTone(80, 35, 0.35, 'sine', 0.35 * vol); },
    milestone() { if (!ctx || !sfxOn) return; const t = ctx.currentTime; [76, 79, 84, 88].forEach((n, i) => pluck(t + i * 0.07, n, 0.07, 'triangle', sfxBus)); },
    start() { if (!ctx || !sfxOn) return; const t = ctx.currentTime; [57, 64, 69].forEach((n, i) => pluck(t + i * 0.08, n + 12, 0.08, 'square', sfxBus)); sfxTone(120, 50, 0.4, 'sine', 0.5, 0.24); },
    click() { if (!ctx || !sfxOn) return; sfxTone(900, 600, 0.05, 'triangle', 0.06); },
    wallWarn() { if (!ctx || !sfxOn) return; sfxTone(880, 820, 0.08, 'square', 0.03); }
  };

  global.HSWAudio = {
    init,
    sfx,
    play(name) { nextTrack = name; if (ctx && !track) { track = name; step = 0; } },
    stopMusic() { nextTrack = null; },
    setIntensity(v) { intensity = Math.max(0, Math.min(1, v)); },
    duck(on) { if (!ctx) return; musicFilter.frequency.setTargetAtTime(on ? 700 : 18000, ctx.currentTime, 0.15); },
    setMusic(on) { musicOn = on; if (ctx) musicBus.gain.setTargetAtTime(on ? 0.55 : 0, ctx.currentTime, 0.1); },
    setSfx(on) { sfxOn = on; if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05); if (!on) sfx.boostStop(); },
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); },
    get ctx() { return ctx; }
  };
})(window);
