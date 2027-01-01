import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LAYOUT, TOKENS, assetUrl } from './config';
import { brassMaterial, paperMaterial, rng, waterNormal, type PaperMaps } from './textures';

export interface FoldState { bridge: boolean; stair: boolean }
export interface GroundHit { y: number; zone: 'start' | 'mid' | 'pagoda' | 'bridge' | 'stair' }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Point along the spiral staircase arc (progress 0..1). */
export function stairPointAt(p: number) {
  const s = LAYOUT.stair;
  const a = s.startAngle + s.sweep * p;
  return {
    x: LAYOUT.pagoda.x + Math.cos(a) * s.radius,
    z: LAYOUT.pagoda.z + Math.sin(a) * s.radius,
    y: lerp(s.y0, s.y1, p),
    angle: a,
  };
}
const stairStart = stairPointAt(0);
const midEdge = (() => {
  const dx = LAYOUT.pagoda.x - LAYOUT.mid.x, dz = LAYOUT.pagoda.z - LAYOUT.mid.z;
  const L = Math.hypot(dx, dz);
  return { x: LAYOUT.mid.x + (dx / L) * 4.4, z: LAYOUT.mid.z + (dz / L) * 4.4, y: LAYOUT.mid.y };
})();

function segGround(x: number, z: number, ax: number, az: number, bx: number, bz: number, ya: number, yb: number, halfW: number): number | null {
  const abx = bx - ax, abz = bz - az;
  const len2 = abx * abx + abz * abz;
  let t = ((x - ax) * abx + (z - az) * abz) / len2;
  t = Math.max(-0.06, Math.min(1.06, t));
  const px = ax + abx * t, pz = az + abz * t;
  if (Math.hypot(x - px, z - pz) > halfW) return null;
  return lerp(ya, yb, Math.max(0, Math.min(1, t)));
}

/** Unified walkable-surface query over islands, bridge, connector and spiral stair. */
export function groundAt(x: number, z: number, fold: FoldState): GroundHit | null {
  const hits: GroundHit[] = [];
  const s = LAYOUT.start;
  const es = ((x - s.x) / s.rx) ** 2 + ((z - s.z) / s.rz) ** 2;
  if (es <= 1) hits.push({ y: s.y, zone: 'start' });

  const m = LAYOUT.mid;
  if (Math.hypot(x - m.x, z - m.z) <= m.r) hits.push({ y: m.y, zone: 'mid' });

  const p = LAYOUT.pagoda;
  if (Math.hypot(x - p.x, z - p.z) <= p.r) hits.push({ y: p.y, zone: 'pagoda' });

  if (fold.bridge) {
    const y = segGround(x, z, LAYOUT.bridgeA.x, LAYOUT.bridgeA.z, LAYOUT.bridgeB.x, LAYOUT.bridgeB.z, LAYOUT.bridgeA.y, LAYOUT.bridgeB.y, 1.35);
    if (y !== null) hits.push({ y, zone: 'bridge' });
  }
  if (fold.stair) {
    const yc = segGround(x, z, midEdge.x, midEdge.z, stairStart.x, stairStart.z, midEdge.y, stairStart.y, 1.7);
    if (yc !== null) hits.push({ y: yc, zone: 'stair' });
    const dx = x - p.x, dz = z - p.z;
    const r = Math.hypot(dx, dz);
    if (r > 5.9 && r < 9.4) {
      const a = Math.atan2(dz, dx);
      let rel = (LAYOUT.stair.startAngle - a) % (Math.PI * 2);
      if (rel < 0) rel += Math.PI * 2;
      const sweepAbs = Math.abs(LAYOUT.stair.sweep);
      if (rel <= sweepAbs + 0.12) {
        const prog = Math.min(1, rel / sweepAbs);
        hits.push({ y: lerp(LAYOUT.stair.y0, LAYOUT.stair.y1, prog), zone: 'stair' });
      }
    }
  }
  if (!hits.length) return null;
  return hits.reduce((best, h) => (h.y > best.y ? h : best));
}

const gltfLoader = new GLTFLoader();
export async function loadGLB(path: string): Promise<THREE.Object3D | null> {
  try {
    const g = await gltfLoader.loadAsync(assetUrl(path));
    return g.scene;
  } catch (e) {
    console.warn(`[Chrono-Origami] GLB ${path} unavailable, using procedural fallback`, e);
    return null;
  }
}

function jitterGeo(geo: THREE.BufferGeometry, amt: number, rand: () => number, keepTopY?: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (keepTopY !== undefined && Math.abs(y - keepTopY) < 0.01) continue;
    pos.setX(i, pos.getX(i) + (rand() - 0.5) * amt);
    pos.setZ(i, pos.getZ(i) + (rand() - 0.5) * amt);
    if (keepTopY === undefined || y < keepTopY - 0.01) pos.setY(i, y + (rand() - 0.5) * amt * 0.7);
  }
  geo.computeVertexNormals();
  return geo;
}

export interface WorldRefs {
  update: (t: number, dt: number) => void;
  waterfallMats: THREE.MeshStandardMaterial[];
  setWaterfallLevel: (v: number) => void;
}

export function buildWorld(scene: THREE.Scene, maps: PaperMaps): WorldRefs {
  const rand = rng(20270101);
  const paper = paperMaterial(maps);
  const paperWarm = paperMaterial(maps, '#f3dfc2');
  const paperShadow = paperMaterial(maps, '#e6d2b2');
  const roofMat = paperMaterial(maps, TOKENS.colors.roof);
  const pineMat = paperMaterial(maps, TOKENS.colors.pine);
  const brass = brassMaterial();

  scene.fog = new THREE.FogExp2(new THREE.Color(TOKENS.colors.fog), TOKENS.colors.fogDensity);

  // ---- sky dome (peach gradient + sun glow) ----
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(220, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(TOKENS.colors.skyTop) },
        horizon: { value: new THREE.Color(TOKENS.colors.skyHorizon) },
        bottom: { value: new THREE.Color('#e9a87e') },
        sunDir: { value: new THREE.Vector3(-0.55, 0.42, 0.35).normalize() },
        sunCol: { value: new THREE.Color('#ffdfae') },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vDir; uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol;
        void main(){
          float h = vDir.y;
          vec3 col = h > 0.0 ? mix(horizon, top, pow(h, 0.35)) : mix(horizon, bottom, pow(-h, 0.7));
          float s = pow(max(dot(normalize(vDir), sunDir), 0.0), 18.0);
          col += sunCol * s * 0.55;
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  scene.add(sky);

  // ---- lights ----
  const sun = new THREE.DirectionalLight(new THREE.Color(TOKENS.colors.sun), 2.15);
  sun.position.set(-26, 28, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -34; sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34; sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0006;
  sun.target.position.set(6, 2, -6);
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(new THREE.Color(TOKENS.colors.hemisphereSky), new THREE.Color(TOKENS.colors.hemisphereGround), 0.62));

  const animated: Array<(t: number, dt: number) => void> = [];

  // ---- islands ----
  function makeIsland(cx: number, topY: number, cz: number, rTop: number, rBottom: number, depth: number, squishZ: number, mat: THREE.Material, seed: number) {
    const r = rng(seed);
    const group = new THREE.Group();
    const rotY = r() * Math.PI;
    const amt = rTop * 0.1;
    const chunkH = depth * 0.52;
    const chunkGeo = jitterGeo(new THREE.CylinderGeometry(rTop, rTop * 0.8, chunkH, 9, 2), amt, r, chunkH / 2);
    const chunk = new THREE.Mesh(chunkGeo, mat);
    chunk.position.set(cx, topY - chunkH / 2, cz);
    const underH = depth * 0.48;
    const underGeo = jitterGeo(new THREE.CylinderGeometry(rTop * 0.8, rBottom, underH, 9, 2), amt * 0.8, r);
    const under = new THREE.Mesh(underGeo, mat);
    under.position.set(cx, topY - chunkH - underH / 2, cz);
    for (const m of [chunk, under]) {
      m.scale.z = squishZ;
      m.rotation.y = rotY;
      m.receiveShadow = true; m.castShadow = true;
      group.add(m);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(rBottom * 1.15, depth * 0.34, 7), paperShadow);
    tip.rotation.x = Math.PI;
    tip.rotation.y = rotY;
    tip.position.set(cx, topY - depth - depth * 0.14, cz);
    tip.scale.z = squishZ; tip.castShadow = true;
    group.add(tip);
    scene.add(group);
    return group;
  }
  makeIsland(LAYOUT.start.x, LAYOUT.start.y, LAYOUT.start.z, 7.4, 2.6, 6.5, 0.82, paper, 11);
  makeIsland(LAYOUT.mid.x, LAYOUT.mid.y, LAYOUT.mid.z, 4.9, 1.6, 5, 0.92, paperWarm, 23);
  makeIsland(LAYOUT.pagoda.x, LAYOUT.pagoda.y, LAYOUT.pagoda.z, 7.0, 2.4, 6, 0.95, paper, 37);
  // distant mini islets
  makeIsland(-23, 3.5, -10, 3.2, 0.8, 3.4, 1, paperShadow, 41);
  makeIsland(26, 1.5, 6, 2.6, 0.7, 3, 1, paperShadow, 43);
  makeIsland(-6, 7.5, -22, 2.2, 0.6, 2.6, 1, paperShadow, 47);

  // ---- pagoda ----
  const pagoda = new THREE.Group();
  pagoda.position.set(LAYOUT.pagoda.x + 1.2, LAYOUT.pagoda.y, LAYOUT.pagoda.z - 1.2);
  pagoda.scale.setScalar(1.08);
  scene.add(pagoda);
  const lanternMats: THREE.MeshStandardMaterial[] = [];
  function lantern(x: number, y: number, z: number, s = 1) {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffdf9e'), emissive: new THREE.Color('#ffb84d'), emissiveIntensity: 2.6, roughness: 0.4 });
    lanternMats.push(m);
    const g = new THREE.Group();
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17 * s, 10, 8), m);
    bulb.scale.y = 1.35;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.13 * s, 0.08 * s, 6), brass);
    cap.position.y = 0.26 * s;
    g.add(bulb, cap); g.position.set(x, y, z);
    pagoda.add(g);
    return g;
  }
  function roof(r: number, h: number, y: number) {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(jitterGeo(new THREE.ConeGeometry(r, h, 4, 2), 0.04, rng((r * 100) | 0)), roofMat);
    cone.rotation.y = Math.PI / 4; cone.castShadow = true; cone.receiveShadow = true;
    g.add(cone);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 4), roofMat);
      horn.position.set(Math.cos(a) * r * 0.96, -h * 0.3, Math.sin(a) * r * 0.96);
      horn.rotation.set(Math.sin(a) * 0.85, 0, -Math.cos(a) * 0.85);
      g.add(horn);
    }
    g.position.y = y;
    pagoda.add(g);
    return g;
  }
  function tier(w: number, h: number, y: number, mat: THREE.Material = paperWarm) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
    m.position.y = y; m.castShadow = true; m.receiveShadow = true;
    pagoda.add(m); return m;
  }
  // windows (warm lit) on front face (+Z local, faces the terrace/camera)
  const winMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#6b4423'), emissive: new THREE.Color('#ffbe62'), emissiveIntensity: 0.9, roughness: 0.6 });
  function windows(y: number, half: number, n: number) {
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : -half + (i * 2 * half) / (n - 1);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.06), winMat);
      win.position.set(x, y, half + 0.04);
      pagoda.add(win);
    }
  }
  tier(4.4, 1.9, 0.95); roof(4.5, 1.15, 2.45); windows(1.05, 2.2, 3);
  tier(3.3, 1.5, 3.35); roof(3.6, 1.0, 4.55); windows(3.4, 1.65, 3);
  tier(2.2, 1.2, 5.5); roof(2.5, 0.9, 6.5); windows(5.5, 1.1, 2);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.1, 6), brass);
  spire.position.y = 7.4; pagoda.add(spire);
  const spireBall = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), brass);
  spireBall.position.y = 7.05; pagoda.add(spireBall);
  // door + terrace steps (front, toward goal lantern)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.5, 0.08), new THREE.MeshStandardMaterial({ color: new THREE.Color('#7a4a2b'), roughness: 0.85, flatShading: true }));
  door.position.set(0, 0.78, 2.24); pagoda.add(door);
  // corner lanterns under each roof
  for (const [y, rr] of [[1.95, 2.5], [4.05, 1.9], [6.0, 1.25]] as const) {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      lantern(Math.cos(a) * rr, y, Math.sin(a) * rr, 0.9);
    }
  }
  // railing around tier-1 balcony front
  const railMat = paperMaterial(maps, '#b3764f');
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.55, 0.09), railMat);
    post.position.set(i * 0.95, 2.15, 2.35); pagoda.add(post);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.09, 0.09), railMat);
  rail.position.set(0, 2.42, 2.35); pagoda.add(rail);

  const goalLight = new THREE.PointLight(new THREE.Color('#ffb84d'), 6, 17, 2);
  goalLight.position.set(LAYOUT.goal.x, LAYOUT.pagoda.y + 2.2, LAYOUT.goal.z);
  scene.add(goalLight);

  // ---- astrolabe rings + gears around pagoda ----
  const astrolabe = new THREE.Group();
  astrolabe.position.set(pagoda.position.x, LAYOUT.pagoda.y + 3.4, pagoda.position.z);
  scene.add(astrolabe);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.09, 8, 64), brass);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(6.3, 0.07, 8, 64), brass);
  ring1.rotation.x = 1.15; ring2.rotation.x = 0.5; ring2.rotation.y = 0.7;
  astrolabe.add(ring1, ring2);
  animated.push((t) => {
    ring1.rotation.z = t * 0.11; ring1.rotation.x = 1.15 + Math.sin(t * 0.23) * 0.25;
    ring2.rotation.z = -t * 0.07; ring2.rotation.y = 0.7 + t * 0.05;
    astrolabe.rotation.y = t * 0.05;
  });

  const spinners: Array<{ obj: THREE.Object3D; speed: number }> = [];
  async function addGear(pos: THREE.Vector3, yaw: number, scale: number, speed: number) {
    const holder = new THREE.Group();
    holder.position.copy(pos); holder.rotation.y = yaw;
    const loaded = await loadGLB('models/clockwork_gear.glb');
    let gear: THREE.Object3D;
    if (loaded) {
      loaded.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; const m = (o.material as THREE.MeshStandardMaterial); if (m) { m.metalness = 0.8; m.roughness = 0.38; m.envMapIntensity = 1.1; } } });
      gear = loaded;
    } else {
      gear = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.22, 12), brass);
      gear.rotation.x = Math.PI / 2;
    }
    gear.scale.setScalar(scale);
    holder.add(gear); scene.add(holder);
    spinners.push({ obj: gear, speed });
  }
  addGear(new THREE.Vector3(LAYOUT.pagoda.x - 3.4, LAYOUT.pagoda.y - 1.6, LAYOUT.pagoda.z + 3.8), 0.8, 1.5, 0.7);
  addGear(new THREE.Vector3(LAYOUT.pagoda.x + 3.9, LAYOUT.pagoda.y - 2.6, LAYOUT.pagoda.z + 2.2), 1.2, 1.0, -1.1);
  addGear(new THREE.Vector3(LAYOUT.pagoda.x - 1.4, LAYOUT.pagoda.y - 3.8, LAYOUT.pagoda.z + 4.6), 0.5, 0.8, 1.6);
  addGear(new THREE.Vector3(LAYOUT.start.x + 5.4, -1.8, LAYOUT.start.z + 3.4), 0.9, 1.1, -0.6);
  // astrolabe GLB ring orbiting the pagoda
  loadGLB('models/astrolabe_ring.glb').then((ring) => {
    if (!ring) return;
    ring.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; if (m) { m.metalness = 0.8; m.roughness = 0.4; m.envMapIntensity = 1.1; } } });
    ring.scale.setScalar(3.1);
    const holder = new THREE.Group();
    holder.position.copy(astrolabe.position);
    holder.add(ring); scene.add(holder);
    animated.push((t) => { ring.rotation.z = t * 0.16; holder.rotation.x = Math.sin(t * 0.18) * 0.7; holder.rotation.y = t * 0.09; });
  });
  // starter pagoda island as a distant silhouette islet
  loadGLB('models/pagoda_island_starter.glb').then((p) => {
    if (!p) return;
    p.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; const m = o.material as THREE.MeshStandardMaterial; if (m) m.envMapIntensity = 0.05; } });
    p.position.set(-11.5, 5.2, -19); p.scale.setScalar(0.8);
    scene.add(p);
  });

  // ---- waterfall ribbons ----
  const waterfallMats: THREE.MeshStandardMaterial[] = [];
  function waterfall(x: number, y: number, z: number, w: number, h: number, rotY: number, opacity: number) {
    const geo = new THREE.PlaneGeometry(w, h, 6, 22);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const ly = pos.getY(i);
      const t = (ly + h / 2) / h; // 0 bottom .. 1 top
      pos.setZ(i, Math.pow(1 - t, 2) * 1.9 + Math.sin(ly * 1.4) * 0.12);
      pos.setX(i, pos.getX(i) + Math.sin(ly * 0.9) * 0.35 * (1 - t));
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1fb6ac'),
      emissive: new THREE.Color('#0e8f86'), emissiveIntensity: 0.55,
      normalMap: waterNormal(1, 3), normalScale: new THREE.Vector2(0.8, 0.8),
      transparent: true, opacity, side: THREE.DoubleSide, roughness: 0.18, metalness: 0, envMapIntensity: 0.08,
      depthWrite: false,
    });
    waterfallMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z); mesh.rotation.y = rotY;
    scene.add(mesh);
    animated.push((t) => { if (mat.normalMap) mat.normalMap.offset.y = -t * 0.55; });
    return mesh;
  }
  waterfall(12.6, 1.9, -9.3, 2.4, 10.6, -0.75, 0.82);
  waterfall(11.2, 2.6, -8.2, 1.1, 8.6, -0.75, 0.5);
  const fallLight = new THREE.PointLight(new THREE.Color('#35d8c8'), 16, 15, 2);
  fallLight.position.set(11.5, 2.5, -7.5);
  scene.add(fallLight);

  // ---- cranes (GLB, gliding circles) ----
  interface Crane { obj: THREE.Object3D; cx: number; cz: number; r: number; h: number; speed: number; phase: number }
  const cranes: Crane[] = [];
  loadGLB('models/origami_crane.glb').then((proto) => {
    if (!proto) return;
    const defs: Array<[number, number, number, number, number, number]> = [
      [2, -2, 13, 9.5, 0.05, 0], [6, -8, 16, 12, -0.04, 2.2], [-8, 2, 12, 8, 0.06, 4.0],
      [12, -4, 15, 14, 0.045, 1.1], [-2, -12, 18, 11, -0.05, 5.3], [16, 2, 11, 7.5, 0.07, 3.1],
      [-12, -8, 14, 13, -0.055, 0.7],
    ];
    for (const [cx, cz, r, h, speed, phase] of defs) {
      const c = proto.clone(true);
      c.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = false; const m = o.material as THREE.MeshStandardMaterial; if (m) m.envMapIntensity = 0.05; } });
      c.scale.setScalar(0.85 + rand() * 0.4);
      scene.add(c);
      cranes.push({ obj: c, cx, cz, r, h, speed, phase });
    }
  });
  animated.push((t) => {
    for (const c of cranes) {
      const a = t * c.speed + c.phase;
      const x = c.cx + Math.cos(a) * c.r, z = c.cz + Math.sin(a) * c.r;
      const y = c.h + Math.sin(t * 0.6 + c.phase * 3) * 0.7;
      c.obj.position.set(x, y, z);
      const dir = c.speed > 0 ? 1 : -1;
      // orient +X (model forward) along velocity:
      const vx = -Math.sin(a) * dir, vz = Math.cos(a) * dir;
      c.obj.rotation.y = Math.atan2(-vz, vx);
      c.obj.rotation.z = Math.sin(t * 1.3 + c.phase * 5) * 0.12;
    }
  });

  // ---- decor: pines, rocks, grass, floating shards, clouds ----
  function pine(x: number, y: number, z: number, s: number) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * s, 0.14 * s, 0.7 * s, 6), new THREE.MeshStandardMaterial({ color: new THREE.Color('#7a4a2b'), roughness: 0.9, flatShading: true }));
    trunk.position.y = 0.35 * s; g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry((1.05 - i * 0.26) * s, 1.15 * s, 7), pineMat);
      cone.position.y = (0.85 + i * 0.62) * s; cone.castShadow = true;
      g.add(cone);
    }
    g.position.set(x, y, z); g.rotation.y = rand() * Math.PI * 2;
    scene.add(g);
  }
  pine(-11.6, 0, 0.2, 1.25); pine(-10.5, 0, -0.5, 0.8); pine(-6, 7.5, -22, 0.65); pine(-13.2, 0, 6.8, 0.8); pine(-12.8, 0, 2.8, 0.9);
  pine(6.2, 3.0, -0.4, 0.9); pine(10.2, 3.0, 3.4, 0.7);
  pine(LAYOUT.pagoda.x + 4.6, LAYOUT.pagoda.y, LAYOUT.pagoda.z - 3.4, 1.1);
  pine(LAYOUT.pagoda.x - 4.8, LAYOUT.pagoda.y, LAYOUT.pagoda.z + 3.1, 0.9);

  function rock(x: number, y: number, z: number, s: number, mat: THREE.Material = paperShadow) {
    const m = new THREE.Mesh(jitterGeo(new THREE.DodecahedronGeometry(s, 0), s * 0.18, rand), mat);
    m.position.set(x, y, z); m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m); return m;
  }
  rock(-11.5, 0.4, 6.4, 0.9); rock(-12.3, 0.25, 3.2, 0.55); rock(-9.5, 0.25, 7.8, 0.5);
  rock(10.4, 3.25, 0.2, 0.5); rock(5.6, 3.2, 4.2, 0.65);
  rock(LAYOUT.pagoda.x - 4.4, LAYOUT.pagoda.y + 0.3, LAYOUT.pagoda.z - 4.2, 0.8);
  rock(LAYOUT.pagoda.x + 5.2, LAYOUT.pagoda.y + 0.25, LAYOUT.pagoda.z + 1.6, 0.6);

  const grassMat = paperMaterial(maps, '#cbb astonished'.slice(0, 4) === '#cbb' ? '#cdbb96' : '#cdbb96');
  function tufts(cx: number, cz: number, y: number, rad: number, count: number, seed: number) {
    const r = rng(seed);
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.85;
      const g = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.38 + r() * 0.22, 4), grassMat);
        blade.position.set((r() - 0.5) * 0.25, 0.25, (r() - 0.5) * 0.25);
        blade.rotation.set((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
        g.add(blade);
      }
      g.position.set(x, y, z); scene.add(g);
    }
  }
  tufts(LAYOUT.start.x, LAYOUT.start.z, 0, 6.4, 26, 5);
  tufts(LAYOUT.mid.x, LAYOUT.mid.z, 3.0, 4.0, 14, 9);
  tufts(LAYOUT.pagoda.x, LAYOUT.pagoda.z, LAYOUT.pagoda.y, 5.8, 18, 13);

  // stepping-stone path from the fox's start to the golden crease
  const stoneMat = paperMaterial(maps, '#d9c39c');
  for (const [sx, sz, sr] of [[-4.1, 2.9, 0.62], [-2.9, 3.0, 0.52], [-1.9, 3.1, 0.66], [-0.9, 3.1, 0.5]] as const) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr * 1.12, 0.09, 7), stoneMat);
    stone.position.set(sx, 0.045, sz);
    stone.rotation.y = rand() * 3;
    stone.receiveShadow = true;
    scene.add(stone);
  }

  // little paper flowers nodding on the home cliff
  const blossomMats = [paperMaterial(maps, '#e8907c'), paperMaterial(maps, '#f2b8c6'), paperMaterial(maps, '#ffd98a')];
  function flower(x: number, y: number, z: number, i: number) {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.34, 5), grassMat);
    stem.position.y = 0.17; stem.rotation.z = (rand() - 0.5) * 0.25;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.10, 0), blossomMats[i % 3]);
    head.position.set(stem.rotation.z * -0.5, 0.38, 0);
    head.scale.y = 0.65;
    head.castShadow = true;
    g.add(stem, head);
    g.position.set(x, y, z);
    scene.add(g);
  }
  flower(-6.2, 0, 6.8, 0); flower(-2.4, 0, 5.6, 1); flower(-8.8, 0, -0.6, 2);
  flower(-1.8, 0, 3.4, 0); flower(6.4, 3.0, 0.2, 1); flower(12.6, 6.8, -9.2, 2);

  // floating paper shards drifting between islands
  const shards: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const m = rock(-10 + rand() * 30, -3.5 + rand() * 4, -16 + rand() * 16, 0.16 + rand() * 0.26, paperWarm);
    shards.push(m);
  }
  animated.push((t) => {
    shards.forEach((m, i) => { m.position.y += Math.sin(t * 0.5 + i * 1.7) * 0.0016; m.rotation.y = t * 0.1 + i; });
    for (const s of spinners) s.obj.rotation.z += s.speed * 0.016;
    for (let i = 0; i < lanternMats.length; i++) lanternMats[i].emissiveIntensity = 1.25 + Math.sin(t * 2.2 + i * 1.3) * 0.25;
  });

  // cloud sea below (soft flattened paper clouds in the mist)
  const cloudMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#f3cdaa'), roughness: 1, flatShading: true, emissive: new THREE.Color('#eebd97'), emissiveIntensity: 0.04, transparent: true, opacity: 0.5, envMapIntensity: 0.03 });
  const r2 = rng(99);
  for (let i = 0; i < 26; i++) {
    const rad = 45 + r2() * 55, a = r2() * Math.PI * 2;
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(4 + r2() * 7, 1), cloudMat);
    c.position.set(Math.cos(a) * rad + 4, -18 - r2() * 8, Math.sin(a) * rad - 4);
    c.scale.y = 0.18; c.rotation.y = r2() * 3;
    scene.add(c);
  }

  let waterfallLevel = 1;
  return {
    waterfallMats,
    setWaterfallLevel(v: number) {
      waterfallLevel = v;
      waterfallMats[0].opacity = 0.10 + 0.72 * v;
      if (waterfallMats[1]) waterfallMats[1].opacity = 0.06 + 0.44 * v;
      fallLight.intensity = 5 + 11 * v;
    },
    update(t: number, dt: number) {
      for (const f of animated) f(t, dt);
      void waterfallLevel;
    },
  };
}
