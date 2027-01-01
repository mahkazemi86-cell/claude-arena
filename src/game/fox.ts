import * as THREE from 'three';
import { LAYOUT, TOKENS } from './config';
import { groundAt, loadGLB, type FoldState } from './world';
import { paperMaterial, type PaperMaps } from './textures';

export type Zone = 'start' | 'mid' | 'pagoda' | 'bridge' | 'stair';

const ORANGE_PARTS = ['ear', 'tail_tip', 'legs', 'tailtip', 'beak'];

/** Origami fox player: GLB hero when available, procedural paper fox otherwise.
 *  Model forward is +X in both cases. */
export class Fox {
  group = new THREE.Group();
  heading = 0; // radians, rotation.y of the group
  vy = 0;
  grounded = false;
  speed2d = 0;
  zone: Zone = 'start';
  checkpoint = new THREE.Vector3(-3.4, 0, 1.6);
  private legPivots: THREE.Group[] = [];
  private walkPhase = 0;
  private model: THREE.Object3D | null = null;
  private baseY = 0;

  constructor(private maps: PaperMaps, private foldState: FoldState) {
    this.group.position.set(LAYOUT.foxStart.x, 0, LAYOUT.foxStart.z);
    this.heading = 0.13; // face roughly toward mid islet / pagoda (profile to the opening camera)
    this.group.rotation.y = this.heading;
    void this.initModel();
  }

  private async initModel() {
    const glb = await loadGLB('models/origami_fox.glb');
    if (glb) {
      const white = paperMaterial(this.maps, '#f3e6cc');
      const orange = paperMaterial(this.maps, TOKENS.colors.foxOrange);
      const saddle = paperMaterial(this.maps, '#dd9860');
      const tailCream = paperMaterial(this.maps, '#eec39a');
      const gold = (o: THREE.Object3D) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          const nm = o.name.toLowerCase();
          o.material = ORANGE_PARTS.some((p) => nm.includes(p)) ? orange : nm.includes('body') ? saddle : nm === 'tail' ? tailCream : white;
        }
      };
      glb.traverse(gold);
      // normalize: height ~1.3, feet on y=0, centered on XZ
      const box = new THREE.Box3().setFromObject(glb);
      const size = new THREE.Vector3(); box.getSize(size);
      const center = new THREE.Vector3(); box.getCenter(center);
      const s = 1.68 / Math.max(0.001, size.y);
      glb.scale.setScalar(s);
      glb.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      const wrapper = new THREE.Group();
      wrapper.add(glb);
      this.group.add(wrapper);
      this.model = wrapper;
      console.info('[Chrono-Origami] origami_fox.glb loaded');
      return;
    }
    this.model = this.buildProceduralFox();
    this.group.add(this.model);
  }

  private buildProceduralFox(): THREE.Group {
    const g = new THREE.Group();
    const white = paperMaterial(this.maps, '#ffffff', { emissiveGold: true });
    const cream = paperMaterial(this.maps, '#f3e3c8');
    const orange = paperMaterial(this.maps, TOKENS.colors.foxOrange);
    const saddle = paperMaterial(this.maps, '#dd9860');
    const goldLine = new THREE.LineBasicMaterial({ color: new THREE.Color('#ffb020') });

    const addEdges = (mesh: THREE.Mesh) => {
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), goldLine);
      mesh.add(edges);
    };
    const octa = (sx: number, sy: number, sz: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), mat);
      m.scale.set(sx, sy, sz); m.castShadow = true; addEdges(m); return m;
    };

    const body = octa(0.78, 0.34, 0.3, saddle);
    body.position.set(0, 0.68, 0); g.add(body);

    const head = octa(0.32, 0.3, 0.27, white);
    head.position.set(0.72, 1.02, 0); g.add(head);

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.5, 4), cream);
    snout.rotation.set(0, Math.PI / 4, -Math.PI / 2);
    snout.position.set(1.02, 0.92, 0); snout.castShadow = true; g.add(snout);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.46, 4), orange);
      ear.scale.z = 0.5;
      ear.position.set(0.62, 1.38, side * 0.15);
      ear.rotation.set(side * 0.18, 0, -0.12);
      ear.castShadow = true; g.add(ear);
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.03), new THREE.MeshStandardMaterial({ color: new THREE.Color('#2b1c10'), roughness: 0.4 }));
      eye.position.set(0.9, 1.06, side * 0.2);
      g.add(eye);
    }

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.15, 4), white);
    tail.scale.z = 0.45;
    tail.rotation.set(Math.PI / 4, 0, 0.95);
    tail.position.set(-0.85, 0.95, 0); tail.castShadow = true; addEdges(tail); g.add(tail);
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 4), orange);
    tailTip.scale.z = 0.45;
    tailTip.rotation.copy(tail.rotation);
    tailTip.position.set(-1.28, 1.22, 0); g.add(tailTip);

    this.legPivots = [];
    const legPos: Array<[number, number]> = [[0.42, 0.16], [0.42, -0.16], [-0.42, 0.16], [-0.42, -0.16]];
    for (const [lx, lz] of legPos) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, 0.55, lz);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), orange);
      leg.position.y = -0.26; leg.castShadow = true;
      pivot.add(leg); g.add(pivot);
      this.legPivots.push(pivot);
    }
    return g;
  }

  get position() { return this.group.position; }

  /** Advance movement. `move` is world-space wish direction (normalized-ish), length <=1. */
  update(dt: number, move: THREE.Vector3, jumpPressed: boolean, t: number) {
    const pos = this.group.position;
    const speed = TOKENS.gameplay.walkSpeed * Math.min(1, move.length());
    this.speed2d = THREE.MathUtils.lerp(this.speed2d, speed, 1 - Math.exp(-10 * dt));

    if (move.lengthSq() > 0.001) {
      const targetHeading = Math.atan2(-move.z, move.x);
      let d = targetHeading - this.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.heading += d * (1 - Math.exp(-12 * dt));
      pos.x += (move.x / (move.length() || 1)) * this.speed2d * dt * (move.length() > 1 ? 1 : move.length());
      pos.z += (move.z / (move.length() || 1)) * this.speed2d * dt * (move.length() > 1 ? 1 : move.length());
      this.walkPhase += dt * this.speed2d * 1.9;
    }

    const ground = groundAt(pos.x, pos.z, this.foldState);
    const gy = ground?.y ?? null;

    if (jumpPressed && this.grounded) {
      this.vy = TOKENS.gameplay.jumpVelocity;
      this.grounded = false;
    }
    this.vy += TOKENS.gameplay.gravity * dt;
    pos.y += this.vy * dt;

    if (gy !== null && pos.y <= gy + 0.02 && this.vy <= 0) {
      pos.y = gy;
      this.vy = 0;
      this.grounded = true;
      if (ground) {
        this.zone = ground.zone;
        if (ground.zone === 'start' || ground.zone === 'mid' || ground.zone === 'pagoda') {
          this.checkpoint.set(pos.x, gy, pos.z);
        }
      }
    } else if (gy === null || pos.y > gy + 0.02) {
      this.grounded = false;
    }

    // fell into the mist -> return to last safe terrace
    if (pos.y < -9) {
      pos.copy(this.checkpoint);
      this.vy = 0;
      this.grounded = true;
    }

    this.group.rotation.y = this.heading;
    // paper-bounce run cycle + idle breathing
    const moving = this.speed2d > 0.4;
    const bob = moving ? Math.abs(Math.sin(this.walkPhase)) * 0.09 : Math.sin(t * 1.8) * 0.02;
    if (this.model) {
      this.model.position.y = bob;
      this.model.rotation.z = moving ? Math.sin(this.walkPhase) * 0.045 : 0;
    }
    this.legPivots.forEach((pivot, i) => {
      const diag = (i === 0 || i === 3) ? 1 : -1;
      pivot.rotation.z = moving ? Math.sin(this.walkPhase) * 0.55 * diag : 0;
    });
    this.baseY = bob;
    void this.baseY;
  }
}
