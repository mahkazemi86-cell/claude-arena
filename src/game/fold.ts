import * as THREE from 'three';
import { LAYOUT } from './config';
import { stairPointAt, type FoldState } from './world';
import { paperMaterial, type PaperMaps } from './textures';

export const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface AnimSeg { pivot: THREE.Object3D; from: number; to: number; delay: number; dur: number; mat?: THREE.MeshStandardMaterial; sparkAt?: THREE.Object3D; startAt?: number }

function glowSprite(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,220,150,0.9)');
  g.addColorStop(1, 'rgba(255,180,60,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

class Sparks {
  points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private cursor = 0;
  constructor(scene: THREE.Scene, n = 320) {
    this.pos = new Float32Array(n * 3).fill(-999);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.32, map: glowSprite(), color: new THREE.Color('#ffcf6a'),
      transparent: true, opacity: 0.95, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  burst(origin: THREE.Vector3, count: number, speed = 4.5, spreadY = 1.6) {
    const n = this.life.length;
    for (let k = 0; k < count; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % n;
      this.pos[i * 3] = origin.x; this.pos[i * 3 + 1] = origin.y; this.pos[i * 3 + 2] = origin.z;
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - Math.PI / 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      this.vel[i * 3] = Math.cos(a) * Math.cos(e) * sp;
      this.vel[i * 3 + 1] = Math.abs(Math.sin(e) * sp) * 0.7 + Math.random() * spreadY;
      this.vel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * sp;
      this.life[i] = 0.9 + Math.random() * 1.1;
    }
  }
  update(dt: number) {
    for (let i = 0; i < this.life.length; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
      this.vel[i * 3 + 1] -= 2.6 * dt;
      const drag = 1 - 0.7 * dt;
      this.vel[i * 3] *= drag; this.vel[i * 3 + 1] *= drag; this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}

interface Crease { group: THREE.Group; barMat: THREE.MeshStandardMaterial; ringMat: THREE.MeshStandardMaterial; ring: THREE.Mesh; pos: THREE.Vector3 }

export class FoldSystem {
  group = new THREE.Group();
  creases: Crease[] = [];
  sparks: Sparks;
  /** next fold index expected: 0 bridge, 1 stair, 2 pagoda wake, 3 all done */
  completed = 0;
  animating = false;
  foldProgress = 0; // 0..1 of the currently running fold (for compass spin / waterfall fade)
  private segs: AnimSeg[] = [];
  private animStart = -1;
  private animIndex = -1;
  private animDur = 0;
  private sparkTimer = 0;
  private bridgePivots: THREE.Group[] = [];
  private bridgeFolded: number[] = [];
  private stairPivots: THREE.Group[] = [];
  private stairMats: THREE.MeshStandardMaterial[] = [];
  private connector: THREE.Group | null = null;
  private landings: THREE.Mesh[] = [];
  private dust: THREE.Points;
  private onComplete: (index: number) => void;
  private setWaterfallLevel: (v: number) => void;

  constructor(scene: THREE.Scene, maps: PaperMaps, foldState: FoldState, opts: { onComplete: (i: number) => void; setWaterfallLevel: (v: number) => void }) {
    this.onComplete = opts.onComplete;
    this.setWaterfallLevel = opts.setWaterfallLevel;
    this.sparks = new Sparks(scene);
    scene.add(this.group);

    // ambient golden dust motes drifting in the warm air
    {
      const n = 220; const p = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        p[i * 3] = -18 + Math.random() * 44; p[i * 3 + 1] = -4 + Math.random() * 16; p[i * 3 + 2] = -20 + Math.random() * 30;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      this.dust = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.12, map: glowSprite(), color: new THREE.Color('#ffe6b0'), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.dust.frustumCulled = false;
      scene.add(this.dust);
    }

    this.buildBridge(maps);
    this.buildStair(maps);
    this.buildCreases(maps, foldState);
    this.foldStateRef = foldState;
  }
  private foldStateRef: FoldState;

  // ---------------- bridge (chained pivot hierarchy) ----------------
  private buildBridge(maps: PaperMaps) {
    const A = new THREE.Vector3(LAYOUT.bridgeA.x, LAYOUT.bridgeA.y, LAYOUT.bridgeA.z);
    const B = new THREE.Vector3(LAYOUT.bridgeB.x, LAYOUT.bridgeB.y, LAYOUT.bridgeB.z);
    const total = A.distanceTo(B);
    const n = 5, segLen = total / n;
    const yaw = Math.atan2(-(B.z - A.z), B.x - A.x);
    const slope = Math.asin((B.y - A.y) / total);

    const paper = paperMaterial(maps, '#f6e8cd', { emissiveGold: true });
    const root = new THREE.Group();
    root.position.copy(A); root.rotation.y = yaw;
    const rootPitch = new THREE.Group();
    rootPitch.rotation.z = slope;
    root.add(rootPitch);
    this.group.add(root);

    this.bridgeFolded = [-2.3, 2.45, -2.45, 2.45, -2.2];
    let parent: THREE.Object3D = rootPitch;
    for (let i = 0; i < n; i++) {
      const pivot = new THREE.Group();
      if (i > 0) pivot.position.x = segLen;
      pivot.rotation.z = this.bridgeFolded[i];
      const seg = new THREE.Mesh(new THREE.BoxGeometry(segLen * 0.98, 0.16, 2.25), paper);
      seg.position.x = segLen / 2;
      seg.castShadow = true; seg.receiveShadow = true;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 2.25), new THREE.MeshStandardMaterial({ color: new THREE.Color('#ff9d1c'), emissive: new THREE.Color('#ff9d1c'), emissiveIntensity: 1.4, roughness: 0.4 }));
      edge.position.x = segLen * 0.98;
      pivot.add(seg, edge);
      parent.add(pivot);
      this.bridgePivots.push(pivot);
      this.segs.push({ pivot, from: this.bridgeFolded[i], to: 0, delay: i * 0.24, dur: 0.95, sparkAt: pivot });
      parent = pivot;
    }
    // broken stubs at both ends (visible until folded over)
    const stubMat = paperMaterial(maps, '#e9d9bc');
    for (const [p, ry, tilt] of [[A, yaw, 0.5], [B, yaw + Math.PI, 0.9]] as const) {
      const stub = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 2.1), stubMat);
      stub.position.set(p.x, p.y + 0.05, p.z);
      stub.rotation.set(0, ry, tilt * 0.35);
      stub.castShadow = true;
      this.group.add(stub);
    }
  }

  // ---------------- spiral stair (waterfall segments fold up) ----------------
  private buildStair(maps: PaperMaps) {
    const steps = LAYOUT.stair.steps;
    const arcLen = LAYOUT.stair.radius * Math.abs(LAYOUT.stair.sweep);
    const stepLen = arcLen / steps;
    const cream = new THREE.Color('#f6e8cd');
    for (let i = 0; i < steps; i++) {
      const p = (i + 0.5) / steps;
      const pt = stairPointAt(p);
      const a2 = pt.angle + LAYOUT.stair.sweep * 0.02;
      const pt2 = stairPointAt(Math.min(1, p + 0.02));
      const tx = pt2.x - pt.x, tz = pt2.z - pt.z;
      const yaw = Math.atan2(-tz, tx);
      const mat = paperMaterial(maps, '#1f9e93');
      mat.emissive = new THREE.Color('#18b3a6'); mat.emissiveIntensity = 0.2;
      const yawG = new THREE.Group();
      yawG.position.set(pt.x, pt.y, pt.z);
      yawG.rotation.y = yaw;
      const pitch = new THREE.Group();
      pitch.rotation.z = -1.35; // hanging down like ribbon segments
      const step = new THREE.Mesh(new THREE.BoxGeometry(stepLen * 1.25, 0.15, 2.1), mat);
      step.position.x = stepLen / 2;
      step.castShadow = true; step.receiveShadow = true;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.19, 2.35), new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffb84d'), emissive: new THREE.Color('#ff9d1c'), emissiveIntensity: 1.2, roughness: 0.4 }));
      edge.position.x = stepLen * 0.96;
      pitch.add(step, edge);
      yawG.add(pitch);
      yawG.rotation.y += 0; // tangent yaw already (a2 unused kept for clarity)
      void a2;
      this.group.add(yawG);
      this.stairPivots.push(pitch);
      this.stairMats.push(mat);
      this.segs.push({ pivot: pitch, from: -1.35, to: 0, delay: 0.15 + i * 0.17, dur: 0.8, mat, sparkAt: pitch });
      void cream;
    }
    // connector plank mid-islet -> stair foot (folds up first)
    {
      const from = new THREE.Vector3(10.3, LAYOUT.mid.y, -1.8);
      const to = new THREE.Vector3(stairPointAt(0).x, stairPointAt(0).y, stairPointAt(0).z);
      const len = from.distanceTo(to);
      const yaw = Math.atan2(-(to.z - from.z), to.x - from.x);
      const mat = paperMaterial(maps, '#1f9e93');
      mat.emissive = new THREE.Color('#18b3a6'); mat.emissiveIntensity = 0.2;
      const yawG = new THREE.Group();
      yawG.position.copy(from); yawG.rotation.y = yaw;
      const pitch = new THREE.Group(); pitch.rotation.z = -1.35;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(len, 0.15, 2.2), mat);
      plank.position.x = len / 2; plank.castShadow = true; plank.receiveShadow = true;
      pitch.add(plank); yawG.add(pitch);
      this.group.add(yawG);
      this.connector = pitch;
      this.stairMats.push(mat);
      this.segs.push({ pivot: pitch, from: -1.35, to: 0, delay: 0, dur: 0.8, mat, sparkAt: pitch });
    }
    // landing discs appear as the stair wakes
    for (const p of [stairPointAt(0), stairPointAt(1)]) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.5, 0.22, 9), paperMaterial(maps, '#f3e3c4'));
      disc.position.set(p.x, p.y - 0.12, p.z);
      disc.receiveShadow = true; disc.castShadow = true;
      disc.visible = false;
      this.group.add(disc);
      this.landings.push(disc);
    }
  }

  // ---------------- golden creases ----------------
  private buildCreases(maps: PaperMaps, _foldState: FoldState) {
    void maps; void _foldState;
    const mk = (pos: THREE.Vector3, yaw: number) => {
      const g = new THREE.Group();
      g.position.copy(pos); g.rotation.y = yaw;
      const barMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ff9d1c'), emissive: new THREE.Color('#ffab2e'), emissiveIntensity: 2.6, roughness: 0.35 });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 2.7), barMat);
      bar.position.y = 0.14;
      const ringMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffb84d'), emissive: new THREE.Color('#ff9d1c'), emissiveIntensity: 1.6, roughness: 0.4, transparent: true, opacity: 0.9 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.05, 8, 40), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.07;
      g.add(bar, ring);
      const postMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#c69a3f'), metalness: 0.8, roughness: 0.4 });
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.75, 6), postMat);
        post.position.set(0, 0.38, side * 1.42);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), barMat);
        orb.position.set(0, 0.82, side * 1.42);
        g.add(post, orb);
      }
      g.traverse((o) => { o.userData.crease = true; });
      this.group.add(g);
      const crease: Crease = { group: g, barMat, ringMat, ring, pos: pos.clone() };
      this.creases.push(crease);
      return crease;
    };
    const bYaw = Math.atan2(-(LAYOUT.bridgeB.z - LAYOUT.bridgeA.z), LAYOUT.bridgeB.x - LAYOUT.bridgeA.x);
    mk(new THREE.Vector3(LAYOUT.bridgeA.x + 0.4, LAYOUT.bridgeA.y + 0.02, LAYOUT.bridgeA.z - 0.25), bYaw);
    mk(new THREE.Vector3(10.3, LAYOUT.mid.y + 0.02, -1.8), Math.atan2(-(LAYOUT.pagoda.z - LAYOUT.mid.z), LAYOUT.pagoda.x - LAYOUT.mid.x));
    // third crease: golden ring around the pagoda wake-lantern
    mk(new THREE.Vector3(LAYOUT.goal.x, LAYOUT.pagoda.y + 0.02, LAYOUT.goal.z), 0.4);
  }

  creasePos(i: number) { return this.creases[i]?.pos; }
  get pending() { return this.completed; }

  trigger(index: number, now: number): boolean {
    if (index !== this.completed || this.animating) return false;
    const crease = this.creases[index];
    if (crease) this.sparks.burst(new THREE.Vector3(crease.pos.x, crease.pos.y + 0.5, crease.pos.z), 110, 5.5, 2.4);
    if (index === 2) {
      // waking the pagoda: no geometry to fold, just a golden bloom of sparks
      this.animating = true; this.animStart = now; this.animIndex = index; this.animDur = 1.2;
      this.foldProgress = 0;
      return true;
    }
    const from = index === 0 ? 0 : 5;
    const to = index === 0 ? 5 : this.segs.length;
    for (let i = from; i < to; i++) this.segs[i].startAt = now;
    if (index === 1) this.landings.forEach((l) => { l.visible = true; });
    this.animating = true; this.animStart = now; this.animIndex = index;
    this.animDur = index === 0 ? 2.3 : 2.5;
    this.foldProgress = 0;
    return true;
  }

  update(t: number, dt: number) {
    this.sparks.update(dt);
    this.dust.rotation.y = t * 0.012;
    this.dust.position.y = Math.sin(t * 0.25) * 0.3;

    // crease pulse: pending one glows hard, others dim to embers
    this.creases.forEach((c, i) => {
      const active = i === this.completed && !this.animating;
      const done = i < this.completed;
      const pulse = active ? 1.9 + Math.sin(t * 4) * 0.6 : done ? 0.5 : 1.3 + Math.sin(t * 2 + i) * 0.3;
      c.barMat.emissiveIntensity = pulse;
      c.ringMat.emissiveIntensity = active ? 1.35 + Math.sin(t * 4) * 0.4 : 0.4;
      const s = active ? 1 + Math.sin(t * 4) * 0.07 : 1;
      c.ring.scale.set(s, s, 1);
    });

    if (!this.animating) return;
    const elapsed = t - this.animStart;
    this.foldProgress = clamp01(elapsed / this.animDur);
    const range = this.animIndex === 0 ? this.segs.slice(0, 5) : this.animIndex === 1 ? this.segs.slice(5) : [];
    let allDone = true;
    for (const seg of range) {
      const startAt = (seg as AnimSeg & { startAt?: number }).startAt ?? this.animStart;
      const local = clamp01((t - startAt - seg.delay) / seg.dur);
      if (local < 1) allDone = false;
      const e = easeInOutCubic(local);
      seg.pivot.rotation.z = lerp(seg.from, seg.to, e);
      if (seg.mat) {
        seg.mat.color.lerpColors(new THREE.Color('#1f9e93'), new THREE.Color('#f6e8cd'), e);
        seg.mat.emissiveIntensity = lerp(0.2, 0.04, e);
      }
      if (seg.sparkAt && local > 0.05 && local < 0.95 && Math.random() < 0.35) {
        const wp = new THREE.Vector3();
        seg.sparkAt.getWorldPosition(wp);
        this.sparks.burst(wp, 2, 1.6, 0.8);
      }
    }
    if (this.animIndex === 1) this.setWaterfallLevel(1 - this.foldProgress);
    if (this.animIndex === 2 && elapsed > 0.1) {
      const g = this.creases[2].pos;
      this.sparks.burst(new THREE.Vector3(g.x, g.y + 1.2, g.z), 6, 3.5, 2);
    }
    if (allDone || elapsed > this.animDur + 0.4) {
      this.animating = false;
      const idx = this.animIndex;
      this.completed = idx + 1;
      if (idx === 0) this.foldStateRef.bridge = true;
      if (idx === 1) this.foldStateRef.stair = true;
      this.foldProgress = 1;
      this.onComplete(idx);
    }
  }

  reset() {
    this.completed = 0; this.animating = false; this.animIndex = -1; this.foldProgress = 0;
    this.foldStateRef.bridge = false; this.foldStateRef.stair = false;
    this.bridgePivots.forEach((p, i) => { p.rotation.z = this.bridgeFolded[i]; });
    this.stairPivots.forEach((p) => { p.rotation.z = -1.35; });
    if (this.connector) this.connector.rotation.z = -1.35;
    this.stairMats.forEach((m) => { m.color.set('#1f9e93'); m.emissiveIntensity = 0.2; });
    this.landings.forEach((l) => { l.visible = false; });
    this.setWaterfallLevel(1);
  }
}
