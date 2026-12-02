// GPU particle pool (smoke, sparks) and ring-buffer skid marks.
import * as THREE from 'three';

const VERT = `
attribute float aSize; attribute float aAlpha; varying float vAlpha; uniform float uScale;
void main(){ vAlpha=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0);
  gl_PointSize=aSize*uScale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }`;
const FRAG = `
uniform sampler2D map; uniform vec3 uColor; varying float vAlpha;
void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(uColor,t.a*vAlpha); }`;

export class ParticleSystem {
  constructor({ max = 200, texture, color = 0xffffff, additive = false, gravity = 0, drag = 1 }) {
    this.max = max; this.head = 0; this.gravity = gravity; this.drag = drag;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.a0 = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aSize', this.sizeAttr);
    g.setAttribute('aAlpha', this.alphaAttr);
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, uColor: { value: new THREE.Color(color) }, uScale: { value: 600 } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setScale(s) { this.material.uniforms.uScale.value = s; }

  emit(x, y, z, vx, vy, vz, life, s0, s1, a0) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a0;
    this.size[i] = s0; this.alpha[i] = 0;
  }

  update(dt) {
    const d = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.life[i] = 0; this.alpha[i] = 0; this.size[i] = 0; continue; }
      const t = this.age[i] / this.life[i], i3 = i * 3;
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d + this.gravity * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = this.a0[i] * (t < 0.12 ? t / 0.12 : (1 - t) / 0.88);
    }
    this.posAttr.needsUpdate = this.sizeAttr.needsUpdate = this.alphaAttr.needsUpdate = true;
  }

  clear() {
    this.life.fill(0); this.alpha.fill(0); this.size.fill(0);
    this.sizeAttr.needsUpdate = this.alphaAttr.needsUpdate = true;
  }
}

export class SkidMarks {
  constructor(maxQuads = 1500) {
    this.max = maxQuads; this.head = 0; this.dirty = false;
    this.pos = new Float32Array(maxQuads * 18);
    this.col = new Float32Array(maxQuads * 24);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('color', this.colAttr);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.last = [null, null];
  }

  add(w, x, z, heading, intensity) {
    const prev = this.last[w];
    this.last[w] = { x, z };
    if (!prev) return;
    const wx = Math.cos(heading) * 0.17, wz = -Math.sin(heading) * 0.17;
    const y = 0.04, p = this.pos, c = this.col;
    const o = this.head * 18, co = this.head * 24;
    this.head = (this.head + 1) % this.max;
    const v = [
      prev.x - wx, prev.z - wz, prev.x + wx, prev.z + wz, x - wx, z - wz,
      prev.x + wx, prev.z + wz, x + wx, z + wz, x - wx, z - wz,
    ];
    for (let i = 0; i < 6; i++) {
      p[o + i * 3] = v[i * 2]; p[o + i * 3 + 1] = y; p[o + i * 3 + 2] = v[i * 2 + 1];
      c[co + i * 4] = 0.01; c[co + i * 4 + 1] = 0.01; c[co + i * 4 + 2] = 0.012; c[co + i * 4 + 3] = 0.55 * Math.min(1, intensity + 0.2);
    }
    this.dirty = true;
  }

  breakLine(w) { this.last[w] = null; }

  flush() {
    if (!this.dirty) return;
    this.posAttr.needsUpdate = true; this.colAttr.needsUpdate = true; this.dirty = false;
  }

  clear() {
    this.pos.fill(0); this.col.fill(0); this.head = 0; this.last = [null, null];
    this.posAttr.needsUpdate = true; this.colAttr.needsUpdate = true;
  }
}
