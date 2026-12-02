// Procedural canvas textures — no external image assets needed.
import * as THREE from 'three';

function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { srgb = true, repeat = false, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
function noise(g, w, h, amt) {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() * amt) | 0;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

export function asphaltTexture(aniso) {
  const [c, g] = cv(512, 512);
  g.fillStyle = '#3a3c46'; g.fillRect(0, 0, 512, 512);
  noise(g, 512, 512, 22);
  // darker wheel tracks per lane
  g.fillStyle = 'rgba(0,0,0,0.16)';
  for (const cx of [64, 192, 320, 448]) { g.fillRect(cx - 38, 0, 22, 512); g.fillRect(cx + 16, 0, 22, 512); }
  // edge lines
  g.fillStyle = 'rgba(235,238,245,0.92)';
  g.fillRect(14, 0, 6, 512); g.fillRect(492, 0, 6, 512);
  // dashed lane lines
  g.fillStyle = 'rgba(235,238,245,0.7)';
  for (const x of [128, 256, 384]) { g.fillRect(x - 3, 0, 6, 70); g.fillRect(x - 3, 256, 6, 70); }
  return tex(c, { repeat: true, aniso });
}

export function kerbTexture(aniso) {
  const [c, g] = cv(64, 128);
  g.fillStyle = '#e02244'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#f2f3f7'; g.fillRect(0, 64, 64, 64);
  return tex(c, { repeat: true, aniso });
}

export function barrierTexture(aniso) {
  const [c, g] = cv(256, 64);
  const cols = ['#d61f3a', '#eceef4', '#d61f3a', '#eceef4'];
  cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 64, 0, 64, 64); });
  const grd = g.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 64);
  return tex(c, { repeat: true, aniso });
}

export function windowTexture(aniso) {
  const [c, g] = cv(128, 256);
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
  const cols = ['#ffe9a8', '#ffd27a', '#9fe8ff', '#ffb3f0', '#fff6d8'];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
    if (Math.random() < 0.55) {
      g.fillStyle = cols[(Math.random() * cols.length) | 0];
      g.globalAlpha = 0.5 + Math.random() * 0.5;
      g.fillRect(x * 16 + 3, y * 16 + 3, 10, 9);
    }
  }
  g.globalAlpha = 1;
  return tex(c, { repeat: true, aniso });
}

export function checkerTexture() {
  const [c, g] = cv(128, 32);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) {
    g.fillStyle = (x + y) % 2 ? '#f5f5f8' : '#0b0b10';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  const t = tex(c, { repeat: true });
  t.magFilter = THREE.NearestFilter;
  return t;
}

export function chevronTexture(flip) {
  const [c, g] = cv(128, 96);
  g.fillStyle = '#0b0d14'; g.fillRect(0, 0, 128, 96);
  g.strokeStyle = '#ffb300'; g.lineWidth = 6; g.strokeRect(5, 5, 118, 86);
  g.fillStyle = '#ffb300';
  for (const ox of [18, 56]) {
    g.beginPath();
    g.moveTo(ox, 18); g.lineTo(ox + 26, 48); g.lineTo(ox, 78);
    g.lineTo(ox + 14, 78); g.lineTo(ox + 40, 48); g.lineTo(ox + 14, 18);
    g.closePath(); g.fill();
  }
  const t = tex(c);
  if (flip) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; }
  return t;
}

export function bannerTexture() {
  const [c, g] = cv(1024, 128);
  g.fillStyle = '#05060d'; g.fillRect(0, 0, 1024, 128);
  g.strokeStyle = '#00e5ff'; g.lineWidth = 6; g.strokeRect(6, 6, 1012, 116);
  g.font = '900 78px Orbitron, "Arial Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = '#ff2bd6'; g.shadowBlur = 22; g.fillStyle = '#ffffff';
  g.fillText('NEON DRIFT  •  START / FINISH', 512, 68);
  return tex(c);
}

function radial(size, stops) {
  const [c, g] = cv(size, size);
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}

export function glowTexture() {
  return tex(radial(128, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]));
}
export function sparkTexture() {
  return tex(radial(64, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,200,120,0.8)'], [1, 'rgba(255,120,0,0)']]));
}
export function smokeTexture() {
  const [c, g] = cv(128, 128);
  for (let i = 0; i < 7; i++) {
    const x = 40 + Math.random() * 48, y = 40 + Math.random() * 48, r = 22 + Math.random() * 22;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  // fade edges
  const m = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = m; g.fillRect(0, 0, 128, 128);
  return tex(c);
}

export function groundTexture(aniso) {
  const [c, g] = cv(256, 256);
  g.fillStyle = '#16281f'; g.fillRect(0, 0, 256, 256);
  noise(g, 256, 256, 18);
  return tex(c, { repeat: true, aniso });
}

/** Glowing fuel-pump icon in a ring (used on the road, floating above it and on pickups). */
export function gasIconTexture() {
  const [c, g] = cv(256, 256);
  const gr = g.createRadialGradient(128, 128, 20, 128, 128, 126);
  gr.addColorStop(0, 'rgba(120,255,60,0.38)'); gr.addColorStop(0.7, 'rgba(120,255,60,0.2)'); gr.addColorStop(1, 'rgba(120,255,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.lineWidth = 9; g.strokeStyle = '#b6ff3b';
  g.beginPath(); g.arc(128, 128, 102, 0, Math.PI * 2); g.stroke();
  const rr = (x, y, w, h, r) => {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  g.fillStyle = '#ffffff'; rr(80, 66, 70, 122, 9); g.fill();
  g.fillStyle = '#10300a'; rr(92, 80, 46, 36, 5); g.fill();
  g.fillStyle = '#b6ff3b'; g.fillRect(70, 188, 90, 11);
  g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(150, 96); g.lineTo(172, 96); g.lineTo(184, 112); g.lineTo(184, 156); g.stroke();
  g.beginPath(); g.arc(184, 166, 9, 0, Math.PI * 2); g.stroke();
  return tex(c);
}

/** Vertical fade used for the light beam above a pickup (opaque at the bottom). */
export function beamTexture() {
  const [c, g] = cv(8, 128);
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.9)');
  g.fillStyle = gr; g.fillRect(0, 0, 8, 128);
  return tex(c);
}
