// Cinematic multi-mode camera rig.
import * as THREE from 'three';

const TAU = Math.PI * 2;
export const angDiff = (a, b) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const CAM_NAMES = ['Chase', 'Far chase', 'Hood', 'Bumper', 'Cinematic'];

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.yaw = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.shakeAmt = 0;
    this.intro = 0;
    this.t = 0;
    this.roll = 0;
    this.first = true;
    this.boostK = 0;
    this.closeup = false;
  }

  setMode(m) { this.mode = ((m % CAM_NAMES.length) + CAM_NAMES.length) % CAM_NAMES.length; this.first = true; }
  cycle() { this.setMode(this.mode + 1); return CAM_NAMES[this.mode]; }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  snap() { this.first = true; }

  update(dt, car, forceMode) {
    const mode = forceMode ?? this.mode;
    const cam = this.camera;
    this.t += dt;
    const speed = car.speed;
    const h = car.heading;
    let desired = h;
    if (speed > 6) desired = h + angDiff(Math.atan2(car.vx, car.vz), h) * 0.6;

    let fov = 62, tgtRoll = 0;
    const kPos = 1 - Math.exp(-10 * dt);
    // narrow (portrait) screens: wider FOV, higher + further camera so the road stays visible
    const portrait = clamp((1.25 - cam.aspect) / 0.7, 0, 1);
    this.boostK += ((car.boosting ? 1 : 0) - this.boostK) * Math.min(1, 6 * dt);

    if (mode === 0 || mode === 1) {
      if (this.first) this.yaw = h;
      this.yaw += angDiff(desired, this.yaw) * (1 - Math.exp(-4.5 * dt));
      this.intro *= Math.exp(-1.6 * dt);
      const yaw = this.yaw + this.intro;
      const far = mode === 1;
      const dist = (far ? 10.5 : 5.9) + speed * 0.02 + portrait * 2.2 + this.boostK * 1.2;
      const ht = (far ? 4.2 : 2.15) + portrait * 1.0;
      const tx = car.x - Math.sin(yaw) * dist, tz = car.z - Math.cos(yaw) * dist;
      if (this.first) this.pos.set(tx, ht, tz); else this.pos.lerp(new THREE.Vector3(tx, ht, tz), kPos);
      const ahead = 3 + speed * 0.08 + portrait * 4;
      this.look.set(car.x + Math.sin(yaw) * ahead, 1.0, car.z + Math.cos(yaw) * ahead);
      fov = (far ? 66 : 62) + clamp(speed * 0.3, 0, 22) + portrait * 22 + this.boostK * 12;
      tgtRoll = clamp(car.yawRate * 0.03, -0.08, 0.08);
    } else if (mode === 2 || mode === 3) {
      const hood = mode === 2;
      const view = h + angDiff(desired, h) * 0.3;
      const off = hood ? 0.5 : 2.3, y = hood ? 1.12 : 0.55;
      this.pos.set(car.x + Math.sin(h) * off, y, car.z + Math.cos(h) * off);
      this.look.set(this.pos.x + Math.sin(view) * 20, y + 0.1, this.pos.z + Math.cos(view) * 20);
      fov = (hood ? 76 : 82) + clamp(speed * 0.25, 0, 16) + portrait * 18 + this.boostK * 10;
      tgtRoll = clamp(car.yawRate * 0.025, -0.08, 0.08);
    } else {
      const a = this.t * 0.35 + Math.sin(this.t * 0.2) * 1.2;
      const r = (this.closeup ? 6.4 : 9) + Math.sin(this.t * 0.5) * (this.closeup ? 0.6 : 2);
      const target = new THREE.Vector3(car.x + Math.cos(a) * r, 1.5 + Math.sin(this.t * 0.4) * 0.8 + 0.8, car.z + Math.sin(a) * r);
      if (this.first) this.pos.copy(target); else this.pos.lerp(target, 1 - Math.exp(-6 * dt));
      this.look.set(car.x, this.closeup ? -0.55 : 0.8, car.z); // closeup: aim below the car so it sits high in frame
      fov = 55 + portrait * 14;
    }
    this.first = false;
    this.roll += (tgtRoll - this.roll) * Math.min(1, 6 * dt);

    this.shakeAmt *= Math.exp(-6 * dt);
    const s = this.shakeAmt * 0.5 + (mode < 4 ? speed * 0.0006 : 0) + this.boostK * 0.05;
    cam.position.set(
      this.pos.x + (Math.random() - 0.5) * s,
      this.pos.y + (Math.random() - 0.5) * s,
      this.pos.z + (Math.random() - 0.5) * s,
    );
    cam.lookAt(this.look);
    cam.rotateZ(this.roll);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * Math.min(1, 5 * dt);
      cam.updateProjectionMatrix();
    }
  }
}
