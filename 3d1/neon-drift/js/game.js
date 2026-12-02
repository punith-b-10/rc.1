// Game orchestration: scene setup, quality tiers, race state machine, collisions, drift scoring, effects.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CFG } from './config.js';
import { CarPhysics, DEFAULT_CAR } from './physics.js';
import { TrackData } from './trackData.js';
import { buildTrackMeshes } from './trackMesh.js';
import { buildScenery } from './scenery.js';
import { buildCar, updateCarVisual, disposeCar } from './carModel.js';
import { CARS, AI_NAMES } from './cars.js';
import { Pickups } from './pickups.js';
import { ParticleSystem, SkidMarks } from './effects.js';
import { glowTexture, smokeTexture, sparkTexture } from './textures.js';
import { CameraRig, CAM_NAMES, angDiff } from './camera.js';
import { AICar } from './ai.js';
import { fmt } from './hud.js';

export const QUALITY = {
  high: { pr: 2, bloom: true, msaa: 4, shadow: 2048, smoke: 1 },
  medium: { pr: 1.5, bloom: true, msaa: 0, shadow: 1024, smoke: 0.7 },
  low: { pr: 1, bloom: false, msaa: 0, shadow: 1024, smoke: 0.45 },
};

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const GRID_GAP = 9, PLAYER_SLOT = 3;

export class Game {
  constructor({ canvas, hud, audio, input, quality }) {
    this.canvas = canvas; this.hud = hud; this.audio = audio; this.input = input;
    this.qualityName = quality;
    this.state = 'loading';
    this.last = 0; this.time = 0;
    this.qq = {}; this.hint = -1;
    this.resScale = 1; this.fpsAcc = 0; this.fpsN = 0; this.goodStreak = 0;
    this.bestScore = 0;
    this.smokeAcc = 0;
    this.impactCd = 0; this.finishTimer = 0; this.goTimer = 0;
    this.gas = 0; this.boosting = false; this.carIndex = 0; this.rank = 1; this.hintCount = 0;
  }

  // ---------------------------------------------------------------- setup
  async init(progress) {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas, antialias: true, powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = CFG.light.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x1f0a29, 0.0019);
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.1, 3500);
    this.rig = new CameraRig(this.camera);

    progress(0.08, 'Lighting the night…');
    await nextFrame();
    this.env = this._makeEnv();
    const L = CFG.light;
    this.scene.add(new THREE.HemisphereLight(0x8aa4ff, 0x1a1030, L.hemi));
    this.moon = new THREE.DirectionalLight(0x9bb7ff, L.moon);
    this.moon.castShadow = true;
    const sc = this.moon.shadow.camera;
    sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 300;
    this.moon.shadow.bias = -0.0004; this.moon.shadow.normalBias = 0.05;
    this.scene.add(this.moon, this.moon.target);

    progress(0.22, 'Laying asphalt…');
    await nextFrame();
    this.td = new TrackData(CFG);
    this.scene.add(buildTrackMeshes(this.td, this.env, this.maxAniso));

    progress(0.45, 'Raising the skyline…');
    await nextFrame();
    this.scenery = buildScenery(this.td, this.maxAniso);
    this.scene.add(this.scenery.group);

    progress(0.65, 'Tuning engines…');
    await nextFrame();
    this.car = new CarPhysics();
    this.ais = [];
    this.playerBuilt = null;

    progress(0.82, 'Warming up the tyres…');
    await nextFrame();
    this.smoke = new ParticleSystem({ max: 260, texture: smokeTexture(), color: 0xd4d8e2, drag: 1.4 });
    this.sparks = new ParticleSystem({ max: 140, texture: sparkTexture(), color: 0xffa040, additive: true, gravity: -14, drag: 0.4 });
    this.skids = new SkidMarks(1500);
    this.flame = new ParticleSystem({ max: 120, texture: glowTexture(), color: 0x66b8ff, additive: true, drag: 2.5 });
    this.pickups = new Pickups(this.td);
    this.scene.add(this.smoke.points, this.sparks.points, this.flame.points, this.skids.mesh, this.pickups.group);
    let saved = 0;
    try { saved = Number(JSON.parse(localStorage.getItem('neondrift.car') ?? '0')) || 0; } catch { saved = 0; }
    this.setPlayerCar(saved, false);

    this.hud.setTrack(this.td);
    try { this.bestScore = Number(JSON.parse(localStorage.getItem('neondrift.best') ?? '0')) || 0; } catch { this.bestScore = 0; }
    this.hud.set('best-score', this.bestScore.toLocaleString());

    this.applyQuality(this.qualityName);
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.state === 'racing' || this.state === 'countdown')) this.pause();
    });

    this.resetRace();
    this.state = 'menu';
    this.rig.setMode(4);
    this.renderer.compile(this.scene, this.camera);
    progress(1, 'Ready');
    await nextFrame();
    this.last = performance.now();
    requestAnimationFrame(this._loop);
  }

  _makeEnv() {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(
      new THREE.SphereGeometry(50, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `varying vec3 vP; void main(){ float h=normalize(vP).y;
          vec3 c=mix(vec3(0.45,0.10,0.45),vec3(0.02,0.03,0.09),smoothstep(0.0,0.6,h));
          c=mix(c,vec3(0.03,0.02,0.05),smoothstep(0.0,-0.3,h)); gl_FragColor=vec4(c,1.0);}`,
      }),
    ));
    const strip = (col, k, w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) }));
      m.position.set(x, y, z); s.add(m);
    };
    strip(0xffffff, 6, 30, 1, 3, 0, 40, 0);
    strip(0x00e5ff, 7, 3, 1, 40, -25, 25, 0);
    strip(0xff2bd6, 7, 3, 1, 40, 25, 22, 5);
    strip(0xffa050, 5, 20, 1, 2, 0, 12, -40);
    strip(0xffffff, 4, 2, 10, 2, 38, 8, 20);
    const pm = new THREE.PMREMGenerator(this.renderer);
    const tex = pm.fromScene(s, 0.02).texture;
    pm.dispose();
    return tex;
  }

  applyQuality(name) {
    const q = QUALITY[name] || QUALITY.medium;
    this.qualityName = name; this.qual = q;
    this.basePR = Math.min(window.devicePixelRatio || 1, q.pr);
    this.resScale = 1;
    const sh = this.moon.shadow;
    sh.mapSize.set(q.shadow, q.shadow);
    if (sh.map) { sh.map.dispose(); sh.map = null; }
    this._buildComposer();
    this.resize();
  }

  _buildComposer() {
    if (this.composer) { this.composer.dispose?.(); this.composer = null; }
    const q = this.qual;
    if (!q.bloom) return;
    const w = window.innerWidth, h = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: q.msaa });
    const comp = new EffectComposer(this.renderer, rt);
    comp.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.6, 0.55, 0.85);
    comp.addPass(this.bloom);
    comp.addPass(new OutputPass());
    this.composer = comp;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.w = w; this.h = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._applyPR();
  }

  _applyPR() {
    const pr = this.basePR * this.resScale;
    this.pr = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.w, this.h, false);
    if (this.composer) { this.composer.setPixelRatio(pr); this.composer.setSize(this.w, this.h); }
  }

  _adapt(dt) {
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc < 1.5) return;
    const fps = this.fpsN / this.fpsAcc;
    this.fpsAcc = 0; this.fpsN = 0;
    if (fps < 42 && this.resScale > 0.6) { this.resScale = Math.max(0.6, this.resScale * 0.85); this.goodStreak = 0; this._applyPR(); }
    else if (fps > 57) {
      if (++this.goodStreak >= 4 && this.resScale < 1) { this.resScale = Math.min(1, this.resScale * 1.1); this.goodStreak = 0; this._applyPR(); }
    } else this.goodStreak = 0;
  }

  // ---------------------------------------------------------------- race control
  _gridPose(slot) {
    const s = -(4 + slot * GRID_GAP);
    const lat = slot % 2 ? 3.5 : -3.5;
    return { s, lat };
  }

  resetRace() {
    const td = this.td, pt = {};
    const pose = this._gridPose(PLAYER_SLOT);
    td.at(pose.s, pt);
    this.car.reset(pt.x + pt.nx * pose.lat, pt.z + pt.nz * pose.lat, Math.atan2(pt.tx, pt.tz));
    let slot = 0;
    for (const ai of this.ais) {
      if (slot === PLAYER_SLOT) slot++;
      const p = this._gridPose(slot++);
      ai.reset(p.s, p.lat);
    }
    this.hint = -1;
    td.query(this.car.x, this.car.z, -1, this.qq);
    this.hint = this.qq.idx;
    this.prevProg = this.qq.prog;
    this.total = pose.s / td.ds;
    this.maxLap = -1; this.raceTime = 0; this.lapStart = 0; this.lapTime = 0; this.bestLap = 0;
    this.score = 0; this.bestDrift = 0;
    this.dr = { pending: 0, mult: 1, chain: 0, grace: 0, active: false };
    this.stuckT = 0; this.wrongT = 0; this.impactCd = 0;
    this.aiFinished = 0; this.playerRank = 1;
    this.gas = 0; this.boosting = false; this.hintCount = 0;
    this.pickups.reset(); this.flame.clear();
    for (const ai of this.ais) ai.ahead = ai.s > pose.s;
    this.rank = 1 + this.ais.filter((a) => a.ahead).length;
    this.skids.clear(); this.smoke.clear(); this.sparks.clear();
    this.rig.snap();
    this.rig.intro = 0;
    this._syncMeshes(0.016);
  }

  startRace() {
    this.audio.duck(false);
    this.resetRace();
    this.state = 'countdown';
    this.cdTimer = 3.0; this.cdShown = null; this.fakeRpm = 1000;
    this.rig.setMode(this.userCam ?? 0);
    this.rig.intro = Math.PI * 0.95;
    this.hud.overlay(null);
    this.hud.show(true);
    this.hud.showTouch(this.touchUI);
    this.hud.countdown('');
    this.hud.message('');
  }

  restart() {
    if (this.state === 'menu' || this.state === 'loading') return;
    this.startRace();
  }

  pause() {
    if (this.state !== 'racing' && this.state !== 'countdown') return;
    this.prevState = this.state;
    this.state = 'paused';
    this.audio.duck(true);
    this.hud.overlay('pause');
    this.input.releaseTouch();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = this.prevState;
    this.audio.duck(false);
    this.hud.overlay(null);
    this.last = performance.now();
  }

  togglePause() { this.state === 'paused' ? this.resume() : this.pause(); }

  quitToMenu() {
    this.audio.duck(true);
    this.resetRace();
    this.state = 'menu';
    this.rig.setMode(4);
    this.hud.show(false); this.hud.showTouch(false);
    this.hud.countdown(''); this.hud.message('');
    this.hud.overlay('menu');
  }

  // ---------------------------------------------------------------- garage, gas & boost
  setPlayerCar(i, persist = true) {
    i = ((i % CARS.length) + CARS.length) % CARS.length;
    this.carIndex = i;
    if (this.playerBuilt) { this.scene.remove(this.playerBuilt.group); disposeCar(this.playerBuilt); }
    this.playerBuilt = buildCar({ def: CARS[i], env: this.env, detail: true, headlight: true, spotIntensity: CFG.light.headlight });
    this.scene.add(this.playerBuilt.group);
    this.car.p = { ...DEFAULT_CAR, ...CARS[i].phys };
    this._buildAIs();
    this.resetRace();
    if (persist) { try { localStorage.setItem('neondrift.car', JSON.stringify(i)); } catch { /* ignore */ } }
  }

  _buildAIs() {
    for (const a of this.ais) { this.scene.remove(a.built.group); disposeCar(a.built); }
    this.ais = [];
    const n = Math.min(CFG.aiCount, CARS.length - 1);
    for (let i = 0; i < n; i++) {
      const def = CARS[(this.carIndex + 1 + i) % CARS.length];
      const built = buildCar({ def, env: this.env, detail: false });
      this.scene.add(built.group);
      built.group.visible = !this.garage;
      this.ais.push(new AICar(this.td, built, {
        s: 0, lat: 0, color: def.color, name: AI_NAMES[i % AI_NAMES.length],
        skill: 0.66 + (i / Math.max(1, n - 1)) * 0.14 + Math.random() * 0.03,
        vmax: 37 + i * 2.4 + Math.random() * 2,
      }));
    }
  }

  /** Garage view: close-up orbit with the rivals hidden. */
  setGarage(on) {
    this.garage = on;
    this.rig.closeup = on;
    for (const a of this.ais) a.built.group.visible = !on;
  }

  /** Called on a double-tap of the accelerator, or the nitro button. */
  tryBoost() {
    if (this.state !== 'racing' || this.boosting) return;
    if (this.gas < CFG.boost.minGas) { this.hud.toast('NEED GAS: COLLECT THE GREEN PICKUPS', 'warn', 1400); return; }
    this.boosting = true;
    this.audio.boost();
    this.rig.shake(0.5);
    this.hud.toast('BOOST!', 'combo', 900);
  }

  _endBoost(empty) {
    this.boosting = false;
    if (empty) { this.gas = 0; this.hud.toast('GAS EMPTY', 'warn', 1000); }
  }

  _gotGas() {
    this.gas = Math.min(CFG.boost.maxGas, this.gas + CFG.pickups.gas);
    this.audio.pickup();
    this.hud.toast(`+${CFG.pickups.gas} GAS`, 'good', 1000);
    if (this.hintCount++ < 2) this.hud.toast('DOUBLE-TAP ACCEL TO BOOST', 'warn', 2600);
  }

  cycleCamera() {
    const name = this.rig.cycle();
    this.userCam = this.rig.mode;
    this.hud.toast('CAMERA: ' + name.toUpperCase(), '', 1000);
  }
  setCamera(i) {
    if (i < 0 || i >= CAM_NAMES.length) return;
    this.rig.setMode(i); this.userCam = i;
    this.hud.toast('CAMERA: ' + CAM_NAMES[i].toUpperCase(), '', 1000);
  }

  recover(auto = false) {
    if (this.state !== 'racing') return;
    const td = this.td, c = this.car;
    td.query(c.x, c.z, -1, this.qq);
    const p = td.at(this.qq.idx * td.ds, {});
    c.reset(p.x, p.z, Math.atan2(p.tx, p.tz));
    this.hint = -1;
    td.query(c.x, c.z, -1, this.qq);
    this.hint = this.qq.idx; this.prevProg = this.qq.prog;
    this._loseCombo(false);
    this.rig.snap();
    this.hud.toast(auto ? 'AUTO RECOVERY' : 'RECOVERED', 'warn', 1400);
  }

  // ---------------------------------------------------------------- main loop
  _loop = (t) => {
    requestAnimationFrame(this._loop);
    const dt = clamp((t - this.last) / 1000, 0.001, 0.05);
    this.last = t;
    this.time += dt;
    if (this.state !== 'paused') this._step(dt, t);
    if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    if (this.state === 'racing' || this.state === 'menu') this._adapt(dt);
  };

  _step(dt, now) {
    const st = this.state, td = this.td, car = this.car;
    const racing = st === 'racing';
    const raw = this.input.read();
    const ci = racing ? raw
      : st === 'finished' ? { steer: 0, throttle: 0, brake: 0.7, handbrake: false }
        : { steer: 0, throttle: 0, brake: 0, handbrake: false };
    this.impactCd -= dt;
    if (racing) {
      if (this.boosting && (this.gas <= 0 || raw.brake > 0)) this._endBoost(this.gas <= 0);
      if (this.boosting) { this.gas = Math.max(0, this.gas - CFG.boost.drain * dt); ci.throttle = 1; ci.boost = true; }
    } else if (this.boosting) this.boosting = false;

    if (st === 'countdown') this._countdown(dt, raw);
    if (this.goTimer > 0) { this.goTimer -= dt; if (this.goTimer <= 0) this.hud.countdown(''); }

    // physics
    const sub = dt > 1 / 50 ? 2 : 1;
    for (let i = 0; i < sub; i++) car.update(dt / sub, ci);

    // track queries, walls
    td.query(car.x, car.z, this.hint, this.qq);
    this.hint = this.qq.idx;
    this._walls(this.qq, dt);
    this.pickups.update(dt, this.camera);
    if (racing && this.pickups.collect(car.x, car.z) >= 0) this._gotGas();

    // progress / laps
    const N = td.N;
    let delta = this.qq.prog - this.prevProg;
    if (delta > N / 2) delta -= N; else if (delta < -N / 2) delta += N;
    this.total += delta; this.prevProg = this.qq.prog;
    const playerS = this.total * td.ds;
    if (racing) {
      this.raceTime += dt;
      const lapIdx = Math.floor(this.total / N);
      if (lapIdx > this.maxLap) {
        this.maxLap = lapIdx;
        if (lapIdx >= 1) {
          const lt = this.raceTime - this.lapStart;
          this.lapStart = this.raceTime;
          const isBest = !this.bestLap || lt < this.bestLap;
          if (isBest) this.bestLap = lt;
          this.lapTime = 0;
          this.audio.chime();
          if (lapIdx >= CFG.laps) this._finish('FINISH');
          else this.hud.toast(`LAP ${lapIdx} • ${fmt(lt)}${isBest ? ' • BEST' : ''}`, 'good', 2200);
        }
      }
      if (st === 'racing') {
        this.lapTime = this.raceTime - this.lapStart;
        if (this.raceTime >= CFG.timeLimit) this._finish('TIME UP');
      }
    }

    // AI
    const traffic = [{ s: playerS, lat: this.qq.d, speed: Math.max(0, car.vF), isPlayer: true }, ...this.ais];
    for (const ai of this.ais) {
      const dp = ai.s - playerS;
      ai.rb = dp > 250 ? 0.9 : dp < -200 ? 1.05 : 1;
      ai.seek = null;
      if (ai.greedy && racing) {
        for (const it of this.pickups.items) {
          if (!it.active) continue;
          const gap = (((it.s - ai.s) % td.length) + td.length) % td.length;
          if (gap > 8 && gap < 48 && Math.abs(it.lat - ai.lat) < 9) { ai.seek = it.lat; break; }
        }
      }
      ai.update(dt, traffic, racing || st === 'finished');
      if (racing && this.pickups.collect(ai.x, ai.z) >= 0) ai.boostT = 3.5;
      if (!ai.finished && ai.s >= CFG.laps * td.length) { ai.finished = true; ai.finishTime = this.raceTime; this.aiFinished++; }
      ai.syncMesh(dt);
    }
    if (racing) this._aiCollisions();
    this._updateRank(playerS, racing);

    // wrong way / stuck
    if (racing) {
      const dot = car.vx * td.tx[this.qq.idx] + car.vz * td.tz[this.qq.idx];
      this.wrongT = dot < -4 ? this.wrongT + dt : 0;
      if (this.wrongT > 1.5) this.hud.message('WRONG WAY', 400);
      this.stuckT = car.speed < 1.2 && ci.throttle > 0 ? this.stuckT + dt : 0;
      if (this.stuckT > 3.5) { this.stuckT = 0; this.recover(true); }
      this._drift(dt);
    }

    this._effects(dt);
    this._syncMeshes(dt);
    this._lights();

    // camera
    const forced = st === 'menu' || st === 'finished' ? 4 : undefined;
    this.rig.update(dt, car, forced);
    this.scenery.update(this.camera);
    const fovRad = (this.camera.fov * Math.PI) / 360;
    const scale = (this.h * this.pr) / (2 * Math.tan(fovRad));
    this.smoke.setScale(scale); this.sparks.setScale(scale); this.flame.setScale(scale);
    this.smoke.update(dt); this.sparks.update(dt); this.flame.update(dt); this.skids.flush();
    // headlight spot only matters on track
    if (this.playerBuilt.spot) this.playerBuilt.spot.intensity = st === 'menu' ? 0 : CFG.light.headlight;

    // audio
    const audible = st === 'racing' || st === 'countdown' || st === 'finished';
    const rpm = st === 'countdown' ? this.fakeRpm : car.rpm;
    this.audio.updateEngine(rpm, st === 'countdown' ? raw.throttle : car.throttle, car.speed, audible, this.boosting);
    this.audio.updateTire(audible ? car.skid : 0, car.speed);

    // finished → results
    if (st === 'finished') {
      this.finishTimer -= dt;
      if (this.finishTimer <= 0 && !this.resultsShown) { this.resultsShown = true; this._showResults(); }
    }

    if (st !== 'menu') this._hud(now, playerS);
  }

  _countdown(dt, raw) {
    this.cdTimer -= dt;
    this.fakeRpm += ((raw.throttle ? 5200 : 1000) - this.fakeRpm) * Math.min(1, 6 * dt);
    const n = Math.ceil(this.cdTimer);
    if (this.cdTimer <= 0) {
      this.state = 'racing';
      this.hud.countdown('GO!'); this.goTimer = 0.9;
      this.audio.beep(880, 0.5, 0.3);
      this.raceTime = 0; this.lapStart = 0;
    } else if (n !== this.cdShown) {
      this.cdShown = n;
      this.hud.countdown(String(n));
      this.audio.beep(440, 0.2, 0.25);
    }
  }

  // ---------------------------------------------------------------- collisions
  _walls(q, dt) {
    const td = this.td, car = this.car, lim = CFG.road.limit, i = q.idx;
    if (Math.abs(q.d) <= lim) return;
    const sgn = Math.sign(q.d), over = Math.abs(q.d) - lim;
    const nx = td.nx[i], nz = td.nz[i];
    car.x -= nx * sgn * over; car.z -= nz * sgn * over;
    const vn = car.vx * nx + car.vz * nz;
    const cx = car.x + nx * sgn * 1.1, cz = car.z + nz * sgn * 1.1;
    if (vn * sgn > 0) {
      const impact = Math.abs(vn);
      car.vx -= 1.25 * vn * nx; car.vz -= 1.25 * vn * nz;
      car.vx *= 0.9; car.vz *= 0.9;
      const hd = angDiff(Math.atan2(td.tx[i], td.tz[i]), car.heading);
      if (Math.abs(hd) < Math.PI / 2) car.heading += hd * 0.15 * Math.min(1, impact / 12);
      if (impact > 2.5) this._impact(impact, cx, cz);
    }
    if (car.speed > 6 && Math.random() < 0.8) this._sparks(cx, cz, 2, 0.6);
  }

  _aiCollisions() {
    const c = this.car;
    const sh = Math.sin(c.heading), ch = Math.cos(c.heading);
    const pc = [[c.x + sh * 1.2, c.z + ch * 1.2], [c.x - sh * 1.2, c.z - ch * 1.2]];
    for (const a of this.ais) {
      if (Math.hypot(a.x - c.x, a.z - c.z) > 6) continue;
      const ash = Math.sin(a.heading), ach = Math.cos(a.heading);
      const ac = [[a.x + ash * 1.2, a.z + ach * 1.2], [a.x - ash * 1.2, a.z - ach * 1.2]];
      for (const p of pc) for (const q of ac) {
        const dx = p[0] - q[0], dz = p[1] - q[1], d = Math.hypot(dx, dz), rr = 2.1;
        if (d >= rr || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d, pen = rr - d;
        c.x += nx * pen * 0.6; c.z += nz * pen * 0.6;
        p[0] += nx * pen * 0.6; p[1] += nz * pen * 0.6;
        a.bumpAway(-nx, -nz, pen * 0.4);
        const vn = (c.vx - a.vx) * nx + (c.vz - a.vz) * nz;
        if (vn < 0) {
          c.vx -= 0.9 * vn * nx; c.vz -= 0.9 * vn * nz;
          if (-vn > 2.5) this._impact(-vn, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
        }
      }
    }
  }

  _impact(impact, x, z) {
    if (this.impactCd > 0) return;
    this.impactCd = 0.3;
    this.rig.shake(Math.min(1, impact / 16));
    this.audio.crash(impact / 20);
    this._sparks(x, z, Math.min(24, 6 + impact), 1);
    if (this.dr.pending > 1) this._loseCombo(true);
  }

  _sparks(x, z, n, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = (2 + Math.random() * 6) * power;
      this.sparks.emit(x, 0.4 + Math.random() * 0.4, z, Math.cos(a) * v, 2 + Math.random() * 4, Math.sin(a) * v, 0.3 + Math.random() * 0.4, 0.35, 0.1, 1);
    }
  }

  // ---------------------------------------------------------------- drift scoring
  _drift(dt) {
    const d = this.dr, c = this.car;
    if (c.drifting && this.impactCd < 0.15) {
      if (!d.active) {
        d.active = true;
        if (d.grace <= 0) { d.mult = 1; d.chain = 0; d.pending = 0; }
      }
      d.grace = 1;
      d.chain += dt;
      const m = Math.min(8, 1 + Math.floor(d.chain / 1.6));
      if (m > d.mult) this.hud.toast(`DRIFT ×${m}`, 'combo', 900);
      d.mult = m;
      d.pending += c.speed * Math.min(c.slip, 1.2) * 14 * d.mult * dt;
    } else {
      d.active = false;
      if (d.grace > 0) { d.grace -= dt; if (d.grace <= 0) this._bank(); }
    }
  }

  _bank() {
    const d = this.dr;
    if (d.pending >= 1) {
      const pts = Math.floor(d.pending);
      this.score += pts;
      this.bestDrift = Math.max(this.bestDrift, pts);
      this.hud.toast(`+${pts.toLocaleString()} DRIFT`, 'score', 1800);
      this.audio.chime();
    }
    d.pending = 0; d.mult = 1; d.chain = 0; d.grace = 0;
  }

  _loseCombo(crash) {
    const d = this.dr;
    if (d.pending > 1 && crash) this.hud.toast('COMBO LOST', 'bad', 1400);
    d.pending = 0; d.mult = 1; d.chain = 0; d.grace = 0; d.active = false;
  }

  // ---------------------------------------------------------------- finish
  /** Ranks cars with a small hysteresis and announces overtakes. */
  _updateRank(playerS, notify) {
    const passed = [], lost = [];
    let rank = 1;
    for (const a of this.ais) {
      const eff = a.finished ? 1e9 : a.s;
      if (a.ahead && playerS > eff + 2.5) { a.ahead = false; passed.push(a.name); }
      else if (!a.ahead && eff > playerS + 2.5) { a.ahead = true; lost.push(a.name); }
      if (a.ahead) rank++;
    }
    this.rank = rank;
    if (!notify) return;
    if (passed.length) {
      this.hud.toast(`▲ OVERTAKE!  YOU ARE P${rank}  ·  PASSED ${passed.join(' & ')}`, 'pos', 2600);
      this.hud.posFlash(true);
      this.audio.chime();
    }
    if (lost.length) {
      this.hud.toast(`▼ P${rank}  ·  ${lost.join(' & ')} PASSED YOU`, 'bad', 1800);
      this.hud.posFlash(false);
    }
  }

  _finish(reason) {
    if (this.state !== 'racing') return;
    this._bank();
    this.state = 'finished';
    this.finishReason = reason;
    this.finishTimer = 2.2; this.resultsShown = false;
    const playerS = this.total * this.td.ds;
    this.playerRank = this.rank;
    this.hud.message(reason === 'FINISH' ? 'CHEQUERED FLAG' : 'TIME UP', 2000);
    this.hud.countdown('');
    this.input.releaseTouch();
  }

  _showResults() {
    const total = this.ais.length + 1, r = this.playerRank;
    const bonus = reason => (reason === 'FINISH' ? Math.max(0, (total - r + 1)) * 500 : 0);
    const finalScore = Math.floor(this.score + bonus(this.finishReason));
    const record = finalScore > this.bestScore;
    if (record) {
      this.bestScore = finalScore;
      try { localStorage.setItem('neondrift.best', JSON.stringify(finalScore)); } catch { /* ignore */ }
      this.hud.set('best-score', finalScore.toLocaleString());
    }
    this.audio.duck(true);
    this.hud.showTouch(false);
    this.hud.showResults({
      title: this.finishReason === 'FINISH' ? (r === 1 ? 'VICTORY' : 'RACE COMPLETE') : 'TIME UP',
      reason: this.finishReason === 'FINISH'
        ? `Finished ${r}${['st', 'nd', 'rd'][r - 1] || 'th'} of ${total} · position bonus +${bonus('FINISH').toLocaleString()}`
        : `Time limit reached · you were in P${r} of ${total}`,
      pos: `${r} / ${total}`,
      score: finalScore.toLocaleString(),
      bestDrift: Math.floor(this.bestDrift).toLocaleString(),
      time: fmt(this.raceTime),
      bestLap: fmt(this.bestLap),
      record,
    });
  }

  // ---------------------------------------------------------------- visuals
  _effects(dt) {
    const c = this.car, st = this.state;
    const active = (st === 'racing' || st === 'finished') && c.skid > 0.12 && c.speed > 4;
    const h = c.heading, sh = Math.sin(h), ch = Math.cos(h);
    const wheel = (lx, lz) => [c.x + lx * ch + lz * sh, c.z - lx * sh + lz * ch];
    if (this.boosting && st === 'racing') {
      for (const [ex, ey, ez] of this.playerBuilt.exhaust) {
        const [x, z] = wheel(ex, ez);
        for (let k = 0; k < 2; k++) {
          this.flame.emit(x, ey, z,
            -sh * (9 + Math.random() * 5) + c.vx * 0.4 + (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.8,
            -ch * (9 + Math.random() * 5) + c.vz * 0.4 + (Math.random() - 0.5) * 1.2,
            0.18 + Math.random() * 0.16, 1.5, 0.25, 0.95);
        }
      }
    }
    if (active) {
      const [x0, z0] = wheel(0.92, -1.38), [x1, z1] = wheel(-0.92, -1.38);
      this.skids.add(0, x0, z0, h, c.skid);
      this.skids.add(1, x1, z1, h, c.skid);
      this.smokeAcc += Math.min(90, 26 + c.skid * 60) * this.qual.smoke * dt;
      while (this.smokeAcc >= 1) {
        this.smokeAcc -= 1;
        const [x, z] = Math.random() < 0.5 ? [x0, z0] : [x1, z1];
        this.smoke.emit(
          x, 0.25, z,
          -c.vx * 0.12 + (Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 0.9, -c.vz * 0.12 + (Math.random() - 0.5) * 1.6,
          0.9 + Math.random() * 0.8, 1.1, 4.6 + Math.random() * 1.5, 0.45 * Math.min(1, c.skid + 0.3),
        );
      }
      if (c.slip > 0.45 && c.speed > 18 && Math.random() < 0.5) {
        const [x, z] = Math.random() < 0.5 ? [x0, z0] : [x1, z1];
        this.sparks.emit(x, 0.15, z, -c.vx * 0.2 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2, -c.vz * 0.2 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.3, 0.3, 0.08, 0.9);
      }
    } else { this.skids.breakLine(0); this.skids.breakLine(1); }
  }

  _syncMeshes(dt) {
    const c = this.car;
    updateCarVisual(this.playerBuilt, {
      x: c.x, z: c.z, heading: c.heading, vF: c.vF, steer: c.steer,
      accelLat: c.accelLat, accelLong: c.accelLong, braking: c.brake > 0.1 && c.vF > 1,
    }, dt);
    for (const a of this.ais) a.syncMesh(dt);
  }

  _lights() {
    const c = this.car;
    this.moon.target.position.set(c.x, 0, c.z);
    this.moon.position.set(c.x - 70, 110, c.z + 50);
    this.moon.target.updateMatrixWorld();
  }

  _hud(now, playerS) {
    const c = this.car, st = this.state;
    const rank = st === 'finished' ? this.playerRank : this.rank;
    const d = this.dr;
    this.hud.update({
      pos: rank, total: this.ais.length + 1,
      lap: clamp(Math.floor(this.total / this.td.N) + 1, 1, CFG.laps), laps: CFG.laps,
      time: this.raceTime, timeLeft: CFG.timeLimit - this.raceTime, lapTime: this.lapTime, bestLap: this.bestLap,
      score: this.score, bestDrift: this.bestDrift,
      pending: d.pending, mult: d.mult, grace: clamp(d.grace, 0, 1), drifting: d.active,
      speed: c.speed, rpm: c.rpm, gear: c.gear, camName: CAM_NAMES[this.rig.mode],
      px: c.x, pz: c.z, cars: this.ais.map((a) => ({ x: a.x, z: a.z, color: a.color })),
      gas: this.gas, boosting: this.boosting, pickups: this.pickups.activeList(), heading: c.heading, lapFrac: (this.total / this.td.N) % 1,
    }, now);
  }
}
