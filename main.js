/* ===== main.js – bootstrap, lobby, input, network glue, camera, HUD, game loop ===== */
(function () {
  'use strict';
  const G = (window.G = window.G || {});
  const T = THREE, Net = G.Net, PI = Math.PI;
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrapA = a => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const lerpA = (a, b, k) => a + wrapA(b - a) * k;
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
  const COLORS = ['#ff3b4e', '#2f7bff', '#2fd16a', '#ffc61a', '#b15cff'];
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

  G.players = new Map(); G.me = null; G.Local = null; G.running = false;

  /* ======================= RENDERER / SCENE ======================= */
  const renderer = new T.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));
  $('stage').appendChild(renderer.domElement);
  const scene = (G.scene = new T.Scene());
  const camera = new T.PerspectiveCamera(68, 1, 0.5, 1200);
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize); resize();

  G.Map.build(scene);
  G.FX.init(scene); G.Ball.init(scene); G.Crown.init(scene); G.Boxes.init(scene); G.Toys.init(scene);

  /* ======================= UI HELPERS ======================= */
  let toastT = 0;
  G.UI = {
    banner(text, cls) {
      const el = document.createElement('div'); el.className = 'banner ' + (cls || ''); el.textContent = text;
      const box = $('banners'); box.appendChild(el);
      while (box.children.length > 3) box.removeChild(box.firstChild);
      setTimeout(() => el.remove(), 1750);
    },
    toast(msg) {
      const t = $('toast'); t.textContent = msg; t.classList.add('show');
      clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
    },
    setToy(type) {
      const s = $('toySlot');
      if (type) { const o = G.Toys.types[type]; s.className = 'panel has'; s.innerHTML = o.icon + '<small>' + o.name + '</small>'; }
      else { s.className = 'panel empty'; s.innerHTML = '🎁<small>no toy</small>'; }
    }
  };
  G.UI.setToy(null);

  function crownHUD() {
    const h = G.Crown.holder, k = G.players.get(h);
    $('crownInfo').textContent = h === -1 ? '👑 Crown is free — explore the Spiral Tower!' : '👑 ' + (k ? k.name : 'Someone') + (h === G.Net.myPid ? ' (you) wear the crown!' : ' wears the crown!');
  }
  function playersHUD() {
    const el = $('plist'); let html = '<div class="h">PLAYERS ' + Net.roster.size + '/' + Net.MAX + (Net.roster.size >= Net.MAX ? ' · ROOM FULL' : '') + '</div>';
    const list = Array.from(Net.roster.values()).sort((a, b) => a.pid - b.pid);
    for (let i = 0; i < Net.MAX; i++) {
      const p = list[i];
      if (p) html += '<div class="p' + (p.pid === Net.myPid ? ' me' : '') + '"><span class="dot" style="background:' + p.color + '"></span>' + escapeHtml(p.name) +
        (p.pid === 0 ? ' 🏠' : '') + (G.Crown.holder === p.pid ? ' 👑' : '') + (p.pid === Net.myPid ? ' (you)' : '') + '</div>';
      else html += '<div class="p empty"><span class="dot" style="background:#555"></span>waiting…</div>';
    }
    el.innerHTML = html;
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  /* ======================= HOME SCREEN ======================= */
  let selColor = parseInt(localStorage.getItem('kk_color') || '0', 10) || 0;
  const nameInput = $('nameInput');
  nameInput.value = localStorage.getItem('kk_name') || '';
  COLORS.forEach((c, i) => {
    const d = document.createElement('div'); d.className = 'sw' + (i === selColor ? ' sel' : ''); d.style.background = c;
    d.onclick = () => { selColor = i; localStorage.setItem('kk_color', i); document.querySelectorAll('.sw').forEach((s, j) => s.classList.toggle('sel', j === i)); };
    $('swatches').appendChild(d);
  });
  const hash = (location.hash || '').replace('#', '').toUpperCase();
  if (/^[A-Z]{4}$/.test(hash)) $('codeInput').value = hash;
  $('codeInput').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });

  function info() {
    const name = Net.cleanName(nameInput.value || 'Racer' + Math.floor(Math.random() * 90 + 10));
    localStorage.setItem('kk_name', name);
    return { name, color: COLORS[selColor] };
  }
  function homeMsg(t, ok) { const m = $('homeMsg'); m.textContent = t; m.className = ok ? 'ok' : ''; }
  function busy(b) { $('createBtn').disabled = b; $('joinBtn').disabled = b; }

  $('createBtn').onclick = async () => {
    G.Audio.init(); busy(true); homeMsg('Creating room…', true);
    try { await Net.createRoom(info()); beginGame(); } catch (e) { homeMsg(e.message); }
    busy(false);
  };
  $('joinBtn').onclick = async () => {
    const code = $('codeInput').value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { homeMsg('Enter the 4-letter room code.'); return; }
    G.Audio.init(); busy(true); homeMsg('Joining ' + code + '…', true);
    try { await Net.joinRoom(code, info()); beginGame(); } catch (e) { homeMsg(e.message); }
    busy(false);
  };
  $('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('joinBtn').click(); });

  $('copyBtn').onclick = () => {
    const code = Net.room, done = () => { $('copyBtn').textContent = 'Copied!'; setTimeout(() => ($('copyBtn').textContent = 'Copy'), 1300); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, fallback); else fallback();
    function fallback() { const t = document.createElement('textarea'); t.value = code; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e) {} t.remove(); done(); }
  };
  const roomMenuBtn = $('roomMenuBtn'), roomMenu = $('roomMenu');
  const settingsMenuBtn = $('settingsMenuBtn'), settingsMenu = $('settingsMenu');
  function setMenu(btn, panel, open) {
    panel.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
  }
  function closeMenus() {
    setMenu(roomMenuBtn, roomMenu, false);
    setMenu(settingsMenuBtn, settingsMenu, false);
  }
  roomMenuBtn.onclick = () => {
    const open = !roomMenu.classList.contains('open');
    closeMenus();
    setMenu(roomMenuBtn, roomMenu, open);
  };
  settingsMenuBtn.onclick = () => {
    const open = !settingsMenu.classList.contains('open');
    closeMenus();
    setMenu(settingsMenuBtn, settingsMenu, open);
  };
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#hudTL, #hudTR')) closeMenus();
  });
  $('btnMute').onclick = () => {
    G.Audio.init();
    const muted = G.Audio.toggleMute();
    $('btnMute').querySelector('.action-icon').textContent = muted ? '🔇' : '🔊';
    $('btnMute').lastElementChild.textContent = muted ? 'Sound off' : 'Sound on';
    closeMenus();
  };
  $('btnTouch').onclick = () => {
    document.body.classList.toggle('touch');
    $('btnTouch').lastElementChild.textContent = document.body.classList.contains('touch') ? 'Touch controls on' : 'Touch controls off';
    closeMenus();
  };
  $('btnReset').onclick = () => { edge.reset = true; closeMenus(); };
  function setHideMap(hidden, broadcast) {
    Net.hideMap = !!hidden;
    G.hideMap = Net.hideMap;
    $('minimap').classList.toggle('hidden', Net.hideMap);
    $('btnHideMap').lastElementChild.textContent = Net.hideMap ? 'Hide map: on' : 'Hide map: off';
    if (broadcast && Net.isHost) Net.toAll({ t: 'mapVisibility', hidden: Net.hideMap });
  }
  $('btnHideMap').onclick = () => {
    if (!Net.isHost) return;
    setHideMap(!Net.hideMap, true);
    closeMenus();
    G.UI.toast(Net.hideMap ? '🫣 Map and name tags hidden for hide and seek' : '🗺️ Map and name tags visible');
  };
  $('btnLeave').onclick = () => { Net.leave(); location.reload(); };
  $('homeBtn').onclick = () => location.reload();
  window.addEventListener('beforeunload', () => Net.leave());
  if (isTouch) document.body.classList.add('touch');

  /* ======================= INPUT ======================= */
  const keys = {}, edge = { hop: false, dive: false, toy: false, honk: false, reset: false, emote: -1 };
  const touch = { joyX: 0, joyY: 0, boost: false, hop: false };
  let lastHopTap = 0;
  window.addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    G.Audio.resume();
    if (!e.repeat) {
      if (e.code === 'Space') edge.hop = true;
      else if (e.code === 'KeyE') edge.toy = true;
      else if (e.code === 'KeyH') edge.honk = true;
      else if (e.code === 'KeyR') edge.reset = true;
      else if (e.code === 'Escape') closeMenus();
      else if (/^Digit[1-4]$/.test(e.code)) edge.emote = parseInt(e.code.slice(5), 10) - 1;
    }
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'Tab'].includes(e.code) && G.running) e.preventDefault();
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  window.addEventListener('pointerdown', () => G.Audio.resume());
  document.addEventListener('contextmenu', e => e.preventDefault());

  // virtual joystick
  const joy = $('joy'), knob = $('joyKnob'); let joyId = null;
  function joyMove(e) {
    const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, max = r.width / 2 - 8;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy);
    if (d > max) { dx *= max / d; dy *= max / d; }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    const x = dx / max, y = dy / max;
    touch.joyX = Math.abs(x) < 0.08 ? 0 : Math.sign(x) * Math.pow(Math.abs(x), 1.2);
    touch.joyY = Math.abs(y) < 0.12 ? 0 : Math.sign(y) * (Math.abs(y) - 0.12) / 0.88;
  }
  joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joyMove(e); e.preventDefault(); });
  joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = e => { if (e.pointerId === joyId) { joyId = null; touch.joyX = 0; touch.joyY = 0; knob.style.transform = ''; } };
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);

  document.querySelectorAll('.tbtn').forEach(b => {
    const act = b.dataset.act;
    const set = (on) => {
      b.classList.toggle('on', on);
      if (act === 'boost') touch.boost = on;
      else if (act === 'hop') {
        touch.hop = false;
        if (on) {
          const now = performance.now();
          if (lastHopTap && now - lastHopTap < 320) { edge.hop = true; edge.dive = true; lastHopTap = 0; }
          else { edge.hop = true; lastHopTap = now; }
        }
      }
      else if (act === 'toy' && on) edge.toy = true; else if (act === 'horn' && on) edge.honk = true;
    };
    b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); set(true); e.preventDefault(); G.Audio.resume(); });
    ['pointerup', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => set(false)));
  });

  function getInput() {
    const keyThrottle = keys.KeyW || keys.ArrowUp, keyBrake = keys.KeyS || keys.ArrowDown;
    const keyboardDrive = keyThrottle || keyBrake;
    const th = keyboardDrive ? (keyThrottle ? 1 : 0) : Math.max(0, -touch.joyY);
    const br = keyboardDrive ? (keyBrake ? 1 : 0) : Math.max(0, touch.joyY);
    const keyboardFlip = clamp((keyThrottle ? 1 : 0) - (keyBrake ? 1 : 0), -1, 1);
    let st = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
    if (Math.abs(touch.joyX) > 0.001) st = touch.joyX;
    const inp = {
      throttle: th, brake: br, steer: st,
      boost: !!(keys.ShiftLeft || keys.ShiftRight || touch.boost), hop: !!(keys.Space || touch.hop),
      flip: keyboardFlip,
      hopPressed: edge.hop, divePressed: edge.dive, toyPressed: edge.toy, honkPressed: edge.honk, resetPressed: edge.reset, emote: edge.emote
    };
    edge.hop = edge.dive = edge.toy = edge.honk = edge.reset = false; edge.emote = -1;
    return inp;
  }

  /* ======================= NETWORK GLUE ======================= */
  let lastSteal = 0;
  G.emit = msg => { if (Net.isHost) hostHandle(0, msg); else Net.sendHost(msg); };

  function syncRoster() {
    for (const [pid, p] of Net.roster) {
      if (!G.players.has(pid)) {
        const k = new G.Kart(pid, p.name, p.color, pid === Net.myPid);
        G.players.set(pid, k);
        if (pid === Net.myPid) G.me = k;
      }
    }
    for (const [pid, k] of Array.from(G.players)) if (!Net.roster.has(pid)) { k.destroy(); G.players.delete(pid); }
    playersHUD(); crownHUD();
  }

  function hostSetHolder(pid) {
    G.Crown.dropT = 0; lastSteal = performance.now();
    G.Crown.setState(pid, 0, 0, 0);
    Net.toAll({ t: 'c', h: pid });
  }
  function hostDropCrown(k) {
    const y = Math.max(k.y + 2.4, 2);
    G.Crown.setState(-1, k.x, y, k.z); G.Crown.dropT = 25;
    Net.toAll({ t: 'c', h: -1, x: r1(k.x), y: r1(y), z: r1(k.z) });
  }

  function validBump(m, pid) {
    const validVec = (v, limit) => Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && Math.abs(n) <= limit);
    return m.a === pid && Number.isInteger(m.a) && Number.isInteger(m.b) && m.a < m.b &&
      Net.roster.has(m.a) && Net.roster.has(m.b) &&
      validVec(m.pa, 10) && validVec(m.pb, 10) && validVec(m.va, 300) && validVec(m.vb, 300) &&
      Number.isFinite(m.lift) && m.lift >= 0 && m.lift <= 4;
  }

  function hostHandle(pid, m) {
    switch (m.t) {
      case 's': {
        if (!Array.isArray(m.p) || !Array.isArray(m.v)) return;
        const k = G.players.get(pid);
        if (k && !k.isLocal) { m.pid = pid; k.setTarget(m); Net.toAll(m, pid); }
        break;
      }
      case 'grab': if (G.Crown.holder === -1) hostSetHolder(pid); break;
      case 'steal':
        if (G.Crown.holder === m.from && m.from !== pid && performance.now() - lastSteal > 900 && G.players.has(pid)) hostSetHolder(pid);
        break;
      case 'bump':
        if (validBump(m, pid)) Net.toAll(m, pid);
        break;
      case 'mapVisibility':
        break;
      case 'box':
        if (G.Boxes.hostTake(m.id)) {
          const type = G.Toys.random();
          if (pid === 0) G.Local.giveToy(type); else Net.toPid(pid, { t: 'toy', type });
        }
        break;
      case 'wave': {
        const x = +m.x || 0, y = +m.y || 0, z = +m.z || 0;
        Net.toAll({ t: 'wave', pid, x, y, z });
        G.Toys.onWave(pid, x, y, z);
        break;
      }
    }
  }

  function guestHandle(m) {
    switch (m.t) {
      case 's': { const k = G.players.get(m.pid); if (k && !k.isLocal && Array.isArray(m.p)) k.setTarget(m); break; }
      case 'w':
        G.Ball.applyState(m.b);
        G.Crown.setState(m.c[0], m.c[1], m.c[2], m.c[3]);
        G.Boxes.setBits(m.bx);
        break;
      case 'c': G.Crown.setState(m.h, m.x || 0, m.y || 0, m.z || 0); break;
      case 'bump': G.Local && G.Local.applyBump(m); break;
      case 'mapVisibility':
        if (typeof m.hidden === 'boolean') setHideMap(m.hidden, false);
        break;
      case 'toy': G.Local && G.Local.giveToy(m.type); break;
      case 'wave': G.Toys.onWave(m.pid, m.x, m.y, m.z); break;
    }
  }

  G.onCrownChange = (prev, next) => {
    const pk = G.players.get(prev), nk = G.players.get(next);
    if (prev !== -1 && pk) { G.FX.burst(pk.x, pk.y + 3, pk.z, 30, 0xffd23f, 14, 0.9, 0.9, 12); }
    if (next === Net.myPid) { G.Audio.crown(); G.UI.banner('👑 YOU HAVE THE CROWN!', 'sm'); }
    else if (next !== -1 && nk) { G.UI.toast('👑 ' + nk.name + ' grabbed the crown!'); G.Audio.crown(); }
    else if (next === -1 && prev !== -1) G.UI.toast('👑 The crown dropped!');
    playersHUD(); crownHUD();
  };

  Net.cb.onRoster = () => { if (G.running) syncRoster(); };
  Net.cb.onPlayerJoined = pid => { const p = Net.roster.get(pid); if (p) G.UI.toast('🎉 ' + p.name + ' joined!'); };
  Net.cb.onPlayerLeft = pid => {
    const p = Net.roster.get(pid), k = G.players.get(pid);
    if (k && G.Crown.holder === pid) hostDropCrown(k);
    if (p) G.UI.toast(p.name + ' left the room');
  };
  Net.cb.onHostMsg = hostHandle;
  Net.cb.onGuestMsg = guestHandle;
  Net.cb.onHostLost = () => { G.running = false; G.Audio.engine(0, false, false); $('overlay').classList.remove('hidden'); };

  function beginGame() {
    $('home').classList.add('hidden'); $('hud').classList.remove('hidden');
    $('roomCode').textContent = Net.room;
    history.replaceState(null, '', '#' + Net.room);
    syncRoster();
    G.me = G.players.get(Net.myPid);
    $('playerName').textContent = G.me.name;
    $('btnHideMap').classList.toggle('hidden', !Net.isHost);
    setHideMap(Net.hideMap, false);
    $('btnTouch').lastElementChild.textContent = document.body.classList.contains('touch') ? 'Touch controls on' : 'Touch controls off';
    G.Local = new G.Drive(G.me);
    G.Ball.reset();
    G.running = true;
    G.UI.toast(Net.isHost ? 'Room ' + Net.room + ' is live — share the code!' : 'Joined room ' + Net.room);
    G.UI.banner(Net.isHost ? 'ROOM ' + Net.room : 'LET\'S GO!', 'sm');
  }

  /* ======================= CAMERA ======================= */
  const cam = { h: 0, x: 0, y: 10, z: 0, fov: 68, ready: false };
  function updateCamera(dt, time) {
    if (!G.running || !G.me) {
      const a = time * 0.12; camera.position.set(Math.cos(a) * 100, 52, Math.sin(a) * 100); camera.lookAt(0, 6, 0);
      return;
    }
    const k = G.me, L = G.Local, sp = Math.hypot(L.vx, L.vz);
    const tgt = L.grounded ? k.yaw : (sp > 8 ? Math.atan2(L.vx, L.vz) : cam.h);
    if (!cam.ready || Math.hypot(k.x - cam.x, k.z - cam.z) > 70) { cam.h = k.yaw; cam.x = k.x; cam.y = k.y + 6; cam.z = k.z; cam.ready = true; }
    cam.h = lerpA(cam.h, tgt, 1 - Math.exp(-(L.grounded ? 6 : 2.2) * dt));
    const s = Math.pow(k.scale, 0.8);
    const dist = (10 + sp * 0.07 + (L.grounded ? 0 : 2) + (k.boost ? 2.5 : 0)) * s, hgt = (4.6 + (L.grounded ? 0 : 1.2)) * s;
    const dx = k.x - Math.sin(cam.h) * dist, dz = k.z - Math.cos(cam.h) * dist, dy = k.y + hgt;
    const f = 1 - Math.exp(-9 * dt);
    cam.x += (dx - cam.x) * f; cam.y += (dy - cam.y) * f; cam.z += (dz - cam.z) * f;
    const B = G.Map.BOUND - 3, sh = L.shake * 0.5;
    camera.position.set(clamp(cam.x, -B, B) + (Math.random() - 0.5) * sh, Math.max(cam.y, 1.3) + (Math.random() - 0.5) * sh, clamp(cam.z, -B, B) + (Math.random() - 0.5) * sh);
    camera.lookAt(k.x + Math.sin(cam.h) * 4, k.y + 1.8 * k.scale, k.z + Math.cos(cam.h) * 4);
    const tf = 68 + clamp(sp / 58, 0, 1) * 10 + (k.boost ? 13 : 0);
    cam.fov += (tf - cam.fov) * (1 - Math.exp(-5 * dt));
    if (Math.abs(camera.fov - cam.fov) > 0.05) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  }

  /* ======================= MINIMAP ======================= */
  const mm = $('minimap'), mctx = mm.getContext('2d'), MS = 280;
  const MAP_BOUND = G.Map.BOUND;
  const sx = v => (v + MAP_BOUND) / (MAP_BOUND * 2) * MS, sl = v => v / (MAP_BOUND * 2) * MS;
  const mmBase = document.createElement('canvas'); mmBase.width = mmBase.height = MS;
  (function () {
    const g = mmBase.getContext('2d');
    g.fillStyle = '#5cc860'; g.fillRect(0, 0, MS, MS);
    const R = (x0, z0, x1, z1, c) => { g.fillStyle = c; g.fillRect(sx(x0), sx(z0), sl(x1 - x0), sl(z1 - z0)); };
    const C = (x, z, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(sx(x), sx(z), sl(r), 0, PI * 2); g.fill(); };
    const coaster = G.Map.coaster;
    g.beginPath();
    coaster.samples.forEach((p, i) => i ? g.lineTo(sx(p.x), sx(p.z)) : g.moveTo(sx(p.x), sx(p.z)));
    g.closePath(); g.lineJoin = 'round'; g.strokeStyle = '#4058a8'; g.lineWidth = 7; g.stroke();
    g.strokeStyle = '#ffd23f'; g.lineWidth = 1.5; g.stroke();
    g.beginPath(); g.moveTo(sx(coaster.cx - coaster.rx), sx(18)); g.lineTo(sx(coaster.cx - coaster.rx), sx(0));
    g.strokeStyle = '#35e0ff'; g.lineWidth = 3; g.stroke();
    g.beginPath(); g.moveTo(sx(-145), sx(-64)); g.lineTo(sx(-145), sx(56));
    g.strokeStyle = '#ff7a2f'; g.lineWidth = 6; g.stroke();
    g.strokeStyle = '#ffd23f'; g.lineWidth = 1.5; g.stroke();
    R(-50, 42, 50, 118, '#b690f5'); R(-60, -35, 60, 35, '#3fae4a');
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(sx(-60), sx(-35), sl(120), sl(70));
    g.beginPath(); g.moveTo(sx(0), sx(-35)); g.lineTo(sx(0), sx(35)); g.stroke(); g.beginPath(); g.arc(sx(0), sx(0), sl(9), 0, PI * 2); g.stroke();
    R(60, -11, 68, 11, '#3a7bff'); R(-68, -11, -60, 11, '#ff3b4e');
    R(-98, -74, -82, 30, '#ff7a2f'); R(-58, -82, 58, -68, '#ffd23f'); R(66, 25, 104, 75, '#ff4fa3');
    C(-85, 70, 29, '#b15cff'); C(-85, 70, 16, '#d9b3ff'); C(85, -80, 22, '#ffd23f'); C(85, -80, 12, '#fff');
    R(44, 85, 56, 115, '#7a5cff'); R(-55, 99, -25, 111, '#7a5cff'); R(-9, -54, 9, -36, '#b15cff'); R(51, -4, 69, 14, '#ff7a2f');
    G.Map.pads.forEach(p => { g.fillStyle = '#2f6bff'; g.fillRect(sx(p.x) - 3, sx(p.z) - 3, 6, 6); });
    g.lineWidth = 4; g.strokeStyle = '#fff'; g.strokeRect(2, 2, MS - 4, MS - 4);
  })();
  function drawMinimap() {
    const g = mctx; g.drawImage(mmBase, 0, 0);
    G.Boxes.list.forEach(b => { if (b.active) { g.fillStyle = '#ff4fa3'; g.fillRect(sx(b.x) - 3, sx(b.z) - 3, 6, 6); } });
    const b = G.Ball; g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.arc(sx(b.pos.x), sx(b.pos.z), 6, 0, PI * 2); g.fill(); g.stroke();
    const cr = G.Crown;
    let cx = cr.pos.x, cz = cr.pos.z; const hk = G.players.get(cr.holder); if (hk) { cx = hk.x; cz = hk.z; }
    g.font = '20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('👑', sx(cx), sx(cz) - 12);
    for (const k of G.players.values()) {
      const x = sx(k.x), z = sx(k.z);
      g.save(); g.translate(x, z); g.rotate(-k.yaw);
      g.fillStyle = k.color; g.strokeStyle = k.isLocal ? '#fff' : '#111'; g.lineWidth = k.isLocal ? 3 : 2;
      const s = k.isLocal ? 10 : 8;
      g.beginPath(); g.moveTo(0, s); g.lineTo(-s * 0.75, -s * 0.8); g.lineTo(s * 0.75, -s * 0.8); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
  }

  /* ======================= MAIN LOOP ======================= */
  let last = performance.now(), time = 0, sendAcc = 0, worldAcc = 0, hudAcc = 0, lastSpeed = -1, lastNitro = -1, lastPts = -1, lastMega = -1;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    const run = G.running && G.me && G.Local;
    if (run) {
      const L = G.Local, me = G.me;
      L.update(dt, getInput());
      for (const k of G.players.values()) if (k !== me) k.smooth(dt);
      if (Net.isHost) {
        G.Ball.hostUpdate(dt, Array.from(G.players.values()).filter(k => k.isLocal || k.init));
        G.Boxes.hostUpdate(dt);
        if (G.Crown.dropT > 0) { G.Crown.dropT -= dt; if (G.Crown.dropT <= 0 && G.Crown.holder === -1) { G.Crown.resetToSpawn(); const p = G.Crown.pos; Net.toAll({ t: 'c', h: -1, x: p.x, y: p.y, z: p.z }); } }
      } else G.Ball.clientUpdate(dt);
      sendAcc += dt;
      if (sendAcc >= 0.04) {                      // 25 Hz state
        sendAcc = 0;
        const st = L.pack();
        if (Net.isHost) { st.pid = 0; Net.toAll(st); } else Net.sendHost(st);
      }
      worldAcc += dt;
      if (Net.isHost && worldAcc >= 0.05) {       // 20 Hz world
        worldAcc = 0;
        const b = G.Ball, c = G.Crown;
        Net.toAll({ t: 'w', b: [r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r1(b.vel.x), r1(b.vel.y), r1(b.vel.z)], c: [c.holder, r1(c.pos.x), r1(c.pos.y), r1(c.pos.z)], bx: G.Boxes.bits() });
      }
    }
    // visuals
    for (const k of G.players.values()) {
      const has = G.Crown.holder === k.pid; k.setCrown(has); k.render(dt, time);
      if (has && Math.random() < dt * 55) G.FX.emit(k.x + (Math.random() - 0.5) * 2, k.y + (2.6 + Math.random()) * k.scale, k.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, 0xffd23f, 0.9, 0.65, -1);
      if (!k.isLocal && k.boost && Math.random() < 0.6) {
        const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
        G.FX.emit(k.x - fx * 2.3, k.y + 0.8, k.z - fz * 2.3, -fx * 8, 1, -fz * 8, 0xff9a1a, 0.4, 0.8, 0);
      }
    }
    G.Ball.render(dt); G.Crown.update(dt, time); G.Boxes.update(dt, time); G.Toys.update(dt); G.Map.update(dt, time);
    G.FX.update(dt, camera, renderer.domElement.height);
    updateCamera(dt, time);
    renderer.render(scene, camera);

    if (run) {
      drawMinimap();
      hudAcc += dt;
      if (hudAcc > 0.06) {
        hudAcc = 0;
        const L = G.Local, sp = Math.round(Math.abs(G.me.speed) * 2.2), nt = Math.round(L.nitro), pts = L.score, mg = Math.ceil(L.megaT);
        if (sp !== lastSpeed) { lastSpeed = sp; $('speed').innerHTML = sp + '<small>km/h</small>'; }
        if (nt !== lastNitro) { lastNitro = nt; $('nitroFill').style.width = nt + '%'; $('nitroFill').classList.toggle('low', nt < 25); }
        if (pts !== lastPts) { lastPts = pts; $('pts').textContent = '⭐ ' + pts; }
        if (mg !== lastMega) { lastMega = mg; $('megaTimer').textContent = mg > 0 ? '🍄 MEGA ' + mg + 's' : ''; }
      }
    }
  }
  requestAnimationFrame(frame);
})();
