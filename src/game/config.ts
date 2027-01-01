/** Design tokens — mirror of chrono-origami-agent-kit/design_tokens.json */
export const TOKENS = {
  colors: {
    skyTop: '#cf6b4a',
    skyHorizon: '#eda06f',
    fog: '#e9a87e',
    fogDensity: 0.0095,
    sun: '#ffd9a8',
    hemisphereSky: '#bfe6dd',
    hemisphereGround: '#e8b98a',
    washi: '#f7efe0',
    roof: '#a85a3e',
    turquoise: '#37c8bd',
    goldCrease: '#ffb020',
    foxOrange: '#e07a2e',
    pine: '#86b3a0',
  },
  post: { exposure: 1.04, bloomStrength: 0.5, bloomRadius: 0.6, bloomThreshold: 0.85 },
  camera: { fov: 50, initialYaw: -0.36, initialPitch: 0.21, distance: 11 },
  gameplay: { walkSpeed: 5.4, jumpVelocity: 8.4, gravity: -23, foldCharges: 3 },
} as const;

/** World layout (single source of truth for visuals AND ground-height queries). */
export const LAYOUT = {
  start: { x: -7, z: 4, rx: 7.2, rz: 5.9, y: 0 },
  mid: { x: 8, z: 2, r: 4.7, y: 3.0 },
  pagoda: { x: 17, z: -13, r: 6.8, y: 6.8 },
  foxStart: { x: -3.8, z: 3.2 },
  /** Bridge endpoints (start-cliff edge -> mid islet). */
  bridgeA: { x: -0.5, y: 0.05, z: 3.1 },
  bridgeB: { x: 4.0, y: 3.05, z: 2.5 },
  /** Spiral stair around the pagoda island. */
  stair: { radius: 6.9, startAngle: 2.45, sweep: -1.9, y0: 3.35, y1: 6.8, steps: 9 },
  goal: { x: 14.6, z: -9.6, r: 2.4 },
} as const;

export const ASSET = import.meta.env.BASE_URL || './';
export const assetUrl = (p: string) => `${ASSET.replace(/\/?$/, '/')}${p.replace(/^\//, '')}`;
