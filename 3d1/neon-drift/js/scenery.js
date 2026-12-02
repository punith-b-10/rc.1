// Sky dome, stars, ground, city skyline and trees.
import * as THREE from 'three';
import * as TX from './textures.js';

export function buildScenery(td, aniso = 4) {
  const group = new THREE.Group();

  // Sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `varying vec3 vP; void main(){
        float h=normalize(vP).y;
        vec3 top=vec3(0.008,0.012,0.045), mid=vec3(0.07,0.03,0.17), hor=vec3(0.32,0.07,0.32);
        vec3 c=mix(hor,mid,smoothstep(0.0,0.18,h));
        c=mix(c,top,smoothstep(0.1,0.7,h));
        c=mix(c,vec3(0.04,0.015,0.06),smoothstep(0.0,-0.15,h));
        gl_FragColor=vec4(c,1.0);}`,
    }),
  );
  sky.renderOrder = -10; sky.frustumCulled = false;
  group.add(sky);

  // Stars
  const sp = [];
  for (let i = 0; i < 700; i++) {
    const u = Math.random(), v = 0.08 + Math.random() * 0.92, th = u * Math.PI * 2, r = Math.sqrt(1 - v * v);
    sp.push(Math.cos(th) * r * 1700, v * 1700, Math.sin(th) * r * 1700);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 }));
  stars.frustumCulled = false;
  group.add(stars);

  // Ground
  const gt = TX.groundTexture(aniso); gt.repeat.set(400, 400);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: gt, roughness: 0.95, metalness: 0 }),
  );
  ground.position.y = -0.06; ground.receiveShadow = true;
  group.add(ground);

  // Helper: min distance² to track (subsampled)
  const pts = [];
  for (let i = 0; i < td.N; i += 4) pts.push([td.px[i], td.pz[i]]);
  const minD = (x, z) => {
    let b = 1e12;
    for (const [px, pz] of pts) { const d = (x - px) ** 2 + (z - pz) ** 2; if (d < b) b = d; }
    return Math.sqrt(b);
  };

  // City skyline: 3 height classes with UVs scaled for windows
  const winTex = TX.windowTexture(aniso);
  const bMat = new THREE.MeshStandardMaterial({
    color: 0x131829, roughness: 0.7, metalness: 0.25,
    emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 1.1,
  });
  const classes = [40, 80, 130].map((H) => {
    const g = new THREE.BoxGeometry(1, H, 1).translate(0, H / 2, 0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * (H / 12));
    return { H, g, list: [] };
  });
  let tries = 0;
  while (tries++ < 3000 && classes.reduce((a, c) => a + c.list.length, 0) < 260) {
    const x = (Math.random() - 0.5) * 2400 + 0, z = (Math.random() - 0.5) * 2200 - 200;
    if (minD(x, z) < 150) continue;
    const c = classes[(Math.random() * 3) | 0];
    c.list.push([x, z, 18 + Math.random() * 26, 18 + Math.random() * 26, 0.85 + Math.random() * 0.4, Math.random() * Math.PI]);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  classes.forEach((c) => {
    if (!c.list.length) return;
    const im = new THREE.InstancedMesh(c.g, bMat, c.list.length);
    c.list.forEach(([x, z, w, d, hs, r], i) => {
      m4.compose(new THREE.Vector3(x, 0, z), q.setFromEuler(e.set(0, r, 0)), new THREE.Vector3(w, hs, d));
      im.setMatrixAt(i, m4);
    });
    group.add(im);
  });

  // Trees
  const treeGeo = new THREE.ConeGeometry(2.2, 7, 6).translate(0, 3.5 + 0.5, 0);
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x0f3a2e, emissive: 0x04140f, roughness: 1 });
  const trees = [];
  tries = 0;
  while (tries++ < 3000 && trees.length < 320) {
    const i = (Math.random() * td.N) | 0;
    const off = (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 90);
    const x = td.px[i] + td.nx[i] * off, z = td.pz[i] + td.nz[i] * off;
    if (minD(x, z) < 22) continue;
    trees.push([x, z, 0.8 + Math.random() * 1.1]);
  }
  const tim = new THREE.InstancedMesh(treeGeo, treeMat, trees.length);
  trees.forEach(([x, z, s], i) => {
    m4.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
    tim.setMatrixAt(i, m4);
  });
  tim.castShadow = false;
  group.add(tim);

  return { group, update(cam) { sky.position.copy(cam.position); stars.position.copy(cam.position); } };
}
