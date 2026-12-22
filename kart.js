/* ===== kart.js – kart visuals, remote interpolation, local arcade physics ===== */
(function () {
  'use strict';
  const G = (window.G = window.G || {});
  const T = THREE;
  const PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrapA = a => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const lerpA = (a, b, k) => a + wrapA(b - a) * k;
  const r1 = v => Math.round(v * 10) / 10;
  const EMOJIS = (G.EMOJIS = ['😂', '👋', '🔥', '👑']);

  const GEO = {};
  const geo = (k, f) => GEO[k] || (GEO[k] = f());

  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  /* ============================ KART VISUAL ============================ */
  class Kart {
    constructor(pid, name, color, isLocal) {
      this.pid = pid; this.name = name; this.color = color; this.isLocal = isLocal;
      this.x = 0; this.y = 0; this.z = 0; this.yaw = 0; this.pitch = 0; this.roll = 0; this.flip = 0;
      this.steer = 0; this.boost = false; this.scale = 1; this.vx = 0; this.vy = 0; this.vz = 0; this.speed = 0;
      this.susp = 0; this.wheelRot = 0; this.emT = 0; this.hn = 0; this.en = 0; this.em = 0;
      this.lastHn = null; this.lastEn = null; this.hasCrown = false; this.init = false;
      this.t = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, flip: 0, st: 0, vx: 0, vy: 0, vz: 0, b: 0, sc: 1, at: 0 };
      this.build();
    }

    build() {
      const col = new T.Color(this.color), dark = col.clone().multiplyScalar(0.55), light = col.clone().lerp(new T.Color(0xffffff), 0.5);
      const M = c => new T.MeshLambertMaterial({ color: c });
      const root = (this.root = new T.Group());
      const body = (this.bodyG = new T.Group()); root.add(body);
      const add = (g, c, x, y, z, parent) => { const m = new T.Mesh(g, M(c)); m.position.set(x, y, z); (parent || body).add(m); return m; };
      const bx = (w, h, d) => geo('b' + w + h + d, () => new T.BoxGeometry(w, h, d));

      add(bx(2.2, 0.55, 3.6), col, 0, 0.7, 0);
      add(bx(1.5, 0.45, 1.5), light, 0, 0.95, 1.25);
      add(bx(0.5, 0.5, 1.9), dark, 1.3, 0.7, -0.1); add(bx(0.5, 0.5, 1.9), dark, -1.3, 0.7, -0.1);
      add(bx(1.5, 1.0, 0.4), 0x2a2d4a, 0, 1.35, -0.75);
      add(bx(2.5, 0.3, 0.35), 0x2a2d4a, 0, 0.55, 1.95);
      add(bx(0.4, 0.22, 0.12), 0xfff3a0, 0.75, 0.85, 1.83); add(bx(0.4, 0.22, 0.12), 0xfff3a0, -0.75, 0.85, 1.83);
      add(bx(0.35, 0.05, 2.6), 0xffffff, 0.4, 1.0, -0.1); add(bx(0.35, 0.05, 2.6), 0xffffff, -0.4, 1.0, -0.1);
      // spoiler
      add(bx(2.3, 0.14, 0.7), light, 0, 1.75, -1.85);
      add(bx(0.14, 0.7, 0.14), dark, 0.8, 1.35, -1.8); add(bx(0.14, 0.7, 0.14), dark, -0.8, 1.35, -1.8);
      // driver
      add(geo('head', () => new T.SphereGeometry(0.42, 12, 10)), 0xffd1a1, 0, 1.95, -0.25);
      const helm = add(geo('helm', () => new T.SphereGeometry(0.5, 12, 8, 0, PI * 2, 0, PI * 0.62)), light, 0, 2.0, -0.25);
      add(bx(0.62, 0.18, 0.2), 0x1b1e3a, 0, 1.95, -0.0);
      add(geo('wheelhub', () => new T.TorusGeometry(0.3, 0.06, 6, 12)), 0x222222, 0, 1.45, 0.45).rotation.x = -0.9;
      // exhaust + flames
      const cylg = geo('exh', () => new T.CylinderGeometry(0.16, 0.2, 0.6, 8));
      [-0.6, 0.6].forEach(x => { const e = add(cylg, 0x555a70, x, 0.75, -1.95); e.rotation.x = PI / 2; });
      this.flames = [];
      [-0.6, 0.6].forEach(x => {
        const f = new T.Group(); f.position.set(x, 0.75, -2.25);
        const o = new T.Mesh(geo('fo', () => new T.ConeGeometry(0.3, 2, 8)), new T.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, fog: false }));
        const i = new T.Mesh(geo('fi', () => new T.ConeGeometry(0.16, 1.3, 8)), new T.MeshBasicMaterial({ color: 0xfff3a0, fog: false }));
        o.rotation.x = -PI / 2; o.position.z = -1; i.rotation.x = -PI / 2; i.position.z = -0.65;
        f.add(o, i); f.visible = false; body.add(f); this.flames.push(f);
      });
      // wheels
      this.spinners = []; this.pivots = [];
      const wm = M(0x1c1c28), hm = M(0xe8e8f0);
      [[-1.3, 0.6, -1.25, 0.62, false], [1.3, 0.6, -1.25, 0.62, false], [-1.3, 0.52, 1.3, 0.52, true], [1.3, 0.52, 1.3, 0.52, true]].forEach(w => {
        const piv = new T.Group(); piv.position.set(w[0], w[1], w[2]); root.add(piv);
        const sp = new T.Group(); piv.add(sp);
        const tire = new T.Mesh(geo('tire' + w[3], () => new T.CylinderGeometry(w[3], w[3], 0.55, 14)), wm); tire.rotation.z = PI / 2; sp.add(tire);
        const hub = new T.Mesh(geo('hub' + w[3], () => new T.CylinderGeometry(w[3] * 0.55, w[3] * 0.55, 0.6, 8)), hm); hub.rotation.z = PI / 2; sp.add(hub);
        const nub = new T.Mesh(bx(0.62, 0.12, 0.12), M(0xff3b4e)); sp.add(nub);
        this.spinners.push(sp); if (w[4]) this.pivots.push(piv);
      });
      // crown (worn)
      this.crownMesh = G.Crown.makeMesh(0.62); this.crownMesh.position.set(0, 2.55, -0.25); this.crownMesh.visible = false; body.add(this.crownMesh);
      // name tag
      const nc = document.createElement('canvas'); nc.width = 256; nc.height = 64;
      const g = nc.getContext('2d');
      rr(g, 4, 8, 248, 48, 24); g.fillStyle = 'rgba(15,18,50,.78)'; g.fill(); g.lineWidth = 5; g.strokeStyle = this.color; g.stroke();
      g.font = '700 30px Fredoka, Arial Rounded MT Bold, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#fff'; g.fillText(this.name, 128, 33, 230);
      this.tag = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(nc), transparent: true, depthTest: false, fog: false }));
      this.tag.scale.set(5.2, 1.3, 1); this.tag.position.y = 3.9; this.tag.renderOrder = 10; root.add(this.tag);
      // emoji bubble
      this.emC = document.createElement('canvas'); this.emC.width = this.emC.height = 128;
      this.emTex = new T.CanvasTexture(this.emC);
      this.emSp = new T.Sprite(new T.SpriteMaterial({ map: this.emTex, transparent: true, depthTest: false, fog: false }));
      this.emSp.scale.set(3, 3, 1); this.emSp.position.y = 6; this.emSp.visible = false; this.emSp.renderOrder = 11; root.add(this.emSp);
      // shadow
      this.shadow = new T.Mesh(geo('shadow', () => new T.CircleGeometry(1.9, 18)), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.32, depthWrite: false }));
      this.shadow.rotation.x = -PI / 2;
      root.rotation.order = 'YXZ';
      G.scene.add(root); G.scene.add(this.shadow);
    }

    pop(i) {
      const g = this.emC.getContext('2d');
      g.clearRect(0, 0, 128, 128);
      rr(g, 6, 6, 116, 104, 26); g.fillStyle = 'rgba(255,255,255,.95)'; g.fill(); g.lineWidth = 5; g.strokeStyle = this.color; g.stroke();
      g.beginPath(); g.moveTo(52, 108); g.lineTo(64, 126); g.lineTo(76, 108); g.fillStyle = 'rgba(255,255,255,.95)'; g.fill();
      g.font = '66px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#000'; g.fillText(EMOJIS[i % 4], 64, 62);
      this.emTex.needsUpdate = true; this.emT = 2.6; this.emSp.visible = true;
    }

    setCrown(on) { if (this.hasCrown !== on) { this.hasCrown = on; this.crownMesh.visible = on; } }

    /* remote: receive snapshot */
    setTarget(m) {
      const t = this.t;
      t.x = m.p[0]; t.y = m.p[1]; t.z = m.p[2]; t.yaw = m.y; t.pitch = m.pi; t.roll = m.ro; t.flip = m.fl; t.st = m.st;
      t.vx = m.v[0]; t.vy = m.v[1]; t.vz = m.v[2]; t.b = m.b; t.sc = m.sc; t.at = performance.now();
      if (!this.init) { this.init = true; this.x = t.x; this.y = t.y; this.z = t.z; this.yaw = t.yaw; this.scale = t.sc; }
      if (m.hn !== this.lastHn) {
        if (this.lastHn !== null) { const d = G.me ? Math.hypot(G.me.x - this.x, G.me.z - this.z) : 0; G.Audio.honk(1 + 0.07 * this.pid, clamp(1 - d / 110, 0.1, 1)); }
        this.lastHn = m.hn;
      }
      if (m.en !== this.lastEn) { if (this.lastEn !== null) this.pop(m.em); this.lastEn = m.en; }
    }

    /* remote: smooth toward snapshot (lerp + velocity extrapolation) */
    smooth(dt) {
      const t = this.t, age = Math.min((performance.now() - t.at) / 1000, 0.12);
      const k = 1 - Math.exp(-15 * dt);
      const tx = t.x + t.vx * age, ty = t.y + t.vy * age, tz = t.z + t.vz * age;
      if (Math.abs(tx - this.x) + Math.abs(tz - this.z) > 25) { this.x = tx; this.y = ty; this.z = tz; }
      this.x += (tx - this.x) * k; this.y += (ty - this.y) * k; this.z += (tz - this.z) * k;
      this.yaw = lerpA(this.yaw, t.yaw, k); this.pitch = lerpA(this.pitch, t.pitch, k); this.roll = lerpA(this.roll, t.roll, k); this.flip = lerpA(this.flip, t.flip, k);
      this.steer += (t.st - this.steer) * k; this.scale += (t.sc - this.scale) * k;
      this.vx = t.vx; this.vy = t.vy; this.vz = t.vz; this.boost = !!t.b;
      this.speed = t.vx * Math.sin(this.yaw) + t.vz * Math.cos(this.yaw);
    }

    render(dt, time) {
      const r = this.root;
      r.position.set(this.x, this.y, this.z);
      r.rotation.set(this.pitch + this.flip, this.yaw, this.roll);
      r.scale.setScalar(this.scale);
      this.bodyG.position.y = clamp(this.susp, -0.5, 0.35);
      this.wheelRot += this.speed * dt / 0.58;
      for (const s of this.spinners) s.rotation.x = this.wheelRot;
      for (const p of this.pivots) p.rotation.y = -this.steer * 0.5;
      for (const f of this.flames) { f.visible = !!this.boost; if (this.boost) f.scale.set(1, 1, 0.8 + Math.random() * 0.7); }
      if (this.emT > 0) {
        this.emT -= dt; this.emSp.position.y = 6 + (2.6 - this.emT) * 0.35;
        this.emSp.material.opacity = Math.min(1, this.emT * 2);
        if (this.emT <= 0) this.emSp.visible = false;
      }
      if (this.hasCrown) this.crownMesh.rotation.y += dt * 2;
      // blob shadow
      const q = G.Map.query(this.x, this.z, this.y + 0.6, false), gh = q.h;
      this.shadow.position.set(this.x, gh + 0.1, this.z);
      const hgt = Math.max(0, this.y - gh);
      this.shadow.scale.setScalar(this.scale * (1 - Math.min(0.5, hgt / 30)));
      this.shadow.material.opacity = 0.34 * (1 - Math.min(0.8, hgt / 25));
    }

    destroy() {
      G.scene.remove(this.root); G.scene.remove(this.shadow);
      this.tag.material.map.dispose(); this.emTex.dispose();
    }
  }
  G.Kart = Kart;

  /* ============================ LOCAL DRIVING ============================ */
  const GRAV = 38, MAXV = 36, BOOSTV = 58, ACC = 24, REV = 14;
  const N = { x: 0, y: 1, z: 0 };

  class Drive {
    constructor(kart) {
      this.k = kart;
      this.vx = 0; this.vy = 0; this.vz = 0;
      this.grounded = true; this.n = { x: 0, y: 1, z: 0 };
      this.nitro = 100; this.nitroDelay = 0; this.padT = 0; this.driftBoost = 0;
      this.drifting = false; this.driftDir = 1; this.driftT = 0;
      this.airT = 0; this.spinAcc = 0; this.flipAcc = 0; this.diveT = 0; this.lock = 0; this.suspV = 0; this.hopCd = 0;
      this.toy = null; this.megaT = 0; this.honkCd = 0; this.score = 0; this.shake = 0;
      this.bonkCd = 0; this.ballCd = 0; this.crownCd = 0; this.stealCd = 0; this.boxCd = 0; this.groundH = 0;
      this._p = { x: 0, z: 0 };
      this.respawn();
    }

    respawn() {
      const k = this.k, s = G.Map.spawn(k.pid);
      k.x = s.x; k.y = 0; k.z = s.z; k.yaw = s.yaw; k.pitch = k.roll = k.flip = 0; k.steer = 0; k.susp = 0;
      this.vx = this.vy = this.vz = 0; this.grounded = true; this.drifting = false; this.airT = 0; this.lock = 0;
      this.diveT = 0;
      this.n.x = 0; this.n.y = 1; this.n.z = 0; this.padT = 0; this.driftBoost = 0;
      G.Map.rings.forEach(r => (r.ps = null));
    }

    update(dt, inp) {
      const k = this.k, A = G.Audio, M = G.Map;
      if (inp.resetPressed) { this.respawn(); G.UI.toast('🔄 Kart reset to the plaza'); }
      if (inp.honkPressed) this.honk();
      if (inp.emote >= 0) this.emote(inp.emote);
      if (inp.toyPressed) this.useToy();
      if (inp.divePressed && !this.grounded) this.diveT = 0.55;
      this.honkCd -= dt; this.bonkCd -= dt; this.ballCd -= dt; this.crownCd -= dt; this.stealCd -= dt; this.boxCd -= dt;
      if (this.megaT > 0) { this.megaT -= dt; if (this.megaT <= 0) G.UI.toast('Mega Kart wore off'); }

      const n = Math.max(1, Math.ceil(dt / (1 / 90))), h = dt / n;
      this.hopP = inp.hopPressed;
      for (let i = 0; i < n; i++) { this.step(h, inp); this.hopP = false; }
      k.vx = this.vx; k.vy = this.vy; k.vz = this.vz;

      this.collideKarts();
      this.collideBall();
      this.frameEffects(dt, inp);

      // suspension spring (visual)
      this.suspV += (-140 * k.susp - 9 * this.suspV) * dt; k.susp += this.suspV * dt;
      this.shake = Math.max(0, this.shake - dt * 2.5);
      if (k.y < -30 || Math.abs(k.x) > M.BOUND + 5 || Math.abs(k.z) > M.BOUND + 5) { this.respawn(); G.UI.toast('Back to the plaza!'); }
      A.engine(Math.min(1, Math.abs(k.speed) / BOOSTV), k.boost, true);
    }

    /* -------- one physics sub-step -------- */
    step(dt, inp) {
      const k = this.k, M = G.Map, A = G.Audio;
      const ts = this.megaT > 0 ? 1.6 : 1;
      k.scale += (ts - k.scale) * Math.min(1, dt * 5);
      const sc = k.scale;
      this.lock = Math.max(0, this.lock - dt); this.padT = Math.max(0, this.padT - dt);
      this.driftBoost = Math.max(0, this.driftBoost - dt); this.hopCd = Math.max(0, this.hopCd - dt);

      const wantBoost = inp.boost && this.nitro > 0.5;
      const boosting = wantBoost || this.padT > 0 || this.driftBoost > 0;
      if (wantBoost) { this.nitro = Math.max(0, this.nitro - 36 * dt); this.nitroDelay = 1.2; }
      else { this.nitroDelay -= dt; if (this.nitroDelay <= 0) this.nitro = Math.min(100, this.nitro + 16 * dt); }
      if (boosting && !k.boost) A.whoosh();
      k.boost = boosting;
      k.steer += (inp.steer - k.steer) * Math.min(1, dt * 12);

      let vx = this.vx, vy = this.vy, vz = this.vz;
      if (this.hopP && this.grounded && this.hopCd <= 0) {
        vy = Math.max(vy, 0) + 10.5; this.lock = 0.12; this.grounded = false; this.hopCd = 0.3; A.hop();
        if (inp.divePressed) this.diveT = 0.55;
      }

      if (this.grounded) {
        const nn = this.n;
        let fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
        let vF = vx * fx + vz * fz;
        // drift
        const canDrift = inp.hop && vF > 12;
        if (canDrift && !this.drifting && Math.abs(inp.steer) > 0.25) { this.drifting = true; this.driftDir = Math.sign(inp.steer); this.driftT = 0; }
        if (!canDrift && this.drifting) this.endDrift();
        let eff = inp.steer;
        if (this.drifting) { eff = clamp(this.driftDir * 0.6 + inp.steer * 0.8, -1, 1); this.driftT += dt * (Math.abs(inp.steer) > 0.15 ? 1 : 0.4); }
        const spdF = Math.min(1, Math.abs(vF) / 12);
        const turn = eff * (this.drifting ? 3.0 : 2.3) * spdF * (vF < 0 ? -1 : 1) / (1 + Math.abs(vF) / 90);
        k.yaw -= turn * dt;
        fx = Math.sin(k.yaw); fz = Math.cos(k.yaw);
        vF = vx * fx + vz * fz;
        let lx = vx - fx * vF, lz = vz - fz * vF;
        // throttle / brake
        const th = inp.throttle, br = inp.brake, maxSp = boosting ? BOOSTV : MAXV;
        if (boosting) vF += 70 * dt;
        else {
          if (th > 0) vF += ACC * Math.max(0.15, 1 - Math.max(0, vF) / MAXV) * th * dt;
          if (br > 0) { if (vF > 1.5) vF -= 52 * br * dt; else vF -= 20 * br * dt; }
          if (th === 0 && br === 0) vF *= Math.exp(-0.9 * dt);
        }
        vF *= Math.exp(-0.08 * dt);
        if (vF > maxSp) vF -= (vF - maxSp) * Math.min(1, 3 * dt);
        if (vF < -REV) vF = -REV;
        const gk = Math.exp(-(this.drifting ? 1.9 : 8.5) * dt); lx *= gk; lz *= gk;
        vx = fx * vF + lx; vz = fz * vF + lz;
        vx += GRAV * 0.55 * nn.y * nn.x * dt; vz += GRAV * 0.55 * nn.y * nn.z * dt;
        vy = -(nn.x * vx + nn.z * vz) / nn.y;
        k.speed = vF;
      } else {
        if (this.drifting) this.endDrift(true);
        vy -= GRAV * dt; this.airT += dt;
        const sp = inp.steer * 6.6 * dt;
        k.yaw -= sp; this.spinAcc -= sp;
        if (this.diveT > 0) {
          this.diveT = Math.max(0, this.diveT - dt);
          const progress = 1 - this.diveT / 0.55;
          k.flip = Math.sin(progress * PI) * 1.2;
          if (progress < 0.5) vy -= 10 * dt;
        } else if (this.airT > 0.2) { const fl = inp.flip * 6.0 * dt; k.flip += fl; this.flipAcc += fl; }
        const d = Math.exp(-0.05 * dt); vx *= d; vz *= d;
        const vh = Math.sqrt(vx * vx + vz * vz);
        k.pitch += (-Math.atan2(vy, Math.max(vh, 6)) * 0.5 - k.pitch) * Math.min(1, dt * 4);
        k.roll += (0 - k.roll) * Math.min(1, dt * 4);
        k.speed = vx * Math.sin(k.yaw) + vz * Math.cos(k.yaw);
      }

      // ---- move (with solid-surface blocking) ----
      let nx = k.x + vx * dt, nz = k.z + vz * dt;
      const rising = vy > 12;
      if (M.query(nx, nz, k.y, rising).blocked) {
        const bx = M.query(nx, k.z, k.y, rising).blocked, bz = M.query(k.x, nz, k.y, rising).blocked;
        const imp = Math.hypot(vx, vz);
        if (!bx) { nz = k.z; vz *= -0.25; } else if (!bz) { nx = k.x; vx *= -0.25; } else { nx = k.x; nz = k.z; vx *= -0.3; vz *= -0.3; }
        if (imp > 12) this.wallHit(imp * 0.5, 0.3, k.x, k.z, true);
      }
      k.x = nx; k.z = nz; k.y += vy * dt;

      // ---- static colliders ----
      const p = this._p; p.x = k.x; p.z = k.z;
      const self = this;
      M.collide(p, 1.45 * sc, k.y, k.y + 1.8 * sc, false, (cx, cz, bo) => {
        const vn = vx * cx + vz * cz;
        if (vn < 0) {
          vx -= (1 + bo) * vn * cx; vz -= (1 + bo) * vn * cz;
          if (bo > 1.2) { vy = Math.max(vy, 12); self.lock = 0.1; self.grounded = false; A.boing(); G.FX.burst(k.x, k.y + 1, k.z, 10, 0xff4fa3, 9, 0.5, 0.6, 8); }
          if (-vn > 8) self.wallHit(-vn, bo, cx, cz, false);
        }
      });
      k.x = p.x; k.z = p.z;

      // ---- ground resolve ----
      const q = M.query(k.x, k.z, k.y, vy > 12), gh = q.h;
      this.groundH = gh;
      if (k.y <= gh + 0.06 && this.lock <= 0) {
        M.normal(k.x, k.z, gh, N);
        if (!this.grounded) this.land(N, vx, vy, vz, inp);
        // (land() may alter velocity via this.vx.. so re-read)
        if (this._landed) { vx = this.vx; vy = this.vy; vz = this.vz; this._landed = false; }
        k.y = gh; this.grounded = true;
        this.n.x = N.x; this.n.y = N.y; this.n.z = N.z;
        const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
        const pt = Math.atan(clamp((N.x * fx + N.z * fz) / N.y, -2, 2));
        const rl = Math.atan2(-(N.x * fz - N.z * fx), N.y) + k.steer * Math.min(1, Math.abs(k.speed) / 30) * 0.09;
        const a = Math.min(1, dt * 12);
        k.pitch += (pt - k.pitch) * a; k.roll += (rl - k.roll) * a;
        k.flip *= Math.exp(-12 * dt);
      } else if (k.y > gh + 0.2 || this.lock > 0) {
        this.grounded = false;
      }
      this.vx = vx; this.vy = vy; this.vz = vz;
    }

    land(Nn, vx, vy, vz, inp) {
      const k = this.k, A = G.Audio;
      const impact = -(vx * Nn.x + vy * Nn.y + vz * Nn.z);
      vx += Nn.x * impact; vy += Nn.y * impact; vz += Nn.z * impact;
      this.vx = vx; this.vy = vy; this.vz = vz; this._landed = true;
      if (this.airT > 0.3) {
        const aT = this.airT, spin = Math.abs(this.spinAcc), fl = this.flipAcc;
        let pts = 0;
        if (spin >= 11.5) { G.UI.banner('720 SPIN!', 'pink'); pts += 800; }
        else if (spin >= 5.4) { G.UI.banner('360 SPIN!', 'pink'); pts += 300; }
        if (Math.abs(fl) >= 5.2) { G.UI.banner(fl > 0 ? 'FRONT FLIP!' : 'BACK FLIP!', 'cyan'); pts += 500; }
        if (aT >= 1.1) { G.UI.banner('BIG AIR!', ''); pts += Math.round(aT * 150); }
        if (pts) { this.score += pts; A.chime && A.ring(); }
        k.flip = wrapA(k.flip);
        if (impact > 6) {
          A.thud(impact / 32); this.suspV = -Math.min(impact, 34) * 0.4; this.shake = Math.min(1, impact / 40);
          G.FX.burst(k.x, k.y + 0.3, k.z, 12, 0xf3ecd8, 7, 0.6, 0.9, -2);
        }
      }
      this.airT = 0; this.spinAcc = 0; this.flipAcc = 0; this.diveT = 0;
    }

    endDrift(silent) {
      if (!silent && this.driftT > 0.9) { this.driftBoost = 0.9; G.UI.banner('DRIFT BOOST!', 'cyan sm'); this.score += 100; }
      this.drifting = false; this.driftT = 0;
    }

    wallHit(imp, bo, nx, nz, silentSpark) {
      if (this.bonkCd > 0) return;
      this.bonkCd = 0.25;
      const k = this.k;
      G.Audio.thud(Math.min(1, imp / 30)); this.shake = Math.max(this.shake, Math.min(0.6, imp / 50));
      G.FX.burst(k.x, k.y + 1, k.z, 6, 0xffe14d, 8, 0.4, 0.4, 10);
    }

    applyBump(m) {
      const apply = (kart, dp, dv) => {
        if (!kart) return;
        kart.x += dp[0]; kart.z += dp[1];
        kart.vx += dv[0]; kart.vz += dv[1];
        if (m.lift > 0) kart.vy = Math.max(kart.vy, m.lift);
        if (!kart.isLocal) {
          kart.t.x += dp[0]; kart.t.z += dp[1];
          kart.t.vx += dv[0]; kart.t.vz += dv[1];
          if (m.lift > 0) kart.t.vy = Math.max(kart.t.vy, m.lift);
        }
      };
      apply(G.players.get(m.a), m.pa, m.va);
      apply(G.players.get(m.b), m.pb, m.vb);
      if (this.k.pid === m.b) {
        this.vx += m.vb[0]; this.vz += m.vb[1];
        if (m.lift > 0) { this.vy = Math.max(this.vy, m.lift); this.lock = 0.08; this.grounded = false; }
      }
    }

    /* -------- kart <-> kart bumper collisions (zero damage) -------- */
    collideKarts() {
      const me = this.k;
      for (const o of G.players.values()) {
        if (o === me || !o.init) continue;
        const dx = me.x - o.x, dz = me.z - o.z, dy = me.y - o.y;
        const rr_ = 1.55 * (me.scale + o.scale), d2 = dx * dx + dz * dz;
        if (d2 >= rr_ * rr_ || Math.abs(dy) > 2.4 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = rr_ - d;
        const mm = me.scale * me.scale * me.scale, mo = o.scale * o.scale * o.scale;
        const invMe = 1 / mm, invOther = 1 / mo, invTotal = invMe + invOther;
        const correction = pen / invTotal;
        const rel = (this.vx - o.vx) * nx + (this.vz - o.vz) * nz;
        if (me.pid < o.pid) {
          const pa = [nx * correction * invMe, nz * correction * invMe];
          const pb = [-nx * correction * invOther, -nz * correction * invOther];
          me.x += pa[0]; me.z += pa[1];
          o.x += pb[0]; o.z += pb[1]; o.t.x += pb[0]; o.t.z += pb[1];
          if (rel < 0) {
            const myClose = -(this.vx * nx + this.vz * nz), theirClose = o.vx * nx + o.vz * nz;
            const j = -(1 + 0.65) * rel / invTotal;
            const va = [nx * j * invMe, nz * j * invMe], vb = [-nx * j * invOther, -nz * j * invOther];
            this.vx += va[0]; this.vz += va[1]; o.vx += vb[0]; o.vz += vb[1];
            o.t.vx += vb[0]; o.t.vz += vb[1];
            const lift = -rel > 5 ? Math.min(4, -rel * 0.08) : 0;
            if (lift > 0) {
              this.vy = Math.max(this.vy, lift); this.lock = 0.08; this.grounded = false;
              o.vy = Math.max(o.vy, lift); o.t.vy = Math.max(o.t.vy, lift);
            }
            G.emit({ t: 'bump', a: me.pid, b: o.pid, pa, pb, va, vb, lift });
            if (this.bonkCd <= 0) {
              this.bonkCd = 0.3;
              const mx = (me.x + o.x) / 2, mz = (me.z + o.z) / 2, my = Math.max(me.y, o.y) + 1.6;
              G.FX.sparks(mx, my, mz);
              G.FX.popText('BONK!', mx, my + 1.2, mz, '#ffe14d');
              G.Audio.bonk(1);
              this.shake = Math.max(this.shake, 0.5);
            }
            if (G.Crown.holder === o.pid && this.stealCd <= 0 && myClose > theirClose && -rel > 3) {
              this.stealCd = 1.2;
              G.emit({ t: 'steal', from: o.pid });
            }
          }
        }
      }
      me.vx = this.vx; me.vy = this.vy; me.vz = this.vz;
      me.speed = this.vx * Math.sin(me.yaw) + this.vz * Math.cos(me.yaw);
    }

    /* -------- giant ball -------- */
    collideBall() {
      const b = G.Ball, k = this.k; if (!b) return;
      const cx = k.x, cy = k.y + 0.9 * k.scale, cz = k.z;
      const dx = cx - b.pos.x, dy = cy - b.pos.y, dz = cz - b.pos.z;
      const rr_ = b.r + 1.6 * k.scale, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= rr_ * rr_ || d2 < 1e-6) return;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, ny = dy / d;
      const pen = rr_ - d;
      k.x += nx * pen * 0.9; k.z += nz * pen * 0.9;
      const rel = (this.vx - b.vel.x) * nx + (this.vz - b.vel.z) * nz + (this.vy - b.vel.y) * ny * 0.2;
      if (rel < 0) {
        const j = -rel * 0.7;
        this.vx += nx * j; this.vz += nz * j;
        if (this.ballCd <= 0) { this.ballCd = 0.35; G.Audio.thud(Math.min(1, -rel / 35) * 0.9); G.FX.burst(b.pos.x + nx * -b.r, b.pos.y - ny * b.r, b.pos.z + nz * -b.r, 6, 0xffffff, 6, 0.4, 0.5, 4); }
      }
    }

    /* -------- per-frame world interactions & particles -------- */
    frameEffects(dt, inp) {
      const k = this.k, M = G.Map, A = G.Audio, FX = G.FX;
      const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
      // boost pads
      if (this.grounded) {
        for (const p of M.pads) {
          const dx = k.x - p.x, dz = k.z - p.z, lx = dx * p.c - dz * p.s, lz = dx * p.s + dz * p.c;
          if (Math.abs(lx) < p.hw && Math.abs(lz) < p.hl && Math.abs(k.y - p.y0) < 1.5) {
            if (this.padT <= 0) { A.pad(); G.UI.toast('💨 Boost pad!'); }
            this.padT = Math.max(this.padT, 1.4);
          }
        }
      }
      // stunt rings
      for (const r of M.rings) {
        r.cd -= dt;
        const dx = k.x - r.x, dz = k.z - r.z, s = dx * r.nx + dz * r.nz, tt = -dx * r.nz + dz * r.nx;
        const dy = k.y + 0.9 * k.scale - r.y, d = Math.hypot(tt, dy);
        if (r.ps !== null && r.ps * s < 0 && d < r.r + 1.2 * k.scale && r.cd <= 0) {
          r.cd = 1.5; r.flash = 0.5; this.nitro = 100; this.score += 500;
          G.UI.banner('RING MASTER! +500', ''); A.ring();
          FX.burst(r.x, r.y, r.z, 40, 0xffd23f, 16, 0.9, 0.9, 0);
        }
        r.ps = s;
      }
      // mystery boxes
      if (!this.toy && this.boxCd <= 0) {
        const id = G.Boxes.near(k.x, k.y, k.z);
        if (id >= 0) { this.boxCd = 0.6; G.emit({ t: 'box', id }); }
      }
      // crown
      const cr = G.Crown;
      if (cr.holder === -1 && this.crownCd <= 0) {
        const dx = k.x - cr.pos.x, dz = k.z - cr.pos.z;
        if (dx * dx + dz * dz < 20 && Math.abs(k.y + 1 - cr.pos.y) < 4.5) { this.crownCd = 0.7; G.emit({ t: 'grab' }); }
      }
      // particles
      const bx = k.x - fx * 2.3 * k.scale, bz = k.z - fz * 2.3 * k.scale, by = k.y + 0.8 * k.scale;
      if (k.boost) {
        for (let i = 0; i < 2; i++) FX.emit(bx + (Math.random() - 0.5), by, bz + (Math.random() - 0.5), -fx * 8 + (Math.random() - 0.5) * 3, Math.random() * 2, -fz * 8 + (Math.random() - 0.5) * 3, Math.random() < 0.5 ? 0xff9a1a : 0xffe14d, 0.45, 0.8, 0);
      }
      if (this.drifting && this.grounded) {
        const c = this.driftT > 0.9 ? 0x35e0ff : 0xffa12a;
        for (let s = -1; s <= 1; s += 2) FX.emit(k.x - fx * 1.3 + Math.cos(k.yaw) * 1.3 * s, k.y + 0.2, k.z - fz * 1.3 - Math.sin(k.yaw) * 1.3 * s, (Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5, c, 0.35, 0.5, 12);
      }
      if (this.grounded && Math.abs(k.speed) > 22 && Math.random() < 0.3) FX.emit(bx, k.y + 0.2, bz, (Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2, 0xe8e2cc, 0.5, 0.9, -1);
    }

    /* -------- horn, emotes, toys -------- */
    honk() {
      if (this.honkCd > 0) return; this.honkCd = 0.45;
      const k = this.k; k.hn = (k.hn + 1) & 1023; k.en = (k.en + 1) & 1023; k.em = Math.floor(Math.random() * 4);
      k.pop(k.em); G.Audio.honk(1 + 0.07 * k.pid, 1);
    }
    emote(i) { const k = this.k; k.en = (k.en + 1) & 1023; k.em = i; k.pop(i); }

    giveToy(type) {
      if (this.toy) return;
      this.toy = type; G.UI.setToy(type); G.Audio.pickup();
      G.UI.toast(G.Toys.types[type].icon + ' ' + G.Toys.types[type].name + ' — press E / TOY');
    }
    useToy() {
      if (!this.toy) { G.UI.toast('Drive through a mystery box 🎁 to get a toy'); return; }
      const t = this.toy, k = this.k; this.toy = null; G.UI.setToy(null);
      if (t === 'wave') { G.emit({ t: 'wave', x: r1(k.x), y: r1(k.y), z: r1(k.z) }); G.UI.banner('SHOCKWAVE!', 'orange sm'); }
      else if (t === 'mega') { this.megaT = 10; G.Audio.mega(); G.UI.banner('MEGA KART!', 'green'); G.FX.burst(k.x, k.y + 1, k.z, 30, 0x7dff9a, 14, 0.8, 0.9, 0); }
      else if (t === 'spring') {
        this.vy = 46; this.lock = 0.15; this.grounded = false; this.suspV = -10;
        G.Audio.spring(); G.UI.banner('SUPER SPRING!', 'cyan'); G.FX.burst(k.x, k.y + 0.3, k.z, 26, 0x35e0ff, 10, 0.7, 0.8, 4);
      }
    }

    pack() {
      const k = this.k;
      return {
        t: 's', p: [r1(k.x * 10) / 10, r1(k.y * 10) / 10, r1(k.z * 10) / 10], y: Math.round(k.yaw * 1000) / 1000, pi: Math.round(k.pitch * 100) / 100,
        ro: Math.round(k.roll * 100) / 100, fl: Math.round(k.flip * 100) / 100, st: Math.round(k.steer * 100) / 100,
        v: [r1(this.vx), r1(this.vy), r1(this.vz)], b: k.boost ? 1 : 0, sc: Math.round(k.scale * 100) / 100, hn: k.hn, en: k.en, em: k.em
      };
    }
  }
  G.Drive = Drive;
})();
