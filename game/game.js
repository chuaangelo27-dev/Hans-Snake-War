/* Hans Snake War — game logic */
'use strict';
(function () {
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);

  // ---------- seeded RNG ----------
  let seed = (parseInt(params.get('seed') || '', 10) || (Date.now() & 0xffffffff)) >>> 0;
  function rng() { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const rand = (a, b) => a + (b - a) * rng();
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

  // ---------- storage (safe) ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('hsw_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('hsw_' + k, JSON.stringify(v)); } catch (e) { } }
  };

  // ---------- colors / skins ----------
  function hex2rgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255]; }
  function hsl(h, s, l) { h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l); const f = (n) => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }
  const PALETTE = ['#2fe08a', '#19c3ff', '#ff4fa3', '#ffd23f', '#ff7a2f', '#a066ff', '#ff3b3b', '#f2f2f2', '#2b2d42', '#00e5c7', '#7cff4f', '#ff9ed2', '#3d5afe', '#8b5a2b'];
  const PATTERNS = ['solid', 'stripes', 'bands', 'gradient', 'rainbow', 'neon', 'dotted'];
  const EYES = ['classic', 'angry', 'sleepy', 'googly', 'cyclops'];
  const HATS = ['none', 'crown', 'horns', 'party', 'halo', 'spikes'];
  const LABEL = { solid: 'Solid', stripes: 'Stripes', bands: 'Bands', gradient: 'Gradient', rainbow: 'Rainbow', neon: 'Neon Pulse', dotted: 'Dotted', classic: 'Classic', angry: 'Angry', sleepy: 'Sleepy', googly: 'Googly', cyclops: 'Cyclops', none: 'None', crown: 'Crown', horns: 'Horns', party: 'Party Hat', halo: 'Halo', spikes: 'Back Spikes' };
  const DEFAULT_SKIN = { primary: '#2fe08a', secondary: '#ffd23f', pattern: 'stripes', eyes: 'classic', hat: 'crown', glow: false, head: 1.15 };
  function randomSkin() {
    let p = pick(PALETTE), s = pick(PALETTE); if (s === p) s = '#f2f2f2';
    return { primary: p, secondary: s, pattern: pick(PATTERNS), eyes: pick(EYES), hat: rng() < 0.55 ? pick(HATS) : 'none', glow: rng() < 0.2, head: pick([1.1, 1.15, 1.25]) };
  }
  function prepSkin(s) { return Object.assign({}, s, { p: hex2rgb(s.primary), s: hex2rgb(s.secondary) }); }

  const BOT_NAMES = ['Viper', 'Noodle', 'Slinky', 'Kaa', 'Sir Hiss-a-lot', 'Zigzag', 'Mamba', 'Coily', 'Danger Noodle', 'Sssam', 'Rattle', 'Python Pete', 'Jade', 'Fang', 'Wiggles', 'Boa Boss', 'Neon Nag', 'Taipan', 'Medusa', 'Sidewinder', 'Cobra Kai', 'Spaghetti', 'Hissy Fit', 'Long Boi'];

  // ---------- settings ----------
  const DIFF = {
    easy: { bots: 9, aggr: 0.12, react: 0.2, R: 105 },
    normal: { bots: 13, aggr: 0.35, react: 0.12, R: 120 },
    hard: { bots: 17, aggr: 0.7, react: 0.07, R: 130 }
  };
  const settings = Object.assign({ diff: 'normal', cam: 'tilt', sound: true, music: true, haptics: true, quality: 'auto' }, store.get('settings', {}));
  const NATIVE = window.HSWNative || { isNative: false, hasHaptics: false, haptic() { }, setHaptics() { }, gc: { available: false, signedIn: false, signIn: async () => false, submit() { }, unlock() { }, show() { } } };
  const GC = NATIVE.gc;
  NATIVE.setHaptics(settings.haptics);
  const buzz = (k) => NATIVE.haptic(k);
  let skin = Object.assign({}, DEFAULT_SKIN, store.get('skin', {}));
  let playerName = store.get('name', 'Hans');
  let best = store.get('best', 0);

  // ---------- audio (see audio.js) ----------
  const AU = window.HSWAudio;
  function audio() {
    const c = AU.init(); if (!c) return null;
    AU.setMusic(!!settings.music); AU.setSfx(!!settings.sound);
    AU.play(W.state === 'play' || W.state === 'pause' ? 'battle' : 'menu');
    return c;
  }
  const sfx = AU.sfx;
  let lastPBoost = false, lastMilestone = 0;
  window.addEventListener('pointerdown', audio, { once: true });
  window.addEventListener('keydown', audio, { once: true });

  // ---------- renderer ----------
  const canvas = $('#c');
  let R = null;
  function applyQuality() {
    if (!R) return;
    const dpr = window.devicePixelRatio || 1;
    R.dpr = settings.quality === 'low' ? 1 : Math.min(dpr, settings.quality === 'high' ? 2.5 : 2);
  }

  // ---------- world ----------
  const W = { R: 120, snakes: [], food: [], parts: [], t: 0, player: null, state: 'menu', diff: DIFF.normal, feed: [], stats: null };
  const FOOD_TARGET = () => Math.floor(W.R * W.R * 0.035);

  function addFood(x, z, value, col, temp) {
    const big = value > 1.5;
    W.food.push({ x, z, v: value, r: big ? 0.45 + Math.min(0.6, value * 0.08) : rand(0.28, 0.45), c: col || hsl(rng(), 0.9, 0.6), ph: rng() * 6.28, temp: temp ? 30 + rng() * 10 : 0, vx: 0, vz: 0 });
  }
  function randomFoodPos() { const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * (W.R - 4); return [Math.cos(a) * r, Math.sin(a) * r]; }
  function spawnFood() { const [x, z] = randomFoodPos(); addFood(x, z, 1); }

  // ---------- snake ----------
  let snakeId = 0;
  class Snake {
    constructor(name, sk, isPlayer) {
      this.id = ++snakeId; this.name = name; this.skin = prepSkin(sk); this.isPlayer = isPlayer;
      this.ai = { t: rng() * 0.2, aggr: W.diff.aggr * rand(0.5, 1.5), react: W.diff.react, want: 0, boost: false };
    }
    spawn(x, z, a, mass) {
      this.x = x; this.z = z; this.a = a; this.want = a; this.mass = mass; this.alive = true; this.boost = false;
      this.kills = 0; this.born = W.t; this.dropT = 0; this.maxMass = mass; this.deathT = 0;
      this.px = []; this.pz = [];
      const r = this.radius();
      for (let i = 60; i >= 0; i--) { this.px.push(x - Math.cos(a) * i * r * 0.5); this.pz.push(z - Math.sin(a) * i * r * 0.5); }
      this.sx = new Float32Array(420); this.sz = new Float32Array(420); this.n = 0;
      this.updateSegments();
    }
    radius() { return 0.6 + Math.min(1.9, Math.sqrt(this.mass) * 0.055); }
    segCount() { return Math.min(400, Math.floor(8 + this.mass * 0.32)); }
    updateSegments() {
      const n = this.segCount(), r = this.radius(), sp = r * 0.5;
      const px = this.px, pz = this.pz; let i = px.length - 1;
      this.sx[0] = this.x; this.sz[0] = this.z;
      let k = 1, acc = 0, cx = this.x, cz = this.z;
      while (k < n && i > 0) {
        const nx = px[i - 1], nz = pz[i - 1], dx = nx - cx, dz = nz - cz, d = Math.hypot(dx, dz);
        if (acc + d >= sp) { const f = (sp - acc) / (d || 1); cx += dx * f; cz += dz * f; this.sx[k] = cx; this.sz[k] = cz; k++; acc = 0; }
        else { acc += d; cx = nx; cz = nz; i--; }
      }
      for (; k < n; k++) { this.sx[k] = cx; this.sz[k] = cz; }
      this.n = n; this.r = r;
      if (i > 300) { px.splice(0, i - 20); pz.splice(0, i - 20); }
    }
    update(dt) {
      const speed = (this.boost ? 19 : 10) * (1 + Math.min(0.15, this.mass / 4000));
      const turn = 4.4 / (1 + (this.r - 0.6) * 0.35);
      const d = angDiff(this.a, this.want);
      this.a += clamp(d, -turn * dt, turn * dt);
      this.x += Math.cos(this.a) * speed * dt; this.z += Math.sin(this.a) * speed * dt;
      const lx = this.px[this.px.length - 1], lz = this.pz[this.pz.length - 1];
      if (Math.hypot(this.x - lx, this.z - lz) > 0.08) { this.px.push(this.x); this.pz.push(this.z); }
      if (this.boost) {
        if (this.mass > 12) {
          this.mass -= 5.5 * dt; this.dropT += dt;
          if (this.dropT > 0.12) {
            this.dropT = 0; const t = this.n - 1;
            const c = this.segColor(t, 0); addFood(this.sx[t] + rand(-.5, .5), this.sz[t] + rand(-.5, .5), 0.55, c, true);
          }
        } else this.boost = false;
      }
      this.updateSegments();
    }
    segColor(i, t) {
      const s = this.skin, p = s.p, q = s.s;
      switch (s.pattern) {
        case 'stripes': return (Math.floor(i / 3) % 2) ? q : p;
        case 'bands': return (i % 9 < 2) ? q : p;
        case 'gradient': { const f = 0.5 + 0.5 * Math.sin(i * 0.12); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]; }
        case 'rainbow': return hsl(i * 0.025 - t * 0.15, 0.85, 0.58);
        case 'dotted': return (i % 5 === 0) ? q : p;
        case 'neon': return p;
        default: return (i % 2) ? [p[0] * 0.9, p[1] * 0.9, p[2] * 0.9] : p;
      }
    }
  }

  // ---------- spatial hash ----------
  const CS = 3;
  let grid = new Map();
  function cellKey(cx, cz) { return (cx + 512) * 1024 + (cz + 512); }
  function buildGrid() {
    grid.clear();
    for (const s of W.snakes) {
      if (!s.alive) continue;
      for (let i = 0; i < s.n; i += 1) {
        const k = cellKey(Math.floor(s.sx[i] / CS), Math.floor(s.sz[i] / CS));
        let c = grid.get(k); if (!c) { c = []; grid.set(k, c); }
        c.push(s, i);
      }
    }
  }
  function query(x, z, rad, cb) {
    const x0 = Math.floor((x - rad) / CS), x1 = Math.floor((x + rad) / CS), z0 = Math.floor((z - rad) / CS), z1 = Math.floor((z + rad) / CS);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const c = grid.get(cellKey(cx, cz)); if (!c) continue;
      for (let j = 0; j < c.length; j += 2) if (cb(c[j], c[j + 1]) === false) return;
    }
  }

  // ---------- particles ----------
  function burst(x, y, z, col, n, spd, size) {
    for (let i = 0; i < n; i++) {
      if (W.parts.length > 900) W.parts.shift();
      const a = rng() * 6.283, e = rng() * 1.2, v = spd * (0.4 + rng());
      W.parts.push({ x, y, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + 3, vz: Math.sin(a) * Math.cos(e) * v, c: col, life: 0.6 + rng() * 0.5, s: size * (0.5 + rng() * 0.6) });
    }
  }

  // ---------- spawning ----------
  function spawnPos() {
    let best = null, bd = -1;
    for (let t = 0; t < 24; t++) {
      const a = rng() * 6.283, r = Math.sqrt(rng()) * W.R * 0.78;
      const x = Math.cos(a) * r, z = Math.sin(a) * r; let md = 1e9;
      for (const s of W.snakes) if (s.alive) for (let i = 0; i < s.n; i += 4) md = Math.min(md, Math.hypot(s.sx[i] - x, s.sz[i] - z));
      if (md > bd) { bd = md; best = [x, z]; }
    }
    return best;
  }
  function spawnSnake(s, mass) {
    const [x, z] = spawnPos();
    s.spawn(x, z, Math.atan2(-z, -x) + rand(-0.8, 0.8), mass);
  }

  function kill(s, killer, reason) {
    if (!s.alive) return;
    s.alive = false; s.deathT = W.t;
    const per = Math.max(1, s.mass * 0.75 / Math.max(1, Math.ceil(s.n / 2)));
    for (let i = 0; i < s.n; i += 2) addFood(s.sx[i] + rand(-0.8, 0.8), s.sz[i] + rand(-0.8, 0.8), per, s.segColor(i, W.t), true);
    burst(s.x, s.r, s.z, s.skin.p, 26, 10, s.r * 0.35);
    if (killer && killer.alive) {
      killer.kills++;
      pushFeed(killer.name, s.name, killer.isPlayer || s.isPlayer);
      if (killer.isPlayer) {
        sfx.kill(); floatText('+KILL', '#ffd23f'); buzz('success');
        if (W.state === 'play') { unlock('hsw_first_kill'); if (killer.kills >= 5) unlock('hsw_hunter'); }
      }
    } else if (reason === 'wall') pushFeed('Arena wall', s.name, s.isPlayer);
    else if (W.state === 'play' && W.player && W.player.alive) sfx.distantDeath(1 - Math.hypot(s.x - W.player.x, s.z - W.player.z) / 70);
    if (s.isPlayer) { sfx.boostStop(); sfx.die(); buzz('error'); tutEnd(false); AU.setIntensity(0); W.stats.cause = killer ? ('Eaten by ' + killer.name) : 'You hit the arena wall'; setTimeout(gameOver, 1400); }
  }

  // ---------- AI ----------
  function think(s, dt) {
    const ai = s.ai; ai.t -= dt;
    if (ai.t > 0) return;
    ai.t = ai.react * rand(0.8, 1.2);
    // target selection
    let tx = -s.x * 0.3, tz = -s.z * 0.3, bestScore = 0, chase = null;
    const look = 26 + s.r * 6;
    for (const f of W.food) {
      const dx = f.x - s.x, dz = f.z - s.z; if (Math.abs(dx) > look || Math.abs(dz) > look) continue;
      const d = Math.hypot(dx, dz); const sc = f.v / (d + 3) * (1 + 0.6 * Math.cos(angDiff(s.a, Math.atan2(dz, dx))));
      if (sc > bestScore) { bestScore = sc; tx = f.x; tz = f.z; }
    }
    if (rng() < ai.aggr * (TUT.active ? 0.15 : 1)) {
      for (const o of W.snakes) {
        if (o === s || !o.alive || o.mass * 1.1 > s.mass) continue;
        const d = Math.hypot(o.x - s.x, o.z - s.z);
        if (d < 28 && (!chase || d < chase.d)) chase = { o, d };
      }
      if (chase) { const o = chase.o, lead = 6 + o.r * 4; tx = o.x + Math.cos(o.a) * lead; tz = o.z + Math.sin(o.a) * lead; }
    }
    const goal = Math.atan2(tz - s.z, tx - s.x);
    // danger-aware steering over a fan of candidate directions
    let bestA = s.a, bestV = -1e9, nearDanger = 0;
    const probes = [1.5, 3, 5, 8, 12, 17];
    for (let c = -5; c <= 5; c++) {
      const th = s.a + c * 0.32;
      let danger = 0;
      for (let pi = 0; pi < probes.length; pi++) {
        const dist = probes[pi] + s.r * 1.5, px = s.x + Math.cos(th) * dist, pz = s.z + Math.sin(th) * dist;
        const w = 1 / (pi + 1);
        if (px * px + pz * pz > (W.R - 2 - s.r) * (W.R - 2 - s.r)) { danger += w * 3; continue; }
        let hit = false;
        query(px, pz, s.r + 1.5, (o, i) => { if (o === s && i < 14) return; if (Math.hypot(o.sx[i] - px, o.sz[i] - pz) < o.r + s.r + 0.6) { hit = true; return false; } });
        if (hit) danger += w * 2.2;
      }
      if (Math.abs(c) <= 1) nearDanger = Math.max(nearDanger, danger);
      const v = -danger * 6 + Math.cos(angDiff(th, goal)) * 1.2 + Math.cos(c * 0.32) * 0.25;
      if (v > bestV) { bestV = v; bestA = th; }
    }
    s.want = bestA;
    const wasBoost = s.boost;
    s.boost = s.mass > 25 && ((chase && chase.d < 16) || (nearDanger > 1.5 && rng() < 0.4));
  }

  // ---------- feed / floating text ----------
  function pushFeed(a, b, hi) {
    W.feed.unshift({ a, b, hi, t: W.t }); if (W.feed.length > 4) W.feed.pop(); renderFeed();
  }
  function renderFeed() {
    $('#feed').innerHTML = W.feed.map(f => `<div class="fi${f.hi ? ' hi' : ''}"><b>${esc(f.a)}</b> <span>✕</span> ${esc(f.b)}</div>`).join('');
  }
  function floatText(txt, col) {
    const el = document.createElement('div'); el.className = 'float'; el.textContent = txt; el.style.color = col; $('#hud').appendChild(el); setTimeout(() => el.remove(), 1100);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // ---------- game flow ----------
  function newWorld(diffKey, opts) {
    opts = opts || {};
    W.diff = DIFF[diffKey] || DIFF.normal; W.R = W.diff.R;
    W.snakes = []; W.food = []; W.parts = []; W.feed = []; W.t = 0; snakeId = 0;
    for (let i = 0, n = FOOD_TARGET(); i < n; i++) spawnFood();
    const names = BOT_NAMES.slice().sort(() => rng() - 0.5);
    const bots = opts.bots != null ? opts.bots : W.diff.bots;
    for (let i = 0; i < bots; i++) { const b = new Snake(names[i % names.length], randomSkin(), false); W.snakes.push(b); spawnSnake(b, rand(10, 120) * (opts.botMassMul || 1)); }
    renderFeed();
  }
  function startGame() {
    audio(); AU.play('battle'); sfx.start(); lastPBoost = false; lastMilestone = 0;
    playerName = ($('#name').value || 'Hans').slice(0, 16); store.set('name', playerName);
    newWorld(settings.diff);
    const p = new Snake(playerName, skin, true); W.player = p; W.snakes.push(p); spawnSnake(p, 20);
    W.stats = { start: W.t, cause: '' };
    camYaw = p.a; camDist = 0;
    show('hud'); W.state = 'play';
    tutBegin();
  }
  function gameOver() {
    if (W.state !== 'play') return;
    W.state = 'over'; AU.play('menu'); AU.duck(false);
    const p = W.player, score = Math.floor(p.maxMass * 10);
    const isBest = score > best; if (isBest) { best = score; store.set('best', best); }
    const secs = Math.floor(W.t - W.stats.start);
    $('#ovCause').textContent = W.stats.cause;
    $('#ovStats').innerHTML = [
      ['Score', score.toLocaleString()], ['Max length', Math.min(400, Math.floor(8 + p.maxMass * 0.32))], ['Kills', p.kills], ['Survived', Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0')]
    ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    $('#ovBest').textContent = isBest ? '★ New personal best!' : 'Best: ' + best.toLocaleString();
    GC.submit(LEADERBOARD_ID, score);
    $('#ovLb').hidden = !GC.signedIn;
    show('over');
  }
  function toMenu() { tutEnd(false); sfx.boostStop(); lastPBoost = false; AU.duck(false); AU.play('menu'); W.state = 'menu'; menuWorld(); show('menu'); updateMenuBest(); }
  function menuWorld() {
    newWorld('normal', { bots: 6, botMassMul: 1.5 });
    const p = new Snake(playerName, skin, true); p.ai.aggr = 0; W.player = p; W.snakes.push(p); p.spawn(0, 0, 0, 60);
  }

  // ---------- UI screens ----------
  const screens = ['loading', 'menu', 'hud', 'over', 'custom', 'pause', 'trophies'];
  function show(name) {
    for (const s of screens) $('#' + s).classList.toggle('on', s === name);
    document.body.dataset.screen = name;
  }
  function updateMenuBest() { $('#best').textContent = best ? 'Best score: ' + best.toLocaleString() : 'Eat. Grow. Cut them off.'; }

  // ---------- input ----------
  const input = { dx: 0, dz: 0, active: false, boost: false, keys: {}, mouse: false };
  let camYaw = 0, camDist = 0, camPos = null, camTarget = null;
  const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  document.body.classList.toggle('touch', isTouch);
  const joy = $('#joy'), knob = $('#knob');
  let joyId = null, joyO = [0, 0];
  function screenToWorld(sx, sy) { // screen-space vector -> world dir (relative to camera yaw)
    const fx = Math.cos(camYaw), fz = Math.sin(camYaw), rx = -fz, rz = fx;
    return [rx * sx + fx * -sy, rz * sx + fz * -sy];
  }
  canvas.addEventListener('pointerdown', (e) => {
    audio();
    if (W.state !== 'play') return;
    if (e.pointerType === 'mouse') { input.mouse = true; input.boost = true; return; }
    if (joyId === null) {
      joyId = e.pointerId; joyO = [e.clientX, e.clientY];
      joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)';
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (W.state !== 'play') return;
    if (e.pointerType === 'mouse') {
      input.mouse = true;
      const p = W.player; if (!p || !p.alive) return;
      const s = R.project(p.x, p.r, p.z); if (!s) return;
      const dx = e.clientX - s[0], dy = e.clientY - s[1];
      if (Math.hypot(dx, dy) > 8) { const [wx, wz] = screenToWorld(dx, dy); input.dx = wx; input.dz = wz; input.active = true; }
      return;
    }
    if (e.pointerId !== joyId) return;
    let dx = e.clientX - joyO[0], dy = e.clientY - joyO[1]; const d = Math.hypot(dx, dy), m = 46;
    if (d > m) { dx *= m / d; dy *= m / d; }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    if (d > 6) { const [wx, wz] = screenToWorld(dx, dy); input.dx = wx; input.dz = wz; input.active = true; }
  });
  const endPtr = (e) => {
    if (e.pointerType === 'mouse') { input.boost = false; return; }
    if (e.pointerId === joyId) { joyId = null; joy.classList.remove('on'); }
  };
  window.addEventListener('pointerup', endPtr); window.addEventListener('pointercancel', endPtr);
  const boostBtn = $('#boostBtn');
  boostBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); input.boost = true; boostBtn.classList.add('on'); try { boostBtn.setPointerCapture(e.pointerId); } catch (_) { } });
  const bUp = () => { input.boost = false; boostBtn.classList.remove('on'); };
  boostBtn.addEventListener('pointerup', bUp); boostBtn.addEventListener('pointercancel', bUp); boostBtn.addEventListener('lostpointercapture', bUp);
  window.addEventListener('keydown', (e) => {
    input.keys[e.code] = true;
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.boost = true;
    if ((e.code === 'Escape' || e.code === 'KeyP') && (W.state === 'play' || W.state === 'pause')) togglePause();
    if (e.code === 'Enter' && started && document.body.dataset.screen === 'menu') startGame();
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { input.keys[e.code] = false; if (e.code === 'Space' || e.code.startsWith('Shift')) input.boost = false; });
  function keyDir() {
    const k = input.keys; let x = 0, y = 0;
    if (k.KeyA || k.ArrowLeft) x -= 1; if (k.KeyD || k.ArrowRight) x += 1; if (k.KeyW || k.ArrowUp) y -= 1; if (k.KeyS || k.ArrowDown) y += 1;
    if (!x && !y) return null; return screenToWorld(x, y);
  }
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  function togglePause() {
    if (W.state === 'play') { W.state = 'pause'; show('pause'); sfx.boostStop(); lastPBoost = false; AU.duck(true); }
    else if (W.state === 'pause') { W.state = 'play'; show('hud'); AU.duck(false); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (W.state === 'play') togglePause(); AU.suspend(); } else AU.resume(); });

  // ---------- simulation ----------
  let autopilot = params.has('autopilot');
  function step(dt) {
    W.t += dt;
    const p = W.player;
    // player control
    const demo = W.state === 'menu' || W.state === 'custom';
    if (p && p.alive && W.state === 'custom') { p.a += 0.45 * dt; p.want = p.a; p.boost = false; }
    else if (p && p.alive && (W.state === 'play' || W.state === 'menu')) {
      if (W.state === 'menu' || autopilot) think(p, dt);
      else {
        const kd = keyDir();
        if (kd) { p.want = Math.atan2(kd[1], kd[0]); }
        else if (input.active) p.want = Math.atan2(input.dz, input.dx);
        p.boost = input.boost && p.mass > 12;
      }
    }
    for (const s of W.snakes) if (s.alive && !s.isPlayer) think(s, dt);
    for (const s of W.snakes) if (s.alive) s.update(dt);
    if (p && W.state === 'play') {
      const b = p.alive && p.boost;
      if (b && !lastPBoost) { sfx.boostStart(); buzz('medium'); } else if (!b && lastPBoost) sfx.boostStop();
      lastPBoost = b;
      const ms = Math.floor(p.mass * 10 / 1000);
      if (p.alive && ms > lastMilestone) { lastMilestone = ms; sfx.milestone(); buzz('medium'); floatText((ms * 1000).toLocaleString() + '!', '#2fe08a'); }
      if (TUT.active && p.alive) tutTrack(p, dt, b);
      AU.setIntensity(p.alive ? Math.min(1, 0.15 + (b ? 0.6 : 0) + Math.min(0.35, p.mass / 1500)) : 0);
    }
    buildGrid();
    // collisions
    for (const s of W.snakes) {
      if (!s.alive) continue;
      if (s.x * s.x + s.z * s.z > (W.R - s.r * 0.6) * (W.R - s.r * 0.6)) { if (demo) { s.want = Math.atan2(-s.z, -s.x); s.a = s.want; } else { kill(s, null, 'wall'); continue; } }
      if (W.t - s.born < 2) continue;
      let hit = null, headOn = false;
      query(s.x, s.z, s.r + 2.5, (o, i) => {
        if (o === s || !o.alive) return;
        const rr = (s.r + o.r) * 0.82;
        const dx = o.sx[i] - s.x, dz = o.sz[i] - s.z;
        if (dx * dx + dz * dz < rr * rr) { hit = o; headOn = i < 2; return false; }
      });
      if (hit) {
        if (demo) continue;
        if (headOn) { if (hit.mass > s.mass * 1.05) kill(s, hit); else if (s.mass > hit.mass * 1.05) kill(hit, s); else { kill(s, hit); kill(hit, s); } }
        else kill(s, hit);
      }
    }
    // food
    for (let fi = W.food.length - 1; fi >= 0; fi--) {
      const f = W.food[fi];
      if (f.temp) { f.temp -= dt; if (f.temp <= 0) { W.food.splice(fi, 1); continue; } }
      let eaten = false;
      for (const s of W.snakes) {
        if (!s.alive) continue;
        const dx = s.x - f.x, dz = s.z - f.z; if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
        const d = Math.hypot(dx, dz), mag = s.r + 2.6;
        if (d < s.r + f.r + 0.3) {
          s.mass += f.v; s.maxMass = Math.max(s.maxMass, s.mass); eaten = true;
          if (s.isPlayer) { sfx.eat(f.v > 1.5); if (f.v > 1.5) { burst(f.x, 0.6, f.z, f.c, 4, 4, 0.18); if (W.state === 'play') buzz('light'); } }
          break;
        } else if (d < mag) { const k = Math.min(1, 22 * dt / d); f.x += dx * k; f.z += dz * k; }
      }
      if (eaten) W.food.splice(fi, 1);
    }
    let natural = 0; for (const f of W.food) if (!f.temp) natural++;
    for (let i = natural; i < FOOD_TARGET(); i++) spawnFood();
    // respawn bots
    for (const s of W.snakes) if (!s.alive && !s.isPlayer && W.t - s.deathT > 3) { s.skin = prepSkin(randomSkin()); spawnSnake(s, rand(10, 40)); }
    // particles
    for (let i = W.parts.length - 1; i >= 0; i--) {
      const q = W.parts[i]; q.life -= dt; if (q.life <= 0) { W.parts.splice(i, 1); continue; }
      q.vy -= 14 * dt; q.x += q.vx * dt; q.y = Math.max(0.1, q.y + q.vy * dt); q.z += q.vz * dt;
    }
  }

  // ---------- drawing ----------
  function drawSnake(s, t) {
    const sk = s.skin, r = s.r, n = s.n;
    if (W.t - s.born < 2 && Math.floor(t * 10) % 2 === 0 && W.state === 'play') return; // spawn blink
    const glowBase = sk.glow ? 0.22 : 0;
    const boostGlow = s.boost ? 0.35 : 0;
    for (let i = n - 1; i >= 0; i--) {
      const x = s.sx[i], z = s.sz[i];
      const taper = i > n * 0.7 ? 1 - (i - n * 0.7) / (n * 0.3) * 0.55 : 1;
      let rr = r * taper * (i === 0 ? sk.head : 1);
      const y = rr + Math.sin(t * 7 - i * 0.45) * r * 0.06;
      const c = s.segColor(i, t);
      let em = glowBase + boostGlow * (0.5 + 0.5 * Math.sin(t * 20 - i * 0.6));
      if (sk.pattern === 'neon') em = Math.max(em, 0.15 + 0.6 * Math.max(0, Math.sin(i * 0.35 - t * 8)));
      if (sk.pattern === 'dotted' && i % 5 === 0) em = Math.max(em, 0.35);
      R.spheres.push(x, y, z, rr, rr * (i === 0 ? 0.92 : 1), rr, 0, c[0], c[1], c[2], em);
      if (i % 2 === 0) R.shadows.push(x, 0.03, z, rr * 1.35, 1, rr * 1.35, 0, 0, 0, 0, 0.5);
      if (sk.hat === 'spikes' && i > 1 && i % 4 === 0 && i < n - 3) {
        const q = sk.s; R.cones.push(x, y + rr * 0.7, z, rr * 0.28, rr * 0.75, rr * 0.28, 0, q[0], q[1], q[2], 0.15);
      }
    }
    if (s.boost) for (let i = 0; i < n; i += 3) R.glows.push(s.sx[i], 0.05, s.sz[i], r * 2.4, 1, r * 2.4, 0, sk.p[0] * 0.25, sk.p[1] * 0.25, sk.p[2] * 0.25, 0);
    drawHead(s, t);
  }
  function drawHead(s, t) {
    const sk = s.skin, hr = s.r * sk.head, a = s.a, fx = Math.cos(a), fz = Math.sin(a), rx = -fz, rz = fx;
    const hx = s.x, hz = s.z, hy = hr * 0.92;
    const eye = (side, size, style) => {
      const ex = hx + fx * hr * 0.42 + rx * hr * 0.45 * side, ez = hz + fz * hr * 0.42 + rz * hr * 0.45 * side, ey = hy + hr * 0.42;
      const es = hr * size;
      R.spheres.push(ex, ey, ez, es, es, es, 0, 1, 1, 1, 0.2);
      let px = ex + fx * es * 0.62, pz = ez + fz * es * 0.62, py = ey + es * 0.1;
      if (style === 'googly') { px += Math.sin(t * 9 + side) * es * 0.25; pz += Math.cos(t * 7 + side) * es * 0.25; py += Math.sin(t * 11) * es * 0.2; }
      const ps = es * (style === 'googly' ? 0.45 : 0.5);
      const pc = style === 'angry' ? [0.8, 0.05, 0.05] : [0.04, 0.04, 0.06];
      R.spheres.push(px, py, pz, ps, ps, ps, 0, pc[0], pc[1], pc[2], style === 'angry' ? 0.5 : 0);
      if (style === 'sleepy') { const c = sk.p; R.spheres.push(ex, ey + es * 0.25, ez, es * 1.08, es * 0.62, es * 1.08, a, c[0] * 0.85, c[1] * 0.85, c[2] * 0.85, 0); }
      if (style === 'angry') R.spheres.push(ex + fx * es * 0.2 - rx * side * es * 0.1, ey + es * 0.95, ez + fz * es * 0.2 - rz * side * es * 0.1, es * 0.95, es * 0.22, es * 0.4, a + side * 0.4, 0.05, 0.05, 0.07, 0);
    };
    if (sk.eyes === 'cyclops') {
      const ex = hx + fx * hr * 0.5, ez = hz + fz * hr * 0.5, ey = hy + hr * 0.5, es = hr * 0.5;
      R.spheres.push(ex, ey, ez, es, es, es, 0, 1, 1, 1, 0.2);
      R.spheres.push(ex + fx * es * 0.62, ey + es * 0.05, ez + fz * es * 0.62, es * 0.5, es * 0.5, es * 0.5, 0, 0.05, 0.05, 0.08, 0);
    } else {
      const size = sk.eyes === 'googly' ? 0.42 : 0.32;
      eye(-1, size, sk.eyes); eye(1, size, sk.eyes);
    }
    // tongue flick
    if (Math.sin(t * 2.3 + s.id) > 0.75) {
      const tl = hr * 0.55; R.spheres.push(hx + fx * (hr + tl * 0.7), hy * 0.7, hz + fz * (hr + tl * 0.7), tl, hr * 0.06, hr * 0.12, a, 0.95, 0.15, 0.3, 0.3);
    }
    const top = hy + hr * 0.85, q = sk.s;
    switch (sk.hat) {
      case 'crown':
        R.spheres.push(hx, top, hz, hr * 0.55, hr * 0.14, hr * 0.55, 0, 1, 0.78, 0.15, 0.3);
        for (let k = 0; k < 5; k++) { const ang = k / 5 * 6.283 + a; R.cones.push(hx + Math.cos(ang) * hr * 0.45, top, hz + Math.sin(ang) * hr * 0.45, hr * 0.15, hr * 0.45, hr * 0.15, 0, 1, 0.8, 0.2, 0.3); }
        R.spheres.push(hx + fx * hr * 0.5, top + hr * 0.05, hz + fz * hr * 0.5, hr * 0.1, hr * 0.1, hr * 0.1, 0, 0.9, 0.1, 0.3, 0.6);
        break;
      case 'horns':
        for (const sd of [-1, 1]) R.cones.push(hx + rx * hr * 0.55 * sd - fx * hr * 0.1, top - hr * 0.2, hz + rz * hr * 0.55 * sd - fz * hr * 0.1, hr * 0.2, hr * 0.85, hr * 0.2, 0, 0.95, 0.9, 0.78, 0.05);
        break;
      case 'party':
        R.cones.push(hx, top - hr * 0.15, hz, hr * 0.42, hr * 1.25, hr * 0.42, 0, q[0], q[1], q[2], 0.15);
        R.spheres.push(hx, top + hr * 1.1, hz, hr * 0.17, hr * 0.17, hr * 0.17, 0, 1, 1, 1, 0.4);
        break;
      case 'halo':
        for (let k = 0; k < 12; k++) { const ang = k / 12 * 6.283 + t * 1.5; R.spheres.push(hx + Math.cos(ang) * hr * 0.6, top + hr * 0.45, hz + Math.sin(ang) * hr * 0.6, hr * 0.12, hr * 0.12, hr * 0.12, 0, 1, 0.92, 0.45, 0.85); }
        break;
    }
    R.glows.push(hx, 0.05, hz, hr * 3, 1, hr * 3, 0, sk.p[0] * 0.18, sk.p[1] * 0.18, sk.p[2] * 0.18, 0);
  }

  function draw(t) {
    R.begin();
    for (const f of W.food) {
      const y = f.r + 0.25 + Math.sin(t * 3 + f.ph) * 0.15, fade = f.temp && f.temp < 3 ? f.temp / 3 : 1, rr = f.r * fade;
      R.spheres.push(f.x, y, f.z, rr, rr, rr, 0, f.c[0], f.c[1], f.c[2], 0.75);
      R.glows.push(f.x, 0.04, f.z, rr * 3.2, 1, rr * 3.2, 0, f.c[0] * 0.35, f.c[1] * 0.35, f.c[2] * 0.35, 0);
    }
    for (const s of W.snakes) if (s.alive) drawSnake(s, t);
    for (const q of W.parts) { const s = q.s * Math.min(1, q.life * 2); R.spheres.push(q.x, q.y, q.z, s, s, s, 0, q.c[0], q.c[1], q.c[2], 0.9); }
    R.render(W.R, t);
  }

  // ---------- camera ----------
  let camOverride = null;
  function updateCamera(dt) {
    const p = W.player;
    R.resize();
    if (camOverride) { R.setCamera(camOverride.eye, camOverride.target, camOverride.fov || 0.9); return; }
    if (W.state === 'menu' || W.state === 'custom') {
      const s = p; const close = W.state === 'custom';
      const ang = W.t * 0.25, d = close ? 9 + s.r * 4 : 22;
      const tx = s.x, tz = s.z;
      const portrait = canvas.clientHeight > canvas.clientWidth;
      const eye = [tx + Math.cos(ang) * d, close ? s.r * 4.2 : 11, tz + Math.sin(ang) * d];
      const target = [tx, close ? (portrait ? -s.r * 1.8 : s.r * 0.8) : 0, tz];
      if (!close && !portrait && canvas.clientWidth > 900) { const k = 9; target[0] += -Math.sin(ang) * k; target[2] += Math.cos(ang) * k; }
      if (close && !portrait) { // shift target so snake sits left of the side panel
        const k = -(3 + s.r * 1.2); target[0] += -Math.sin(ang) * k; target[2] += Math.cos(ang) * k;
      }
      R.setCamera(eye, target, 0.85); return;
    }
    if (!p) return;
    if (p.alive) { camTarget = [p.x, 0, p.z]; }
    if (!camTarget) camTarget = [0, 0, 0];
    if (settings.cam === 'chase' && p.alive) camYaw += angDiff(camYaw, p.a) * Math.min(1, dt * 2.2);
    else if (settings.cam !== 'chase') camYaw = -Math.PI / 2;
    const want = 15 + p.r * 10 + (p.boost ? 3 : 0);
    camDist = camDist ? camDist + (want - camDist) * Math.min(1, dt * 1.5) : want;
    const pitch = settings.cam === 'chase' ? 0.55 : 0.82;
    const back = Math.cos(pitch) * camDist, up = Math.sin(pitch) * camDist;
    const eye = [camTarget[0] - Math.cos(camYaw) * back, up, camTarget[2] - Math.sin(camYaw) * back];
    const look = settings.cam === 'chase' ? 7 : 2;
    R.setCamera(eye, [camTarget[0] + Math.cos(camYaw) * look, 0, camTarget[2] + Math.sin(camYaw) * look], 0.9);
  }

  // ---------- HUD ----------
  const mm = $('#minimap'), mctx = mm.getContext('2d');
  let hudT = 0;
  function updateHUD(dt) {
    hudT -= dt; const p = W.player;
    if (W.state !== 'play' || !p) return;
    // name labels
    const labels = $('#labels'); let html = '';
    for (const s of W.snakes) {
      if (!s.alive) continue;
      const sc = R.project(s.x, s.r * 4.4, s.z); if (!sc || sc[0] < -50 || sc[1] < -20 || sc[0] > innerWidth + 50 || sc[1] > innerHeight + 20) continue;
      html += `<div class="lbl${s.isPlayer ? ' me' : ''}" style="transform:translate(${sc[0].toFixed(0)}px,${sc[1].toFixed(0)}px)">${esc(s.name)}</div>`;
    }
    labels.innerHTML = html;
    if (hudT > 0) return; hudT = 0.2;
    const alive = W.snakes.filter(s => s.alive).sort((a, b) => b.mass - a.mass);
    const rank = alive.indexOf(p) + 1;
    $('#score').textContent = Math.floor(p.mass * 10).toLocaleString();
    $('#len').textContent = p.n;
    $('#kills').textContent = p.kills;
    $('#rank').textContent = rank ? `#${rank} of ${alive.length}` : '—';
    $('#lb').innerHTML = alive.slice(0, 6).map((s, i) => `<li class="${s.isPlayer ? 'me' : ''}"><i>${i + 1}</i><span style="--c:${s.skin.primary}">${esc(s.name)}</span><b>${Math.floor(s.mass * 10)}</b></li>`).join('') +
      (rank > 6 ? `<li class="me"><i>${rank}</i><span style="--c:${p.skin.primary}">${esc(p.name)}</span><b>${Math.floor(p.mass * 10)}</b></li>` : '');
    $('#boostBtn').classList.toggle('dis', p.mass <= 12);
    if (p.alive) checkAchievements(p, rank);
    // minimap
    if (mm.clientWidth < 10) return;
    const w = mm.width = mm.clientWidth * 2, h = mm.height = mm.clientHeight * 2, c = w / 2, k = (w / 2 - 6) / W.R;
    mctx.clearRect(0, 0, w, h);
    mctx.fillStyle = 'rgba(5,15,25,.7)'; mctx.beginPath(); mctx.arc(c, c, w / 2 - 2, 0, 7); mctx.fill();
    mctx.strokeStyle = 'rgba(255,60,120,.8)'; mctx.lineWidth = 3; mctx.stroke();
    mctx.save(); mctx.translate(c, c); if (settings.cam === 'chase') mctx.rotate(-camYaw - Math.PI / 2);
    for (const s of W.snakes) {
      if (!s.alive) continue;
      mctx.fillStyle = s.isPlayer ? '#fff' : s.skin.primary;
      const sz = s.isPlayer ? 7 : 3 + Math.min(6, s.r * 2);
      mctx.globalAlpha = s.isPlayer ? 1 : 0.8;
      mctx.beginPath(); mctx.arc(s.x * k, s.z * k, sz, 0, 7); mctx.fill();
    }
    mctx.restore(); mctx.globalAlpha = 1;
  }

  // ---------- main loop ----------
  let last = performance.now(), slowFrames = 0, frameN = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (W.state === 'play' || W.state === 'menu' || W.state === 'custom' || W.state === 'over') {
      if (!frozen) {
        const steps = Math.ceil(dt / (1 / 60)); for (let i = 0; i < steps; i++) step(dt / steps);
      }
    }
    updateCamera(dt); draw(W.t); updateHUD(dt);
    // auto quality
    if (settings.quality === 'auto' && W.state === 'play') {
      frameN++; if (dt > 0.026) slowFrames++;
      if (frameN > 180) { if (slowFrames > 90 && R.dpr > 1) { R.dpr = Math.max(1, R.dpr - 0.5); } frameN = 0; slowFrames = 0; }
    }
    requestAnimationFrame(frame);
  }
  let frozen = false;

  // ---------- customization UI ----------
  function chips(el, list, key) {
    el.innerHTML = list.map(v => `<button class="chip" data-v="${v}">${LABEL[v]}</button>`).join('');
    el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; skin[key] = b.dataset.v; applySkin(); };
  }
  function swatches(el, key) {
    el.innerHTML = PALETTE.map(c => `<button class="sw" data-v="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('') + `<label class="sw pick" title="Custom color"><input type="color" data-k="${key}"></label>`;
    el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; skin[key] = b.dataset.v; applySkin(); };
    el.querySelector('input').addEventListener('input', (e) => { skin[key] = e.target.value; applySkin(); });
  }
  function applySkin() {
    store.set('skin', skin);
    if (W.player) W.player.skin = prepSkin(skin);
    for (const [sel, key] of [['#cPrimary', 'primary'], ['#cSecondary', 'secondary']]) {
      $(sel).querySelectorAll('.sw').forEach(b => b.classList.toggle('sel', b.dataset.v === skin[key]));
      $(sel).querySelector('input').value = skin[key];
    }
    for (const [sel, key] of [['#cPattern', 'pattern'], ['#cEyes', 'eyes'], ['#cHat', 'hat']]) $(sel).querySelectorAll('.chip').forEach(b => b.classList.toggle('sel', b.dataset.v === skin[key]));
    $('#cGlow').checked = !!skin.glow;
    $('#cHead').value = skin.head;
    sfx.click();
  }
  swatches($('#cPrimary'), 'primary'); swatches($('#cSecondary'), 'secondary');
  chips($('#cPattern'), PATTERNS, 'pattern'); chips($('#cEyes'), EYES, 'eyes'); chips($('#cHat'), HATS, 'hat');
  $('#cGlow').onchange = (e) => { skin.glow = e.target.checked; applySkin(); };
  $('#cHead').oninput = (e) => { skin.head = parseFloat(e.target.value); applySkin(); };
  $('#cRandom').onclick = () => { skin = randomSkin(); applySkin(); };
  let skinAtOpen = '';
  function openCustom() { audio(); W.state = 'custom'; show('custom'); applySkin(); skinAtOpen = JSON.stringify(skin); }
  $('#cDone').onclick = () => { W.state = 'menu'; show('menu'); sfx.click(); if (JSON.stringify(skin) !== skinAtOpen) unlock('hsw_fashion'); };

  // ---------- menu wiring ----------
  $('#name').value = playerName;
  $('#name').addEventListener('input', (e) => { if (W.player) W.player.name = e.target.value || 'Hans'; });
  $('#play').onclick = startGame;
  $('#customize').onclick = openCustom;
  function seg(el, key, onChange) {
    el.querySelectorAll('button').forEach(b => {
      b.classList.toggle('sel', String(settings[key]) === b.dataset.v);
      b.onclick = () => { settings[key] = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; store.set('settings', settings); seg(el, key, onChange); if (onChange) onChange(); audio(); sfx.click(); };
    });
  }
  seg($('#sDiff'), 'diff'); seg($('#sCam'), 'cam'); seg($('#sSound'), 'sound', () => AU.setSfx(!!settings.sound)); seg($('#sMusic'), 'music', () => AU.setMusic(!!settings.music)); seg($('#sQual'), 'quality', applyQuality);
  seg($('#sHaptics'), 'haptics', () => { NATIVE.setHaptics(settings.haptics); if (settings.haptics) buzz('medium'); });
  $('#rowHaptics').hidden = !NATIVE.hasHaptics;
  $('#tutReplay').onclick = () => { store.set('tut_done', false); $('#tutReplay').textContent = 'Next game ✓'; sfx.click(); };
  $('#again').onclick = startGame;
  $('#ovCustom').onclick = () => { toMenu(); openCustom(); };
  $('#ovMenu').onclick = toMenu;
  $('#pauseBtn').onclick = togglePause;
  $('#resume').onclick = togglePause;
  $('#quit').onclick = toMenu;
  $('#fs').onclick = () => {
    const d = document.documentElement;
    try { const r = !document.fullscreenElement ? (d.requestFullscreen || d.webkitRequestFullscreen || (() => { })).call(d) : document.exitFullscreen && document.exitFullscreen(); if (r && r.catch) r.catch(() => { }); } catch (e) { }
  };
  if (NATIVE.isNative || !(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) $('#fs').hidden = true;

  // ---------- achievements ----------
  const LEADERBOARD_ID = 'hsw_high_score';
  const ACH = [
    { id: 'hsw_tutorial', name: 'Ready to Rumble', desc: 'Finish the tutorial', g: '✓' },
    { id: 'hsw_fashion', name: 'Snake Style', desc: 'Customize your snake', g: '✦' },
    { id: 'hsw_first_kill', name: 'First Bite', desc: 'Take out a rival snake', g: '1' },
    { id: 'hsw_hunter', name: 'Hunter', desc: 'Take out 5 rivals in one game', g: '5' },
    { id: 'hsw_score_1000', name: 'Growing Up', desc: 'Reach 1,000 points', g: '1K' },
    { id: 'hsw_score_5000', name: 'Big Snake', desc: 'Reach 5,000 points', g: '5K' },
    { id: 'hsw_score_10000', name: 'Titan', desc: 'Reach 10,000 points', g: '10K' },
    { id: 'hsw_length_200', name: 'Long Boi', desc: 'Grow to a length of 200', g: '200' },
    { id: 'hsw_top_snake', name: 'Top Snake', desc: 'Be #1 on the arena leaderboard', g: '#1' },
    { id: 'hsw_survivor', name: 'Survivor', desc: 'Stay alive for 5 minutes', g: '5:00' }
  ];
  const got = new Set(store.get('ach', []));
  function unlock(id) {
    if (got.has(id)) return;
    const a = ACH.find(x => x.id === id); if (!a) return;
    got.add(id); store.set('ach', [...got]);
    GC.unlock(id); buzz('success'); sfx.milestone();
    toastQ.push(a); if (toastQ.length === 1) nextToast();
    renderTrophyCount();
  }
  const toastQ = [];
  function nextToast() {
    const a = toastQ[0]; if (!a) return;
    const el = document.createElement('div'); el.className = 'toast';
    el.innerHTML = `<span class="badge">${a.g}</span><div><small>Achievement unlocked</small><b>${esc(a.name)}</b></div>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.remove(); toastQ.shift(); nextToast(); }, 2850);
  }
  function checkAchievements(p, rank) {
    const score = p.maxMass * 10;
    if (score >= 1000) unlock('hsw_score_1000');
    if (score >= 5000) unlock('hsw_score_5000');
    if (score >= 10000) unlock('hsw_score_10000');
    if (p.n >= 200) unlock('hsw_length_200');
    if (rank === 1 && W.snakes.length > 5 && W.t - W.stats.start > 20) unlock('hsw_top_snake');
    if (W.t - W.stats.start >= 300) unlock('hsw_survivor');
  }
  function renderTrophyCount() { $('#trophyCount').textContent = got.size + '/' + ACH.length; }
  function openTrophies() {
    audio(); sfx.click();
    $('#trophySummary').textContent = got.size + ' of ' + ACH.length + ' unlocked';
    $('#trophyList').innerHTML = ACH.map(a => `<li class="${got.has(a.id) ? 'got' : ''}"><span class="badge">${a.g}</span><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div></li>`).join('');
    $('#gcRow').hidden = !GC.signedIn;
    W.state = 'menu'; show('trophies');
  }
  $('#trophyBtn').onclick = openTrophies;
  $('#trophyClose').onclick = () => { sfx.click(); show('menu'); };
  $('#gcLb').onclick = () => GC.show('leaderboards');
  $('#gcAch').onclick = () => GC.show('achievements');
  $('#ovLb').onclick = () => GC.show('leaderboards');
  renderTrophyCount();
  async function gameCenterSignIn() {
    if (!GC.available) return;
    if (await GC.signIn()) { for (const id of got) GC.unlock(id); if (best) GC.submit(LEADERBOARD_ID, best); }
  }

  // ---------- tutorial (first game only) ----------
  const TUT = { active: false, i: 0, t: 0, turn: 0, boostT: 0, m0: 0, lastA: 0 };
  const TUT_STEPS = [
    { title: isTouch ? 'Drag anywhere to steer' : 'Move your mouse to steer', text: isTouch ? 'Your snake follows your finger.' : 'Your snake follows the pointer. WASD works too.', done: () => TUT.turn > 1.6, max: 9 },
    { title: 'Eat the glowing dots', text: 'Every dot makes you longer.', done: () => W.player.mass >= TUT.m0 + 6, max: 14 },
    { title: isTouch ? 'Hold ⚡ to boost' : 'Hold click or Space to boost', text: 'Boosting is fast but costs a little length.', done: () => TUT.boostT > 0.6, max: 12 },
    { title: 'Make rivals hit your body', text: 'Cut in front of them, and never touch a body with your head.', done: () => TUT.t > 7, max: 8 }
  ];
  function tutShow() {
    const st = TUT_STEPS[TUT.i]; const el = $('#tut');
    el.classList.remove('done'); el.hidden = false;
    $('#tutTitle').textContent = st.title; $('#tutText').textContent = st.text;
    $('#tutDots').innerHTML = TUT_STEPS.map((_, k) => `<i class="${k <= TUT.i ? 'on' : ''}"></i>`).join('');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  }
  function tutBegin() {
    $('#tut').hidden = true;
    if (store.get('tut_done', false) || autopilot) { TUT.active = false; return; }
    Object.assign(TUT, { active: true, i: 0, t: 0, turn: 0, boostT: 0, m0: W.player.mass, lastA: W.player.a });
    setTimeout(() => { if (TUT.active) tutShow(); }, 2200);
  }
  function tutTrack(p, dt, boosting) {
    if (W.t - W.stats.start < 2.2) { TUT.lastA = p.a; return; }
    TUT.t += dt; TUT.turn += Math.abs(angDiff(TUT.lastA, p.a)); TUT.lastA = p.a;
    if (boosting) TUT.boostT += dt;
    const st = TUT_STEPS[TUT.i];
    if (st.done() || TUT.t > st.max) {
      TUT.i++; TUT.t = 0;
      if (TUT.i >= TUT_STEPS.length) { tutEnd(true); return; }
      if (TUT.i === 1) TUT.m0 = p.mass;
      buzz('light'); sfx.click(); tutShow();
    }
  }
  function tutEnd(completed) {
    if (!TUT.active) return;
    TUT.active = false;
    if (completed) {
      store.set('tut_done', true); unlock('hsw_tutorial');
      const el = $('#tut'); el.classList.add('done');
      $('#tutTitle').textContent = "You're ready!"; $('#tutText').textContent = 'Now grow into the biggest snake in the arena.';
      setTimeout(() => { el.hidden = true; }, 2600);
    } else $('#tut').hidden = true;
  }

  // ---------- loading screen + boot ----------
  const TIPS = [
    'Food dropped by a fallen snake is worth <b>much more</b> than normal food.',
    'Loop around a smaller snake to <b>trap it</b> inside your body.',
    'Boost in <b>short bursts</b>. It costs a little length.',
    'Stay away from the <b>glowing pink wall</b>.',
    'Bigger snakes turn more slowly. <b>Use your speed</b> when you are small.',
    'Customize your snake, then try to unlock <b>all 10 achievements</b>.'
  ];
  $('#loadTip').innerHTML = 'Tip: ' + TIPS[Math.floor(Math.random() * TIPS.length)];
  const SEGS = 14;
  $('#loadSnake').innerHTML = Array.from({ length: SEGS }, (_, i) => `<i class="${i === SEGS - 1 ? 'head' : (Math.floor(i / 2) % 2 ? 'y' : '')}"></i>`).join('');
  const segEls = [...document.querySelectorAll('#loadSnake i')];
  let shown = 0;
  function setProgress(p, label) {
    $('#loadFill').style.width = Math.round(p * 100) + '%';
    document.querySelector('.load-bar').setAttribute('aria-valuenow', Math.round(p * 100));
    if (label) $('#loadStatus').textContent = label;
    const want = Math.round(p * SEGS);
    while (shown < want) segEls[shown++].classList.add('on');
  }
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  let started = false;
  function enterGame() {
    if (started) return; started = true;
    audio(); sfx.click(); buzz('medium');
    const ld = $('#loading'); ld.classList.add('out');
    show('menu'); ld.classList.add('on');
    setTimeout(() => ld.classList.remove('on'), 500);
    updateMenuBest();
    gameCenterSignIn();
  }
  async function boot() {
    const t0 = performance.now();
    setProgress(0.08, 'Waking up the snakes…'); await nextFrame();
    try { R = new HSWEngine.Renderer(canvas); }
    catch (e) { console.error(e); $('#loading').classList.remove('on'); $('#nogl').hidden = false; return; }
    applyQuality();
    setProgress(0.4, 'Building the arena…'); await nextFrame();
    menuWorld();
    setProgress(0.62, 'Warming up the graphics…'); await nextFrame();
    updateCamera(0); draw(0); await nextFrame();
    setProgress(0.82, 'Tuning the music…'); await nextFrame();
    requestAnimationFrame(frame);
    const left = 1300 - (performance.now() - t0); if (left > 0) await wait(left);
    setProgress(1, 'Ready!');
    await wait(250);
    if (params.has('skipload')) { enterGame(); return; }
    const b = $('#startBtn'); b.hidden = false;
    b.onclick = enterGame;
    window.addEventListener('keydown', (e) => { if (!started && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); enterGame(); } });
  }
  boot();

  // PWA service worker (skipped inside the itch.io iframe)
  if ('serviceWorker' in navigator && location.protocol === 'https:' && window.self === window.top) {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }

  // ---------- test / capture hooks ----------
  window.HSW = {
    W, settings, startGame, show, step, toMenu, enterGame, unlock, TUT, get started() { return started; },
    resetProgress() { got.clear(); store.set('ach', []); store.set('tut_done', false); renderTrophyCount(); },
    setSkin(s) { skin = Object.assign({}, DEFAULT_SKIN, s); applySkin(); },
    setMass(m) { W.player.mass = m; W.player.maxMass = m; },
    simulate(sec) { for (let i = 0; i < sec * 60; i++) step(1 / 60); },
    freeze(v) { frozen = v; }, autopilot(v) { autopilot = v; },
    camera(o) { camOverride = o; },
    addSnake(name, sk, x, z, a, mass) { const s = new Snake(name, sk, false); s.spawn(x, z, a, mass); s.born = -10; W.snakes.push(s); return s; },
    get R() { return R; }
  };
})();
