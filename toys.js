/* ===== toys.js – audio synth, particles, soccer ball, crown, mystery boxes, toys ===== */
(function () {
  'use strict';
  const G = (window.G = window.G || {});
  const T = THREE;
  const PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ======================= AUDIO (Web Audio, no files) ======================= */
  const A = (G.Audio = {
    ctx: null, master: null, muted: false, noiseBuf: null,
    init() {
      if (this.ctx) { this.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.6; this.master.connect(c.destination);
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.startEngine();
    },
    resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); },
    toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : 0.6; return this.muted; },
    tone(type, f0, f1, dur, vol, delay) {
      const c = this.ctx; if (!c || vol <= 0.001) return;
      const t = c.currentTime + (delay || 0);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
    },
    noise(dur, vol, ftype, f0, f1, delay) {
      const c = this.ctx; if (!c || vol <= 0.001) return;
      const t = c.currentTime + (delay || 0);
      const s = c.createBufferSource(); s.buffer = this.noiseBuf;
      const f = c.createBiquadFilter(); f.type = ftype; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    },
    startEngine() {
      const c = this.ctx;
      this.eo1 = c.createOscillator(); this.eo1.type = 'sawtooth';
      this.eo2 = c.createOscillator(); this.eo2.type = 'square';
      this.ef = c.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.frequency.value = 500;
      this.eg = c.createGain(); this.eg.gain.value = 0;
      this.eo1.connect(this.ef); this.eo2.connect(this.ef); this.ef.connect(this.eg); this.eg.connect(this.master);
      this.eo1.start(); this.eo2.start();
      this.ws = c.createBufferSource(); this.ws.buffer = this.noiseBuf; this.ws.loop = true;
      this.wf = c.createBiquadFilter(); this.wf.type = 'bandpass'; this.wf.frequency.value = 700; this.wf.Q.value = 0.7;
      this.wg = c.createGain(); this.wg.gain.value = 0;
      this.ws.connect(this.wf); this.wf.connect(this.wg); this.wg.connect(this.master); this.ws.start();
    },
    engine(frac, boosting, active) {
      if (!this.ctx || !this.eo1) return;
      const t = this.ctx.currentTime, f = 52 + frac * 170 + (boosting ? 28 : 0);
      this.eo1.frequency.setTargetAtTime(f, t, 0.07); this.eo2.frequency.setTargetAtTime(f * 0.5, t, 0.07);
      this.ef.frequency.setTargetAtTime(280 + frac * 900, t, 0.1);
      this.eg.gain.setTargetAtTime(active ? 0.045 + frac * 0.045 : 0, t, 0.12);
      this.wg.gain.setTargetAtTime(boosting ? 0.2 : 0, t, 0.08);
      this.wf.frequency.setTargetAtTime(boosting ? 1700 : 600, t, 0.15);
    },
    thud(i) { i = clamp(i, 0, 1); this.tone('sine', 130, 38, 0.3, 0.55 * i + 0.1); this.noise(0.18, 0.35 * i, 'lowpass', 600, 80); },
    hop() { this.tone('sine', 220, 420, 0.12, 0.18); },
    honk(pitch, vol) { pitch = pitch || 1; vol = vol == null ? 1 : vol;
      [0, 0.2].forEach(d => { this.tone('sawtooth', 340 * pitch, 320 * pitch, 0.16, 0.13 * vol, d); this.tone('square', 430 * pitch, 400 * pitch, 0.16, 0.07 * vol, d); }); },
    bonk(vol) { vol = vol == null ? 1 : vol; this.tone('sine', 480, 90, 0.28, 0.5 * vol); this.tone('triangle', 760, 220, 0.14, 0.22 * vol); this.noise(0.08, 0.2 * vol, 'highpass', 2500, 1500); },
    boing() { this.tone('sine', 200, 600, 0.22, 0.3); this.tone('sine', 600, 240, 0.2, 0.2, 0.18); },
    chime() { [523, 659, 784, 1047, 1319].forEach((f, i) => { this.tone('triangle', f, f, 0.6, 0.2, i * 0.11); this.tone('sine', f * 2, f * 2, 0.5, 0.06, i * 0.11); }); },
    pickup() { this.tone('square', 520, 1040, 0.16, 0.12); this.tone('square', 780, 1560, 0.16, 0.1, 0.1); },
    spring() { this.tone('sine', 140, 700, 0.4, 0.4); this.tone('sine', 700, 300, 0.25, 0.25, 0.3); },
    wave(vol) { vol = vol == null ? 1 : vol; this.tone('sawtooth', 260, 40, 0.6, 0.35 * vol); this.noise(0.5, 0.35 * vol, 'lowpass', 2000, 120); },
    ring() { this.tone('sine', 880, 1760, 0.25, 0.25); this.tone('sine', 1320, 2640, 0.35, 0.18, 0.1); },
    crown() { [392, 523, 659, 784].forEach((f, i) => this.tone('square', f, f, 0.2, 0.09, i * 0.09)); },
    mega() { this.tone('sawtooth', 70, 190, 0.6, 0.3); this.tone('square', 140, 380, 0.5, 0.1); },
    whoosh() { this.noise(0.5, 0.35, 'bandpass', 500, 2600); },
    pad() { this.noise(0.4, 0.3, 'bandpass', 800, 3000); this.tone('sawtooth', 200, 500, 0.3, 0.12); },
    box() { this.tone('triangle', 400, 900, 0.18, 0.2); }
  });

  /* ======================= PARTICLES ======================= */
  const tmpC = new T.Color();
  const FX = (G.FX = {
    N: 1100, i: 0, texts: [],
    init(scene) {
      const N = this.N;
      this.scene = scene;
      this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.rgb = new Float32Array(N * 3);
      this.col = new Float32Array(N * 4); this.siz = new Float32Array(N); this.base = new Float32Array(N);
      this.life = new Float32Array(N); this.max = new Float32Array(N); this.grav = new Float32Array(N);
      for (let i = 0; i < N; i++) this.pos[i * 3 + 1] = -999;
      const geo = new T.BufferGeometry();
      this.pAttr = new T.BufferAttribute(this.pos, 3); this.pAttr.setUsage(T.DynamicDrawUsage);
      this.cAttr = new T.BufferAttribute(this.col, 4); this.cAttr.setUsage(T.DynamicDrawUsage);
      this.sAttr = new T.BufferAttribute(this.siz, 1); this.sAttr.setUsage(T.DynamicDrawUsage);
      geo.setAttribute('position', this.pAttr); geo.setAttribute('aColor', this.cAttr); geo.setAttribute('aSize', this.sAttr);
      this.mat = new T.ShaderMaterial({
        uniforms: { uK: { value: 600 } }, transparent: true, depthWrite: false,
        vertexShader: 'attribute vec4 aColor; attribute float aSize; uniform float uK; varying vec4 vC;' +
          'void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=max(1.0,aSize*uK/max(0.1,-mv.z)); gl_Position=projectionMatrix*mv; }',
        fragmentShader: 'varying vec4 vC; void main(){ float d=length(gl_PointCoord-vec2(0.5)); if(d>0.5) discard; gl_FragColor=vec4(vC.rgb, vC.a*smoothstep(0.5,0.2,d)); }'
      });
      this.points = new T.Points(geo, this.mat); this.points.frustumCulled = false; scene.add(this.points);
    },
    emit(x, y, z, vx, vy, vz, hex, life, size, grav) {
      const i = this.i; this.i = (i + 1) % this.N;
      const p = i * 3;
      this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
      this.vel[p] = vx; this.vel[p + 1] = vy; this.vel[p + 2] = vz;
      tmpC.setHex(hex); this.rgb[p] = tmpC.r; this.rgb[p + 1] = tmpC.g; this.rgb[p + 2] = tmpC.b;
      this.life[i] = this.max[i] = life; this.base[i] = size; this.grav[i] = grav || 0;
    },
    burst(x, y, z, n, hex, speed, life, size, grav) {
      for (let k = 0; k < n; k++) {
        const a = Math.random() * PI * 2, e = Math.random() * 2 - 1, r = Math.sqrt(1 - e * e), s = speed * (0.4 + Math.random() * 0.6);
        this.emit(x, y, z, Math.cos(a) * r * s, e * s * 0.8 + speed * 0.2, Math.sin(a) * r * s, hex, life * (0.6 + Math.random() * 0.4), size, grav);
      }
    },
    sparks(x, y, z) { this.burst(x, y, z, 14, 0xffe14d, 12, 0.5, 0.45, 20); this.burst(x, y, z, 8, 0xffffff, 8, 0.35, 0.35, 10); },
    confetti(x, y, z) {
      const cs = [0xff3b4e, 0x2f7bff, 0xffd23f, 0x2fd16a, 0xff4fa3, 0x35e0ff, 0xffffff];
      for (let k = 0; k < 160; k++) {
        const a = Math.random() * PI * 2, s = 6 + Math.random() * 20;
        this.emit(x + (Math.random() - 0.5) * 10, y + Math.random() * 4, z + (Math.random() - 0.5) * 10, Math.cos(a) * s * 0.6, 14 + Math.random() * 22, Math.sin(a) * s * 0.6,
          cs[k % cs.length], 2.4 + Math.random() * 1.6, 0.55 + Math.random() * 0.4, 16);
      }
    },
    popText(text, x, y, z, color) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 96;
      const g = c.getContext('2d');
      g.font = '700 64px Fredoka, Arial Rounded MT Bold, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 12; g.strokeStyle = '#2a1000'; g.lineJoin = 'round'; g.strokeText(text, 128, 50);
      g.fillStyle = color || '#ffe14d'; g.fillText(text, 128, 50);
      const m = new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true, depthTest: false, fog: false });
      const s = new T.Sprite(m); s.scale.set(7, 2.6, 1); s.position.set(x, y, z); s.renderOrder = 20;
      this.scene.add(s); this.texts.push({ s, t: 0 });
    },
    update(dt, camera, height) {
      const N = this.N;
      this.mat.uniforms.uK.value = height / (2 * Math.tan(camera.fov * PI / 360));
      for (let i = 0; i < N; i++) {
        const L = this.life[i];
        if (L <= 0) { if (this.col[i * 4 + 3] !== 0) { this.col[i * 4 + 3] = 0; this.siz[i] = 0; } continue; }
        const nl = L - dt, p = i * 3;
        this.life[i] = nl;
        this.vel[p + 1] -= this.grav[i] * dt;
        this.pos[p] += this.vel[p] * dt; this.pos[p + 1] += this.vel[p + 1] * dt; this.pos[p + 2] += this.vel[p + 2] * dt;
        const f = Math.max(0, nl / this.max[i]), q = i * 4;
        this.col[q] = this.rgb[p]; this.col[q + 1] = this.rgb[p + 1]; this.col[q + 2] = this.rgb[p + 2]; this.col[q + 3] = Math.min(1, f * 1.6);
        this.siz[i] = this.base[i] * (0.4 + 0.6 * f);
        if (nl <= 0) { this.pos[p + 1] = -999; this.col[q + 3] = 0; this.siz[i] = 0; }
      }
      this.pAttr.needsUpdate = true; this.cAttr.needsUpdate = true; this.sAttr.needsUpdate = true;
      for (let k = this.texts.length - 1; k >= 0; k--) {
        const o = this.texts[k]; o.t += dt;
        o.s.position.y += dt * 5; const sc = 1 + Math.min(o.t * 6, 0.6) * 0.3; o.s.scale.set(7 * sc, 2.6 * sc, 1);
        o.s.material.opacity = clamp(1.2 - o.t * 1.3, 0, 1);
        if (o.t > 0.95) { this.scene.remove(o.s); o.s.material.map.dispose(); o.s.material.dispose(); this.texts.splice(k, 1); }
      }
    }
  });

  /* ======================= GIANT SOCCER BALL ======================= */
  const _N = { x: 0, y: 1, z: 0 };
  const Ball = (G.Ball = {
    r: 4, pos: new T.Vector3(0, 4, 0), vel: new T.Vector3(), tpos: new T.Vector3(0, 4, 0), tvel: new T.Vector3(), tAt: 0,
    goalCd: 0, resetT: 0,
    init(scene) {
      const geo = new T.IcosahedronGeometry(this.r, 1);
      const n = geo.attributes.position.count / 3, col = [];
      const w = new T.Color(0xffffff), k = new T.Color(0x20244a);
      for (let f = 0; f < n; f++) { const c = (f % 4 === 0) ? k : w; for (let v = 0; v < 3; v++) col.push(c.r, c.g, c.b); }
      geo.setAttribute('color', new T.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
      this.mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x333344 }));
      scene.add(this.mesh);
      this.shadow = new T.Mesh(new T.CircleGeometry(1, 20), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false }));
      this.shadow.rotation.x = -PI / 2; scene.add(this.shadow);
      this.reset();
    },
    reset() { this.pos.set(0, this.r + 0.1, 0); this.vel.set(0, 0, 0); this.tpos.copy(this.pos); this.tvel.set(0, 0, 0); this.goalCd = 0; this.resetT = 0; },
    hostUpdate(dt, karts) {
      const b = this, p = b.pos, v = b.vel, M = G.Map;
      if (b.resetT > 0) { b.resetT -= dt; if (b.resetT <= 0) { b.reset(); G.FX.burst(0, 4, 0, 30, 0xffffff, 14, 0.8, 0.7, 6); } }
      if (b.goalCd > 0) b.goalCd -= dt;
      const n = Math.max(1, Math.ceil(dt / 0.0167)), h = dt / n;
      for (let s = 0; s < n; s++) {
        v.y -= 30 * h;
        const q = M.query(p.x, p.z, p.y, false); const gh = q.h;
        const onG = p.y - b.r <= gh + 0.1;
        if (onG) {
          M.normal(p.x, p.z, gh, _N);
          v.x += 30 * 0.9 * _N.y * _N.x * h; v.z += 30 * 0.9 * _N.y * _N.z * h;
          const f = Math.exp(-0.28 * h); v.x *= f; v.z *= f;
        } else { const f = Math.exp(-0.04 * h); v.x *= f; v.z *= f; }
        const nx = p.x + v.x * h, nz = p.z + v.z * h;
        if (M.query(nx, nz, p.y, false).blocked) { v.x *= -0.5; v.z *= -0.5; } else { p.x = nx; p.z = nz; }
        p.y += v.y * h;
        const q2 = M.query(p.x, p.z, p.y, false);
        if (p.y - b.r < q2.h) { p.y = q2.h + b.r; if (v.y < 0) { v.y = -v.y * 0.72; if (v.y < 3.5) v.y = 0; } }
        M.collide(p, b.r, p.y - b.r, p.y + b.r, true, (nx2, nz2) => {
          const vn = v.x * nx2 + v.z * nz2;
          if (vn < 0) { v.x -= 1.8 * vn * nx2; v.z -= 1.8 * vn * nz2; }
        });
        for (let i = 0; i < karts.length; i++) {
          const k = karts[i], sc = k.scale, kr = 1.7 * sc;
          const cx = k.x, cy = k.y + 0.9 * sc, cz = k.z;
          const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz, d2 = dx * dx + dy * dy + dz * dz, md = b.r + kr;
          if (d2 < md * md && d2 > 1e-6) {
            const d = Math.sqrt(d2), nx3 = dx / d, ny = dy / d, nz3 = dz / d;
            p.x = cx + nx3 * md; p.y = cy + ny * md; p.z = cz + nz3 * md;
            const rel = (v.x - k.vx) * nx3 + (v.y - k.vy) * ny + (v.z - k.vz) * nz3;
            if (rel < 0) {
              const km = sc * sc * sc, j = -rel * 1.9 * km / (km + 1.2);
              v.x += nx3 * j; v.y += ny * j + Math.min(5, Math.hypot(k.vx, k.vz) * 0.1); v.z += nz3 * j;
            }
          }
        }
        const sp = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
        if (sp > 85) { const f = 85 / sp; v.multiplyScalar(f); }
      }
      // goal detection
      const gl = M.goal;
      if (b.goalCd <= 0 && Math.abs(p.z) < gl.hw && p.y < gl.h + 2 && Math.abs(p.x) > gl.x + 1.5) {
        b.goalCd = 999; b.resetT = 3.5;
        G.onGoalScored && G.onGoalScored(p.x > 0 ? 0 : 1);
      }
    },
    applyState(a) {
      this.tpos.set(a[0], a[1], a[2]); this.tvel.set(a[3], a[4], a[5]); this.tAt = performance.now();
    },
    clientUpdate(dt) {
      const age = Math.min((performance.now() - this.tAt) / 1000, 0.2);
      const tx = this.tpos.x + this.tvel.x * age, ty = this.tpos.y + this.tvel.y * age, tz = this.tpos.z + this.tvel.z * age;
      if (Math.abs(tx - this.pos.x) + Math.abs(tz - this.pos.z) > 30) this.pos.set(tx, ty, tz);
      const k = 1 - Math.exp(-14 * dt);
      this.pos.x += (tx - this.pos.x) * k; this.pos.y += (ty - this.pos.y) * k; this.pos.z += (tz - this.pos.z) * k;
      this.vel.copy(this.tvel);
    },
    impulse(dx, dz, power, lift) {
      const d = Math.hypot(dx, dz) || 1;
      this.vel.x += dx / d * power; this.vel.z += dz / d * power; this.vel.y += lift;
    },
    render(dt) {
      const m = this.mesh, p = this.pos, v = this.vel;
      m.position.copy(p);
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0.2) { const ax = new T.Vector3(v.z, 0, -v.x).normalize(); m.rotateOnWorldAxis(ax, sp * dt / this.r); }
      const gh = G.Map.query(p.x, p.z, p.y, false).h;
      const hh = Math.max(0, p.y - this.r - gh);
      this.shadow.position.set(p.x, gh + 0.09, p.z);
      this.shadow.scale.setScalar(this.r * (1 - Math.min(0.5, hh / 40)));
    }
  });

  /* ======================= CROWN ======================= */
  const Crown = (G.Crown = {
    holder: -1, pos: new T.Vector3(), dropT: 0,
    makeMesh(scale) {
      const g = new T.Group();
      const gold = new T.MeshLambertMaterial({ color: 0xffc928, emissive: 0x8a5a00 });
      const band = new T.Mesh(new T.CylinderGeometry(1, 0.85, 0.7, 10, 1, true), gold); band.material.side = T.DoubleSide; g.add(band);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * PI * 2;
        const sp = new T.Mesh(new T.ConeGeometry(0.28, 0.9, 5), gold); sp.position.set(Math.cos(a) * 0.9, 0.75, Math.sin(a) * 0.9); g.add(sp);
        const gem = new T.Mesh(new T.SphereGeometry(0.17, 6, 5), new T.MeshBasicMaterial({ color: [0xff3b4e, 0x35e0ff, 0x2fd16a, 0xff4fa3, 0xffffff][i] }));
        gem.position.set(Math.cos(a) * 0.95, 1.25, Math.sin(a) * 0.95); g.add(gem);
      }
      g.scale.setScalar(scale || 1);
      return g;
    },
    init(scene) {
      this.pos.copy(G.Map.crownSpawn);
      this.world = this.makeMesh(2.4); scene.add(this.world);
      this.beam = new T.Mesh(new T.CylinderGeometry(1.6, 3, 90, 14, 1, true), new T.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.2, depthWrite: false, side: T.DoubleSide, fog: false }));
      scene.add(this.beam);
    },
    resetToSpawn() { this.holder = -1; this.pos.copy(G.Map.crownSpawn); },
    setState(h, x, y, z) {
      if (h !== this.holder) { const prev = this.holder; this.holder = h; G.onCrownChange && G.onCrownChange(prev, h); }
      if (h === -1) this.pos.set(x, y, z);
    },
    update(dt, t) {
      const vis = this.holder === -1;
      this.world.visible = vis; this.beam.visible = vis;
      if (vis) {
        this.world.position.set(this.pos.x, this.pos.y + Math.sin(t * 2.5) * 0.4, this.pos.z); this.world.rotation.y += dt * 1.6;
        this.beam.position.set(this.pos.x, this.pos.y + 40, this.pos.z);
        if (Math.random() < 0.5) FX.emit(this.pos.x + (Math.random() - 0.5) * 4, this.pos.y + Math.random() * 3, this.pos.z + (Math.random() - 0.5) * 4, 0, 2 + Math.random() * 2, 0, 0xffd23f, 1, 0.7, 0);
      }
    }
  });

  /* ======================= MYSTERY BOXES ======================= */
  const Boxes = (G.Boxes = {
    list: [], timers: [],
    init(scene) {
      const tex = (function () {
        const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
        const gr = g.createLinearGradient(0, 0, 128, 128); gr.addColorStop(0, '#ff4fa3'); gr.addColorStop(0.5, '#ffd23f'); gr.addColorStop(1, '#35e0ff');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        g.strokeStyle = '#fff'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 118);
        g.font = '700 92px Fredoka, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 8; g.strokeStyle = '#3a1a66'; g.strokeText('?', 64, 70); g.fillStyle = '#fff'; g.fillText('?', 64, 70);
        return new T.CanvasTexture(c);
      })();
      const geo = new T.BoxGeometry(2.6, 2.6, 2.6), mat = new T.MeshLambertMaterial({ map: tex, emissive: 0x555555 });
      G.Map.boxSpots.forEach((s, i) => {
        const m = new T.Mesh(geo, mat); m.position.set(s[0], s[1], s[2]); scene.add(m);
        this.list.push({ id: i, x: s[0], y: s[1], z: s[2], active: true, mesh: m });
        this.timers.push(0);
      });
    },
    setActive(i, on, silent) {
      const b = this.list[i]; if (!b || b.active === on) return;
      b.active = on; b.mesh.visible = on;
      if (!on && !silent) { FX.burst(b.x, b.y, b.z, 22, 0xffd23f, 10, 0.7, 0.6, 8); FX.burst(b.x, b.y, b.z, 12, 0xff4fa3, 8, 0.7, 0.5, 8); }
    },
    bits() { return this.list.map(b => (b.active ? '1' : '0')).join(''); },
    setBits(s) { for (let i = 0; i < this.list.length; i++) this.setActive(i, s[i] === '1'); },
    hostTake(id) {
      const b = this.list[id]; if (!b || !b.active) return false;
      this.setActive(id, false); this.timers[id] = 8; return true;
    },
    hostUpdate(dt) {
      for (let i = 0; i < this.timers.length; i++) if (this.timers[i] > 0) { this.timers[i] -= dt; if (this.timers[i] <= 0) this.setActive(i, true); }
    },
    near(x, y, z) {
      for (const b of this.list) {
        if (!b.active) continue;
        const dx = b.x - x, dz = b.z - z;
        if (dx * dx + dz * dz < 12 && Math.abs(b.y - (y + 1)) < 3.2) return b.id;
      }
      return -1;
    },
    update(dt, t) {
      for (const b of this.list) if (b.active) { b.mesh.rotation.y += dt * 1.8; b.mesh.rotation.x = Math.sin(t * 1.5 + b.id) * 0.25; b.mesh.position.y = b.y + Math.sin(t * 2.2 + b.id) * 0.35; }
    }
  });

  /* ======================= TOYS (powerups) ======================= */
  const Toys = (G.Toys = {
    types: { wave: { icon: '📣', name: 'Shockwave' }, mega: { icon: '🍄', name: 'Mega Kart' }, spring: { icon: '🦘', name: 'Super Spring' } },
    keys: ['wave', 'mega', 'spring'], waves: [],
    random() { return this.keys[Math.floor(Math.random() * this.keys.length)]; },
    init(scene) { this.scene = scene; },
    onWave(pid, x, y, z) {
      const R = 38;
      const ring = new T.Mesh(new T.RingGeometry(0.8, 1, 48), new T.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false, fog: false }));
      ring.rotation.x = -PI / 2; ring.position.set(x, y + 0.6, z); this.scene.add(ring); this.waves.push({ m: ring, t: 0 });
      FX.burst(x, y + 1, z, 30, 0xfff2a0, 22, 0.7, 0.8, 0);
      const me = G.me, L = G.Local;
      const dm = me ? Math.hypot(me.x - x, me.z - z) : 99;
      A.wave(clamp(1 - dm / 90, 0.15, 1));
      if (L && me && pid !== me.pid && dm < R && Math.abs(me.y - y) < 18) {
        const f = 1 - dm / R, d = dm || 1;
        L.vx += (me.x - x) / d * (18 + 34 * f); L.vz += (me.z - z) / d * (18 + 34 * f);
        L.vy = Math.max(L.vy, 9 + 9 * f); L.lock = 0.12; L.grounded = false;
        G.UI && G.UI.banner('WHOOSH!', 'orange sm');
      }
      if (G.Net.isHost) {
        const b = Ball, db = Math.hypot(b.pos.x - x, b.pos.z - z);
        if (db < R + b.r) { const f = 1 - db / (R + b.r); b.impulse(b.pos.x - x, b.pos.z - z, 28 + 45 * f, 10 + 8 * f); }
      }
    },
    update(dt) {
      for (let i = this.waves.length - 1; i >= 0; i--) {
        const w = this.waves[i]; w.t += dt;
        w.m.scale.setScalar(1 + (w.t / 0.6) * 37); w.m.material.opacity = clamp(1 - w.t / 0.6, 0, 1) * 0.9;
        if (w.t > 0.6) { this.scene.remove(w.m); w.m.geometry.dispose(); w.m.material.dispose(); this.waves.splice(i, 1); }
      }
    }
  });
})();
