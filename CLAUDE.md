# CLAUDE.md

Context for working on **Logarn: Local Legends**, a small open-world browser game set on a real homestead in Logarn (Mastvägen, by the lake). The player walks around the yard in third person and completes a chain of backyard mini-games (sauna contest, smokehouse, woodpile, and so on).

## Stack and commands

- Vite 4, TypeScript 5 (strict), Three.js 0.187. No framework and no test suite.
- `npm install`, then `npm run dev` (dev server), `npm run build` (runs `tsc`, then `vite build` into `dist/`), `npm run preview`.
- Node.js is installed with nvm-windows. If `npm` or `npx` is missing from PATH in an older terminal, say so; don't claim a build or type-check passed.
- Shell is Windows (PowerShell, with Git Bash also available).

## Layout

```
index.html            mounts #app and loads src/main.ts
src/main.ts           the whole game: UI markup, scene, world, activities, input, loop
src/style.css         all UI styling (HUD, challenge board, wardrobe, minimap, challenge overlay)
public/assets/        served at /assets/...
  9_16_2025.glb       house model (loaded with GLTFLoader, scaled to 26 m wide, centred at the origin)
  logarn-house.jpg    reference photo shown in the HUD "field notes" card
  props/              downloaded 4K Poly Haven models, git-ignored and unused (too heavy); props are built in code instead
src/counter.ts        leftover from the Vite template; unused
```

`src/main.ts` runs top to bottom as one module. In order:

1. **Data:** the `Activity` union, `activityDefinitions` (title, rules, unlock `requires`, world `position`, optional `timeLimit`), world layout constants (see below), and mini-game answer orders.
2. **UI markup:** one `app.innerHTML` template. It contains the topbar, challenge board, wardrobe panel, interaction prompt, photo card, minimap SVG, control bar (including the wardrobe button), challenge overlay and toast.
3. **Renderer and scene:** camera, lights, fog, and the shared `mats` material palette.
4. **Geometry helpers:** `box`, `cylinder`, `makeSurfacePath` (a flat ribbon along a Catmull-Rom curve, which returns its sample points), and `makeRoad` (dirt shoulder plus gravel, registered for `distanceToRoad`).
5. **World builders:** `makeLakeAndDock`, `makePier` (returns its group, kept in `pierGroups`), `makeBoat`, `makeNeighbourCabin`, `makeForest` (see below), `loadHouseModel`, `placeProps` (calls `placeProp(builder, placements)` with `makeFoldingStool`, `makeJerrycan` or `makeAnthurium`, optionally parented to a group such as a pier), `makeDeck`, `makeGarage`, `makeSauna`, `makeSmoker` and `makeChallengeProps`, all called from `makeYard()`.
6. **Collision:** `canStandAt(x, z)` blocks movement over water (unless the point `isOnPier`), at forest obstacles (`hitsObstacle`: trunks, large boulders, stumps and logs in a spatial grid), and inside any `solidColliders` box, with a 0.55 m margin.
7. **Player group and activity markers**, then game state as module-level `let`s.
7b. **Player figure and wardrobe** (after the DOM lookups, because it needs `completed`): see the section below.
8. **Activity flow:** `openActivity`, `renderChallenge` (re-renders the overlay HTML), `startChallenge`, `handleChallengeAction`, `finishActivity`, and `updateActivityRows` (the challenge board).
9. **Input:** keyboard (WASD/arrows to move, E to interact, C to toggle the wardrobe, Esc to close it, Space to breathe in the sauna, arrows for the smoker damper and the trail-run and rally events), plus pointer drag to orbit the camera. While the wardrobe is open, drag turns the figure instead.
10. **`animate()` loop:** movement and collision, pier deck height, `turnFigure` and `animateFigure`, the pier-end discovery, follow camera blended with the wardrobe close-up, nearest-activity prompt, marker bobbing, per-activity timers, throttled DOM updates (every 0.12 s), and the minimap player marker.

## Player figure and wardrobe

- `buildFigure(outfit)` builds the player from primitives under `player` (a group named `figure`, about 1.85 m tall, facing local +z) and returns a `Rig` of pivot groups: hips, spine, head, shoulders, elbows, hip joints and knees. Limbs hang from their pivots (`limb`), so a pivot's `rotation.x` swings the limb: negative is forward for legs and arms, positive bends the knees, and negative bends the elbows.
- Clothes are colours and extra parts decided at build time (sleeve length from the top, skin or fabric on the shins from the bottoms, boot cuffs, hair caps, hats). Changing the outfit disposes of the old figure and rebuilds it (`updateOutfit`).
- `animateFigure` is a procedural walk cycle: legs and arms swing in opposite directions, the knees lift, the body bobs, leans and twists, and it breathes when idle. It's blended by `walkBlend`. `turnFigure` eases the facing toward the direction of travel.
- `wardrobeItems` lists the pieces for each slot (hair, top, bottoms, shoes, hat). A piece with `unlock` is earned through an `activity` (`announceUnlocks` shows a toast when it completes) or a `discovery` (`discover`, for example `pier-end` at the end of the long pier). `wardrobeColours` and `skinTones` give the swatches.
- Saved in `localStorage`: `logarn-local-legends-outfit` (validated on load, so locked or unknown values fall back to `defaultOutfit`) and `logarn-local-legends-discoveries`.
- The wardrobe close-up: on opening, the figure turns to face the follow camera (`wardrobeFacing = yaw`). `planWardrobeCamera` then picks the first camera spot in front of the figure with clear sight lines to its knees, chest and head, casting rays from the camera toward the body so hedges the player stands inside still count. The camera blends to that spot with `wardrobeBlend`. On wide screens the figure sits to the right of the panel; on narrow screens the panel is a sheet at the bottom and the figure sits above it.

## Forest

- `makeForest` scatters trees on a jittered grid with a fixed seed (`seededRandom`), so the world is the same on every load. The grid is dense (7.5 m cells) inside the walkable area and sparser (11 m) out to the edge of the ground. It then adds the hand-placed ring of trees around the yard (`treeLine` in `makeYard`).
- `isForestGround` keeps trees out of the yard (an ellipse of 52 × 48 m around the house), the Toppviken field to the south-west, roads (including the shore footpath, which is registered in `roadSamples`), a band along the shore, and the area around `solidColliders`.
- There are three tree kinds. `makeTreeParts` builds each as one merged geometry per material, in a full-detail and a low-detail version:
  - spruce (about 12 m, drooping cone tiers)
  - Scots pine (about 14 m, grey lower trunk, orange upper trunk, flat crown)
  - birch (about 11 m, bark texture drawn on a canvas, airy light crown)
  Near the lake there is more birch and pine. `roughen` adds the hand-made unevenness, keyed on vertex position so no cracks open.
- `makeForestFloor` adds boulders (the big ones block the way), moss, blueberry shrubs with berries, ferns, stumps and fallen logs, only inside the walkable area.
- Everything goes through `instanced(...)`, which splits instances into square chunks, each its own `InstancedMesh`: 40 m for full detail and the floor, 120 m for distant low-detail trees. Each chunk has a distance band (`near` to `far`); `updateForestChunks` shows or hides chunks every frame from the camera's distance to the chunk's nearest edge. Full-detail trees are shown within 100 m, and the simpler versions beyond.
- `addSway` patches materials with a GPU wind sway (`windTime`). With `cutaway`, tree fragments in a narrow tube between the camera and the player (`cutawayTarget`), and within about 5 m of the camera, are dithered away. This keeps the player visible in dense forest; shadows are unaffected.
- The sun's shadow camera is limited to `near` 1 and `far` 110, so the shadow map only draws forest near the yard. Shadows therefore stop about 50 m from the house.
- Performance (Intel UHD laptop GPU, 1400 × 860): about 29 fps without the forest and 22 fps with it, at about 290,000 triangles and 970 draw calls. The rest of the scene accounts for 700 of those draw calls (every deck board and pier plank is its own mesh); merging that static geometry is the next big performance win.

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
- `isForestGround` only knows the colliders that exist when `makeForest` runs (the neighbour cabins). The yard ellipse covers the house, garage, sauna and smoker, which are created later.
- The house collider is added asynchronously, once the GLB has loaded.
- Surface heights for placing props: deck top `deckTop` = 1.19, pier decking `pierDeckTop` = 0.6, ground 0. Note that the player always walks at y = 0, except on piers.
- Build small props from primitives in code, at real scale in metres with the base at y = 0. Use `box`, `cylinder`, `rod` (a cylinder between two points) and `leafBlade`, with shared materials from `mats` and `propMats`. Avoid heavy downloaded models: the 4K Poly Haven props came to 36 MB, and their photo-real look clashes with the flat-shaded style.
- Progress is saved in `localStorage` under `logarn-local-legends-progress` as an array of completed activity ids.
- The garden wall and hedge in front of the deck have no colliders, so the player can walk into them.
- Elements with the `rise-in` entrance animation (`.intro`, `.photo-stamp`, and others) keep their final keyframe. To hide them, also set `animation: none`, as `.wardrobe-open` does.
- Activities unlock in a chain through `requires`. When you add an activity, add it to the `Activity` union and `activityDefinitions`, give it a branch in `renderMiniGame` and `handleChallengeAction`, and add a world prop if it needs one.
- UI copy is English, in a calm, understated tone ("Take the long way round."). Place names stay Swedish (Mastvägen, Logarn, Toppviken).
- Keep everything in `src/main.ts` unless a split is clearly worth it. The project has deliberately stayed a single module so far.
- This is an original game built from the user's own home, photos and models.
