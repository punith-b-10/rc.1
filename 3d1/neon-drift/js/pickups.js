// Collectible gas (nitro) pickups: icon painted on the road + floating billboard icon + light beam.
import * as THREE from 'three';
import { CFG } from './config.js';
import { gasIconTexture, beamTexture } from './textures.js';

export class Pickups {
  constructor(td) {
    const P = CFG.pickups, n = P.count, L = td.length, tmp = {};
    this.td = td; this.items = []; this.t = 0;
    for (let i = 0; i < n; i++) {
      const s = (P.start + (i * L) / n) % L;
      const lat = (((i * 7) % 5) - 2) * 3.0; // -6, -3, 0, 3, 6 (varied lanes)
      td.at(s, tmp);
      this.items.push({ s, lat, x: tmp.x + tmp.nx * lat, z: tmp.z + tmp.nz * lat, active: true, timer: 0, phase: i * 1.3, scale: 1 });
    }
    const icon = gasIconTexture();
    const mk = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m; };
    this.ground = mk(
      new THREE.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: icon, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.4, 1.4, 1.4) }),
    );
    this.ground.renderOrder = 2;
    this.float = mk(
      new THREE.PlaneGeometry(2.1, 2.1),
      new THREE.MeshBasicMaterial({ map: icon, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color(2.2, 2.2, 2.2) }),
    );
    this.float.renderOrder = 6;
    this.beam = mk(
      new THREE.CylinderGeometry(.9, .9, 7, 16, 1, true).translate(0, 3.5, 0),
      new THREE.MeshBasicMaterial({ map: beamTexture(), color: new THREE.Color(0x9dff4a), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: .55 }),
    );
    this.beam.renderOrder = 2;
    this.group = new THREE.Group();
    this.group.add(this.ground, this.float, this.beam);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._e = new THREE.Euler();
    this.reset();
  }

  reset() {
    for (const it of this.items) { it.active = true; it.timer = 0; it.scale = 1; }
    this.update(0, null);
  }

  /** Returns the index of a pickup collected by a car at (x, z), or -1. */
  collect(x, z) {
    const r2 = CFG.pickups.radius * CFG.pickups.radius;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.active) continue;
      const dx = x - it.x, dz = z - it.z;
      if (dx * dx + dz * dz < r2) { it.active = false; it.timer = CFG.pickups.respawn; return i; }
    }
    return -1;
  }

  update(dt, cam) {
    this.t += dt;
    const { _m: m, _q: q, _p: p, _s: s, _e: e } = this;
    this.items.forEach((it, i) => {
      if (!it.active) { it.timer -= dt; if (it.timer <= 0) { it.active = true; it.scale = 0; } }
      it.scale += ((it.active ? 1 : 0) - it.scale) * Math.min(1, 9 * dt || 1);
      const k = it.scale < .02 ? 0 : it.scale;
      // road icon
      m.compose(p.set(it.x, .07, it.z), q.identity(), s.set(k, 1, k));
      this.ground.setMatrixAt(i, m);
      // floating billboard
      const yaw = cam ? Math.atan2(cam.position.x - it.x, cam.position.z - it.z) : 0;
      const pulse = 1 + .07 * Math.sin(this.t * 4 + it.phase);
      m.compose(p.set(it.x, 2.0 + Math.sin(this.t * 2.4 + it.phase) * .25, it.z), q.setFromEuler(e.set(0, yaw, 0)), s.set(k * pulse, k * pulse, k * pulse));
      this.float.setMatrixAt(i, m);
      // beam
      m.compose(p.set(it.x, 0, it.z), q.identity(), s.set(k, k, k));
      this.beam.setMatrixAt(i, m);
    });
    this.ground.instanceMatrix.needsUpdate = this.float.instanceMatrix.needsUpdate = this.beam.instanceMatrix.needsUpdate = true;
  }

  activeList() { return this.items.filter((i) => i.active); }
}
