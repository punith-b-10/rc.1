// Pure-JS arcade drift physics (no Three.js dependency, so it can be unit-tested in Node).
// Conventions: heading θ → forward = (sinθ, cosθ) in (x,z); right = (-cosθ, sinθ).
// Steering input: +1 = right. Turning right DEcreases heading.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));

export const DEFAULT_CAR = {
  maxSpeed: 68, accel: 17, brakeDecel: 32, reverseAccel: 9, reverseMax: 12,
  rollingDrag: 0.5, coastDrag: 1.6, airDrag: 0.0011,
  gripBase: 9, gripDrift: 2.4, gripHandbrake: 1.0, gripRecover: 6, gripLose: 20,
  slideConvert: 0.25, slideDrag: 0.35,
  wheelbase: 2.7, steerLock: 0.5, steerSpeedRef: 12, steerRate: 6.5, steerReturn: 9,
  yawResponse: 7, driftYawBoost: 1.3, handbrakeYawBoost: 0.9,
  boostAdd: 14, boostAccel: 1.8,
};

export const GEAR_MAX = [15, 27, 38, 48, 58, 70];

export class CarPhysics {
  constructor(params = {}) {
    this.p = { ...DEFAULT_CAR, ...params };
    this.reset(0, 0, 0);
  }

  reset(x, z, heading) {
    Object.assign(this, {
      x, z, heading, vx: 0, vz: 0, yawRate: 0, steer: 0, grip: this.p.gripBase,
      boosting: false, vF: 0, vR: 0, speed: 0, slip: 0, slipSign: 0, drifting: false, skid: 0,
      rpm: 900, gear: 1, accelLong: 0, accelLat: 0, throttle: 0, brake: 0, loss: 0,
    });
  }

  update(dt, inp) {
    const p = this.p;
    const thr = clamp(inp.throttle, 0, 1);
    const brk = clamp(inp.brake, 0, 1);
    const hb = !!inp.handbrake;
    const boost = !!inp.boost;
    this.boosting = boost;
    const maxS = p.maxSpeed + (boost ? p.boostAdd : 0);
    this.throttle = thr; this.brake = brk;

    let sinH = Math.sin(this.heading), cosH = Math.cos(this.heading);
    let fx = sinH, fz = cosH, rx = -cosH, rz = sinH;
    let vF = this.vx * fx + this.vz * fz;
    let vR = this.vx * rx + this.vz * rz;
    const speed = Math.hypot(this.vx, this.vz);
    const slide = Math.abs(vR);

    // Steering smoothing
    const tgt = clamp(inp.steer, -1, 1);
    const rate = tgt === 0 ? p.steerReturn
      : (this.steer !== 0 && Math.sign(tgt) !== Math.sign(this.steer) ? p.steerReturn * 1.3 : p.steerRate);
    this.steer = approach(this.steer, tgt, rate * dt);

    // Longitudinal forces
    let aF = 0;
    if (thr > 0) {
      if (vF < -1) aF += p.brakeDecel * thr;
      else aF += p.accel * (boost ? p.boostAccel : 1) * thr * Math.max(0, 1 - Math.pow(Math.max(vF, 0) / maxS, 1.6)) * (vF < 6 ? 1.15 : 1);
    }
    if (brk > 0) {
      if (vF > 1) aF -= p.brakeDecel * brk;
      else if (thr === 0) aF -= p.reverseAccel * brk * Math.max(0, 1 - Math.max(-vF, 0) / p.reverseMax);
    }
    vF += aF * dt;
    const drag = p.rollingDrag + p.airDrag * speed * speed + (thr === 0 && brk === 0 ? p.coastDrag : 0) + (hb ? 7 : 0);
    const dd = drag * dt;
    vF = Math.abs(vF) <= dd ? 0 : vF - Math.sign(vF) * dd;

    // Tyre grip: power-oversteer, trail braking, handbrake
    const speedF = clamp((speed - 12) / 18, 0, 1);
    const steerAmt = clamp((Math.abs(this.steer) - 0.25) / 0.75, 0, 1);
    const loss = clamp((thr - 0.4) / 0.6, 0, 1) * speedF * steerAmt * (vF > 0 ? 1 : 0);
    this.loss = loss;
    let gT = lerp(p.gripBase, p.gripDrift, loss);
    if (brk > 0.4 && Math.abs(this.steer) > 0.4 && vF > 20) gT = Math.min(gT, 5.5);
    if (hb && speed > 6) gT = Math.min(gT, p.gripHandbrake);
    this.grip = approach(this.grip, gT, (gT < this.grip ? p.gripLose : p.gripRecover) * dt);

    // Lateral velocity decay (converted partially into forward speed) + scrub
    const keep = Math.exp(-this.grip * dt);
    const dv = vR * (1 - keep);
    vR -= dv;
    vF += Math.abs(dv) * p.slideConvert * (vF < -0.5 ? -1 : 1);
    const scrub = p.slideDrag * Math.abs(vR) * dt;
    vF = vF > 0 ? Math.max(0, vF - scrub) : Math.min(0, vF + scrub);

    // Yaw
    const lim = p.steerLock / (1 + Math.pow(speed / p.steerSpeedRef, 2));
    const eff = Math.max(Math.abs(vF), 0.55 * speed);
    const dir = vF < -0.5 ? -1 : 1;
    let yawT = (-Math.tan(this.steer * lim) * eff * dir) / p.wheelbase;
    yawT *= 1 + p.driftYawBoost * loss + (hb && speed > 8 ? p.handbrakeYawBoost : 0);
    this.yawRate += (yawT - this.yawRate) * Math.min(1, p.yawResponse * dt);

    // Integrate
    this.vx = fx * vF + rx * vR;
    this.vz = fz * vF + rz * vR;
    this.heading += this.yawRate * dt;
    const sp2 = Math.hypot(this.vx, this.vz);
    if (sp2 > maxS) { const k = maxS / sp2; this.vx *= k; this.vz *= k; }
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Derived state in the new basis
    sinH = Math.sin(this.heading); cosH = Math.cos(this.heading);
    const vF2 = this.vx * sinH + this.vz * cosH;
    const vR2 = this.vx * -cosH + this.vz * sinH;
    this.vF = vF2; this.vR = vR2;
    this.speed = Math.hypot(this.vx, this.vz);
    this.slip = this.speed > 3 ? Math.atan2(Math.abs(vR2), Math.max(Math.abs(vF2), 0.5)) : 0;
    this.slipSign = Math.sign(vR2);
    this.drifting = this.slip > 0.28 && this.speed > 11 && vF2 > 2;

    let sk = 0;
    if (this.speed > 5) sk = Math.max(sk, clamp((slide - 2.5) / 6, 0, 1));
    if (hb && this.speed > 6) sk = Math.max(sk, 0.8);
    if (brk > 0.8 && vF2 > 15) sk = Math.max(sk, 0.5);
    if (thr > 0.9 && this.speed < 9 && vF2 > -1) sk = Math.max(sk, 0.35 * (1 - this.speed / 9));
    this.skid = sk;

    this.accelLong = aF;
    this.accelLat = -this.yawRate * vF2;

    // Gearbox / RPM
    const s = Math.max(vF2, 0);
    let g = 0;
    while (g < 5 && s > GEAR_MAX[g]) g++;
    const lo = g === 0 ? 0 : GEAR_MAX[g - 1] * 0.65;
    const frac = clamp((s - lo) / (GEAR_MAX[g] - lo), 0, 1);
    let target = 1000 + frac * 7000 + thr * 300 + (boost ? 500 : 0);
    if (thr > 0.9 && this.speed < 9) target = Math.max(target, 5500);
    this.rpm += (target - this.rpm) * Math.min(1, 10 * dt);
    this.gear = vF2 < -1 ? -1 : g + 1;
  }
}
