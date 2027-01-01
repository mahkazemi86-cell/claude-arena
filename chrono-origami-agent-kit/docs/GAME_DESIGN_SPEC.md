# Chrono-Origami — Game Design Spec (vertical slice)

> Note: rebuilt from the task prompt. The Drive folder `lm arena` and
> `chrono-origami-agent-kit.zip` were not found in the connected Google Drive
> account (searched `lm arena`, `chrono-*`, `arena`, `origami`, `lm`, and listed
> shared drives — all empty). Textures, starter GLBs, SVG HUD icons, tokens and
> reference images in this kit were therefore generated to match the written
> spec, so the game is fully playable standalone. Drop the original zip's files
> over `public/textures|models|ui/` and they will be picked up unchanged.

## Fantasy
A handmade-paper world at golden hour. You are the origami fox. A clockwork
pagoda floats across a misty peach sky; a turquoise ribbon waterfall pours from
its island. Your pocket-watch can *fold time*: golden creases in the paper
unfold into bridges and staircases.

## Core loop (3 fold charges)
1. **Fold I — the broken bridge.** Walk to the golden crease at the cliff edge,
   press `E` (or click the crease). Five paper segments unfold segment-by-segment
   (`easeInOutCubic`, staggered) across the gap to the mid islet.
2. **Fold II — the waterfall stair.** At the second crease, fold the turquoise
   ribbon waterfall upward into a spiral origami staircase climbing to the
   floating pagoda.
3. **Reach the pagoda lantern.** Step onto the pagoda platform to wake the
   clockwork (`R` restarts; folds refund).

## Controls
- `WASD` / Arrow keys — move (camera-relative)
- `Space` — jump
- Mouse drag — orbit camera (slight, springy follow)
- `E` — Pocket-Watch Fold at a glowing golden crease (or click the crease)
- `R` — reset

## HUD (minimalist, from kit SVGs)
- Top-left: 3 crane icons (`crane_icon_cyan.svg` = charge available,
  `crane_icon_gold.svg` = charge spent on the active fold).
- Bottom-left: `brass_compass.svg`, rotating smoothly with player heading and
  fold state.
- Centre-bottom prompt when near a crease; objective pill top-centre.

## Visual targets
- Washi PBR on all terrain/cliffs: albedo + normal + roughness maps,
  `flatShading: true`, roughness 0.88–0.95 (matte handmade paper, never glossy).
  Kintsugi gold emissive cracks on the fox, creases and pagoda trim.
- `ACESFilmicToneMapping`, `FogExp2` peach mist matching `design_tokens.json`,
  `UnrealBloomPass` for golden creases, waterfall, cranes and lanterns.
- Composition matches `images/01_main_scene_reference.jpg`: fox foreground-left
  on a cream cliff, pagoda island upper-right, waterfall ribbon centre-right,
  cranes drifting through peach fog.

## Milestones
1. Scene, paper materials, lighting, fog, post. 2. Fox + movement/camera.
3. Fold mechanic (pivots, easing, sparks, charges). 4. Pagoda goal + HUD.
5. Screenshot verification vs reference; iterate exposure/bloom/fog/framing.
