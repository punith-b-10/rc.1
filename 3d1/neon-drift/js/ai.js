// Spline-following opponent cars with corner-speed planning, lane changes, gas pickups and rubber-banding.
import { angDiff } from './camera.js';
import { updateCarVisual } from './carModel.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class AICar {
  constructor(td, built, { s, lat, skill, vmax, color, name }) {
    this.td = td; this.built = built; this.color = color; this.name = name;
    this.skill = skill; this.vmax = vmax;
    this.greedy = Math.random() < 0.7; // some drivers chase gas pickups
    this.pt = {}; this.tmp = {};
    this.reset(s, lat);
  }

  reset(s, lat) {
    this.s = s; this.lat = lat; this.home = lat; this.target = lat;
    this.speed = 0; this.bx = 0; this.bz = 0; this.rb = 1;
    this.finished = false; this.finishTime = 0;
    this.heading = 0; this.steer = 0; this.prevHeading = null;
    this.x = 0; this.z = 0; this.vx = 0; this.vz = 0;
    this.boostT = 0; this.seek = null; this.ahead = false;
    this._place(0);
  }

  _place(dt) {
    const td = this.td, p = td.at(this.s, this.pt);
    const th = Math.atan2(p.tx, p.tz);
    if (this.prevHeading === null) { this.heading = th; this.prevHeading = th; }
    const dh = angDiff(th, this.heading);
    this.heading += dh * Math.min(1, 12 * dt || 1);
    this.steer = clamp(-dh * 4, -1, 1);
    this.x = p.x + p.nx * this.lat + this.bx;
    this.z = p.z + p.nz * this.lat + this.bz;
    this.vx = p.tx * this.speed; this.vz = p.tz * this.speed;
  }

  bumpAway(nx, nz, amt) {
    this.bx += nx * amt; this.bz += nz * amt;
    const m = Math.hypot(this.bx, this.bz);
    if (m > 3) { this.bx *= 3 / m; this.bz *= 3 / m; }
    this.speed *= 0.97;
  }

  update(dt, others, go) {
    const td = this.td, L = td.length;
    // corner planning
    let kmax = 0;
    for (let d = 0; d <= 70; d += 10) kmax = Math.max(kmax, Math.abs(td.at(this.s + d, this.tmp).k));
    const boosted = this.boostT > 0;
    if (boosted) this.boostT -= dt;
    let vT = Math.min(this.vmax * (boosted ? 1.2 : 1), Math.sqrt((26 * this.skill) / Math.max(kmax, 1e-3))) * this.rb;
    if (!go) vT = 0;
    if (this.finished) vT *= 0.6;

    // traffic: slow down and swing around cars ahead
    let avoid = null;
    for (const o of others) {
      if (o === this) continue;
      const gap = ((((o.s - this.s) % L) + L + L / 2) % L) - L / 2;
      if (gap > 0 && gap < 18 && Math.abs(o.lat - this.lat) < 3.6) {
        vT = Math.min(vT, o.speed * 0.98 + (gap - 8) * 0.5);
        avoid = o;
      }
    }
    if (avoid) this.target = clamp(this.lat + (this.lat >= avoid.lat ? 4.2 : -4.2), -8.5, 8.5);
    else if (this.seek !== null) this.target = clamp(this.seek, -8.5, 8.5);
    else this.target += (this.home - this.target) * Math.min(1, 0.8 * dt);
    this.lat += clamp(this.target - this.lat, -3.2 * dt, 3.2 * dt);

    this.speed += clamp(vT - this.speed, -26 * dt, (boosted ? 20 : 13) * dt);
    this.speed = Math.max(0, this.speed);
    this.s += this.speed * dt;
    const k = Math.exp(-3 * dt);
    this.bx *= k; this.bz *= k;
    this._place(dt);
  }

  syncMesh(dt) {
    updateCarVisual(this.built, {
      x: this.x, z: this.z, heading: this.heading, vF: this.speed, steer: this.steer,
      accelLat: this.speed * this.steer * -0.5, accelLong: 0, braking: false,
    }, dt);
  }
}
