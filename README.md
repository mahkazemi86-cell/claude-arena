# Chrono-Origami 🦊⛩️

A playable **3D adventure-puzzle vertical slice** in Vite + TypeScript + Three.js.
You are an origami fox with a pocket-watch that can *fold time*: golden creases
in the paper world unfold into bridges and staircases, all the way up to a
floating clockwork pagoda.

![opening frame](verification/18_initial.png)

## Play

| Input | Action |
|---|---|
| `WASD` / Arrow keys | Move (camera-relative) |
| `Space` | Jump |
| Mouse drag | Orbit camera |
| `E` (or click a glowing golden crease) | Pocket-Watch Fold |
| `R` | Reset / refold |
| Touch | On-screen D-pad + Fold/Jump buttons |

**Walkthrough:** step to the golden crease at the cliff edge and press `E` →
the broken paper bridge unfolds segment-by-segment. Cross to the mid islet,
fold again at the second crease → the turquoise waterfall ribbon folds upward
into a spiral origami staircase. Climb to the pagoda lantern and press `E` to
wake the clockwork. You have **3 fold charges** (crane icons, top-left).

## The Time-Fold mechanic

- Real pivot-`THREE.Group` hierarchies: the bridge is a chain of 5 pivots that
  starts accordion-folded under the cliff and unfolds with `easeInOutCubic`,
  staggered segment-by-segment; the waterfall is 9 hanging ribbon segments +
  a connector plank that rotate up into a spiral staircase around the pagoda.
- Golden sparks burst along each hinge as it folds; the waterfall plane fades
  to a trickle as its segments become paper steps.
- The brass compass (bottom-left) rotates smoothly with heading and spins a
  golden flourish while a fold is running.

## Visuals

- **Authentic washi paper**: `washi_paper_albedo/normal/roughness.png` PBR set
  on all terrain/cliffs/structures via `TextureLoader`, `flatShading: true`,
  roughness 0.88–0.95 — matte handmade paper, never glossy. Kintsugi gold
  emissive cracks on the fox; brass PBR on gears/astrolabe; water normal map
  scrolling down the waterfall.
- **Post**: `EffectComposer` + `UnrealBloomPass` (golden creases, waterfall,
  cranes, lanterns), `ACESFilmicToneMapping`, `FogExp2` peach mist — values in
  `chrono-origami-agent-kit/design_tokens.json`.
- Starter GLBs (`origami_fox`, `origami_crane`, `clockwork_gear`,
  `astrolabe_ring`, `pagoda_island_starter`) are loaded from `public/models/`
  with `GLTFLoader` (with procedural fallbacks if a file is missing).
- HUD icons are the kit SVGs: `ui/crane_icon_cyan.svg` (charge available),
  `ui/crane_icon_gold.svg` (charge spent), `ui/brass_compass.svg`.

## A note on the agent kit

The task asked to download `chrono-origami-agent-kit.zip` from a `lm arena`
folder in Google Drive. That folder/file was **not present in the connected
Drive account** (searched `lm arena`, `chrono-*`, `arena`, `origami`, `lm`;
no shared drives). Rather than stall, equivalent kit assets were generated to
the written spec — seamless PBR PNG textures, starter GLBs, SVG HUD icons,
design tokens, spec doc, and reference images — and committed under
`chrono-origami-agent-kit/` (generator: `tools/gen_kit_assets.py`), then copied
to `public/` where the game loads them. Drop the original kit's files over
`public/textures|models|ui/` and they will be picked up unchanged.

## Architecture

```
index.html                  HUD DOM (charges, objective, compass, prompt, banner)
vite.config.ts              base './' (GitHub Pages + preview-safe), host 0.0.0.0
src/
  main.ts                   boot, input, camera, HUD wiring, game flow, win/reset
  style.css                 minimalist paper HUD
  game/
    config.ts               design tokens + world layout (single source of truth)
    textures.ts             TextureLoader PBR sets, paper/brass material factories
    world.ts                sky, lights, paper islands, pagoda, gears, astrolabe,
                            waterfall, cranes, decor + unified ground-height field
    fox.ts                  GLB hero fox (procedural fallback), movement/physics
    fold.ts                 pivot bridge + waterfall-stair folds, creases, sparks
    post.ts                 EffectComposer, UnrealBloom, ACES
public/textures|models|ui/  runtime assets (copied from the kit)
chrono-origami-agent-kit/   design_tokens.json, docs/GAME_DESIGN_SPEC.md,
                            images/ references, textures/, models/, ui/
verification/               1280×720 headless-Chromium screenshots used to
                            iterate lighting/bloom/fog/framing vs the reference
tools/gen_kit_assets.py     deterministic generator for textures + starter GLBs
.github/workflows/pages.yml GitHub Pages build & deploy
```

## Develop & build

```bash
npm install
npm run dev      # dev server on 0.0.0.0:5173
npm run build    # tsc --noEmit && vite build  → dist/
npm run preview  # preview the production build
```

Screenshot-verification helpers (URL params, harmless in production):
`?auto=bridge`, `?auto=stair`, `?auto=pagoda` jump the game to later states.

## GitHub Pages deployment

`.github/workflows/pages.yml` builds with Vite (`base: './'`, so the relative
asset paths work on a project Pages site) and deploys via `actions/deploy-pages`
on every push to `main` (or manually via *Run workflow*). After that workflow
runs, the playable build is live at
<https://mahkazemi86-cell.github.io/claude-arena/>.
