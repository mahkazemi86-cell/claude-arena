import * as THREE from 'three';
import { assetUrl, TOKENS } from './config';

export interface PaperMaps {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  roughness: THREE.Texture;
  kintsugi: THREE.Texture;
}

const texLoader = new THREE.TextureLoader();

function loadTex(path: string, repeat = 1, srgb = false): THREE.Texture {
  const t = texLoader.load(assetUrl(path));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function loadPaperMaps(repeat = 1): PaperMaps {
  return {
    albedo: loadTex('textures/washi_paper_albedo.png', repeat, true),
    normal: loadTex('textures/washi_paper_normal.png', repeat),
    roughness: loadTex('textures/washi_paper_roughness.png', repeat),
    kintsugi: loadTex('textures/kintsugi_gold_emissive.png', repeat, true),
  };
}

/**
 * Authentic handmade-paper material: full washi PBR set, flat shading and a
 * high matte roughness (0.88–0.95) so surfaces read as real paper, never
 * glossy plastic.
 */
export function paperMaterial(maps: PaperMaps, tint: string = TOKENS.colors.washi, opts: { emissiveGold?: boolean; roughness?: number } = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(tint),
    map: maps.albedo,
    normalMap: maps.normal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: maps.roughness,
    roughness: opts.roughness ?? 0.93,
    metalness: 0.0,
    flatShading: true,
    envMapIntensity: 0.05,
    ...(opts.emissiveGold
      ? { emissive: new THREE.Color('#ff9d1c'), emissiveMap: maps.kintsugi, emissiveIntensity: 0.55 }
      : {}),
  });
}

export function brassMaterial(repeat = 1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d9b26a'),
    map: loadTex('textures/brass_albedo.png', repeat, true),
    roughnessMap: loadTex('textures/brass_roughness.png', repeat),
    roughness: 0.42,
    metalness: 0.85,
    envMapIntensity: 1.3,
    flatShading: true,
  });
}

export function waterNormal(repeatX = 1, repeatY = 3): THREE.Texture {
  const t = loadTex('textures/water_normal.png');
  t.repeat.set(repeatX, repeatY);
  return t;
}

/** Deterministic pseudo-random for stable scatter (seeded per call site). */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
