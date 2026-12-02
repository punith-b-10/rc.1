// DOM HUD: status chips, rotating round minimap, curved speed bar, nitro ring, toasts, overlays.
const $ = (id) => document.getElementById(id);
export const fmt = (t) => {
  if (!isFinite(t) || t <= 0) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0');
};
const fmtLeft = (t) => {
  t = Math.max(0, Math.ceil(t));
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
};
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const MM = 100;        // minimap CSS size (px)
const MM_SCALE = 0.34; // minimap px per metre

export class HUD {
  constructor() {
    const ids = ['hud', 'h-pos', 'h-lap', 'h-time', 'h-left', 'h-laptime', 'h-bestlap', 'h-score',
      'drift', 'd-points', 'd-mult', 'd-bar', 'h-cam', 'speedo', 'minimap', 'mm', 'msg', 'toasts', 'countdown',
      'speedfx', 'touch', 'r-title', 'r-reason', 'r-pos', 'r-score', 'r-bestdrift', 'r-time', 'r-bestlap', 'r-record',
      'best-score', 'loading', 'load-bar', 'load-text', 'err', 'err-text', 'nitro', 'gas-pct', 't-accel', 'btn-sound'];
    this.e = {};
    ids.forEach((id) => (this.e[id] = $(id)));
    this.cache = {};
    this.sctx = this.e.speedo.getContext('2d');
    this.mctx = this.e.minimap.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.e.speedo.width = 300 * this.dpr; this.e.speedo.height = 112 * this.dpr;
    this.e.minimap.width = this.e.minimap.height = MM * this.dpr;
    this.lastGauge = 0; this.lastMap = 0;
    this.msgTimer = 0;
    this.td = null;
  }

  set(id, v) {
    if (this.cache[id] !== v) { this.cache[id] = v; this.e[id].textContent = v; }
  }

  show(on) { this.e.hud.classList.toggle('hidden', !on); }
  overlay(name) {
    for (const n of ['menu', 'garage', 'pause', 'results', 'how']) $(n).classList.toggle('hidden', n !== name);
  }
  showTouch(on) { this.e.touch.classList.toggle('hidden', !on); }
  setMuted(m) { this.e['btn-sound'].classList.toggle('muted', m); }

  setTrack(td) { this.td = td; }

  toast(text, cls = '', ms = 1600) {
    const d = document.createElement('div');
    d.className = 'toast ' + cls; d.textContent = text;
    this.e.toasts.appendChild(d);
    while (this.e.toasts.children.length > 3) this.e.toasts.firstChild.remove();
    setTimeout(() => d.classList.add('out'), ms - 300);
    setTimeout(() => d.remove(), ms);
  }
  message(text, ms = 1500) {
    this.e.msg.textContent = text; this.e.msg.classList.toggle('hidden', !text); this.msgTimer = ms / 1000;
  }
  countdown(text) {
    const el = this.e.countdown;
    el.classList.toggle('hidden', !text);
    if (text) { el.textContent = text; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
  tickMsg(dt) { if (this.msgTimer > 0) { this.msgTimer -= dt; if (this.msgTimer <= 0) this.e.msg.classList.add('hidden'); } }

  setLoading(p, text) {
    this.e['load-bar'].style.width = Math.round(p * 100) + '%';
    if (text) this.e['load-text'].textContent = text;
  }
  hideLoading() { this.e.loading.classList.add('hidden'); }
  error(text) { this.e['err-text'].textContent = text; this.e.err.classList.remove('hidden'); this.e.loading.classList.add('hidden'); }

  /** Flash the position readout green (gained) or red (lost). */
  posFlash(up) {
    const el = this.e['h-pos'];
    el.classList.remove('flash-up', 'flash-down');
    void el.offsetWidth;
    el.classList.add(up ? 'flash-up' : 'flash-down');
  }

  update(s, now) {
    this.set('h-pos', `${s.pos}/${s.total}`);
    this.set('h-lap', `${s.lap}/${s.laps}`);
    this.set('h-time', fmt(s.time).replace(/^--:--\.--$/, '00:00.00'));
    this.set('h-left', fmtLeft(s.timeLeft));
    this.set('h-laptime', fmt(s.lapTime).replace(/^--:--\.--$/, '00:00.00'));
    this.set('h-bestlap', fmt(s.bestLap));
    this.set('h-score', String(Math.floor(s.score)).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
    this.set('h-cam', s.camName);
    const gp = Math.round(s.gas);
    this.set('gas-pct', String(gp));
    if (this.cache.gasP !== gp) { this.cache.gasP = gp; this.e.nitro.style.setProperty('--p', gp + '%'); }
    const ready = s.gas >= 12 && !s.boosting;
    this.e.nitro.classList.toggle('ready', ready);
    this.e.nitro.classList.toggle('boosting', !!s.boosting);
    this.e['t-accel'].classList.toggle('ready', ready);
    // drift combo
    const dr = this.e.drift;
    const show = s.pending > 1;
    dr.classList.toggle('hidden', !show);
    if (show) {
      this.set('d-points', '+' + Math.floor(s.pending));
      this.set('d-mult', '×' + s.mult);
      this.e['d-bar'].style.width = Math.round(s.grace * 100) + '%';
      dr.classList.toggle('live', s.drifting);
    }
    this.e.speedfx.style.opacity = Math.max(s.boosting ? 0.5 : 0, Math.min(0.55, (s.speed - 38) / 45)).toFixed(2);
    const lp = Math.round(s.lapFrac * 100);
    if (this.cache.lapP !== lp) { this.cache.lapP = lp; this.e.mm.style.setProperty('--p', lp + '%'); }
    this.tickMsg(0);
    if (now - this.lastGauge > 33) { this.lastGauge = now; this.drawGauge(s); }
    if (now - this.lastMap > 50) { this.lastMap = now; this.drawMap(s); }
  }

  /** Curved speed bar + big KM/H number + gear, like a mobile racing HUD. */
  drawGauge(s) {
    const g = this.sctx, D = this.dpr;
    g.clearRect(0, 0, 300 * D, 112 * D);
    g.save(); g.scale(D, D);
    // dark base plate
    g.beginPath(); g.moveTo(34, 108); g.lineTo(266, 108); g.lineTo(246, 54); g.lineTo(54, 54); g.closePath();
    g.fillStyle = 'rgba(8,10,20,0.62)'; g.fill();
    // arc
    const cx = 150, cy = 168, r = 118, a0 = Math.PI * 1.17, a1 = Math.PI * 1.83;
    g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy, r, a0, a1); g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 9; g.stroke();
    const f = Math.max(0, Math.min(1, s.speed / 88));
    if (f > 0.01) {
      const grd = g.createLinearGradient(40, 0, 260, 0);
      if (s.boosting) { grd.addColorStop(0, '#2d7bff'); grd.addColorStop(1, '#bfe9ff'); }
      else { grd.addColorStop(0, '#00c8ff'); grd.addColorStop(0.7, '#27f0d0'); grd.addColorStop(1, f > 0.85 ? '#ff4d6a' : '#7dffb0'); }
      g.beginPath(); g.arc(cx, cy, r, a0, a0 + (a1 - a0) * f); g.strokeStyle = grd; g.lineWidth = 9;
      g.shadowColor = s.boosting ? '#4da6ff' : '#00e5ff'; g.shadowBlur = 12; g.stroke(); g.shadowBlur = 0;
    }
    g.textAlign = 'center'; g.fillStyle = '#fff';
    g.font = '900 52px Orbitron, system-ui, sans-serif';
    g.fillText(String(Math.round(s.speed * 3.6)), cx - 14, 88);
    g.font = '700 15px Rajdhani, system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.78)'; g.textAlign = 'left';
    g.fillText('KM/H', cx + 52, 88);
    g.textAlign = 'center';
    g.font = '900 15px Orbitron, system-ui, sans-serif';
    g.fillStyle = s.rpm > 7600 ? '#ff4d6a' : '#ffb020';
    g.fillText(s.gear === -1 ? 'R' : 'G' + s.gear, 66, 98);
    g.restore();
  }

  /** Rotating (heading-up) round minimap showing the nearby road, rivals and gas pickups. */
  drawMap(s) {
    const td = this.td;
    if (!td) return;
    const g = this.mctx, D = this.dpr, S = MM * D, c = S / 2, sc = MM_SCALE * D;
    const sh = Math.sin(s.heading), ch = Math.cos(s.heading);
    const tx = (x, z) => { const dx = x - s.px, dz = z - s.pz; return [c + (-dx * ch + dz * sh) * sc, c - (dx * sh + dz * ch) * sc]; };
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath(); g.arc(c, c, c - 1, 0, 6.283); g.clip();
    g.fillStyle = 'rgba(14,18,32,0.88)'; g.fillRect(0, 0, S, S);
    // road
    const lim = S * 0.9;
    const path = () => {
      g.beginPath();
      let pen = false;
      for (let i = 0; i <= td.N; i += 2) {
        const j = i % td.N;
        const [x, y] = tx(td.px[j], td.pz[j]);
        if (Math.abs(x - c) > lim || Math.abs(y - c) > lim) { pen = false; continue; }
        if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; }
      }
    };
    g.lineJoin = 'round'; g.lineCap = 'round';
    path(); g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 10 * D; g.stroke();
    path(); g.strokeStyle = '#d7deec'; g.lineWidth = 6.5 * D; g.stroke();
    // pickups + rivals
    for (const p of s.pickups || []) {
      const [x, y] = tx(p.x, p.z);
      if (Math.hypot(x - c, y - c) > c) continue;
      g.fillStyle = '#9dff3b'; g.beginPath(); g.arc(x, y, 3 * D, 0, 6.283); g.fill();
    }
    for (const a of s.cars) {
      const [x, y] = tx(a.x, a.z);
      if (Math.hypot(x - c, y - c) > c - 2) continue;
      g.fillStyle = hex(a.color); g.strokeStyle = '#0b0d16'; g.lineWidth = 1.5 * D;
      g.beginPath(); g.arc(x, y, 3.6 * D, 0, 6.283); g.fill(); g.stroke();
    }
    // player arrow
    g.fillStyle = '#fff'; g.strokeStyle = '#ff2457'; g.lineWidth = 1.5 * D;
    g.beginPath(); g.moveTo(c, c - 7 * D); g.lineTo(c + 5 * D, c + 6 * D); g.lineTo(c, c + 3 * D); g.lineTo(c - 5 * D, c + 6 * D); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  showResults(r) {
    this.set('r-title', r.title);
    this.set('r-reason', r.reason);
    this.set('r-pos', r.pos);
    this.set('r-score', r.score);
    this.set('r-bestdrift', r.bestDrift);
    this.set('r-time', r.time);
    this.set('r-bestlap', r.bestLap);
    this.e['r-record'].classList.toggle('hidden', !r.record);
    this.overlay('results');
  }
}
