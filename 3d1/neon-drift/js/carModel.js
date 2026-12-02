// Procedural sports-car builder: six body styles, wings, liveries (decals), wheels, lights.
import * as THREE from 'three';
import { glowTexture } from './textures.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Side profiles: top = upper outline [z, y] rear→front; cab = glasshouse outline; roof = indices of flat roof points.
const SH = {
  coupe: { top: [[-2.3, .9], [-1.35, .97], [.8, .93], [1.95, .74], [2.34, .52]], yb: .3, w: 1.5, cab: [[-1.3, .92], [-1.0, 1.4], [.15, 1.44], [.95, .92]], roof: [1, 2], cw: 1.22, fz: 1.38, rz: -1.38, wx: .93, wr: .34, ww: .3, rww: .3, hood: [1.02, 2.05], deck: [-2.2, -1.5] },
  gt: { top: [[-2.35, .84], [-1.5, .92], [.6, .88], [2.0, .68], [2.42, .46]], yb: .28, w: 1.56, cab: [[-1.1, .88], [-.6, 1.28], [.45, 1.3], [1.15, .84]], roof: [1, 2], cw: 1.2, fz: 1.45, rz: -1.4, wx: .96, wr: .35, ww: .32, rww: .34, hood: [1.2, 2.2], deck: [-2.25, -1.6] },
  wedge: { top: [[-2.3, .8], [-1.2, .92], [.3, .86], [1.7, .62], [2.42, .4]], yb: .25, w: 1.62, cab: [[-.9, .85], [-.15, 1.16], [.5, 1.14], [1.35, .62]], roof: [1, 2], cw: 1.1, fz: 1.5, rz: -1.38, wx: .99, wr: .36, ww: .34, rww: .38, hood: [1.4, 2.3], deck: [-2.2, -1.3] },
  sport: { top: [[-2.25, .9], [-1.2, .98], [.7, .9], [1.9, .68], [2.36, .46]], yb: .3, w: 1.52, cab: [[-1.35, .92], [-.95, 1.2], [-.45, 1.36], [.3, 1.36], [.8, 1.1], [1.12, .88]], roof: [2, 3], cw: 1.2, fz: 1.4, rz: -1.38, wx: .94, wr: .35, ww: .31, rww: .33, hood: [1.12, 2.1], deck: [-2.15, -1.45] },
  modern: { top: [[-2.32, .88], [-1.4, .95], [.7, .92], [2.0, .72], [2.42, .5]], yb: .3, w: 1.54, cab: [[-1.25, .9], [-.85, 1.3], [.2, 1.36], [1.0, .9]], roof: [1, 2], cw: 1.22, fz: 1.42, rz: -1.4, wx: .95, wr: .35, ww: .31, rww: .33, hood: [1.1, 2.2], deck: [-2.22, -1.55] },
  retro: { top: [[-2.1, .86], [-1.4, .9], [.5, .88], [1.7, .72], [2.1, .52]], yb: .3, w: 1.52, cab: [[-1.5, .88], [-.45, 1.3], [.3, 1.34], [1.0, .88]], roof: [1, 2], cw: 1.2, fz: 1.25, rz: -1.28, wx: .96, wr: .34, ww: .3, rww: .38, hood: [1.0, 1.95], deck: [-2.0, -1.5] },
};

const cache = {};
const box = () => (cache.box ??= new THREE.BoxGeometry(1, 1, 1));

function topY(top, z) {
  for (let i = 0; i < top.length - 1; i++) {
    const [z0, y0] = top[i], [z1, y1] = top[i + 1];
    if (z >= z0 && z <= z1) return lerp(y0, y1, (z - z0) / (z1 - z0));
  }
  return z < top[0][0] ? top[0][1] : top[top.length - 1][1];
}

function lowerGeo(name) {
  const k = 'L' + name;
  if (cache[k]) return cache[k];
  const s = SH[name], t = s.top, sp = new THREE.Shape();
  sp.moveTo(t[0][0] + 0.03, s.yb);
  t.forEach(([z, y]) => sp.lineTo(z, y));
  sp.lineTo(t[t.length - 1][0] - 0.06, s.yb);
  sp.closePath();
  const g = new THREE.ExtrudeGeometry(sp, { depth: s.w, bevelEnabled: true, bevelThickness: .12, bevelSize: .12, bevelSegments: 3, steps: 1 });
  g.rotateY(-Math.PI / 2); g.translate(s.w / 2, 0, 0);
  return (cache[k] = g);
}

function cabinGeo(name) {
  const k = 'C' + name;
  if (cache[k]) return cache[k];
  const s = SH[name], sp = new THREE.Shape();
  s.cab.forEach(([z, y], i) => (i ? sp.lineTo(z, y) : sp.moveTo(z, y)));
  sp.closePath();
  const g = new THREE.ExtrudeGeometry(sp, { depth: s.cw, bevelEnabled: true, bevelThickness: .08, bevelSize: .07, bevelSegments: 2, steps: 1 });
  g.rotateY(-Math.PI / 2); g.translate(s.cw / 2, 0, 0);
  return (cache[k] = g);
}

function wheelGeos(r, w) {
  const k = `W${r}_${w}`;
  if (cache[k]) return cache[k];
  return (cache[k] = {
    tire: new THREE.CylinderGeometry(r, r, w, 22).rotateZ(Math.PI / 2),
    disc: new THREE.CylinderGeometry(r * .66, r * .66, w + .012, 20).rotateZ(Math.PI / 2),
    hub: new THREE.CylinderGeometry(r * .17, r * .17, w + .05, 10).rotateZ(Math.PI / 2),
    spoke: new THREE.BoxGeometry(.022, r * .62, .06).translate(0, r * .34, 0),
  });
}

/** Flat ribbon that follows the upper body outline (hood/deck stripes). */
function ribbonGeo(top, zA, zB, [a0, a1], [b0, b1], lift = .14, steps = 12) {
  const pos = [], idx = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, z = lerp(zA, zB, t), y = topY(top, z) + lift;
    pos.push(lerp(a0, b0, t), y, z, lerp(a1, b1, t), y, z);
  }
  for (let i = 0; i < steps; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Polygon decal on the vertical body side. pts = [z, y] pairs. */
function sideGeo(top, yb, pts) {
  const sp = new THREE.Shape();
  pts.forEach(([z, y], i) => {
    const yy = clamp(y, yb + .1, topY(top, z) - .06);
    if (i) sp.lineTo(-z, yy); else sp.moveTo(-z, yy);
  });
  const g = new THREE.ShapeGeometry(sp);
  g.rotateY(Math.PI / 2);
  return g;
}

function shared() {
  return (cache.shared ??= { glow: glowTexture() });
}

/**
 * @param {object} o  def: roster entry; env: PMREM env map; detail: extra neon parts; headlight: add spot light.
 */
export function buildCar({ def, env = null, detail = true, headlight = false, spotIntensity = 2600 }) {
  const sh = SH[def.body], top = sh.top, zf = top[top.length - 1][0], zr = top[0][0];
  const half = sh.w / 2 + .12;
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);

  const paint = keep(new THREE.MeshPhysicalMaterial({ color: def.color, metalness: .6, roughness: .28, clearcoat: 1, clearcoatRoughness: .08, envMap: env, envMapIntensity: 1.1 }));
  const glass = keep(new THREE.MeshPhysicalMaterial({ color: 0x05080f, metalness: .9, roughness: .06, envMap: env, envMapIntensity: 1.4 }));
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: .6, metalness: .4 }));
  const chrome = keep(new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: .2, metalness: 1, envMap: env }));
  const neon = keep(new THREE.MeshStandardMaterial({ color: def.accent, emissive: def.accent, emissiveIntensity: 2.5 }));
  const tailMat = keep(new THREE.MeshStandardMaterial({ color: 0x330005, emissive: 0xff0a1c, emissiveIntensity: 1.2 }));
  const headMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xcfe6ff, emissiveIntensity: 2.2 }));
  const decals = {};
  const decal = (c) => (decals[c] ??= keep(new THREE.MeshStandardMaterial({
    color: c, roughness: .35, metalness: .25, side: THREE.DoubleSide, envMap: env, envMapIntensity: .6,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  })));

  const place = (geo, mat, x = 0, y = 0, z = 0, cast = false) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = cast;
    return m;
  };
  const addBox = (mat, w, h, l, x, y, z, cast = false) => {
    const m = place(box(), mat, x, y, z, cast);
    m.scale.set(w, h, l);
    body.add(m);
    return m;
  };
  const addMirrored = (fn) => { fn(1); fn(-1); };

  // ---- main body + glasshouse + roof plate
  body.add(place(lowerGeo(def.body), paint, 0, 0, 0, true));
  body.add(place(cabinGeo(def.body), glass, 0, 0, 0, true));
  const [r0, r1] = sh.roof, c0 = sh.cab[r0], c1 = sh.cab[r1];
  const roofMat = def.roof ? decal(def.roof) : paint;
  const rl = c1[0] - c0[0] - .05;
  const roof = addBox(roofMat, sh.cw - .06, .035, rl, 0, (c0[1] + c1[1]) / 2 + .085, (c0[0] + c1[0]) / 2, true);
  roof.rotation.x = -Math.atan2(c1[1] - c0[1], c1[0] - c0[0]);

  // ---- nose, tail, lights, mirrors, exhaust
  const nz = zf + .1, ny = (sh.yb + top[top.length - 1][1]) / 2;
  addBox(dark, sh.w * .62, .13, .08, 0, ny + .02, nz);             // grille
  addBox(dark, sh.w + .35, .05, .45, 0, .2, zf + .02);             // splitter
  addBox(tailMat, sh.w * .92, .08, .05, 0, (sh.yb + top[0][1]) / 2 + .14, zr - .13);
  const hz = zf - .3, hy = topY(top, hz) + .12, hang = -Math.atan2(top[top.length - 1][1] - top[top.length - 2][1], zf - top[top.length - 2][0]);
  addMirrored((s) => { const m = addBox(headMat, .4, .07, .16, s * sh.w * .38, hy, hz); m.rotation.x = hang; });
  const mz = sh.cab[sh.cab.length - 1][0] - .22;
  addMirrored((s) => addBox(dark, .1, .1, .2, s * (sh.cw / 2 + .17), 1.02, mz, true));
  addMirrored((s) => {
    const e = place(new THREE.CylinderGeometry(.07, .07, .16, 10).rotateX(Math.PI / 2), chrome, s * .52, .42, zr - .14);
    body.add(e);
  });
  if (detail) {
    addBox(dark, sh.w * .85, .1, .3, 0, .26, zr - .1);                           // diffuser
    addMirrored((s) => addBox(neon, .05, .08, 2.2, s * (half + .01), .27, 0));   // side glow strips
  }

  // ---- wing
  const wm = decal(def.wingColor);
  const stand = (x, y0, y1, z) => addBox(wm, .07, y1 - y0, .13, x, (y0 + y1) / 2, z, true);
  const deckY = topY(top, zr + .35) + .12;
  switch (def.wing) {
    case 'blade':
      addMirrored((s) => stand(s * .55, deckY, 1.55, -2.08));
      addBox(wm, 1.95, .05, .52, 0, 1.58, -2.14, true).rotation.x = -.1;
      addMirrored((s) => addBox(wm, .04, .3, .58, s * .98, 1.52, -2.14));
      break;
    case 'gt':
      addMirrored((s) => stand(s * .62, deckY, 1.42, -2.18));
      addBox(wm, 2.0, .05, .46, 0, 1.45, -2.22, true).rotation.x = -.08;
      addMirrored((s) => addBox(wm, .04, .28, .52, s * 1.0, 1.4, -2.22));
      break;
    case 'wedge':
      addMirrored((s) => stand(s * .5, deckY, 1.1, -2.22));
      addBox(wm, 1.9, .05, .56, 0, 1.13, -2.28, true).rotation.x = -.06;
      addMirrored((s) => addBox(wm, .04, .22, .6, s * .95, 1.08, -2.28));
      break;
    case 'tall':
      addMirrored((s) => stand(s * .62, deckY, 1.72, -2.08));
      addBox(wm, 1.95, .06, .5, 0, 1.76, -2.12, true).rotation.x = -.12;
      addMirrored((s) => addBox(wm, .04, .34, .56, s * .98, 1.68, -2.12));
      break;
    case 'lip':
      addBox(wm, sh.w * .95, .045, .28, 0, deckY + .06, -2.16, true).rotation.x = -.18;
      break;
    case 'whale': {
      const w = addBox(wm, 1.55, .08, .6, 0, deckY + .1, -1.92, true);
      w.rotation.x = -.14;
      addMirrored((s) => addBox(wm, .05, .2, .66, s * .8, deckY + .06, -1.92));
      break;
    }
    default: break;
  }

  // ---- livery decals
  const d = (geo, color, x = 0) => {
    keep(geo);
    const m = new THREE.Mesh(geo, decal(color));
    m.position.x = x; body.add(m);
    return m;
  };
  const hood = sh.hood, deck = sh.deck, sx = half + .014;
  const sideBoth = (pts, color) => { const g = sideGeo(top, sh.yb, pts); d(g, color, sx); d(g, color, -sx); };
  const hoodBoth = (zA, zB, a, b, color, lift) => {
    const ga = ribbonGeo(top, zA, zB, a, b, lift), gb = ribbonGeo(top, zA, zB, [-a[1], -a[0]], [-b[1], -b[0]], lift);
    d(ga, color); d(gb, color);
  };
  const [c1c, c2c] = def.stripe;
  switch (def.livery) {
    case 'tribal':
      hoodBoth(hood[0], hood[1], [.5, .72], [.08, .26], c1c);
      hoodBoth(hood[0], hood[1], [.34, .44], [.0, .07], c2c);
      sideBoth([[1.75, .5], [1.35, .8], [.3, .7], [-.5, .88], [-1.4, .72], [-1.95, .9], [-1.95, .55], [-.9, .45], [.3, .5]], c1c);
      sideBoth([[.9, .5], [.5, .6], [-.3, .55], [-.9, .62], [-.9, .5]], c2c);
      break;
    case 'tristripe':
      for (let k = 0; k < 3; k++) {
        hoodBoth(hood[0], hood[1], [.62 - k * .2, .78 - k * .2], [.28 - k * .1, .4 - k * .1], def.stripe[k]);
        const y0 = .42 + k * .11;
        sideBoth([[-1.8, y0], [1.3, y0], [1.45, y0 + .09], [-1.65, y0 + .09]], def.stripe[k]);
      }
      break;
    case 'solid':
      d(ribbonGeo(top, hood[0], hood[1], [-.15, .15], [-.09, .09], .145), c1c);
      d(ribbonGeo(top, deck[0], deck[1], [-.32, .32], [-.4, .4], .145), c1c);
      sideBoth([[-.1, .5], [.3, .75], [.95, .75], [.6, .5]], c1c);
      break;
    case 'flame':
      hoodBoth(hood[0], hood[1], [.26, .46], [.2, .38], c2c, .145);
      sideBoth([[1.15, .4], [.95, .66], [.72, .5], [.48, .74], [.22, .5], [-.05, .76], [-.25, .5], [-.55, .7], [-.8, .42]], c1c);
      break;
    case 'clean':
      sideBoth([[-1.9, .38], [1.7, .38], [1.7, .47], [-1.9, .47]], c1c);
      break;
    case 'block':
      d(ribbonGeo(top, hood[0], hood[1], [-.12, .12], [-.12, .12], .145), c1c);
      sideBoth([[-.75, .4], [-.75, .86], [.55, .86], [.55, .4]], c1c);
      sideBoth([[-.75, .4], [-.75, .47], [.55, .47], [.55, .4]], c2c);
      break;
    default: break;
  }

  // ---- wheels
  const tire = keep(new THREE.MeshStandardMaterial({ color: 0x0d0d10, roughness: .9 }));
  const rimMat = keep(new THREE.MeshStandardMaterial({ color: def.rim.color, roughness: .3, metalness: .9, envMap: env }));
  const wheels = [];
  [[1, sh.fz, sh.ww, true], [-1, sh.fz, sh.ww, true], [1, sh.rz, sh.rww, false], [-1, sh.rz, sh.rww, false]].forEach(([s, z, ww, front]) => {
    const gs = wheelGeos(sh.wr, ww);
    const pivot = new THREE.Group();
    pivot.position.set(s * sh.wx, sh.wr, z);
    const spin = new THREE.Group();
    spin.add(place(gs.tire, tire, 0, 0, 0, true));
    spin.add(place(gs.disc, rimMat));
    spin.add(place(gs.hub, chrome));
    for (let i = 0; i < def.rim.spokes; i++) {
      const sp = place(gs.spoke, rimMat, s * (ww / 2 + .004), 0, 0);
      sp.rotation.x = (i / def.rim.spokes) * Math.PI * 2;
      spin.add(sp);
    }
    pivot.add(spin); group.add(pivot);
    wheels.push({ pivot, spin, front });
  });

  // ---- underglow + light
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 6.2).rotateX(-Math.PI / 2),
    keep(new THREE.MeshBasicMaterial({
      map: shared().glow, color: new THREE.Color(def.accent).multiplyScalar(1.6),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: detail ? .85 : .5,
    })),
  );
  glow.position.y = .07; glow.renderOrder = 3;
  group.add(glow);

  let spot = null;
  if (headlight) {
    spot = new THREE.SpotLight(0xfff1d6, spotIntensity, 100, .48, .6, 2);
    spot.position.set(0, .9, 1.8);
    spot.target.position.set(0, 0, 32);
    group.add(spot, spot.target);
  }

  return {
    group, body, wheels, tailMat, spot, def, disposables,
    wheelR: sh.wr, exhaust: [[.52, .42, zr - .2], [-.52, .42, zr - .2]],
    roll: 0, pitch: 0, spin: 0,
  };
}

export function disposeCar(b) {
  b.disposables.forEach((d) => d.dispose?.());
  b.spot?.dispose?.();
}

export function updateCarVisual(b, s, dt) {
  b.group.position.set(s.x, 0, s.z);
  b.group.rotation.y = s.heading;
  const roll = -clamp(s.accelLat * .004, -.07, .07);
  const pitch = clamp(-s.accelLong * .0022, -.05, .05);
  const k = Math.min(1, 8 * dt);
  b.roll += (roll - b.roll) * k;
  b.pitch += (pitch - b.pitch) * k;
  b.body.rotation.z = b.roll;
  b.body.rotation.x = b.pitch;
  b.spin += (s.vF / b.wheelR) * dt;
  for (const w of b.wheels) {
    w.spin.rotation.x = b.spin;
    if (w.front) w.pivot.rotation.y = -s.steer * .45;
  }
  b.tailMat.emissiveIntensity = s.braking ? 4.5 : 1.2;
}
