// Builds all track geometry: road, kerbs, barriers, neon, start gantry, chevrons, street lights.
import * as THREE from 'three';
import { CFG } from './config.js';
import * as TX from './textures.js';

/** Extrude a cross-section profile [[lateral, y], ...] along the track. */
function strip(td, profile, vScale, alongU) {
  const N = td.N, M = profile.length - 1;
  const pos = [], uv = [], idx = [];
  for (let k = 0; k < M; k++) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const j = i % N;
      const a = (i * td.ds) / vScale;
      for (let e = 0; e < 2; e++) {
        const [lat, y] = profile[k + e];
        pos.push(td.px[j] + td.nx[j] * lat, y, td.pz[j] + td.nz[j] * lat);
        if (alongU) uv.push(a, e); else uv.push(e, a);
      }
    }
    for (let i = 0; i < N; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildTrackMeshes(td, env, aniso = 4) {
  const R = CFG.road;
  const group = new THREE.Group();
  const add = (geo, mat, shadow = false, receive = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = receive; m.castShadow = shadow;
    group.add(m);
    return m;
  };

  // Road
  const roadTex = TX.asphaltTexture(aniso);
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex, roughness: 0.5, metalness: 0.1, envMap: env, envMapIntensity: 0.55,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  add(strip(td, [[-R.halfWidth, 0], [R.halfWidth, 0]], 24, false), roadMat);

  // Kerbs
  const kerbTex = TX.kerbTexture(aniso);
  const kerbMat = new THREE.MeshStandardMaterial({
    map: kerbTex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  add(strip(td, [[R.halfWidth, 0.02], [R.halfWidth + R.kerb, 0.02]], 6, false), kerbMat);
  add(strip(td, [[-R.halfWidth - R.kerb, 0.02], [-R.halfWidth, 0.02]], 6, false), kerbMat);

  // Barriers (box profile, hard edges)
  const o = R.barrier, ht = 0.45, h = 1.1;
  const barTex = TX.barrierTexture(aniso);
  const barMat = new THREE.MeshStandardMaterial({ map: barTex, roughness: 0.55, metalness: 0.2, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const p = [[s * (o - ht), 0], [s * (o - ht), h], [s * (o + ht), h], [s * (o + ht), 0]];
    add(strip(td, p, 8, true), barMat, true, true);
  }
  // Neon top rails
  const cy = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x00e5ff).multiplyScalar(3), side: THREE.DoubleSide });
  const mg = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2bd6).multiplyScalar(3), side: THREE.DoubleSide });
  add(strip(td, [[-(o - 0.2), h + 0.03], [-(o + 0.2), h + 0.03]], 8, true), cy, false, false);
  add(strip(td, [[o - 0.2, h + 0.03], [o + 0.2, h + 0.03]], 8, true), mg, false, false);

  // Start / finish line + gantry
  const th = Math.atan2(td.tx[0], td.tz[0]);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(R.halfWidth * 2, 3).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      map: (() => { const t = TX.checkerTexture(); t.repeat.set(12, 1.5); return t; })(),
      roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }),
  );
  line.position.set(td.px[0], 0.03, td.pz[0]);
  line.rotation.y = th;
  line.receiveShadow = true;
  group.add(line);

  const gantry = new THREE.Group();
  gantry.position.set(td.px[0], 0, td.pz[0]);
  gantry.rotation.y = th;
  const steel = new THREE.MeshStandardMaterial({ color: 0x1b1f2e, roughness: 0.4, metalness: 0.7 });
  const span = (o + 1.5) * 2;
  for (const s of [-1, 1]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.7, 9, 0.7), steel);
    pil.position.set(s * (o + 1.5), 4.5, 0); pil.castShadow = true; gantry.add(pil);
  }
  const bannerMat = new THREE.MeshBasicMaterial({ map: TX.bannerTexture(), color: new THREE.Color(1.6, 1.6, 1.6) });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 1.7, 0.5), [steel, steel, steel, steel, bannerMat, bannerMat]);
  beam.position.set(0, 9, 0); gantry.add(beam);
  const lightBar = new THREE.Mesh(
    new THREE.BoxGeometry(span, 0.12, 0.6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x00e5ff).multiplyScalar(3) }),
  );
  lightBar.position.set(0, 8.05, 0); gantry.add(lightBar);
  group.add(gantry);

  // Chevron boards on the outside of corners
  const chevMats = [
    new THREE.MeshBasicMaterial({ map: TX.chevronTexture(false), side: THREE.DoubleSide, color: new THREE.Color(1.3, 1.3, 1.3) }),
    new THREE.MeshBasicMaterial({ map: TX.chevronTexture(true), side: THREE.DoubleSide, color: new THREE.Color(1.3, 1.3, 1.3) }),
  ];
  const boardGeo = new THREE.PlaneGeometry(3.4, 2.5);
  const lists = [[], []];
  for (let i = 8; i < td.N; i += 6) {
    const k = td.k[i];
    if (Math.abs(k) < 0.007) continue;
    const latSign = k > 0 ? -1 : 1; // outer side
    const lat = latSign * (o - 0.5);
    const x = td.px[i] + td.nx[i] * lat, z = td.pz[i] + td.nz[i] * lat;
    const c = Math.cos(0.7), s = Math.sin(0.7);
    const dx = -latSign * td.nx[i] * c - td.tx[i] * s;
    const dz = -latSign * td.nz[i] * c - td.tz[i] * s;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 2.4, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(dx, dz), 0)),
      new THREE.Vector3(1, 1, 1),
    );
    lists[latSign < 0 ? 0 : 1].push(m);
  }
  lists.forEach((l, n) => {
    if (!l.length) return;
    const im = new THREE.InstancedMesh(boardGeo, chevMats[n], l.length);
    l.forEach((m, i) => im.setMatrixAt(i, m));
    group.add(im);
  });

  // Street lights (instanced) + light pools
  const step = 13;
  const lamps = [];
  for (let i = 0, n = 0; i < td.N; i += step, n++) {
    const side = n % 2 ? 1 : -1;
    const lat = side * (o + 2.2);
    const x = td.px[i] + td.nx[i] * lat, z = td.pz[i] + td.nz[i] * lat;
    const inx = -side * td.nx[i], inz = -side * td.nz[i];
    lamps.push({ x, z, phi: Math.atan2(-inz, inx), inx, inz });
  }
  const poleGeo = new THREE.CylinderGeometry(0.13, 0.18, 8, 6).translate(0, 4, 0);
  const armGeo = new THREE.BoxGeometry(2.6, 0.14, 0.14).translate(1.3, 8, 0);
  const headGeo = new THREE.BoxGeometry(1, 0.14, 0.45).translate(2.4, 7.93, 0);
  const metal = new THREE.MeshStandardMaterial({ color: 0x20243a, roughness: 0.5, metalness: 0.6 });
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc489).multiplyScalar(3.5) });
  const poles = new THREE.InstancedMesh(poleGeo, metal, lamps.length);
  const arms = new THREE.InstancedMesh(armGeo, metal, lamps.length);
  const heads = new THREE.InstancedMesh(headGeo, lampMat, lamps.length);
  const pools = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: TX.glowTexture(), color: new THREE.Color(0xff9a50).multiplyScalar(0.55),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
    lamps.length,
  );
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  lamps.forEach((l, i) => {
    q.setFromEuler(e.set(0, l.phi, 0));
    m4.compose(new THREE.Vector3(l.x, 0, l.z), q, one);
    poles.setMatrixAt(i, m4); arms.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(l.x + l.inx * 8, 0.06, l.z + l.inz * 8), new THREE.Quaternion(), one);
    pools.setMatrixAt(i, m4);
  });
  pools.renderOrder = 2;
  group.add(poles, arms, heads, pools);

  return group;
}
