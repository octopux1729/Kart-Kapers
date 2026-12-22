/* ===== map.js – arena geometry + analytic ground / collision queries ===== */
(function () {
  'use strict';
  const G = (window.G = window.G || {});
  const T = THREE;
  const PI = Math.PI, STEP = 1.2;
  const M = (G.Map = { surfaces: [], walls: [], pads: [], boxSpots: [], clouds: [], BOUND: 260, labels: [] });
  const Q = { h: 0, blocked: false };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const wrapA = a => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };

  M.crownSpawn = new T.Vector3(85, 32.6, -80);
  M.tower = { x: 85, z: -80, rIn: 12, rOut: 22, pitch: 10, turns: 3, top: 30 };
  M.goal = { x: 60, hw: 11, h: 9, d: 8 };
  const coaster = (M.coaster = {
    cx: 134, cz: 0, rx: 28, rz: 42, width: 13, steps: 128, samples: [], gates: [],
    height(t) { return 4.5 + 2 * Math.sin(t) + 1.2 * Math.sin(2 * t); },
    point(t) { return { x: this.cx + this.rx * Math.cos(t), y: this.height(t), z: this.cz + this.rz * Math.sin(t) }; },
    ramp: {
      cx: 0, cz: 9, halfWidth: 6.5, halfLength: 9,
      height(lz) { return 4.5 * clamp((9 - lz) / 18, 0, 1); }
    },
    heightAt(x, z) {
      if (x < this.cx - this.rx - this.width || x > this.cx + this.rx + this.width ||
          z < this.cz - this.rz - this.width || z > this.cz + this.rz + this.width) return null;
      let best = Infinity, height = null;
      for (let i = 0; i < this.samples.length; i++) {
        const a = this.samples[i], b = this.samples[(i + 1) % this.samples.length];
        const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
        const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1);
        const px = a.x + dx * t, pz = a.z + dz * t, d2 = (x - px) ** 2 + (z - pz) ** 2;
        if (d2 < best) { best = d2; height = a.y + (b.y - a.y) * t; }
      }
      return best <= (this.width / 2) ** 2 ? height : null;
    }
  });
  coaster.ramp.cx = coaster.cx - coaster.rx - 1;
  coaster.ramp.halfWidth = coaster.width / 2;
  for (let i = 0; i < coaster.steps; i++) coaster.samples.push(coaster.point(i * 2 * PI / coaster.steps));
  [PI / 2, 3 * PI / 2].forEach((t, i) => {
    const p = coaster.point(t), before = coaster.point(t - 0.01), after = coaster.point(t + 0.01);
    const tx = after.x - before.x, tz = after.z - before.z, len = Math.hypot(tx, tz) || 1;
    coaster.gates.push({ x: p.x, z: p.z, y: p.y, nx: -tz / len, nz: tx / len, halfWidth: coaster.width / 2, color: i ? 0xff4fa3 : 0xffd23f });
  });
  M.spawn = function (pid) {
    const a = pid * PI * 2 / 6 + 0.6, r = 17;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    return { x, z, yaw: Math.atan2(-x, -z) };
  };

  /* ---------- ground query: highest walkable surface at/below y+STEP ---------- */
  M.query = function (x, z, y, rising) {
    let h = 0, blocked = false;
    const S = M.surfaces;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      const v = s.h(x, z, y);
      if (v === null) continue;
      if (v <= y + STEP) {
        if (!s.solid && rising && v > y + 0.05) continue;
        if (v > h) h = v;
      } else if (s.solid && s.blockAbove !== false) blocked = true;
    }
    Q.h = h; Q.blocked = blocked;
    return Q;
  };
  const hAt = (x, z, y) => M.query(x, z, y + 0.3, false).h;
  M.normal = function (x, z, gh, out) {
    const e = 0.9;
    let sx = (hAt(x + e, z, gh) - hAt(x - e, z, gh)) / (2 * e);
    let sz = (hAt(x, z + e, gh) - hAt(x, z - e, gh)) / (2 * e);
    sx = clamp(sx, -1.8, 1.8); sz = clamp(sz, -1.8, 1.8);
    const l = Math.sqrt(sx * sx + 1 + sz * sz);
    out.x = -sx / l; out.y = 1 / l; out.z = -sz / l;
    return out;
  };

  /* ---------- static colliders ---------- */
  function addBox(cx, cz, hx, hz, rot, y0, y1, bounce) {
    M.walls.push({ k: 'b', cx, cz, hx, hz, c: Math.cos(rot), s: Math.sin(rot), y0, y1, bounce: bounce == null ? 0.35 : bounce });
  }
  function addCircle(x, z, r, y0, y1, bounce) {
    M.walls.push({ k: 'c', x, z, r, y0, y1, bounce: bounce == null ? 0.4 : bounce });
  }
  function jumpGate(x, z, y, nx, nz, halfWidth, color) {
    const rot = Math.atan2(-nz, nx), height = 2.7;
    const barBottom = y + 1.25, barTop = y + 1.85;
    for (const side of [-1, 1]) {
      box(0.8, height, 0.9, color, x + nx * halfWidth * side, y + height / 2, z + nz * halfWidth * side);
    }
    const beam = box(halfWidth * 2, 0.55, 1.1, color, x, y + 1.55, z);
    beam.rotation.y = rot;
    addBox(x, z, halfWidth, 0.65, rot, barBottom, barTop, 0.25);
  }
  M.collide = function (p, r, yb, yt, isBall, cb) {
    const W = M.walls;
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (w.k === 'r') {
        if (isBall || yb < w.yMin) continue;
        const dx = p.x - w.x, dz = p.z - w.z, d = Math.sqrt(dx * dx + dz * dz), lim = w.r - r;
        if (d > lim && d < w.r + 3.5) { const nx = -dx / d, nz = -dz / d; p.x += nx * (d - lim); p.z += nz * (d - lim); cb(nx, nz, 0.25); }
        continue;
      }
      if (yt < w.y0 || yb > w.y1) continue;
      if (w.k === 'c') {
        const dx = p.x - w.x, dz = p.z - w.z, rr = w.r + r, d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.0001, nx = dx / d, nz = dz / d, pen = rr - d;
          p.x += nx * pen; p.z += nz * pen; cb(nx, nz, w.bounce);
        }
      } else {
        const dx = p.x - w.cx, dz = p.z - w.cz;
        const lx = dx * w.c - dz * w.s, lz = dx * w.s + dz * w.c;
        if (Math.abs(lx) > w.hx + r || Math.abs(lz) > w.hz + r) continue;
        const ex = lx - clamp(lx, -w.hx, w.hx), ez = lz - clamp(lz, -w.hz, w.hz);
        const d2 = ex * ex + ez * ez;
        let nlx, nlz, pen;
        if (d2 > 1e-8) {
          if (d2 >= r * r) continue;
          const d = Math.sqrt(d2); nlx = ex / d; nlz = ez / d; pen = r - d;
        } else {
          const px = w.hx - Math.abs(lx), pz = w.hz - Math.abs(lz);
          if (px < pz) { nlx = lx >= 0 ? 1 : -1; nlz = 0; pen = px + r; } else { nlx = 0; nlz = lz >= 0 ? 1 : -1; pen = pz + r; }
        }
        const nx = nlx * w.c + nlz * w.s, nz = -nlx * w.s + nlz * w.c;
        p.x += nx * pen; p.z += nz * pen; cb(nx, nz, w.bounce);
      }
    }
  };

  /* ---------- helpers ---------- */
  let S; // scene
  const mat = (color, o) => new T.MeshLambertMaterial(Object.assign({ color }, o || {}));
  function box(w, h, d, color, x, y, z, parent) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(color));
    m.position.set(x, y, z); (parent || S).add(m); return m;
  }
  function cyl(rt, rb, h, color, x, y, z, seg, parent) {
    const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 14), mat(color));
    m.position.set(x, y, z); (parent || S).add(m); return m;
  }
  function canvasTex(w, h, draw, rx, ry) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    if (rx) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry || rx); }
    t.anisotropy = 4;
    return t;
  }
  function rrect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function label(text, x, y, z, color) {
    const c = document.createElement('canvas'); c.width = 640; c.height = 140;
    const g = c.getContext('2d');
    rrect(g, 6, 10, 628, 120, 50); g.fillStyle = 'rgba(15,18,60,.72)'; g.fill();
    g.lineWidth = 8; g.strokeStyle = color; g.stroke();
    g.font = '700 62px Fredoka, Arial Rounded MT Bold, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.fillText(text, 320, 74);
    const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, fog: false }));
    sp.scale.set(30, 6.5, 1); sp.position.set(x, y, z); S.add(sp);
    M.labels.push({ text, x, z });
  }

  /* ---------- height-field surface (ramps, half-pipe, bowl) ---------- */
  function hfSurface(o) {
    const rot = o.rot || 0, c = Math.cos(rot), s = Math.sin(rot);
    M.surfaces.push({
      solid: o.solid !== false,
      blockAbove: o.blockAbove !== false,
      h(x, z) {
        const dx = x - o.cx, dz = z - o.cz;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (lx < -o.hw || lx > o.hw || lz < -o.hl || lz > o.hl) return null;
        return o.fn(lx, lz);
      }
    });
    const nx = o.nx, nz = o.nz, hw = o.hw, hl = o.hl, W = nx + 1;
    const H = new Float32Array(W * (nz + 1));
    const X = i => -hw + 2 * hw * i / nx, Z = j => -hl + 2 * hl * j / nz;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const v = o.fn(X(i), Z(j)); H[j * W + i] = v === null ? -0.1 : v; }
    const pos = [], col = [];
    const c1 = new T.Color(o.c1), c2 = new T.Color(o.c2), cs = new T.Color(o.c2).multiplyScalar(0.55);
    const tri = (a, b, d, cc) => { for (const p of [a, b, d]) { pos.push(p[0], p[1], p[2]); col.push(cc.r, cc.g, cc.b); } };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = [X(i), H[j * W + i], Z(j)], b = [X(i + 1), H[j * W + i + 1], Z(j)];
      const cc_ = [X(i), H[(j + 1) * W + i], Z(j + 1)], d = [X(i + 1), H[(j + 1) * W + i + 1], Z(j + 1)];
      const cc = (((i >> 1) + (j >> 1)) & 1) ? c1 : c2;
      tri(a, cc_, b, cc); tri(b, cc_, d, cc);
    }
    const skirt = (p, q) => {
      if (p[1] < 0.05 && q[1] < 0.05) return;
      const p0 = [p[0], 0, p[2]], q0 = [q[0], 0, q[2]];
      tri(p, q, p0, cs); tri(q, q0, p0, cs);
    };
    for (let i = 0; i < nx; i++) {
      skirt([X(i), H[i], Z(0)], [X(i + 1), H[i + 1], Z(0)]);
      skirt([X(i), H[nz * W + i], Z(nz)], [X(i + 1), H[nz * W + i + 1], Z(nz)]);
    }
    for (let j = 0; j < nz; j++) {
      skirt([X(0), H[j * W], Z(j)], [X(0), H[(j + 1) * W], Z(j + 1)]);
      skirt([X(nx), H[j * W + nx], Z(j)], [X(nx), H[(j + 1) * W + nx], Z(j + 1)]);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
    mesh.position.set(o.cx, 0.05, o.cz); mesh.rotation.y = rot;
    S.add(mesh);
  }
  const rampFn = (H, L) => (lx, lz) => { const t = (lz + L / 2) / L; return H * t * t; };
  const arc = (d, R) => { d = Math.min(d, R * 0.906); return R - Math.sqrt(R * R - d * d); };

  /* ---------- flat deck (bridge / platform / tunnel roof) ---------- */
  function deck(cx, cz, hx, hz, top, o) {
    o = o || {};
    M.surfaces.push({ solid: false, h(x, z) { return (Math.abs(x - cx) <= hx && Math.abs(z - cz) <= hz) ? top : null; } });
    const th = o.thick || 1.6;
    box(hx * 2, th, hz * 2, o.color || 0x4fc3f7, cx, top - th / 2, cz);
    box(hx * 2 + 0.4, 0.3, hz * 2 + 0.4, o.trim || 0xffffff, cx, top - th - 0.1, cz);
    (o.pillars || []).forEach(p => {
      const px = cx + p[0], pz = cz + p[1];
      cyl(1.2, 1.5, top - th, o.pcolor || 0xdde6ff, px, (top - th) / 2, pz, 10);
      addCircle(px, pz, 1.4, -1, top - th - 0.2, 0.4);
    });
  }
  function rail(cx, cz, hx, hz, y0, color) {
    box(hx * 2, 1.4, hz * 2, color || 0xffffff, cx, y0 + 0.7, cz);
    addBox(cx, cz, hx, hz, 0, y0, y0 + 1.4, 0.3);
  }

  /* ================== BUILD ================== */
  M.build = function (scene) {
    S = scene;
    scene.fog = new T.Fog(0xbfe9ff, 170, 480);
    scene.add(new T.AmbientLight(0xffffff, 0.62));
    scene.add(new T.HemisphereLight(0xcfeaff, 0x6fbf6a, 0.55));
    const sun = new T.DirectionalLight(0xfff3d6, 0.85); sun.position.set(80, 140, 50); scene.add(sun);

    // sky dome
    const sky = new T.Mesh(new T.SphereGeometry(700, 24, 16), new T.MeshBasicMaterial({
      fog: false, side: T.BackSide, map: canvasTex(8, 256, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#2f8bff'); gr.addColorStop(0.45, '#8fd3ff'); gr.addColorStop(0.62, '#e8f7ff'); gr.addColorStop(1, '#bfe9ff');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      })
    }));
    scene.add(sky); M.sky = sky;

    // ground checker
    const gt = canvasTex(64, 64, g => {
      g.fillStyle = '#6fd36a'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#62c85f'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
    }, 35);
    const ground = new T.Mesh(new T.PlaneGeometry(700, 700), new T.MeshLambertMaterial({ map: gt }));
    ground.rotation.x = -PI / 2; scene.add(ground);

    // soccer pitch
    const pitchTex = canvasTex(1200, 700, (g, w, h) => {
      for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#3fae4a' : '#47bd52'; g.fillRect(i * 100, 0, 100, h); }
      g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 9;
      g.strokeRect(12, 12, w - 24, h - 24);
      g.beginPath(); g.moveTo(w / 2, 12); g.lineTo(w / 2, h - 12); g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, 95, 0, PI * 2); g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, 12, 0, PI * 2); g.fillStyle = '#fff'; g.fill();
      g.strokeRect(12, h / 2 - 190, 150, 380); g.strokeRect(w - 162, h / 2 - 190, 150, 380);
    });
    const pitch = new T.Mesh(new T.PlaneGeometry(120, 70), new T.MeshLambertMaterial({ map: pitchTex }));
    pitch.rotation.x = -PI / 2; pitch.position.y = 0.04; scene.add(pitch);

    // park floor (boost & bumper park)
    const parkTex = canvasTex(64, 64, g => {
      g.fillStyle = '#c9a8ff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#b690f5'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
    }, 10);
    const park = new T.Mesh(new T.PlaneGeometry(100, 76), new T.MeshLambertMaterial({ map: parkTex }));
    park.rotation.x = -PI / 2; park.position.set(0, 0.04, 80); scene.add(park);

    buildWalls();
    buildGoals();
    buildMegaRamp();
    buildSkyBridge();
    buildPipes();
    buildCoaster();
    buildCanyonStuntTrack();
    buildTower();
    buildPark();
    buildPlatforms();
    buildPads();
    buildHideouts();
    buildPickups();
    buildDecor();

    label('⚽ SOCCER PLAZA', 0, 24, 0, '#47bd52');
    label('🚀 MEGA RAMP', -90, 27, 12, '#ff7a2f');
    label('🌉 SKY BRIDGE', 0, 20, -75, '#35e0ff');
    label('🌀 SPIRAL TOWER', 85, 46, -80, '#ffd23f');
    label('🛹 HALF-PIPE', 85, 25, 50, '#ff4fa3');
    label('🥣 THE BOWL', -85, 24, 70, '#b15cff');
    label('💨 BOOST & BUMPER PARK', 0, 20, 85, '#35e0ff');
    label('🎢 SKYLOOP COASTER', 134, 18, 0, '#35e0ff');
    label('🛣️ CANYON JUMP RUN', -145, 19, -4, '#ff7a2f');
  };

  /* ---------- perimeter ---------- */
  function buildWalls() {
    const tex = canvasTex(128, 64, g => {
      for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#ff3b4e'; g.fillRect(i * 32, 0, 32, 64); }
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 50, 128, 14);
    }, 1);
    const mk = (w, d, x, z) => {
      const t = tex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(Math.max(w, d) / 8, 1);
      const m = new T.Mesh(new T.BoxGeometry(w, 7, d), new T.MeshLambertMaterial({ map: t }));
      m.position.set(x, 3.5, z); S.add(m);
    };
    const edge = M.BOUND + 1, size = M.BOUND * 2 + 4, reach = M.BOUND + 3;
    mk(size, 2, 0, -edge); mk(size, 2, 0, edge); mk(2, size, -edge, 0); mk(2, size, edge, 0);
    addBox(0, -edge, reach, 1, 0, -10, 400, 0.45); addBox(0, edge, reach, 1, 0, -10, 400, 0.45);
    addBox(-edge, 0, 1, reach, 0, -10, 400, 0.45); addBox(edge, 0, 1, reach, 0, -10, 400, 0.45);
  }

  /* ---------- elevated, hilly roller-coaster circuit ---------- */
  function buildCoaster() {
    const C = M.coaster;
    M.surfaces.push({ solid: false, h: (x, z) => C.heightAt(x, z) });

    const ribbon = (halfWidth, yOffset, color) => {
      const positions = [], samples = C.samples;
      const push = p => positions.push(p[0], p[1], p[2]);
      for (let i = 0; i < samples.length; i++) {
        const a = samples[i], b = samples[(i + 1) % samples.length];
        const prev = samples[(i + samples.length - 1) % samples.length], next = samples[(i + 2) % samples.length];
        const tx = next.x - prev.x, tz = next.z - prev.z, len = Math.hypot(tx, tz) || 1;
        const nx = -tz / len, nz = tx / len;
        const leftA = [a.x + nx * halfWidth, a.y + yOffset, a.z + nz * halfWidth];
        const rightA = [a.x - nx * halfWidth, a.y + yOffset, a.z - nz * halfWidth];
        const leftB = [b.x + nx * halfWidth, b.y + yOffset, b.z + nz * halfWidth];
        const rightB = [b.x - nx * halfWidth, b.y + yOffset, b.z - nz * halfWidth];
        [leftA, rightA, leftB, rightA, rightB, leftB].forEach(push);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      S.add(new T.Mesh(geo, mat(color, { side: T.DoubleSide })));
    };
    ribbon(C.width / 2, 0, 0x4262b8);
    ribbon(0.16, 0.08, 0xffd23f);

    C.samples.forEach((p, i) => {
      if (i % 16 === 0) cyl(0.7, 1, p.y, 0x6979aa, p.x, p.y / 2, p.z, 8);
    });

    hfSurface({
      cx: C.ramp.cx, cz: C.ramp.cz, rot: 0, hw: C.ramp.halfWidth, hl: C.ramp.halfLength, nx: 14, nz: 20,
      blockAbove: false, fn: (lx, lz) => C.ramp.height(lz), c1: 0x35e0ff, c2: 0x7df3ff
    });

    C.gates.forEach(g => jumpGate(g.x, g.z, g.y, g.nx, g.nz, g.halfWidth, g.color));
  }

  /* ---------- canyon runway with sequential jump ramps ---------- */
  function buildCanyonStuntTrack() {
    const x = -145, rampH = 10, rampL = 18, deckHalf = 10;
    const launches = [-55, 7];
    launches.forEach(cz => {
      hfSurface({ cx: x, cz, rot: 0, hw: 8, hl: rampL / 2, nx: 12, nz: 18, blockAbove: false, fn: rampFn(rampH, rampL), c1: 0xff7a2f, c2: 0xffc15c });
      deck(x, cz + 20, 8, deckHalf, rampH, { color: 0x3e579d, trim: 0xffd23f, thick: 1.4 });
      hfSurface({ cx: x, cz: cz + 39, rot: PI, hw: 8, hl: rampL / 2, nx: 12, nz: 18, blockAbove: false, fn: rampFn(rampH, rampL), c1: 0xff4fa3, c2: 0xff93c9 });
    });
    rail(x - 8.2, -35, 0.35, 10, rampH, 0x35e0ff);
    rail(x + 8.2, -35, 0.35, 10, rampH, 0x35e0ff);
    rail(x - 8.2, 27, 0.35, 10, rampH, 0x35e0ff);
    rail(x + 8.2, 27, 0.35, 10, rampH, 0x35e0ff);
    jumpGate(x, -35, rampH, 1, 0, 8, 0x35e0ff);
    jumpGate(x, 27, rampH, 1, 0, 8, 0xffd23f);
  }

  /* ---------- goals ---------- */
  function buildGoals() {
    const gl = M.goal;
    const netTex = canvasTex(64, 64, g => { g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.strokeRect(0, 0, 64, 64); }, 1);
    const netMat = (rx, ry) => {
      const t = netTex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry);
      return new T.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false });
    };
    [1, -1].forEach(side => {
      const col = side > 0 ? 0x3a7bff : 0xff3b4e;
      const gx = side * gl.x, bx = side * (gl.x + gl.d);
      [-gl.hw, gl.hw].forEach(z => {
        cyl(0.6, 0.6, gl.h, col, gx, gl.h / 2, z, 10);
        cyl(0.6, 0.6, gl.h, 0xffffff, bx, gl.h / 2, z, 10);
        const tb = cyl(0.45, 0.45, gl.d, 0xffffff, (gx + bx) / 2, gl.h, z, 8); tb.rotation.z = PI / 2;
      });
      const cb = cyl(0.6, 0.6, gl.hw * 2, col, gx, gl.h, 0, 10); cb.rotation.x = PI / 2;
      const bb = cyl(0.45, 0.45, gl.hw * 2, 0xffffff, bx, gl.h, 0, 8); bb.rotation.x = PI / 2;
      const back = new T.Mesh(new T.PlaneGeometry(gl.hw * 2, gl.h), netMat(gl.hw, gl.h / 2)); back.rotation.y = PI / 2; back.position.set(bx, gl.h / 2, 0); S.add(back);
      [-gl.hw, gl.hw].forEach(z => {
        const sd = new T.Mesh(new T.PlaneGeometry(gl.d, gl.h), netMat(gl.d / 2, gl.h / 2)); sd.position.set((gx + bx) / 2, gl.h / 2, z); S.add(sd);
      });
      const top = new T.Mesh(new T.PlaneGeometry(gl.d, gl.hw * 2), netMat(gl.d / 2, gl.hw)); top.rotation.x = PI / 2; top.position.set((gx + bx) / 2, gl.h, 0); S.add(top);
      const fl = new T.Mesh(new T.PlaneGeometry(gl.d, gl.hw * 2), mat(col)); fl.rotation.x = -PI / 2; fl.position.set((gx + bx) / 2, 0.06, 0); S.add(fl);
      // colliders: back + sides
      addBox(bx + side * 0.4, 0, 0.5, gl.hw, 0, -1, gl.h, 0.4);
      addBox((gx + bx) / 2, gl.hw + 0.3, gl.d / 2 + 0.6, 0.4, 0, -1, gl.h, 0.4);
      addBox((gx + bx) / 2, -gl.hw - 0.3, gl.d / 2 + 0.6, 0.4, 0, -1, gl.h, 0.4);
    });
  }

  /* ---------- mega ramp: launch ramp -> gap -> deck -> landing ramp ---------- */
  function buildMegaRamp() {
    hfSurface({ cx: -90, cz: 15, rot: PI, hw: 8, hl: 15, nx: 8, nz: 20, fn: rampFn(12, 30), c1: 0xff7a2f, c2: 0xffa24d });
    hfSurface({ cx: -90, cz: -59, rot: 0, hw: 8, hl: 15, nx: 8, nz: 20, fn: rampFn(12, 30), c1: 0xff4fa3, c2: 0xff86c0 });
    deck(-90, -29, 8, 15, 12, { color: 0x4fc3f7, pillars: [[-5.5, -11], [5.5, -11], [-5.5, 11], [5.5, 11]] });
    rail(-90 - 7.6, -29, 0.4, 15, 12, 0xffffff); rail(-90 + 7.6, -29, 0.4, 15, 12, 0xffffff);
    // chevron sign at launch lip
    box(16, 0.5, 0.8, 0xffd23f, -90, 12.2, 0.4);
  }

  /* ---------- sky bridge ---------- */
  function buildSkyBridge() {
    hfSurface({ cx: -44, cz: -75, rot: PI / 2, hw: 7, hl: 14, nx: 7, nz: 18, fn: rampFn(8, 28), c1: 0x35e0ff, c2: 0x7df3ff });
    hfSurface({ cx: 44, cz: -75, rot: -PI / 2, hw: 7, hl: 14, nx: 7, nz: 18, fn: rampFn(8, 28), c1: 0x35e0ff, c2: 0x7df3ff });
    const pil = []; [-20, 0, 20].forEach(x => { pil.push([x, -5.2], [x, 5.2]); });
    deck(0, -75, 30, 7, 8, { color: 0xffd23f, pillars: pil });
    rail(0, -75 - 6.7, 30, 0.4, 8, 0xff3b4e); rail(0, -75 + 6.7, 30, 0.4, 8, 0xff3b4e);
  }

  /* ---------- half-pipe + bowl ---------- */
  function buildPipes() {
    hfSurface({
      cx: 85, cz: 50, rot: 0, hw: 18.7, hl: 25, nx: 38, nz: 25, c1: 0xff4fa3, c2: 0xffc2e0,
      fn: (lx) => { const ax = Math.abs(lx); return ax <= 6 ? 0 : arc(ax - 6, 14); }
    });
    const OPEN = Math.atan2(-70, 85);
    hfSurface({
      cx: -85, cz: 70, rot: 0, hw: 29, hl: 29, nx: 44, nz: 44, c1: 0xb15cff, c2: 0xd9b3ff,
      fn: (lx, lz) => {
        const r = Math.sqrt(lx * lx + lz * lz);
        if (r > 28.7) return null;
        const hb = arc(Math.max(0, r - 16), 14);
        const da = Math.abs(wrapA(Math.atan2(lz, lx) - OPEN));
        return hb * smooth(0.35, 0.95, da);
      }
    });
  }

  /* ---------- spiral tower ---------- */
  function buildTower() {
    const t = M.tower, cx = t.x, cz = t.z;
    M.surfaces.push({
      solid: false,
      h(x, z, y) {
        const dx = x - cx, dz = z - cz, r = Math.sqrt(dx * dx + dz * dz);
        if (r > t.rOut) return null;
        let best = null;
        if (t.top <= y + STEP) best = t.top;
        if (r >= t.rIn) {
          let th = Math.atan2(dz, dx); if (th < 0) th += 2 * PI;
          for (let n = 0; n < t.turns; n++) {
            const hh = (th + 2 * PI * n) / (2 * PI) * t.pitch;
            if (hh <= y + STEP && (best === null || hh > best)) best = hh;
          }
        }
        return best;
      }
    });
    addCircle(cx, cz, 12.4, -1, t.top - 0.6, 0.3);
    M.walls.push({ k: 'r', x: cx, z: cz, r: t.rOut, yMin: 1.2 });

    // core
    cyl(12, 12.6, t.top, 0xf2f0ff, cx, t.top / 2, cz, 28);
    for (let i = 0; i < 6; i++) cyl(12.1, 12.7 - i * 0.02, 1.2, i % 2 ? 0xffd23f : 0xff4fa3, cx, 3 + i * 5, cz, 28);
    // top disc + rim
    cyl(t.rOut + 0.7, t.rOut + 0.7, 2, 0xffd23f, cx, t.top - 1, cz, 36);
    const rim = new T.Mesh(new T.CylinderGeometry(t.rOut + 0.35, t.rOut + 0.35, 1.6, 36, 1, true), mat(0xff4fa3, { side: T.DoubleSide }));
    rim.position.set(cx, t.top + 0.8, cz); S.add(rim);
    cyl(3.2, 3.6, 0.5, 0xffffff, cx, t.top + 0.25, cz, 20);

    // helix mesh
    const seg = 48, total = seg * t.turns, dphi = 2 * PI / seg;
    const prof = [[t.rIn, -2], [t.rIn, 0], [t.rOut, 0], [t.rOut, 1.6], [t.rOut + 0.7, 1.6], [t.rOut + 0.7, -2]];
    const cols = [0xcfc3ff, null, 0xff4fa3, 0xffffff, 0xff4fa3, 0xcfc3ff];
    const a1 = new T.Color(0x35e0ff), a2 = new T.Color(0xffffff);
    const pos = [], col = [];
    const P = (i, p) => { const phi = i * dphi, h = phi / (2 * PI) * t.pitch; return [cx + p[0] * Math.cos(phi), h + p[1], cz + p[0] * Math.sin(phi)]; };
    for (let i = 0; i < total; i++) for (let e = 0; e < 6; e++) {
      const pa = prof[e], pb = prof[(e + 1) % 6];
      const v00 = P(i, pa), v10 = P(i + 1, pa), v01 = P(i, pb), v11 = P(i + 1, pb);
      const c = cols[e] === null ? ((i >> 1) & 1 ? a1 : a2) : new T.Color(cols[e]);
      [v00, v01, v10, v10, v01, v11].forEach(v => { pos.push(v[0], v[1], v[2]); col.push(c.r, c.g, c.b); });
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    S.add(new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })));

    // crown beam base & flags
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2 + PI / 4;
      cyl(0.18, 0.18, 6, 0xffffff, cx + Math.cos(a) * 20, t.top + 3, cz + Math.sin(a) * 20, 6);
      box(2.8, 1.6, 0.1, i % 2 ? 0xff3b4e : 0x3a7bff, cx + Math.cos(a) * 20 + 1.4, t.top + 5.2, cz + Math.sin(a) * 20);
    }
  }

  /* ---------- boost & bumper park: mushrooms, tunnels ---------- */
  function buildPark() {
    const caps = [0xff3b4e, 0xff4fa3, 0xffc61a, 0x35e0ff, 0x2fd16a];
    [[-30, 62], [-12, 68], [12, 68], [30, 62], [0, 92], [-35, 88], [35, 88], [-18, 105], [18, 105], [0, 62], [-8, 114], [10, 80]].forEach((p, i) => {
      const g = new T.Group(); g.position.set(p[0], 0, p[1]);
      cyl(1.1, 1.5, 3, 0xfff1d6, 0, 1.5, 0, 10, g);
      const cap = new T.Mesh(new T.SphereGeometry(3.4, 14, 8, 0, PI * 2, 0, PI / 2), mat(caps[i % 5])); cap.position.y = 2.6; g.add(cap);
      for (let k = 0; k < 5; k++) {
        const a = k * 1.256, sp = new T.Mesh(new T.SphereGeometry(0.5, 6, 5), mat(0xffffff));
        sp.position.set(Math.cos(a) * 2.1, 4.1 - (k % 2) * 0.5, Math.sin(a) * 2.1); sp.scale.y = 0.5; g.add(sp);
      }
      S.add(g);
      addCircle(p[0], p[1], 3.1, -1, 4.6, 1.7);
    });
    // tunnels
    const tunnel = (cx, cz, len, alongZ) => {
      const w = 6, hgt = 9;
      if (alongZ) {
        deck(cx, cz, w + 1.6, len / 2, hgt, { color: 0x7a5cff, trim: 0xffd23f });
        [-1, 1].forEach(sd => {
          box(1.5, hgt, len, 0x9b86ff, cx + sd * (w + 0.8), hgt / 2, cz);
          box(1.6, 0.8, len + 0.2, 0xffd23f, cx + sd * (w + 0.8), 1.2, cz);
          addBox(cx + sd * (w + 0.8), cz, 0.75, len / 2, 0, -1, hgt, 0.3);
        });
      } else {
        deck(cx, cz, len / 2, w + 1.6, hgt, { color: 0x7a5cff, trim: 0xffd23f });
        [-1, 1].forEach(sd => {
          box(len, hgt, 1.5, 0x9b86ff, cx, hgt / 2, cz + sd * (w + 0.8));
          box(len + 0.2, 0.8, 1.6, 0xffd23f, cx, 1.2, cz + sd * (w + 0.8));
          addBox(cx, cz + sd * (w + 0.8), len / 2, 0.75, 0, -1, hgt, 0.3);
        });
      }
    };
    tunnel(50, 100, 30, true);
    tunnel(-40, 105, 30, false);
  }

  /* ---------- floating sky platforms ---------- */
  function buildPlatforms() {
    deck(0, -45, 9, 9, 14, { color: 0xb15cff, trim: 0x35e0ff, thick: 2 });
    deck(60, 5, 9, 9, 20, { color: 0xff7a2f, trim: 0xffd23f, thick: 2 });
    [[0, 14, -45], [60, 20, 5]].forEach(p => {
      const cone = new T.Mesh(new T.ConeGeometry(5, 7, 4), mat(0xe9e4ff)); cone.rotation.x = PI; cone.position.set(p[0], p[1] - 6, p[2]); S.add(cone);
    });
  }

  /* ---------- cabins and cover for hide-and-seek ---------- */
  function buildHideouts() {
    const cabin = (cx, cz, tint, rot) => {
      const g = new T.Group();
      g.position.set(cx, 0, cz); g.rotation.y = rot || 0;
      const wall = (w, h, d, x, y, z, color) => {
        box(w, h, d, color || tint, x, y, z, g);
        addBox(cx + x * Math.cos(rot || 0) + z * Math.sin(rot || 0), cz - x * Math.sin(rot || 0) + z * Math.cos(rot || 0), w / 2, d / 2, rot || 0, y - h / 2, y + h / 2, 0.25);
      };
      wall(19, 8, 1, 0, 4, -10);
      wall(1, 8, 19, -10, 4, 0);
      wall(1, 8, 19, 10, 4, 0);
      wall(6, 8, 1, -6.5, 4, 10);
      wall(6, 8, 1, 6.5, 4, 10);
      wall(7, 2, 1, 0, 7, 10);
      const roof = box(24, 1.4, 24, 0x332a45, 0, 8.5, 0, g);
      roof.rotation.z = 0.04;
      S.add(g);
    };
    cabin(205, 190, 0x8c623e, 0);
    cabin(-205, 190, 0x73548f, PI / 2);
    cabin(210, -195, 0x357d82, PI);
    cabin(-205, -195, 0x8b4e56, -PI / 2);

    const maze = (cx, cz) => {
      const segments = [
        [0, -26, 34, 2], [-17, -10, 2, 32], [17, 7, 2, 38],
        [-2, 12, 26, 2], [-15, 25, 16, 2], [15, -20, 22, 2],
        [0, 0, 2, 20]
      ];
      segments.forEach(([x, z, w, d], i) => {
        box(w, 6, d, i % 2 ? 0x50736a : 0x607a4d, cx + x, 3, cz + z);
        addBox(cx + x, cz + z, w / 2, d / 2, 0, 0, 6, 0.3);
      });
    };
    maze(0, -215);
    maze(205, 10);

    const rockPatch = (cx, cz) => {
      for (let i = 0; i < 9; i++) {
        const x = cx + (i % 3 - 1) * 10, z = cz + (Math.floor(i / 3) - 1) * 9;
        const radius = 3 + (i % 2);
        const rock = new T.Mesh(new T.DodecahedronGeometry(radius, 1), mat(i % 2 ? 0x767c86 : 0x626b78));
        rock.position.set(x, radius * 0.62, z); rock.scale.y = 0.7; S.add(rock);
        addCircle(x, z, radius * 0.8, -1, radius * 1.25, 0.35);
      }
    };
    rockPatch(-215, -50);
    rockPatch(210, 105);
  }

  /* ---------- boost pads ---------- */
  function buildPads() {
    M.padTex = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = 'rgba(30,90,255,.85)'; rrect(g, 4, 4, w - 8, h - 8, 18); g.fill();
      g.lineWidth = 6; g.strokeStyle = '#bfe8ff'; g.stroke();
      g.fillStyle = '#ffe14d';
      for (let k = 0; k < 2; k++) {
        const y0 = k * 128 + 22;
        g.beginPath(); g.moveTo(18, y0); g.lineTo(64, y0 + 46); g.lineTo(110, y0); g.lineTo(110, y0 + 30); g.lineTo(64, y0 + 76); g.lineTo(18, y0 + 30); g.closePath(); g.fill();
      }
    }, 1);
    // sync repeat so one tile spans the pad length
    const coaster = M.coaster;
    const low = coaster.point(3 * PI / 2), high = coaster.point(PI / 2);
    [[0, 46, 0], [0, 80, 0], [-25, 95, PI / 2], [25, 95, -PI / 2], [-90, 46, PI], [102, -104, 0], [85, 18, 0], [-30, -22, PI / 2], [30, 22, -PI / 2],
      [-145, -55, 0], [-145, 7, 0],
      [low.x, low.z, PI / 2, low.y], [high.x, high.z, -PI / 2, high.y]].forEach(p => {
      const yaw = p[2];
      const y0 = p[3] || 0;
      const g = new T.Group(); g.position.set(p[0], y0 + 0.09, p[1]); g.rotation.y = yaw;
      const m = new T.Mesh(new T.PlaneGeometry(8, 10), new T.MeshBasicMaterial({ map: M.padTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.rotation.x = -PI / 2; g.add(m); S.add(g);
      M.pads.push({ x: p[0], z: p[1], y0, c: Math.cos(yaw), s: Math.sin(yaw), hw: 4, hl: 5 });
    });
  }

  function buildPickups() {
    // Mystery box spots (x, y, z)
    M.boxSpots = [
      [-30, 1.8, 25], [30, 1.8, -25], [30, 1.8, 25], [-30, 1.8, -25], [0, 1.8, -52], [62, 1.8, -42], [-60, 1.8, -50],
      [-48, 1.8, 50], [42, 1.8, 72], [-40, 1.8, 78], [0, 1.8, 112], [100, 1.8, 0], [-108, 1.8, -5], [70, 1.8, -16],
      [-90, 13.8, -29], [0, 9.8, -75], [0, 15.8, -45], [60, 21.8, 5], [85, 2, 50],
      [-145, 11.8, -35], [-145, 11.8, 27], [-145, 1.8, 55],
      [M.coaster.cx, M.coaster.point(PI / 2).y + 1.8, M.coaster.cz + M.coaster.rz],
      [M.coaster.cx, M.coaster.point(3 * PI / 2).y + 1.8, M.coaster.cz - M.coaster.rz]
    ];
    M.boxSpots.push(
      [-205, 1.8, 190], [205, 1.8, 190], [-205, 1.8, -195], [210, 1.8, -195],
      [-215, 1.8, -50], [210, 1.8, 105], [0, 1.8, -215], [205, 1.8, 10]
    );
  }

  /* ---------- decoration: trees, clouds ---------- */
  function buildDecor() {
    const pts = [];
    for (let a = -253; a <= 253; a += 10) {
      const j = () => (Math.random() - 0.5) * 3;
      pts.push([a + j(), -254.5 + j()], [a + j(), 254.5 + j()], [-254.5 + j(), a + j()], [254.5 + j(), a + j()]);
    }
    const n = pts.length;
    const trunk = new T.InstancedMesh(new T.CylinderGeometry(0.5, 0.7, 3, 6), mat(0x8a5a2b), n);
    const low = new T.InstancedMesh(new T.ConeGeometry(3, 5, 7), mat(0xffffff), n);
    const up = new T.InstancedMesh(new T.ConeGeometry(2.2, 4, 7), mat(0xffffff), n);
    const d = new T.Object3D(), cc = new T.Color();
    const greens = [0x2fb85a, 0x1fa36b, 0x58cf4a, 0x35c7a0, 0xff9a3d];
    pts.forEach((p, i) => {
      const s = 0.8 + Math.random() * 0.8;
      d.position.set(p[0], 1.5 * s, p[1]); d.scale.set(s, s, s); d.updateMatrix(); trunk.setMatrixAt(i, d.matrix);
      d.position.set(p[0], 5 * s, p[1]); d.updateMatrix(); low.setMatrixAt(i, d.matrix);
      d.position.set(p[0], 8 * s, p[1]); d.updateMatrix(); up.setMatrixAt(i, d.matrix);
      cc.setHex(greens[Math.floor(Math.random() * greens.length)]); low.setColorAt(i, cc); up.setColorAt(i, cc);
    });
    S.add(trunk, low, up);
    // clouds
    const cm = new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555a66 });
    for (let i = 0; i < 14; i++) {
      const g = new T.Group();
      for (let k = 0; k < 4; k++) {
        const b = new T.Mesh(new T.IcosahedronGeometry(7 + Math.random() * 6, 0), cm);
        b.position.set(k * 9 - 14 + Math.random() * 4, Math.random() * 4, Math.random() * 6); b.scale.y = 0.6; g.add(b);
      }
      g.position.set((Math.random() - 0.5) * 520, 70 + Math.random() * 50, (Math.random() - 0.5) * 520);
      S.add(g); M.clouds.push({ g, v: 1 + Math.random() * 2 });
    }
  }

  /* ---------- per-frame animation ---------- */
  M.update = function (dt, t) {
    if (M.padTex) M.padTex.offset.y += dt * 1.2;
    for (const c of M.clouds) { c.g.position.x += c.v * dt; if (c.g.position.x > 300) c.g.position.x = -300; }
  };
})();
