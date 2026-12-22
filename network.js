/* ===== network.js – PeerJS star topology (host relays), no backend ===== */
(function () {
  'use strict';
  const G = (window.G = window.G || {});
  const PREFIX = 'kartkapers-v1-';
  const CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const MAX_PLAYERS = 6;

  const Net = (G.Net = {
    MAX: MAX_PLAYERS,
    isHost: false, joined: false, left: false, hideMap: false,
    peer: null, myPid: 0, room: '',
    roster: new Map(),      // pid -> {pid,name,color}
    conns: new Map(),       // host: pid -> DataConnection
    seen: new Map(),
    hostConn: null,
    cb: {},                 // onRoster, onHostMsg(pid,msg), onGuestMsg(msg), onPlayerJoined, onPlayerLeft, onHostLost
    lastHostMsg: 0,
    timer: null,

    genCode() {
      let s = '';
      for (let i = 0; i < 4; i++) s += CH[Math.floor(Math.random() * CH.length)];
      return s;
    },
    cleanName(s) { return String(s || 'Player').replace(/[<>&"'`]/g, '').trim().slice(0, 12) || 'Player'; },
    cleanColor(c) { return /^#[0-9a-f]{6}$/i.test(c) ? c : '#ff3b4e'; },
    rosterList() { return Array.from(this.roster.values()); },
    setRoster(list) { this.roster = new Map(list.map(p => [p.pid, p])); },

    /* ---------- HOST ---------- */
    createRoom(info) {
      this.left = false; this.hideMap = false;
      return new Promise((resolve, reject) => {
        let tries = 0;
        const attempt = () => {
          tries++;
          const code = this.genCode();
          let opened = false;
          const peer = new Peer(PREFIX + code, { debug: 0 });
          peer.on('open', () => {
            opened = true;
            this.peer = peer; this.isHost = true; this.joined = true; this.room = code; this.myPid = 0;
            this.roster = new Map([[0, { pid: 0, name: this.cleanName(info.name), color: this.cleanColor(info.color) }]]);
            this.hostSetup();
            resolve(code);
          });
          peer.on('error', err => {
            if (!opened) {
              try { peer.destroy(); } catch (e) {}
              if (err.type === 'unavailable-id' && tries < 8) attempt();
              else reject(new Error(err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error'
                ? 'Could not reach the PeerJS broker. Check your connection.' : 'Could not create room (' + err.type + ')'));
            } else console.warn('peer error', err);
          });
        };
        attempt();
      });
    },

    hostSetup() {
      const peer = this.peer;
      peer.on('connection', conn => {
        conn.on('data', msg => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.t === 'hello') {
            if (conn.pid !== undefined) return;
            let pid = -1;
            for (let i = 1; i < MAX_PLAYERS; i++) if (!this.roster.has(i)) { pid = i; break; }
            if (pid < 0) {                       // room locked – 6/6
              try { conn.send({ t: 'full' }); } catch (e) {}
              setTimeout(() => { try { conn.close(); } catch (e) {} }, 500);
              return;
            }
            conn.pid = pid;
            this.conns.set(pid, conn);
            this.seen.set(pid, performance.now());
            this.roster.set(pid, { pid, name: this.cleanName(msg.name), color: this.cleanColor(msg.color) });
            conn.send({ t: 'welcome', pid, roster: this.rosterList(), hideMap: this.hideMap });
            this.toAll({ t: 'roster', list: this.rosterList() }, pid);
            this.cb.onRoster && this.cb.onRoster();
            this.cb.onPlayerJoined && this.cb.onPlayerJoined(pid);
          } else if (conn.pid !== undefined) {
            this.seen.set(conn.pid, performance.now());
            this.cb.onHostMsg && this.cb.onHostMsg(conn.pid, msg);
          }
        });
        const gone = () => this.dropConn(conn);
        conn.on('close', gone);
        conn.on('error', gone);
      });
      peer.on('disconnected', () => { if (!this.left) { try { peer.reconnect(); } catch (e) {} } });
      this.timer = setInterval(() => {
        const now = performance.now();
        for (const [pid, c] of Array.from(this.conns)) {
          if (now - (this.seen.get(pid) || now) > 8000) this.dropConn(c);
        }
      }, 1500);
    },

    dropConn(conn) {
      const pid = conn.pid;
      if (pid === undefined || this.conns.get(pid) !== conn) return;
      this.conns.delete(pid); this.seen.delete(pid);
      this.cb.onPlayerLeft && this.cb.onPlayerLeft(pid);
      this.roster.delete(pid);
      try { conn.close(); } catch (e) {}
      this.toAll({ t: 'roster', list: this.rosterList() });
      this.cb.onRoster && this.cb.onRoster();
    },

    toAll(msg, exceptPid) {
      for (const [pid, c] of this.conns) {
        if (pid === exceptPid || !c.open) continue;
        try { c.send(msg); } catch (e) {}
      }
    },
    toPid(pid, msg) {
      const c = this.conns.get(pid);
      if (c && c.open) { try { c.send(msg); } catch (e) {} }
    },

    /* ---------- GUEST ---------- */
    joinRoom(code, info) {
      this.left = false; this.hideMap = false;
      return new Promise((resolve, reject) => {
        let done = false;
        const peer = new Peer({ debug: 0 });
        this.peer = peer;
        const fail = m => {
          if (done) return;
          done = true; clearTimeout(timer);
          try { peer.destroy(); } catch (e) {}
          this.peer = null; this.hostConn = null;
          reject(new Error(m));
        };
        const timer = setTimeout(() => fail('Connection timed out. Is the code right and the host still online?'), 14000);
        peer.on('error', err => {
          if (!done) fail(err.type === 'peer-unavailable' ? 'Room not found – check the code.' : 'Network error (' + err.type + ')');
          else console.warn('peer error', err);
        });
        peer.on('open', () => {
          const conn = peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
          this.hostConn = conn;
          conn.on('open', () => conn.send({ t: 'hello', name: info.name, color: info.color }));
          conn.on('data', msg => {
            if (!msg || typeof msg !== 'object') return;
            this.lastHostMsg = performance.now();
            if (msg.t === 'welcome') {
              if (done) return;
              done = true; clearTimeout(timer);
              this.isHost = false; this.joined = true; this.myPid = msg.pid; this.room = code;
              this.hideMap = !!msg.hideMap;
              this.setRoster(msg.roster);
              this.startGuestBeat();
              resolve();
            } else if (msg.t === 'full') {
              fail('This room is full (' + MAX_PLAYERS + '/' + MAX_PLAYERS + ' players).');
            } else if (msg.t === 'roster') {
              this.setRoster(msg.list);
              this.cb.onRoster && this.cb.onRoster();
            } else {
              this.cb.onGuestMsg && this.cb.onGuestMsg(msg);
            }
          });
          conn.on('close', () => {
            if (this.joined && !this.left) this.hostLost();
            else if (!done) fail('Could not connect to that room.');
          });
          conn.on('error', () => { if (!done) fail('Could not connect to that room.'); });
        });
      });
    },

    startGuestBeat() {
      this.lastHostMsg = performance.now();
      this.timer = setInterval(() => {
        if (!this.left && performance.now() - this.lastHostMsg > 9000) this.hostLost();
      }, 2000);
    },
    hostLost() {
      if (this.left) return;
      this.left = true;
      clearInterval(this.timer);
      this.cb.onHostLost && this.cb.onHostLost();
    },
    sendHost(msg) {
      const c = this.hostConn;
      if (c && c.open) { try { c.send(msg); } catch (e) {} }
    },
    leave() {
      this.left = true;
      clearInterval(this.timer);
      try { this.peer && this.peer.destroy(); } catch (e) {}
    }
  });
})();
