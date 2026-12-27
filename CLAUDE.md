# CLAUDE.md

Context for working on **Logarn: Local Legends**, a small open-world browser game set on a real homestead in Logarn (Mastvägen, by the lake). The player walks around the yard in third person and completes a chain of backyard mini-games (sauna contest, smokehouse, woodpile, and so on).

## Stack and commands

- Vite 4, TypeScript 5 (strict), Three.js 0.187. No framework and no test suite.
- `npm install`, then `npm run dev` (dev server), `npm run build` (runs `tsc`, then `vite build` into `dist/`), `npm run preview`.
- The development machine may not have Node.js on PATH. If `npm` or `npx` is missing, say so; don't claim a build or type-check passed.
- Shell is Windows (PowerShell, with Git Bash also available).

## Layout

```
index.html            mounts #app and loads src/main.ts
src/main.ts           the whole game: UI markup, scene, world, activities, input, loop
src/style.css         all UI styling (HUD, challenge board, minimap, challenge overlay)
public/assets/        served at /assets/...
  9_16_2025.glb       house model (loaded with GLTFLoader, scaled to 26 m wide, centred at the origin)
  logarn-house.jpg    reference photo shown in the HUD "field notes" card
  props/              downloaded 4K Poly Haven models, git-ignored and unused (too heavy); props are built in code instead
src/counter.ts        leftover from the Vite template; unused
```

`src/main.ts` runs top to bottom as one module. In order:

1. **Data:** the `Activity` union, `activityDefinitions` (title, rules, unlock `requires`, world `position`, optional `timeLimit`), world layout constants (see below), and mini-game answer orders.
2. **UI markup:** one `app.innerHTML` template. It contains the topbar, challenge board, interaction prompt, photo card, minimap SVG, control bar, challenge overlay and toast.
3. **Renderer and scene:** camera, lights, fog, and the shared `mats` material palette.
4. **Geometry helpers:** `box`, `cylinder`, `makeSurfacePath` (a flat ribbon along a Catmull-Rom curve, which returns its sample points), and `makeRoad` (dirt shoulder plus gravel, registered for `distanceToRoad`).
5. **World builders:** `makeLakeAndDock`, `makePier` (returns its group, kept in `pierGroups`), `makeBoat`, `makeNeighbourCabin`, `makeTree`, `loadHouseModel`, `placeProps` (calls `placeProp(builder, placements)` with `makeFoldingStool`, `makeJerrycan` or `makeAnthurium`, optionally parented to a group such as a pier), `makeDeck`, `makeGarage`, `makeSauna`, `makeSmoker` and `makeChallengeProps`, all called from `makeYard()`.
6. **Collision:** `canStandAt(x, z)` blocks movement over water (unless the point `isOnPier`) and inside any `solidColliders` box, with a 0.55 m margin.
7. **Player and activity markers**, then game state as module-level `let`s.
8. **Activity flow:** `openActivity`, `renderChallenge` (re-renders the overlay HTML), `startChallenge`, `handleChallengeAction`, `finishActivity`, and `updateActivityRows` (the challenge board).
9. **Input:** keyboard (WASD/arrows to move, E to interact, Space to breathe in the sauna, arrows for the smoker damper and the trail-run and rally events), plus pointer drag to orbit the camera.
10. **`animate()` loop:** movement and collision, pier deck height, follow camera, nearest-activity prompt, marker bobbing, per-activity timers, throttled DOM updates (every 0.12 s), and the minimap player marker.

## World coordinates

- The layout is traced from an aerial photo. The house (photo pin) is at the origin, and **+x is east and +z is south**. One photo pixel is about 0.5 m, and one world unit is one metre.
- The lake lies to the north-east. `lakeShoreline` is a list of `[x, z]` points that **must stay in increasing x order**, because `shorelineZAt` and `isOverWater` interpolate z from x. Water is where `z < shorelineZ`.
- `mastvagenRoute` is the main road, north-west to south-east, passing north-east of the house. `dockRoadRoute` branches off it to the south-east and loops north to the shore at about (136, -86).
- `piers` holds two piers, each with `base`/`end` points and a width. `pierFrame` and `isOnPier` handle their rotated rectangles, and both bases sit on land. A gravel footpath along the shore joins the road end to both pier bases.
- The yard core lies within about ±40 m of the origin: deck at z ≈ 10, garage (19, -4), sauna (-20, -3), smoker (15, 11).
- Player movement is clamped to x ∈ [-160, 215] and z ∈ [-170, 185]. The ground plane is 600 × 600 m, centred at (0, -80).
- The sun's shadow camera only covers ±48 m around the origin, so distant objects cast no shadows.
- **The minimap SVG** (viewBox 170 × 120) uses `map = (71 + 0.35·x, 78 + 0.35·z)`. Its paths are hand-computed with this transform. If the world layout changes, recompute them. The player marker `#map-player` is updated every frame with the same transform.

## Conventions and gotchas

- Overlapping flat surfaces need distinct y offsets to avoid z-fighting: ground -0.04, water -0.005, road dirt about -0.018 and road gravel about 0.008 (plus `layer * 0.001` per road), shore strip 0.015, footpath 0.02.
- Trees are skipped when they would land on a road, on the shore or water, or within 2 m of a collider, using `isClearForTree` in `makeYard`. Colliders created later (house, garage, sauna, smoker) are not known at that point.
- The house collider is added asynchronously, once the GLB has loaded.
- Surface heights for placing props: deck top `deckTop` = 1.19, pier decking `pierDeckTop` = 0.6, ground 0. Note that the player always walks at y = 0, except on piers.
- Build small props from primitives in code, at real scale in metres with the base at y = 0. Use `box`, `cylinder`, `rod` (a cylinder between two points) and `leafBlade`, with shared materials from `mats` and `propMats`. Avoid heavy downloaded models: the 4K Poly Haven props came to 36 MB, and their photo-real look clashes with the flat-shaded style.
- Progress is saved in `localStorage` under `logarn-local-legends-progress` as an array of completed activity ids.
- Activities unlock in a chain through `requires`. When you add an activity, add it to the `Activity` union and `activityDefinitions`, give it a branch in `renderMiniGame` and `handleChallengeAction`, and add a world prop if it needs one.
- UI copy is English, in a calm, understated tone ("Take the long way round."). Place names stay Swedish (Mastvägen, Logarn, Toppviken).
- Keep everything in `src/main.ts` unless a split is clearly worth it. The project has deliberately stayed a single module so far.
- This is an original game built from the user's own home, photos and models.
