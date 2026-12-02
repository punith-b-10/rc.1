// Track centreline math: sampling, nearest-point queries, curvature.
import * as THREE from 'three';

const lerp = (a, b, t) => a + (b - a) * t;

export class TrackData {
  constructor(cfg) {
    const pts = cfg.controlPoints.map(([x, z]) => new THREE.Vector3(x * cfg.scale, 0, z * cfg.scale));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    curve.arcLengthDivisions = 2000;
    const N = (this.N = cfg.road.samples);
    const sp = curve.getSpacedPoints(N);
    const px = (this.px = new Float32Array(N));
    const pz = (this.pz = new Float32Array(N));
    for (let i = 0; i < N; i++) { px[i] = sp[i].x; pz[i] = sp[i].z; }
    let L = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      L += Math.hypot(px[j] - px[i], pz[j] - pz[i]);
    }
    this.length = L;
    this.ds = L / N;

    const tx = (this.tx = new Float32Array(N));
    const tz = (this.tz = new Float32Array(N));
    const nx = (this.nx = new Float32Array(N));
    const nz = (this.nz = new Float32Array(N));
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      let dx = px[b] - px[a], dz = pz[b] - pz[a];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      tx[i] = dx; tz[i] = dz;
      nx[i] = -dz; nz[i] = dx; // right-hand normal
    }
    // Signed curvature (1/m). Positive = right turn.
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const h = (i - 3 + N) % N, j = (i + 3) % N;
      raw[i] = (tx[h] * tz[j] - tz[h] * tx[j]) / (6 * this.ds);
    }
    const k = (this.k = new Float32Array(N));
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let d = -2; d <= 2; d++) s += raw[(i + d + N) % N];
      k[i] = s / 5;
    }
  }

  /** Nearest centreline sample. hint<0 → global search. Fills out {idx,d,prog,along}. */
  query(x, z, hint, out) {
    const N = this.N, px = this.px, pz = this.pz;
    let best = -1, bd = Infinity;
    if (hint < 0) {
      for (let i = 0; i < N; i++) {
        const dx = x - px[i], dz = z - pz[i], d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
    } else {
      for (let k = -25; k <= 25; k++) {
        const i = (hint + k + N) % N;
        const dx = x - px[i], dz = z - pz[i], d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
    }
    const i = best;
    const dx = x - px[i], dz = z - pz[i];
    const along = dx * this.tx[i] + dz * this.tz[i];
    out.idx = i;
    out.along = along;
    out.d = dx * this.nx[i] + dz * this.nz[i]; // + right of centreline
    out.prog = i + along / this.ds;
    return out;
  }

  /** Interpolated centreline at arc-length s (metres, any value). */
  at(s, o) {
    const L = this.length, N = this.N;
    const u = (((s % L) + L) % L) / this.ds;
    const fl = Math.floor(u);
    const i = fl % N, j = (i + 1) % N, f = u - fl;
    o.x = lerp(this.px[i], this.px[j], f);
    o.z = lerp(this.pz[i], this.pz[j], f);
    let tx = lerp(this.tx[i], this.tx[j], f), tz = lerp(this.tz[i], this.tz[j], f);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    o.tx = tx; o.tz = tz; o.nx = -tz; o.nz = tx;
    o.k = lerp(this.k[i], this.k[j], f);
    return o;
  }
}
