import * as THREE from 'three';
import './style.css';
import { LAYOUT, TOKENS, assetUrl } from './game/config';
import { loadPaperMaps, paperMaterial } from './game/textures';
import { buildWorld, type FoldState } from './game/world';
import { Fox } from './game/fox';
import { FoldSystem } from './game/fold';
import { createPost } from './game/post';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const container = $('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.12;
}
const camera = new THREE.PerspectiveCamera(TOKENS.camera.fov, window.innerWidth / window.innerHeight, 0.1, 500);

const maps = loadPaperMaps(2);
const foldState: FoldState = { bridge: false, stair: false };
const world = buildWorld(scene, maps);
const post = createPost(renderer, scene, camera);

const folds = new FoldSystem(scene, maps, foldState, {
  setWaterfallLevel: (v) => world.setWaterfallLevel(v),
  onComplete: (index) => onFoldComplete(index),
});
const fox = new Fox(maps, foldState);
scene.add(fox.group);

// wake-lantern beacon at the goal terrace
{
  const brassYellow = new THREE.MeshStandardMaterial({ color: new THREE.Color('#c69a3f'), metalness: 0.8, roughness: 0.35, flatShading: true });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 2.1, 6), brassYellow);
  pole.position.set(LAYOUT.goal.x, LAYOUT.pagoda.y + 1.05, LAYOUT.goal.z - 0.9);
  pole.castShadow = true;
  const lampMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffdf9e'), emissive: new THREE.Color('#ffb84d'), emissiveIntensity: 1.15, roughness: 0.35 });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.55), lampMat);
  lamp.position.set(LAYOUT.goal.x, LAYOUT.pagoda.y + 2.35, LAYOUT.goal.z - 0.9);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.35, 4), paperMaterial(maps, TOKENS.colors.roof));
  cap.rotation.y = Math.PI / 4;
  cap.position.set(LAYOUT.goal.x, LAYOUT.pagoda.y + 2.85, LAYOUT.goal.z - 0.9);
  scene.add(pole, lamp, cap);
  const l = new THREE.PointLight(new THREE.Color('#ffb84d'), 4, 12, 2);
  l.position.copy(lamp.position);
  scene.add(l);
}

// Keep the environment whisper-quiet on matte paper (brass keeps its shine).
scene.traverse((o) => {
  if (o instanceof THREE.Mesh) {
    const m = o.material as THREE.MeshStandardMaterial;
    if (m && 'envMapIntensity' in m && m.metalness < 0.5) m.envMapIntensity = 0.06;
  }
});

// ---------------- HUD ----------------
const chargeIcons = Array.from(document.querySelectorAll<HTMLImageElement>('.charge-icon'));
const objectiveEl = $('objective');
const promptEl = $('prompt');
const promptText = $('promptText');
const toastEl = $('toast');
const compassEl = $('compass') as HTMLImageElement;
const headingEl = $('headingLabel');
const bannerEl = $('banner');
let toastTimer = 0;

const OBJECTIVES = [
  'Fold the broken bridge — reach the golden crease ✦',
  'Fold the waterfall into a stair ✦',
  'Climb the spiral stair — wake the pagoda lantern ✦',
  'The clockwork hums again. ✦',
];
const FOLDING_TEXT = ['The Pocket-Watch Fold…', 'The waterfall remembers its shape…', 'Waking the clockwork…'];
const PROMPT_TEXT = ['Pocket-Watch Fold — unfold the bridge', 'Pocket-Watch Fold — fold the waterfall up', 'Wake the Clockwork Pagoda'];
const ZONE_NAMES: Record<string, string> = {
  start: 'Paper Cliffs', mid: 'Mid Islet', pagoda: 'Clockwork Pagoda',
  bridge: 'Paper Bridge', stair: 'Waterfall Stair',
};

function spentCharges() {
  return Math.min(3, folds.completed + (folds.animating ? 1 : 0));
}
function refreshHUD() {
  const spent = spentCharges();
  chargeIcons.forEach((img, i) => {
    const gold = i < spent;
    const want = assetUrl(gold ? 'ui/crane_icon_gold.svg' : 'ui/crane_icon_cyan.svg');
    if (!img.src.endsWith(want.split('/').pop()!)) img.src = want;
    img.classList.toggle('spent', gold);
    img.alt = gold ? `fold charge ${i + 1} spent` : `fold charge ${i + 1} available`;
  });
  objectiveEl.textContent = folds.animating ? FOLDING_TEXT[Math.min(2, folds.completed)] : OBJECTIVES[Math.min(3, folds.completed)];
}
function toast(msg: string, ms = 3400) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ---------------- audio (tiny synth chimes, created on first gesture) ----------------
let audioCtx: AudioContext | null = null;
let userGestured = false;
function chime(kind: number) {
  try {
    if (!userGestured) return;
    audioCtx ??= new AudioContext();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const notes = kind >= 3 ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 739.99, 880.0];
    notes.forEach((f, i) => {
      const osc = audioCtx!.createOscillator();
      const gain = audioCtx!.createGain();
      osc.type = 'sine'; osc.frequency.value = f;
      const t0 = audioCtx!.currentTime + i * 0.13;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.16, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
      osc.connect(gain).connect(audioCtx!.destination);
      osc.start(t0); osc.stop(t0 + 1.2);
    });
  } catch { /* audio is a garnish, never a blocker */ }
}

// ---------------- input ----------------
const keys = new Set<string>();
const virtualKeys = new Set<string>();
let jumpQueued = false;
window.addEventListener('keydown', (e) => {
  userGestured = true;
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') { jumpQueued = true; e.preventDefault(); }
  if (e.code === 'KeyE') tryFoldPending();
  if (e.code === 'KeyR') resetGame();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

document.querySelectorAll<HTMLButtonElement>('.tbtn[data-key]').forEach((btn) => {
  const code = btn.dataset.key!;
  const on = (e: Event) => { e.preventDefault(); virtualKeys.add(code); };
  const off = (e: Event) => { e.preventDefault(); virtualKeys.delete(code); };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
  btn.addEventListener('pointercancel', off);
});
$('btnJump').addEventListener('click', () => { jumpQueued = true; });
$('btnFold').addEventListener('click', () => tryFoldPending());
$('btnRestart').addEventListener('click', () => resetGame());

// camera orbit (drag) + click-to-fold raycast
let camYaw: number = TOKENS.camera.initialYaw;
let camPitch: number = TOKENS.camera.initialPitch;
let dragging = false, dragMoved = 0, lastX = 0, lastY = 0, downX = 0, downY = 0;
const raycaster = new THREE.Raycaster();
renderer.domElement.addEventListener('pointerdown', (e) => {
  userGestured = true;
  dragging = true; dragMoved = 0; lastX = downX = e.clientX; lastY = downY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  camYaw -= dx * 0.0042;
  camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0032, 0.08, 1.15);
});
renderer.domElement.addEventListener('pointerup', (e) => {
  dragging = false;
  if (dragMoved > 7) return;
  // treat as click: raycast golden creases
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
  const hits = raycaster.intersectObjects(folds.creases.map((c) => c.group), true);
  if (!hits.length) return;
  let obj: THREE.Object3D | null = hits[0].object;
  while (obj && !folds.creases.some((c) => c.group === obj)) obj = obj.parent;
  if (!obj) return;
  const idx = folds.creases.findIndex((c) => c.group === obj);
  if (idx === folds.pending) {
    const cp = folds.creasePos(idx)!;
    const d = Math.hypot(fox.position.x - cp.x, fox.position.z - cp.z);
    if (d < 7.5) tryFoldPending();
    else toast('Step closer to the golden crease…');
  } else if (idx < folds.completed) toast('That crease is already folded ✦');
  else toast('That fold is asleep — finish the one that glows…');
});

// ---------------- game flow ----------------
function tryFoldPending() {
  const idx = folds.pending;
  if (idx > 2 || folds.animating) return;
  const cp = folds.creasePos(idx);
  if (!cp) return;
  const d = Math.hypot(fox.position.x - cp.x, fox.position.z - cp.z);
  if (d > 4.2) { toast('Stand on the golden crease to fold…'); return; }
  if (folds.trigger(idx, clock.elapsedTime)) {
    refreshHUD();
    chime(idx);
    promptEl.classList.remove('show');
  }
}
function onFoldComplete(index: number) {
  refreshHUD();
  if (index === 0) { toast('The bridge unfolds! Cross to the mid islet ✦'); chime(1); }
  if (index === 1) { toast('The waterfall folds into a spiral stair! Climb to the pagoda ✦'); chime(2); }
  if (index === 2) {
    chime(3);
    folds.sparks.burst(new THREE.Vector3(LAYOUT.pagoda.x + 1.2, LAYOUT.pagoda.y + 5, LAYOUT.pagoda.z - 1.2), 160, 6, 3);
    bannerEl.classList.remove('hidden');
  }
}
function resetGame() {
  folds.reset();
  fox.position.set(LAYOUT.foxStart.x, 0, LAYOUT.foxStart.z);
  fox.vy = 0;
  fox.checkpoint.set(LAYOUT.foxStart.x, 0, LAYOUT.foxStart.z);
  fox.zone = 'start';
  bannerEl.classList.add('hidden');
  refreshHUD();
  toast('Paper refolded. The fox begins again…');
}

const clock = { elapsedTime: 0 };
const perfStart = performance.now() / 1000;
let perfLast = perfStart;
const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();
let camInit = false;
let compassAngle = 0;
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function smoothAngle(current: number, target: number, dt: number) {
  let d = ((target - current) % 360 + 540) % 360 - 180;
  return current + d * (1 - Math.exp(-8 * dt));
}

function updateCamera(dt: number) {
  const dist = TOKENS.camera.distance;
  const off = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch),
  ).multiplyScalar(dist);
  const wantPos = fox.position.clone().add(off).add(new THREE.Vector3(0, 1.2, 0));
  // Look slightly ahead + to the fox's right so the opening frame puts the fox
  // in left-of-centre profile with the pagoda up-frame right (reference shot).
  const fwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const wantTarget = fox.position.clone().add(new THREE.Vector3(0, 2.6, 0)).addScaledVector(fwd, 3.0).addScaledVector(right, 2.6);
  if (!camInit) { camPos.copy(wantPos); camTarget.copy(wantTarget); camInit = true; }
  const kp = 1 - Math.exp(-5.5 * dt);
  camPos.lerp(wantPos, kp);
  camTarget.lerp(wantTarget, 1 - Math.exp(-7 * dt));
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}

function nearPendingCrease(): boolean {
  const cp = folds.creasePos(folds.pending);
  if (!cp || folds.animating || folds.pending > 2) return false;
  return Math.hypot(fox.position.x - cp.x, fox.position.z - cp.z) < 3.6;
}

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, now - perfLast);
  perfLast = now;
  clock.elapsedTime = now - perfStart;
  const t = clock.elapsedTime;

  // camera-relative movement wish
  const fwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const wish = new THREE.Vector3();
  const has = (c: string) => keys.has(c) || virtualKeys.has(c);
  if (has('KeyW') || has('ArrowUp')) wish.add(fwd);
  if (has('KeyS') || has('ArrowDown')) wish.sub(fwd);
  if (has('KeyD') || has('ArrowRight')) wish.add(right);
  if (has('KeyA') || has('ArrowLeft')) wish.sub(right);
  if (wish.lengthSq() > 1) wish.normalize();

  fox.update(dt, wish, jumpQueued, t);
  jumpQueued = false;

  folds.update(t, dt);
  world.update(t, dt);
  updateCamera(dt);

  // prompt visibility
  if (nearPendingCrease()) {
    promptText.textContent = PROMPT_TEXT[folds.pending];
    promptEl.classList.remove('hidden');
    promptEl.classList.add('show');
  } else {
    promptEl.classList.remove('show');
  }
  if (folds.animating) refreshHUD();

  // compass: rotate with heading, plus a golden spin flourish while folding
  const dirX = Math.cos(fox.heading), dirZ = -Math.sin(fox.heading);
  const bearing = Math.atan2(dirX, -dirZ) * (180 / Math.PI);
  let target = -bearing;
  if (folds.animating) target += folds.foldProgress * 360;
  compassAngle = smoothAngle(compassAngle, target, dt);
  compassEl.style.transform = `rotate(${compassAngle}deg)`;
  const cardinal = CARDINALS[Math.round(((bearing % 360) + 360) % 360 / 45) % 8];
  headingEl.textContent = `${cardinal} · ${ZONE_NAMES[fox.zone] ?? ''}`;

  post.composer.render();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.resize();
});

refreshHUD();
animate();
window.setTimeout(() => $('loader').classList.add('done'), 500);

(window as unknown as { __chrono?: unknown }).__chrono = { folds, fox, foldState, triggerFold: (i: number) => folds.trigger(i, clock.elapsedTime) };

// Dev/self-verification helpers (URL params only; harmless in production):
//   ?auto=bridge|stair|pagoda  — jump to a progression state for screenshots
const q = new URLSearchParams(location.search);
if (q.get('auto') === 'bridge') {
  window.setTimeout(() => { fox.position.set(LAYOUT.bridgeA.x - 1.2, 0, LAYOUT.bridgeA.z); tryFoldPending(); }, 900);
}
if (q.get('auto') === 'stair') {
  window.setTimeout(() => { fox.position.set(LAYOUT.bridgeA.x - 1.2, 0, LAYOUT.bridgeA.z); tryFoldPending(); }, 700);
  window.setTimeout(() => { fox.position.set(9.4, 3, -1.0); tryFoldPending(); }, 4600);
  window.setTimeout(() => { fox.position.set(10.5, 3.3, -4.6); }, 7600);
}
if (q.get('auto') === 'pagoda') {
  window.setTimeout(() => { fox.position.set(LAYOUT.bridgeA.x - 1.2, 0, LAYOUT.bridgeA.z); tryFoldPending(); }, 600);
  window.setTimeout(() => { fox.position.set(9.4, 3, -1.0); tryFoldPending(); }, 4600);
  window.setTimeout(() => { fox.position.set(LAYOUT.goal.x + 1.5, LAYOUT.pagoda.y, LAYOUT.goal.z + 1.2); fox.checkpoint.copy(fox.position); }, 7600);
}
