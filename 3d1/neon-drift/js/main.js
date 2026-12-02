// Entry point: boots the game, wires menus, settings and input events.
import { Game } from './game.js';
import { HUD } from './hud.js';
import { AudioManager } from './audio.js';
import { Input } from './input.js';
import { IS_TOUCH } from './config.js';
import { CARS } from './cars.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('neondrift.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('neondrift.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
};

function detectQuality() {
  const saved = store.get('quality', null);
  if (saved) return saved;
  const mobile = IS_TOUCH || /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency || 4;
  if (mobile) return cores >= 8 ? 'medium' : 'low';
  return cores >= 8 ? 'high' : 'medium';
}

async function boot() {
  const hud = new HUD();
  const audio = new AudioManager();
  const input = new Input();
  const quality = detectQuality();

  const webgl = (() => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
  })();
  if (!webgl) { hud.error('WebGL is not available in this browser.'); return; }

  const game = new Game({ canvas: $('game'), hud, audio, input, quality });
  game.touchUI = IS_TOUCH;
  document.body.classList.toggle('touch', IS_TOUCH);
  window.__game = game; // handy for debugging in the console

  try { await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1500))]); } catch { /* ignore */ }

  try {
    await game.init((p, text) => hud.setLoading(p, text));
  } catch (err) {
    console.error(err);
    hud.error(String(err?.message || err));
    return;
  }

  // ---- settings state
  audio.musicOn = store.get('music', true);
  audio.sfxOn = store.get('sfx', true);
  const q = $('opt-quality');
  q.value = quality;
  const syncChecks = () => {
    $('opt-music').checked = $('opt-music2').checked = audio.musicOn;
    $('opt-sfx').checked = $('opt-sfx2').checked = audio.sfxOn;
  };
  syncChecks();
  const setMusic = (on) => { audio.setMusic(on); store.set('music', on); syncChecks(); };
  const setSfx = (on) => { audio.setSfx(on); store.set('sfx', on); syncChecks(); };
  q.addEventListener('change', () => { store.set('quality', q.value); game.applyQuality(q.value); });
  for (const id of ['opt-music', 'opt-music2']) $(id).addEventListener('change', (e) => setMusic(e.target.checked));
  for (const id of ['opt-sfx', 'opt-sfx2']) $(id).addEventListener('change', (e) => setSfx(e.target.checked));

  // ---- menu flow
  let howReturn = 'menu';
  const openHow = (from) => { howReturn = from; hud.overlay('how'); };
  const start = () => { audio.init(); audio.setMusic(audio.musicOn); audio.setSfx(audio.sfxOn); game.startRace(); };

  $('btn-start').onclick = start;
  $('btn-how').onclick = () => openHow('menu');
  $('btn-pause-how').onclick = () => openHow('pause');
  $('btn-how-close').onclick = () => hud.overlay(howReturn);
  $('btn-resume').onclick = () => game.resume();
  $('btn-restart').onclick = () => { game.startRace(); };
  $('btn-quit').onclick = () => game.quitToMenu();
  $('btn-again').onclick = () => game.startRace();
  $('btn-menu').onclick = () => game.quitToMenu();
  $('btn-pause').onclick = () => game.pause();

  // ---- nitro button + sound toggle
  $('nitro').addEventListener('pointerdown', (e) => { e.preventDefault(); game.tryBoost(); });
  audio.muted = store.get('muted', false);
  hud.setMuted(audio.muted);
  $('btn-sound').onclick = () => {
    audio.init();
    audio.setMuted(!audio.muted); store.set('muted', audio.muted); hud.setMuted(audio.muted);
  };

  // ---- garage
  const dots = $('g-dots');
  CARS.forEach((c, i) => {
    const d = document.createElement('i');
    d.title = c.name;
    d.onclick = () => pickCar(i);
    dots.appendChild(d);
  });
  const renderGarage = () => {
    const c = CARS[game.carIndex];
    $('g-name').textContent = c.name;
    $('g-tag').textContent = c.tag;
    $('g-desc').textContent = c.desc;
    c.stats.forEach((v, i) => { $('g-s' + i).style.width = v * 20 + '%'; });
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === game.carIndex));
    $('menu-car').textContent = c.name;
  };
  const pickCar = (i) => { game.setPlayerCar(i); renderGarage(); };
  renderGarage();
  const leaveGarage = () => { game.setGarage(false); hud.overlay('menu'); };
  $('btn-garage').onclick = () => { renderGarage(); game.setGarage(true); hud.overlay('garage'); };
  $('g-prev').onclick = () => pickCar(game.carIndex - 1);
  $('g-next').onclick = () => pickCar(game.carIndex + 1);
  $('btn-garage-ok').onclick = leaveGarage;
  window.addEventListener('keydown', (e) => {
    if ($('garage').classList.contains('hidden')) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') pickCar(game.carIndex - 1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') pickCar(game.carIndex + 1);
    else if (e.code === 'Enter' || e.code === 'Escape') leaveGarage();
  });
  input.on('boost', () => game.tryBoost());
  $('t-cam').addEventListener('pointerdown', (e) => { e.preventDefault(); game.cycleCamera(); });

  input.bindTouch($('touch'));
  input.on('anykey', () => { if (audio.ctx && audio.ctx.state !== 'running') audio.resume(); });
  input.on('pause', () => {
    if (game.state === 'racing' || game.state === 'countdown' || game.state === 'paused') game.togglePause();
    else if (!$('how').classList.contains('hidden')) hud.overlay(howReturn);
  });
  input.on('restart', () => { if (game.state === 'racing' || game.state === 'paused' || game.state === 'countdown' || game.state === 'finished') game.startRace(); });
  input.on('camera', () => { if (game.state !== 'menu') game.cycleCamera(); });
  input.on('cameraSet', (i) => { if (game.state !== 'menu') game.setCamera(i); });
  input.on('music', () => setMusic(!audio.musicOn));
  input.on('recover', () => game.recover());
  input.on('enter', () => {
    if (game.state === 'menu' && $('how').classList.contains('hidden') && $('garage').classList.contains('hidden')) start();
    else if (!$('results').classList.contains('hidden')) game.startRace();
  });

  // First touch anywhere → switch to touch UI
  window.addEventListener('touchstart', () => {
    if (!game.touchUI) { game.touchUI = true; document.body.classList.add('touch'); if (game.state === 'racing' || game.state === 'countdown') hud.showTouch(true); }
  }, { passive: true, once: true });
  // block pinch / double-tap zoom / context menu on the canvas
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  $('game').addEventListener('contextmenu', (e) => e.preventDefault());

  hud.hideLoading();
  hud.overlay('menu');
}

boot();
