// Procedural audio: engine, tyre squeal, wind, SFX and a synthwave music loop (Web Audio, no assets).
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.musicOn = true;
    this.sfxOn = true;
    this.ducked = false;
    this.muted = false;
    this._bindLifecycle();
  }

  /** Silence everything whenever the page is hidden / backgrounded / locked, resume when it comes back. */
  _bindLifecycle() {
    const off = () => this.suspend();
    const on = () => { if (!document.hidden) this.resume(); };
    document.addEventListener('visibilitychange', () => (document.hidden ? off() : on()));
    window.addEventListener('pagehide', off);
    window.addEventListener('pageshow', on);
    document.addEventListener('freeze', off);
    document.addEventListener('resume', on);
  }

  suspend() {
    this.sleeping = true;
    if (!this.ctx) return;
    try { this.silence(); this.ctx.suspend(); } catch { /* ignore */ }
  }

  resume() {
    this.sleeping = false;
    if (!this.ctx || document.hidden) return;
    this.nextTime = this.ctx.currentTime + 0.12; // don't burst-schedule missed music steps
    try { this.ctx.resume(); } catch { /* ignore */ }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03);
  }

  init() {
    if (this.ctx) { if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume(); return; }
    if (document.hidden) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    const comp = c.createDynamicsCompressor();
    comp.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9; this.master.connect(comp);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.sfxOn ? 1 : 0; this.sfxBus.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicOn ? 0.22 : 0; this.musicBus.connect(this.master);
    // shared noise buffer
    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._initEngine();
    this._initNoiseLayers();
    this._startMusic();
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? (this.ducked ? 0.08 : 0.22) : 0, this.ctx.currentTime, 0.05);
  }
  setSfx(on) {
    this.sfxOn = on;
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
  }
  duck(on) {
    this.ducked = on;
    if (this.musicBus && this.musicOn) this.musicBus.gain.setTargetAtTime(on ? 0.08 : 0.22, this.ctx.currentTime, 0.1);
    if (on) this.silence();
  }
  silence() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engGain.gain.setTargetAtTime(0, t, 0.05);
    this.tireGain.gain.setTargetAtTime(0, t, 0.05);
    this.windGain.gain.setTargetAtTime(0, t, 0.05);
  }

  _initEngine() {
    const c = this.ctx;
    this.engGain = c.createGain(); this.engGain.gain.value = 0;
    this.engLP = c.createBiquadFilter(); this.engLP.type = 'lowpass'; this.engLP.frequency.value = 800; this.engLP.Q.value = 2;
    const sh = c.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 255) * 2 - 1; curve[i] = Math.tanh(x * 3); }
    sh.curve = curve;
    const mk = (type, g) => {
      const o = c.createOscillator(); o.type = type;
      const gn = c.createGain(); gn.gain.value = g;
      o.connect(gn); gn.connect(sh); o.start();
      return o;
    };
    this.o1 = mk('sawtooth', 0.45);
    this.o2 = mk('square', 0.16);
    this.o3 = mk('sawtooth', 0.3);
    sh.connect(this.engLP); this.engLP.connect(this.engGain); this.engGain.connect(this.sfxBus);
  }

  _initNoiseLayers() {
    const c = this.ctx;
    const loop = () => { const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.start(); return s; };
    // tyre squeal
    this.tireBP = c.createBiquadFilter(); this.tireBP.type = 'bandpass'; this.tireBP.frequency.value = 1500; this.tireBP.Q.value = 7;
    this.tireGain = c.createGain(); this.tireGain.gain.value = 0;
    loop().connect(this.tireBP); this.tireBP.connect(this.tireGain); this.tireGain.connect(this.sfxBus);
    // wind
    this.windLP = c.createBiquadFilter(); this.windLP.type = 'lowpass'; this.windLP.frequency.value = 400;
    this.windGain = c.createGain(); this.windGain.gain.value = 0;
    loop().connect(this.windLP); this.windLP.connect(this.windGain); this.windGain.connect(this.sfxBus);
  }

  updateEngine(rpm, throttle, speed, active = true, boosting = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!active) { this.silence(); return; }
    const f = (rpm / 60) * 2;
    this.o1.frequency.setTargetAtTime(f * 2, t, 0.03);
    this.o2.frequency.setTargetAtTime(f, t, 0.03);
    this.o3.frequency.setTargetAtTime(f * 2.02, t, 0.03);
    this.engLP.frequency.setTargetAtTime(500 + throttle * 1400 + rpm * 0.25 + (boosting ? 1800 : 0), t, 0.05);
    this.engGain.gain.setTargetAtTime(0.11 + 0.09 * throttle + (boosting ? 0.06 : 0), t, 0.05);
    this.windGain.gain.setTargetAtTime(Math.min(1, speed / 70) * 0.12, t, 0.1);
    this.windLP.frequency.setTargetAtTime(300 + speed * 12, t, 0.1);
  }

  updateTire(skid, speed) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tireGain.gain.setTargetAtTime(skid > 0.1 ? Math.min(1, skid) * 0.22 : 0, t, 0.05);
    this.tireBP.frequency.setTargetAtTime(1100 + speed * 14, t, 0.1);
  }

  crash(intensity = 0.5) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, i = Math.min(1, Math.max(0.15, intensity));
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    const g = c.createGain(); g.gain.setValueAtTime(0.7 * i, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    s.connect(lp); lp.connect(g); g.connect(this.sfxBus); s.start(t, Math.random()); s.stop(t + 0.4);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    const og = c.createGain(); og.gain.setValueAtTime(0.8 * i, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og); og.connect(this.sfxBus); o.start(t); o.stop(t + 0.35);
  }

  /** Nitro whoosh: rising filtered noise + saw sweep. */
  boost() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(4200, t + 0.5);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    s.connect(bp); bp.connect(g); g.connect(this.sfxBus); s.start(t, Math.random()); s.stop(t + 0.75);
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.45);
    const og = c.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.18, t + 0.1); og.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    o.connect(og); og.connect(this.sfxBus); o.start(t); o.stop(t + 0.6);
  }

  /** Gas pickup blip. */
  pickup() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    [520, 780].forEach((f, i) => {
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.16, t + i * 0.06 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.16);
      o.connect(g); g.connect(this.sfxBus); o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.2);
    });
  }

  beep(freq = 440, dur = 0.18, vol = 0.25) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'square'; o.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + dur + 0.02);
  }

  chime() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    [659.25, 987.77, 1318.5].forEach((f, i) => {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.07 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.35);
      o.connect(g); g.connect(this.sfxBus); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.4);
    });
  }

  // ---- Music: 108 bpm synthwave in A minor (Am – F – C – G) ----
  _startMusic() {
    const c = this.ctx;
    this.bpm = 108;
    this.stepDur = 60 / this.bpm / 4;
    this.nextTime = c.currentTime + 0.15;
    this.step = 0;
    this.delay = c.createDelay(1); this.delay.delayTime.value = (60 / this.bpm) * 0.75;
    const fb = c.createGain(); fb.gain.value = 0.35;
    this.delay.connect(fb); fb.connect(this.delay);
    const dg = c.createGain(); dg.gain.value = 0.5;
    this.delay.connect(dg); dg.connect(this.musicBus);
    this.roots = [110, 87.31, 130.81, 98];
    this.chords = [
      [220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66],
    ];
    this.timer = setInterval(() => this._schedule(), 30);
  }

  _schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running' || document.hidden) return;
    while (this.nextTime < c.currentTime + 0.15) {
      if (this.musicOn) this._playStep(this.step, this.nextTime);
      this.nextTime += this.stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  _noise(t, dur, hp, vol) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.musicBus); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }

  _tone(type, freq, t, dur, vol, cutoff, toDelay) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.musicBus);
    if (toDelay) g.connect(this.delay);
    o.start(t); o.stop(t + dur + 0.02);
  }

  _playStep(step, t) {
    const c = this.ctx, s = step % 16, bar = Math.floor(step / 16) % 4;
    if (s % 4 === 0) { // kick
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.14);
      const g = c.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.25);
    }
    if (s === 4 || s === 12) this._noise(t, 0.18, 1500, 0.35); // clap
    if (s % 2 === 0) this._noise(t, s % 4 === 2 ? 0.12 : 0.04, 7000, s % 4 === 2 ? 0.14 : 0.07); // hats
    const root = this.roots[bar];
    if (s % 2 === 0) this._tone('sawtooth', s % 4 === 2 ? root * 2 : root, t, 0.22, 0.28, 500, false);
    const ch = this.chords[bar];
    this._tone('sawtooth', ch[[0, 1, 2, 1][s % 4]] * 2, t, 0.16, 0.05, 2600, true);
    if (s === 0) { // pad
      for (const f of ch) {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 14;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
        const g = c.createGain(); const d = this.stepDur * 16;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045, t + 0.4); g.gain.linearRampToValueAtTime(0.0001, t + d);
        o.connect(lp); lp.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + d + 0.05);
      }
    }
  }
}
