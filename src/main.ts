import './style.css'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Activity = 'sauna' | 'smoker' | 'woodpile' | 'garden' | 'deck-storm' | 'lost-key' | 'lantern-route' | 'trail-run' | 'garage-rally' | 'sauna-series'

type ActivityDefinition = {
  id: Activity
  title: string
  short: string
  description: string
  rule: string
  requires: Activity[]
  position: [number, number]
  timeLimit?: number
}

const activityDefinitions: ActivityDefinition[] = [
  { id: 'sauna', title: 'Sauna contest', short: 'Catch the breath cues. Keep a steady head.', description: 'The stove is roaring. Catch each breath cue to cool down and outlast the heat.', rule: 'Catch 6 breath cues before your heat tops out.', requires: [], position: [-20, 2] },
  { id: 'smoker', title: 'Smokehouse', short: 'Dial in the fire. Nail the finish.', description: 'Tend the wood fire and bring the centre of the cut into its target window.', rule: 'Hold the centre temperature steady for 5 seconds.', requires: ['sauna'], position: [18, 11] },
  { id: 'woodpile', title: 'Woodpile puzzle', short: 'Stack the right lengths in the right order.', description: 'The stove needs a tidy stack. Read the next piece and build the pattern.', rule: 'Stack six logs in the requested short-to-long pattern.', requires: ['smoker'], position: [7, 20] },
  { id: 'garden', title: 'Garden harvest', short: 'Pick ripe fruit. Leave the green ones.', description: 'Fill a small basket with ripe garden fruit without taking the unready ones.', rule: 'Pick 5 ripe apples. Three bad picks spoil the basket.', requires: ['woodpile'], position: [-8, 21] },
  { id: 'deck-storm', title: 'Deck-before-the-rain dash', short: 'Get the deck ready before the shower.', description: 'The weather is turning. Put the loose deck things away in the right order.', rule: 'Stow four things before the rain timer runs out.', requires: ['woodpile'], position: [2, 12], timeLimit: 24 },
  { id: 'lost-key', title: 'Lost key search', short: 'Follow the clues around the yard.', description: 'A key has gone missing. Use the little clues to search the right places.', rule: 'Check the deck, flower bed and shed in clue order.', requires: ['garden', 'deck-storm'], position: [-14, 17] },
  { id: 'lantern-route', title: 'Lantern route', short: 'Light a clear path through the garden.', description: 'Set the evening lanterns in order from the gate to the sauna.', rule: 'Light all four lantern stops in route order.', requires: ['lost-key'], position: [-22, 10] },
  { id: 'trail-run', title: 'Twilight trail run', short: 'Find the checkpoints before dusk.', description: 'Follow the compass calls through the nearby trees and back toward home.', rule: 'Hit five direction checkpoints before the timer expires.', requires: ['lantern-route'], position: [-31, -14], timeLimit: 34 },
  { id: 'garage-rally', title: 'Friendly garage rally', short: 'Steer cleanly through the gravel cones.', description: 'A gentle run around the drive. Smooth turns beat a fast, messy lap.', rule: 'Call six steering moves without losing the line.', requires: ['trail-run'], position: [25, -4], timeLimit: 30 },
  { id: 'sauna-series', title: 'Sauna-night series', short: 'The final test: ten calm breaths.', description: 'One more round for the local legend board. Stay calm through a longer set.', rule: 'Catch 10 breath cues in the final sauna set.', requires: ['garage-rally'], position: [-25, -3] },
]

// World layout traced from the aerial photo of the area: the house (map pin) sits at the origin,
// image right = +x, image down = +z, roughly 0.5 m per image pixel. The lake lies to the north-east.
const lakeShoreline: [number, number][] = [[-300, -330], [0, -300], [30, -255], [46, -215], [70, -180], [86, -155], [104, -125], [116, -107.5], [128, -95], [136, -88], [150, -78], [166, -66], [185, -54], [201, -45], [240, -38], [300, -34]]

// Mastvägen: passes north-east of the house, running north-west to south-east.
const mastvagenRoute: [number, number][] = [[-46.5, -82.5], [-24, -67.5], [1, -45], [21, -27.5], [36, -12.5], [58.5, 15], [86, 40], [106, 60], [126, 87.5], [136, 115], [148.5, 160], [156, 177.5]]
// Boat road: leaves Mastvägen to the south-east and loops north down to the shore.
const dockRoadRoute: [number, number][] = [[126, 87.5], [146, 80], [166, 65], [181, 50], [191, 30], [196, -5], [192, -25], [181, -42.5], [166, -55], [151, -67.5], [141, -81], [136, -86]]

type Pier = { base: [number, number]; end: [number, number]; width: number }
const piers: Pier[] = [
  { base: [113.9, -105.1], end: [168.5, -151.5], width: 3.6 },
  { base: [143.4, -79], end: [178.5, -113.5], width: 3.2 },
]

const pierGroups: THREE.Group[] = []

type RoadSample = { points: THREE.Vector3[]; halfWidth: number }
const roadSamples: RoadSample[] = []
const solidColliders: THREE.Box3[] = []

const woodpileOrder = ['short', 'medium', 'long', 'medium', 'short', 'long']
const deckStowOrder = ['cushions', 'lantern', 'chairs', 'umbrella']
const keyClues = [
  { place: 'deck', clue: 'A little brass glint near the chairs.' },
  { place: 'garden', clue: 'A red petal caught in the key ring.' },
  { place: 'shed', clue: 'The last clue points beside the shed door.' },
]
const lanternOrder = ['gate', 'steps', 'flower bed', 'sauna']
const trailOrder = ['north', 'east', 'north', 'west', 'south']
const rallyOrder = ['left', 'straight', 'right', 'left', 'right', 'straight']

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <main class="game-shell">
    <canvas id="world" aria-label="A walkable 3D homestead in Logarn"></canvas>
    <div class="vignette" aria-hidden="true"></div>
    <header class="topbar">
      <a class="wordmark" href="#" aria-label="Logarn Local Legends home"><span class="mark">L</span><span>LOGARN <small>LOCAL LEGENDS</small></span></a>
      <div class="weather"><span class="sun-mark"></span><span>18:42</span><i></i><span>Late summer</span></div>
      <div class="coordinates"><span class="live-dot"></span> FIELD 01 <b>59.4952 N / 16.9653 E</b></div>
    </header>

    <section class="intro" aria-label="Game title">
      <p class="eyebrow"><span></span> A SMALL-TOWN OPEN WORLD</p>
      <h1>Home<br><em>ground.</em></h1>
      <p class="intro-copy">The whole world is right here.<br>Make the evening count.</p>
    </section>

    <aside class="activity-panel" aria-label="Backyard activities">
      <div class="panel-heading"><div><span class="eyebrow">LOCAL LEGENDS / CHAPTER 01</span><h2>Challenge board</h2></div><span class="panel-index" id="progress-label">0 / 10</span></div>
      <div class="progress-line"><i id="progress-fill"></i></div>
      <div class="activity-list" id="activity-list"></div>
      <div class="panel-foot"><span class="tiny-pin"></span><span id="progress-hint">Complete events to unlock more.</span><span class="distance" id="distance">~ 24 m</span></div>
    </aside>

    <aside class="wardrobe" id="wardrobe" aria-label="Wardrobe" aria-hidden="true">
      <div class="panel-heading"><div><span class="eyebrow">LOCAL LEGENDS / OUTFIT</span><h2>Wardrobe</h2></div><button class="close-button" type="button" data-wardrobe-close aria-label="Close wardrobe">×</button></div>
      <div class="wardrobe-sections" id="wardrobe-sections"></div>
      <button class="primary-action full-action" type="button" data-wardrobe-close>Looking good <span>↗</span></button>
    </aside>

    <div class="interaction-prompt" id="interaction-prompt" aria-live="polite"><kbd>E</kbd><span>Start activity</span></div>
    <div class="center-reticle" aria-hidden="true"><i></i><b></b></div>

    <section class="photo-stamp" aria-label="House reference photograph">
      <img src="/assets/logarn-house.jpg" alt="The red timber house and raised deck in Logarn" />
      <div class="photo-caption"><span>FIELD NOTES / 01</span><strong>The home place</strong></div>
      <span class="photo-corner" aria-hidden="true">N</span>
    </section>

    <div class="minimap" aria-label="Area map">
      <div class="map-label">LOGARN <span>•</span> MASTVÄGEN</div>
      <svg viewBox="0 0 170 120" role="img" aria-label="Map showing the homestead road to the lake and boat dock">
        <path class="map-water" d="M86 0 87 2.8 95.5 15 101 23.8 107.4 34.3 111.6 40.4 115.8 44.8 118.6 47.2 123.5 50.7 129 54.9 135.8 59.1 141.4 62.3 155 64.7 170 65.6V0z" />
        <path class="map-shore" d="M86 0 87 2.8 95.5 15 101 23.8 107.4 34.3 111.6 40.4 115.8 44.8 118.6 47.2 123.5 50.7 129 54.9 135.8 59.1 141.4 62.3 155 64.7 170 65.6" />
        <path class="map-road" d="M54.7 49.1 62.6 54.4 71.4 62.3 78.4 68.4 83.6 73.6 91.5 83.3 101.1 92 108.1 99 115.1 108.6 118.6 118.3 123 134" />
        <path class="map-road map-road-minor" d="M115.1 108.6 122.1 106 129.1 100.8 134.4 95.5 137.9 88.5 139.6 76.3 138.2 69.3 134.4 63.1 129.1 58.8 123.9 54.4 120.4 49.7 118.6 47.9" />
        <path class="map-drive" d="M76.6 79.4 79.4 79.4 82.6 78.4 85.9 76.6M81.9 78.7 80.5 82.9 78 87.8 75.6 89.9 68.6 93.4 60.9 97.3 53.2 101.5 46.9 106.7" />
        <path class="map-deck" d="M66.8 80.1h8.4v2.8h-8.4z" />
        <path class="map-sauna-path" d="M67 81.5 64 77" />
        <rect class="map-house" x="66.5" y="74.5" width="9" height="5.6" rx=".6" />
        <rect class="map-house" x="76.9" y="75.3" width="3.5" height="2.6" rx=".4" />
        <path class="map-dock" d="M110.9 41.2 130 25M121.2 50.4 133.5 38.3" />
        <path class="map-boats" d="M121 31.5q2.5-2 5 0l-1.2 1.8h-2.6zm4.5 6.5q2.5-2 5 0l-1.2 1.8h-2.6zm3.5 7q2.5-2 5 0l-1.2 1.8h-2.6z" />
        <circle class="map-sauna" cx="64" cy="77" r="2" />
        <circle class="map-smoker" cx="76.3" cy="81.9" r="1.5" />
        <path class="map-trees" d="m17 18 5-10 5 10zm16 11 4-8 4 8zm24-12 4-8 4 8zm86 66 5-10 5 10zm-50 26 4-8 4 8zm-62-12 5-10 5 10z" />
        <g class="map-player" id="map-player" transform="translate(71 85.4)"><circle r="3" /><path d="M0-1.6v3.2M-1.6 0h3.2" /></g>
      </svg>
      <div class="map-legend"><span><i class="legend-home"></i>HOME</span><span><i class="legend-activity"></i>ACTIVITY</span><span>DOCK</span></div>
    </div>

    <footer class="controlbar">
      <div class="control-group"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><small>MOVE</small></div>
      <div class="control-group"><kbd class="wide-key">DRAG</kbd><small>LOOK</small></div>
      <div class="control-group"><kbd class="wide-key">E</kbd><small>INTERACT</small></div>
      <button class="control-group wardrobe-toggle" id="wardrobe-toggle" type="button"><kbd class="wide-key">C</kbd><small>WARDROBE</small></button>
      <span class="control-divider"></span><span class="control-note">Take the long way round.</span>
      <button class="sound-toggle muted" id="sound-toggle" type="button" aria-label="Toggle ambient sound" aria-pressed="false" title="Toggle ambient sound"><span class="sound-bars"><i></i><i></i><i></i></span></button>
    </footer>

    <section class="challenge-overlay" id="challenge-overlay" aria-hidden="true">
      <div class="challenge-scrim" data-close></div>
      <article class="challenge-card" role="dialog" aria-modal="true" aria-labelledby="challenge-title">
        <button class="close-button" type="button" data-close aria-label="Close challenge">×</button>
        <p class="eyebrow"><span></span><span id="challenge-kicker">BACKYARD CIRCUIT / 01</span></p>
        <h2 id="challenge-title">Sauna contest</h2>
        <p class="challenge-description" id="challenge-description">A steady head wins. Catch the breath cue, cool down, and outlast the heat.</p>
        <div id="challenge-content"></div>
      </article>
    </section>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>
  </main>
`

const canvas = document.querySelector<HTMLCanvasElement>('#world')!
const scene = new THREE.Scene()
scene.background = new THREE.Color('#a9c6d0')
scene.fog = new THREE.Fog('#a9c6d0', 140, 420)

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 500)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.12
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap

scene.add(new THREE.HemisphereLight('#e6f1f0', '#526047', 2.15))
const sun = new THREE.DirectionalLight('#fff0d3', 3.4)
sun.position.set(-24, 32, 18)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
sun.shadow.camera.left = -48
sun.shadow.camera.right = 48
sun.shadow.camera.top = 48
sun.shadow.camera.bottom = -48
// The sun sits about 44 m from the origin; keep the shadow volume no deeper than the yard needs,
// so distant forest isn't drawn into the shadow map.
sun.shadow.camera.near = 1
sun.shadow.camera.far = 110
scene.add(sun)

const mats = {
  grass: new THREE.MeshStandardMaterial({ color: '#687953', roughness: 1 }),
  grassLight: new THREE.MeshStandardMaterial({ color: '#8a925e', roughness: 1 }),
  red: new THREE.MeshStandardMaterial({ color: '#7f3028', roughness: 0.95 }),
  redBoard: new THREE.MeshStandardMaterial({ color: '#923b31', roughness: 0.95 }),
  trim: new THREE.MeshStandardMaterial({ color: '#292b28', roughness: 0.9 }),
  roof: new THREE.MeshStandardMaterial({ color: '#343a3b', roughness: 0.94 }),
  concrete: new THREE.MeshStandardMaterial({ color: '#96968c', roughness: 1 }),
  timber: new THREE.MeshStandardMaterial({ color: '#79654b', roughness: 1 }),
  dirt: new THREE.MeshStandardMaterial({ color: '#827a67', roughness: 1 }),
  shore: new THREE.MeshStandardMaterial({ color: '#a99b78', roughness: 1 }),
  water: new THREE.MeshStandardMaterial({ color: '#547982', roughness: 0.32, metalness: 0.12 }),
  paleWood: new THREE.MeshStandardMaterial({ color: '#af956c', roughness: 0.93 }),
  glass: new THREE.MeshStandardMaterial({ color: '#a9bec0', roughness: 0.22, metalness: 0.2 }),
  pine: new THREE.MeshStandardMaterial({ color: '#30463b', roughness: 1 }),
  pineLight: new THREE.MeshStandardMaterial({ color: '#496044', roughness: 1 }),
  leaf: new THREE.MeshStandardMaterial({ color: '#667752', roughness: 1 }),
  gravel: new THREE.MeshStandardMaterial({ color: '#aaa291', roughness: 1 }),
  metal: new THREE.MeshStandardMaterial({ color: '#363a38', metalness: 0.38, roughness: 0.72 }),
  warm: new THREE.MeshStandardMaterial({ color: '#e7aa65', emissive: '#ad5725', emissiveIntensity: 0.65 }),
}

function box(parent: THREE.Object3D, x: number, y: number, z: number, sx: number, sy: number, sz: number, material: THREE.Material, rotationZ = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material)
  mesh.position.set(x, y, z)
  mesh.rotation.z = rotationZ
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function cylinder(parent: THREE.Object3D, x: number, y: number, z: number, radiusTop: number, radiusBottom: number, height: number, material: THREE.Material, segments = 8): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function makeSurfacePath(points: [number, number][], width: number, material: THREE.Material, y: number): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal')
  const steps = Math.max(24, points.length * 12)
  const samples = curve.getPoints(steps)
  const vertices: number[] = []
  const indices: number[] = []

  samples.forEach((point, index) => {
    const tangent = curve.getTangent(index / steps)
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(width / 2)
    vertices.push(point.x + side.x, y, point.z + side.z, point.x - side.x, y, point.z - side.z)
    if (index < steps) {
      const start = index * 2
      indices.push(start, start + 2, start + 1, start + 2, start + 3, start + 1)
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const surface = new THREE.Mesh(geometry, material)
  surface.receiveShadow = true
  scene.add(surface)
  return samples
}

function makeRoad(points: [number, number][], width: number, layer = 0): void {
  const offset = layer * 0.001
  makeSurfacePath(points, width + 3.4, mats.dirt, -0.018 + offset)
  const samples = makeSurfacePath(points, width, mats.gravel, 0.008 + offset)
  roadSamples.push({ points: samples, halfWidth: (width + 3.4) / 2 })
}

function distanceToRoad(x: number, z: number): number {
  let nearest = Number.POSITIVE_INFINITY
  for (const { points, halfWidth } of roadSamples) {
    for (let index = 0; index < points.length - 1; index += 1) {
      const a = points[index]
      const b = points[index + 1]
      const abX = b.x - a.x
      const abZ = b.z - a.z
      const t = THREE.MathUtils.clamp(((x - a.x) * abX + (z - a.z) * abZ) / (abX * abX + abZ * abZ || 1), 0, 1)
      const distance = Math.hypot(x - (a.x + abX * t), z - (a.z + abZ * t)) - halfWidth
      if (distance < nearest) nearest = distance
    }
  }
  return nearest
}

function shorelineZAt(x: number): number | null {
  for (let index = 0; index < lakeShoreline.length - 1; index += 1) {
    const [startX, startZ] = lakeShoreline[index]
    const [endX, endZ] = lakeShoreline[index + 1]
    if (x < startX || x > endX) continue
    return THREE.MathUtils.lerp(startZ, endZ, (x - startX) / (endX - startX))
  }
  return null
}

function isOverWater(x: number, z: number, margin = 0.6): boolean {
  const shorelineZ = shorelineZAt(x)
  return shorelineZ !== null && z < shorelineZ - margin
}

function pierFrame(pier: Pier): { mid: THREE.Vector2; dir: THREE.Vector2; length: number } {
  const base = new THREE.Vector2(...pier.base)
  const end = new THREE.Vector2(...pier.end)
  return { mid: base.clone().add(end).multiplyScalar(0.5), dir: end.clone().sub(base).normalize(), length: base.distanceTo(end) }
}

function isOnPier(x: number, z: number): boolean {
  return piers.some((pier) => {
    const { mid, dir, length } = pierFrame(pier)
    const relX = x - mid.x
    const relZ = z - mid.y
    const along = relX * dir.x + relZ * dir.y
    const across = relX * -dir.y + relZ * dir.x
    const halfWidth = along > length / 2 - 5 ? pier.width / 2 + 1.6 : pier.width / 2
    return Math.abs(across) <= halfWidth - 0.15 && along >= -length / 2 && along <= length / 2 - 0.3
  })
}

function makeNeighbourCabin(x: number, z: number, rotation = 0): void {
  const cabin = new THREE.Group()
  cabin.position.set(x, 0, z)
  cabin.rotation.y = rotation
  scene.add(cabin)
  box(cabin, 0, 0.45, 0, 10.2, 0.9, 8.4, mats.concrete)
  box(cabin, 0, 2.7, 0, 9.6, 3.8, 7.8, mats.redBoard)
  const nearRoof = box(cabin, 0, 4.85, 2.1, 11.4, 0.38, 5.3, mats.roof)
  nearRoof.rotation.x = 0.39
  const farRoof = box(cabin, 0, 4.85, -2.1, 11.4, 0.38, 5.3, mats.roof)
  farRoof.rotation.x = -0.39
  box(cabin, -2.5, 2.7, 3.99, 1.8, 1.65, 0.14, mats.glass)
  box(cabin, 2.4, 2.7, 3.99, 1.8, 1.65, 0.14, mats.glass)
  solidColliders.push(new THREE.Box3().setFromObject(cabin))
}

function makeBoat(parent: THREE.Object3D, x: number, z: number, rotation: number, material: THREE.Material, size = 1): void {
  const boat = new THREE.Group()
  boat.position.set(x, 0.15 * size, z)
  boat.rotation.y = rotation
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.5 * size, 2.8 * size, 3, 8), material)
  hull.rotation.x = Math.PI / 2
  hull.castShadow = true
  boat.add(hull)
  box(boat, 0, 0.32 * size, 0, 0.66 * size, 0.1, 1.15 * size, mats.paleWood)
  parent.add(boat)
}

function makePier(pier: Pier, boatMaterials: THREE.Material[]): THREE.Group {
  const { mid, dir, length } = pierFrame(pier)
  const group = new THREE.Group()
  group.position.set(mid.x, 0, mid.y)
  group.rotation.y = Math.atan2(dir.x, dir.y)
  scene.add(group)

  box(group, 0, 0.38, 0, pier.width, 0.36, length, mats.timber)
  for (let z = -length / 2 + 0.5; z <= length / 2 - 0.4; z += 1.1) box(group, 0, 0.57, z, pier.width - 0.25, 0.06, 0.12, mats.paleWood)
  for (const side of [-1, 1]) {
    for (let z = -length / 2 + 1; z <= length / 2; z += 6) cylinder(group, side * (pier.width / 2 + 0.05), -0.12, z, 0.16, 0.2, 1.05, mats.timber, 6)
  }
  // Wider platform at the head of the pier, with a mooring post and a lamp.
  box(group, 0, 0.38, length / 2 - 2.5, pier.width + 3.2, 0.36, 5, mats.timber)
  box(group, -(pier.width / 2 + 1.2), 0.74, length / 2 - 1, 0.12, 0.7, 0.12, mats.paleWood)
  cylinder(group, -(pier.width / 2 + 1.2), 1.25, length / 2 - 1, 0.14, 0.14, 0.25, mats.metal, 8)

  const boatCount = Math.max(2, Math.floor(length / 14))
  for (let index = 0; index < boatCount; index += 1) {
    const side = index % 2 ? -1 : 1
    const z = -length / 2 + 10 + index * ((length - 14) / boatCount)
    makeBoat(group, side * (pier.width / 2 + 1.3), z, 0.06 * side, boatMaterials[index % boatMaterials.length], index % 3 === 2 ? 0.8 : 1)
  }
  return group
}

function makeLakeAndDock(): void {
  const lake = new THREE.Shape()
  lake.moveTo(-300, 400)
  lake.lineTo(300, 400)
  for (const [x, z] of [...lakeShoreline].reverse()) {
    lake.lineTo(x, -z)
  }
  lake.closePath()
  const water = new THREE.Mesh(new THREE.ShapeGeometry(lake), mats.water)
  water.rotation.x = -Math.PI / 2
  water.position.y = -0.005
  scene.add(water)

  makeSurfacePath(lakeShoreline, 7, mats.shore, 0.015)

  const boatMaterials = [
    new THREE.MeshStandardMaterial({ color: '#8a513b', roughness: 0.78 }),
    mats.trim,
    new THREE.MeshStandardMaterial({ color: '#d8d4c6', roughness: 0.6 }),
  ]
  piers.forEach((pier) => pierGroups.push(makePier(pier, boatMaterials)))

  // Footpath along the shore joining the end of the boat road to both piers.
  roadSamples.push({ points: makeSurfacePath([piers[0].base, [122, -97], [130, -90], [136, -86], piers[1].base], 3, mats.gravel, 0.02), halfWidth: 1.5 })
}

function canStandAt(x: number, z: number): boolean {
  if (isOverWater(x, z) && !isOnPier(x, z)) return false
  if (hitsObstacle(x, z)) return false
  return !solidColliders.some((collider) =>
    x > collider.min.x - 0.55 && x < collider.max.x + 0.55
      && z > collider.min.z - 0.55 && z < collider.max.z + 0.55)
}

// ---------------------------------------------------------------------------
// Forest: spruce, Scots pine and birch drawn with instancing, plus the forest floor.
// Each tree type is merged into one geometry per material, then drawn thousands of times with its own
// position, rotation, lean, size and tint. Wind sway runs on the GPU.

type TreeKind = 'spruce' | 'pine' | 'birch'
type ForestPlacement = { x: number; z: number; scale: number; rotation: number; leanX: number; leanZ: number; tint: number }
type InstanceSpec = { x: number; y: number; z: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; tint?: number }

const forestPlacements: Record<TreeKind, ForestPlacement[]> = { spruce: [], pine: [], birch: [] }
const trunkRadius: Record<TreeKind, number> = { spruce: 0.3, pine: 0.28, birch: 0.18 }
const windTime = { value: 0 }
const obstacleCell = 8
const obstacleGrid = new Map<string, { x: number; z: number; radius: number }[]>()

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function addObstacle(x: number, z: number, radius: number): void {
  const key = `${Math.floor(x / obstacleCell)},${Math.floor(z / obstacleCell)}`
  const list = obstacleGrid.get(key)
  if (list) list.push({ x, z, radius })
  else obstacleGrid.set(key, [{ x, z, radius }])
}

function hitsObstacle(x: number, z: number, margin = 0.35): boolean {
  const cellX = Math.floor(x / obstacleCell)
  const cellZ = Math.floor(z / obstacleCell)
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      const list = obstacleGrid.get(`${cellX + dx},${cellZ + dz}`)
      if (list?.some((obstacle) => Math.hypot(x - obstacle.x, z - obstacle.z) < obstacle.radius + margin)) return true
    }
  }
  return false
}

function hashNoise(x: number, y: number, z: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return value - Math.floor(value)
}

// Nudge every vertex by a noise offset keyed on its position, so shared corners move together and no cracks open.
function roughen(geometry: THREE.BufferGeometry, amount: number, flat = false): THREE.BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry
  const position = result.getAttribute('position')
  for (let index = 0; index < position.count; index += 1) {
    const x = Math.round(position.getX(index) * 1000) / 1000
    const y = Math.round(position.getY(index) * 1000) / 1000
    const z = Math.round(position.getZ(index) * 1000) / 1000
    position.setXYZ(index,
      x + (hashNoise(x, y, z) - 0.5) * amount,
      flat ? y : y + (hashNoise(y, z, x) - 0.5) * amount,
      z + (hashNoise(z, x, y) - 0.5) * amount)
  }
  result.computeVertexNormals()
  return result
}

function placed(geometry: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry
  result.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)))
  return result
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts)!
  merged.computeVertexNormals()
  merged.computeBoundingSphere()
  return merged
}

const cutawayTarget = { value: new THREE.Vector3() }

// Sway vertices above `start` (in local units), phase-shifted per instance so trees don't move in step.
// With `cutaway`, fragments in a narrow tube between the camera and the player, or right by the camera,
// are dithered away, so dense trees never hide the player or fill the screen. Shadows are unaffected.
function addSway(material: THREE.Material, start: number, strength: number, cutaway = false): THREE.Material {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windTime
    shader.uniforms.uCutawayTarget = cutawayTarget
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;\nvarying vec3 vForestWorld;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float swayPhase = 0.0;
        #ifdef USE_INSTANCING
          swayPhase = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
        #endif
        float swayAmount = max(transformed.y - ${start.toFixed(2)}, 0.0) * ${strength.toFixed(4)};
        transformed.x += sin(uWindTime * 1.3 + swayPhase) * swayAmount;
        transformed.z += cos(uWindTime * 0.9 + swayPhase * 1.7) * swayAmount * 0.6;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vForestWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vForestWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`)
    if (cutaway) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uCutawayTarget;\nvarying vec3 vForestWorld;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          vec3 cutSegment = uCutawayTarget - cameraPosition;
          float cutAlong = clamp(dot(vForestWorld - cameraPosition, cutSegment) / max(dot(cutSegment, cutSegment), 0.0001), 0.0, 1.0);
          float cutOffAxis = length(vForestWorld - (cameraPosition + cutSegment * cutAlong));
          float cut = cutAlong < 0.9 ? smoothstep(2.8, 1.7, cutOffAxis) : 0.0;
          cut = max(cut, smoothstep(5.5, 3.0, distance(vForestWorld, cameraPosition)));
          if (cut > 0.0 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < cut) discard;`)
    }
  }
  material.customProgramCacheKey = () => `sway-${start}-${strength}-${cutaway}`
  return material
}

function makeBirchBarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 256
  const context = canvas.getContext('2d')!
  context.fillStyle = '#e9e5d9'
  context.fillRect(0, 0, 64, 256)
  const random = seededRandom(7)
  for (let index = 0; index < 80; index += 1) {
    context.fillStyle = random() < 0.25 ? '#2a2925' : '#55524a'
    context.fillRect(random() * 64, random() * 256, 4 + random() * 16, 1 + random() * 3)
  }
  // Darker, rougher bark toward the foot of the trunk (the bottom of the canvas).
  for (let index = 0; index < 18; index += 1) {
    context.fillStyle = random() < 0.5 ? '#35332d' : '#4d4a42'
    context.fillRect(random() * 64, 200 + random() * 56, 6 + random() * 22, 3 + random() * 12)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

const forestMats = {
  spruceBark: addSway(new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: 1 }), 2, 0.011, true),
  spruceNeedles: addSway(new THREE.MeshStandardMaterial({ color: '#2d4635', roughness: 0.95, flatShading: true }), 2, 0.011, true),
  pineBarkLow: addSway(new THREE.MeshStandardMaterial({ color: '#5e4c3d', roughness: 1 }), 6, 0.009, true),
  pineBark: addSway(new THREE.MeshStandardMaterial({ color: '#a8673f', roughness: 0.9 }), 6, 0.009, true),
  pineNeedles: addSway(new THREE.MeshStandardMaterial({ color: '#3c5a3b', roughness: 0.95, flatShading: true }), 6, 0.009, true),
  birchBark: addSway(new THREE.MeshStandardMaterial({ map: makeBirchBarkTexture(), roughness: 0.85 }), 3, 0.02, true),
  birchLeaves: addSway(new THREE.MeshStandardMaterial({ color: '#86a04e', roughness: 0.9, flatShading: true }), 3, 0.02, true),
  boulder: new THREE.MeshStandardMaterial({ color: '#8d8c85', roughness: 0.95, flatShading: true }),
  moss: new THREE.MeshStandardMaterial({ color: '#52703a', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  blueberry: new THREE.MeshStandardMaterial({ color: '#36532f', roughness: 0.95, flatShading: true }),
  berry: new THREE.MeshStandardMaterial({ color: '#3a4784', roughness: 0.5 }),
  fern: addSway(new THREE.MeshStandardMaterial({ color: '#6f9046', roughness: 0.9, flatShading: true }), 0, 0.09),
  stumpBark: new THREE.MeshStandardMaterial({ color: '#5a4532', roughness: 1 }),
  stumpTop: new THREE.MeshStandardMaterial({ color: '#c6a678', roughness: 0.95 }),
  log: new THREE.MeshStandardMaterial({ color: '#6a5541', roughness: 1, flatShading: true }),
}

type TreePart = { geometry: THREE.BufferGeometry; low: THREE.BufferGeometry; material: THREE.Material; tinted: boolean }

function makeTreeParts(): Record<TreeKind, TreePart[]> {
  // Norway spruce, about 12 m: a dark cone of drooping tiers.
  const spruceTiers: THREE.BufferGeometry[] = []
  for (let tier = 0; tier < 6; tier += 1) {
    const height = 3.4 - tier * 0.27
    const cone = roughen(new THREE.ConeGeometry(2.7 - tier * 0.4, height, 9, 2), 0.38)
    spruceTiers.push(placed(cone, 0, 1.5 + tier * 1.55 + height / 2, 0, 0, tier * 0.7))
  }
  const spruceLow = [0, 1, 2].map((tier) => placed(roughen(new THREE.ConeGeometry(2.7 - tier * 0.75, 5 - tier * 0.5, 6), 0.3), 0, 1.5 + tier * 3.1 + (5 - tier * 0.5) / 2, 0, 0, tier))
  const spruce: TreePart[] = [
    { geometry: mergeParts([placed(new THREE.CylinderGeometry(0.12, 0.32, 4.5, 7), 0, 2.25, 0)]), low: mergeParts([placed(new THREE.CylinderGeometry(0.12, 0.32, 4.5, 4), 0, 2.25, 0)]), material: forestMats.spruceBark, tinted: false },
    { geometry: mergeParts(spruceTiers), low: mergeParts(spruceLow), material: forestMats.spruceNeedles, tinted: true },
  ]

  // Scots pine, about 14 m: a tall bare trunk, grey at the foot and orange above, with a flat crown.
  const pineCrown: THREE.BufferGeometry[] = []
  const crownClumps: [number, number, number, number][] = [[0, 12.3, 0, 1.9], [1.5, 11.2, 0.6, 1.5], [-1.3, 11.5, -0.7, 1.55], [0.3, 10.4, -1.4, 1.35], [-0.5, 10.6, 1.3, 1.3]]
  crownClumps.forEach(([x, y, z, radius]) => pineCrown.push(placed(roughen(new THREE.IcosahedronGeometry(radius, 1), radius * 0.35), x, y, z, 0, 0, 0, 1.15, 0.58, 1.15)))
  const pineBranches = crownClumps.slice(1).map(([x, y, z]) => {
    const from = new THREE.Vector3(0, y - 1.6, 0)
    const to = new THREE.Vector3(x * 0.8, y - 0.2, z * 0.8)
    const direction = to.clone().sub(from)
    const branch = new THREE.CylinderGeometry(0.05, 0.08, direction.length(), 5)
    branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize()))
    branch.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
    return branch.toNonIndexed()
  })
  const pineCrownLow = crownClumps.slice(0, 3).map(([x, y, z, radius]) => placed(roughen(new THREE.IcosahedronGeometry(radius * 1.15, 0), radius * 0.3), x, y, z, 0, 0, 0, 1.15, 0.58, 1.15))
  const pine: TreePart[] = [
    { geometry: mergeParts([placed(new THREE.CylinderGeometry(0.26, 0.34, 4.5, 8), 0, 2.25, 0)]), low: mergeParts([placed(new THREE.CylinderGeometry(0.26, 0.34, 4.5, 4), 0, 2.25, 0)]), material: forestMats.pineBarkLow, tinted: false },
    { geometry: mergeParts([placed(new THREE.CylinderGeometry(0.13, 0.26, 7.6, 8), 0, 8.3, 0), ...pineBranches]), low: mergeParts([placed(new THREE.CylinderGeometry(0.13, 0.26, 7.6, 4), 0, 8.3, 0)]), material: forestMats.pineBark, tinted: false },
    { geometry: mergeParts(pineCrown), low: mergeParts(pineCrownLow), material: forestMats.pineNeedles, tinted: true },
  ]

  // Birch, about 11 m: a slim white trunk and an airy, light green crown.
  const birchLeaves: THREE.BufferGeometry[] = []
  const leafClumps: [number, number, number, number][] = [[0, 9.6, 0, 1.6], [1.2, 8.4, 0.4, 1.35], [-1.1, 8.1, -0.5, 1.4], [0.2, 7.2, 1.1, 1.2], [-0.4, 6.9, -1.2, 1.15], [0.6, 10.6, -0.4, 1.0]]
  leafClumps.forEach(([x, y, z, radius]) => birchLeaves.push(placed(roughen(new THREE.IcosahedronGeometry(radius, 1), radius * 0.4), x, y, z, 0, 0, 0, 1, 1.2, 1)))
  const birchBranches = [[1.0, 8.0, 0.3], [-0.9, 7.6, -0.4], [0.2, 6.8, 0.9]].map(([x, y, z]) => {
    const from = new THREE.Vector3(0, y - 1.5, 0)
    const to = new THREE.Vector3(x, y, z)
    const direction = to.clone().sub(from)
    const branch = new THREE.CylinderGeometry(0.03, 0.05, direction.length(), 5)
    branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize()))
    branch.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
    return branch.toNonIndexed()
  })
  const birchLeavesLow = leafClumps.slice(0, 3).map(([x, y, z, radius]) => placed(roughen(new THREE.IcosahedronGeometry(radius * 1.2, 0), radius * 0.3), x, y, z, 0, 0, 0, 1, 1.2, 1))
  const birch: TreePart[] = [
    { geometry: mergeParts([placed(new THREE.CylinderGeometry(0.08, 0.2, 9.5, 9), 0, 4.75, 0), ...birchBranches]), low: mergeParts([placed(new THREE.CylinderGeometry(0.08, 0.2, 9.5, 4), 0, 4.75, 0)]), material: forestMats.birchBark, tinted: false },
    { geometry: mergeParts(birchLeaves), low: mergeParts(birchLeavesLow), material: forestMats.birchLeaves, tinted: true },
  ]

  return { spruce, pine, birch }
}

function plantTree(kind: TreeKind, x: number, z: number, scale: number, random: () => number): void {
  const lean = kind === 'birch' ? 0.14 : 0.06
  forestPlacements[kind].push({ x, z, scale, rotation: random() * Math.PI * 2, leanX: (random() - 0.5) * lean, leanZ: (random() - 0.5) * lean, tint: 0.8 + random() * 0.34 })
  addObstacle(x, z, trunkRadius[kind] * scale)
}

// Open ground: the home yard, the Toppviken field, roads, the shore and around buildings stay clear.
function isForestGround(x: number, z: number, roadClearance: number, shoreMargin: number): boolean {
  if (isOverWater(x, z, -shoreMargin)) return false
  if ((x / 52) ** 2 + ((z - 4) / 48) ** 2 < 1) return false
  if (((x + 90) / 34) ** 2 + ((z - 125) / 52) ** 2 < 1) return false
  if (distanceToRoad(x, z) < roadClearance) return false
  return !solidColliders.some((collider) => x > collider.min.x - 5 && x < collider.max.x + 5 && z > collider.min.z - 5 && z < collider.max.z + 5)
}

// Instances are split into square chunks (small near detail, large for distant low-detail trees), so the camera and the shadow pass can skip chunks they don't see,
// and each chunk is shown only within a distance band (near detail close by, simpler versions far away).
type ForestChunk = { mesh: THREE.InstancedMesh; center: THREE.Vector3; size: number; near: number; far: number }
const forestChunks: ForestChunk[] = []

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, specs: InstanceSpec[], castShadow: boolean, near = 0, far = Number.POSITIVE_INFINITY, chunkSize = 40): void {
  const groups = new Map<string, InstanceSpec[]>()
  for (const spec of specs) {
    const key = `${Math.floor(spec.x / chunkSize)},${Math.floor(spec.z / chunkSize)}`
    const group = groups.get(key)
    if (group) group.push(spec)
    else groups.set(key, [spec])
  }
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const colour = new THREE.Color()
  for (const [key, group] of groups) {
    const mesh = new THREE.InstancedMesh(geometry, material, group.length)
    group.forEach((spec, index) => {
      matrix.compose(new THREE.Vector3(spec.x, spec.y, spec.z), rotation.setFromEuler(euler.set(spec.rx, spec.ry, spec.rz)), new THREE.Vector3(spec.sx, spec.sy, spec.sz))
      mesh.setMatrixAt(index, matrix)
      if (spec.tint !== undefined) mesh.setColorAt(index, colour.setScalar(spec.tint))
    })
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    scene.add(mesh)
    const [chunkX, chunkZ] = key.split(',').map(Number)
    forestChunks.push({ mesh, center: new THREE.Vector3((chunkX + 0.5) * chunkSize, 0, (chunkZ + 0.5) * chunkSize), size: chunkSize, near, far })
  }
}

function updateForestChunks(cameraPosition: THREE.Vector3): void {
  for (const chunk of forestChunks) {
    // Distance to the nearest edge of the chunk, not its centre, so nearby detail never pops out.
    const dx = Math.max(Math.abs(cameraPosition.x - chunk.center.x) - chunk.size / 2, 0)
    const dz = Math.max(Math.abs(cameraPosition.z - chunk.center.z) - chunk.size / 2, 0)
    const distance = Math.hypot(dx, dz)
    chunk.mesh.visible = distance >= chunk.near && distance < chunk.far
  }
}

function makeForest(yardTrees: [number, number, number][]): void {
  const random = seededRandom(20250916)
  const kindFor = (x: number, z: number): TreeKind => {
    const roll = random()
    // More birch and pine near the lake, mostly spruce inland.
    if (isOverWater(x, z, -25)) return roll < 0.45 ? 'birch' : roll < 0.75 ? 'pine' : 'spruce'
    return roll < 0.58 ? 'spruce' : roll < 0.82 ? 'pine' : 'birch'
  }
  const scatter = (minX: number, maxX: number, minZ: number, maxZ: number, cell: number, skip?: (x: number, z: number) => boolean): void => {
    for (let cellX = minX; cellX < maxX; cellX += cell) {
      for (let cellZ = minZ; cellZ < maxZ; cellZ += cell) {
        if (skip?.(cellX, cellZ) || random() < 0.12) continue
        const x = cellX + random() * cell
        const z = cellZ + random() * cell
        if (isForestGround(x, z, 3, 4)) plantTree(kindFor(x, z), x, z, 0.75 + random() * 0.6, random)
      }
    }
  }
  // Dense where the player can walk, sparser out to the edge of the ground.
  scatter(-175, 230, -185, 200, 7.5)
  scatter(-300, 300, -380, 220, 11, (x, z) => x > -175 && x < 230 && z > -185 && z < 200)

  // The hand-placed ring of trees framing the yard.
  yardTrees.forEach(([x, z, scale], index) => {
    if (distanceToRoad(x, z) < 2.5 || isOverWater(x, z, -4)) return
    plantTree(index % 4 === 1 ? 'birch' : index % 5 === 2 ? 'pine' : 'spruce', x, z, scale * 0.82, random)
  })

  const treeParts = makeTreeParts()
  for (const kind of ['spruce', 'pine', 'birch'] as TreeKind[]) {
    const list = forestPlacements[kind]
    for (const part of treeParts[kind]) {
      const specs = list.map((tree) => ({
        x: tree.x, y: 0, z: tree.z, rx: tree.leanX, ry: tree.rotation, rz: tree.leanZ,
        sx: tree.scale, sy: tree.scale * (0.92 + (tree.tint - 0.8) * 0.4), sz: tree.scale,
        tint: part.tinted ? tree.tint : undefined,
      }))
      // Full detail within about 100 m of the camera, a simpler version further out.
      instanced(part.geometry, part.material, specs, true, 0, 100)
      instanced(part.low, part.material, specs, false, 100, Number.POSITIVE_INFINITY, 120)
    }
  }

  makeForestFloor(random)
}

function makeForestFloor(random: () => number): void {
  const spot = (minX = -160, maxX = 215, minZ = -170, maxZ = 185): [number, number] => [minX + random() * (maxX - minX), minZ + random() * (maxZ - minZ)]

  // Granite boulders, half sunk into the ground. The big ones block the way.
  const boulders: InstanceSpec[] = []
  for (let attempt = 0; attempt < 420 && boulders.length < 230; attempt += 1) {
    const [x, z] = spot()
    if (!isForestGround(x, z, 1.5, 2) || hitsObstacle(x, z, 0.6)) continue
    const size = 0.3 + random() ** 2 * 1.9
    boulders.push({ x, y: size * 0.18, z, rx: random() * 3, ry: random() * 6.3, rz: random() * 3, sx: size * (0.9 + random() * 0.5), sy: size * (0.5 + random() * 0.3), sz: size * (0.9 + random() * 0.4), tint: 0.78 + random() * 0.3 })
    if (size > 0.65) addObstacle(x, z, size * 1.05)
  }
  instanced(roughen(new THREE.IcosahedronGeometry(1, 1), 0.4), forestMats.boulder, boulders, true, 0, 160)

  // Moss patches.
  const moss: InstanceSpec[] = []
  for (let attempt = 0; attempt < 900 && moss.length < 480; attempt += 1) {
    const [x, z] = spot()
    if (!isForestGround(x, z, 1, 2)) continue
    const size = 0.8 + random() * 2
    moss.push({ x, y: -0.034 + random() * 0.006, z, rx: 0, ry: random() * 6.3, rz: 0, sx: size * (0.8 + random() * 0.5), sy: 1, sz: size, tint: 0.8 + random() * 0.35 })
  }
  instanced(roughen(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2), 0.5, true), forestMats.moss, moss, false, 0, 110)

  // Blueberry shrubs in clusters, some with berries.
  const shrubs: InstanceSpec[] = []
  const berries: InstanceSpec[] = []
  for (let cluster = 0; cluster < 340; cluster += 1) {
    const [centerX, centerZ] = spot()
    if (!isForestGround(centerX, centerZ, 1.2, 3)) continue
    const count = 4 + Math.floor(random() * 7)
    for (let index = 0; index < count; index += 1) {
      const x = centerX + (random() - 0.5) * 5
      const z = centerZ + (random() - 0.5) * 5
      if (distanceToRoad(x, z) < 0.8 || hitsObstacle(x, z, 0.1)) continue
      const width = 0.32 + random() * 0.26
      const height = 0.2 + random() * 0.16
      shrubs.push({ x, y: height * 0.55, z, rx: 0, ry: random() * 6.3, rz: 0, sx: width, sy: height, sz: width * (0.8 + random() * 0.4), tint: 0.8 + random() * 0.35 })
      if (random() < 0.55) {
        for (let berry = 0; berry < 3; berry += 1) {
          const angle = random() * Math.PI * 2
          berries.push({ x: x + Math.cos(angle) * width * 0.75, y: height * (0.7 + random() * 0.5), z: z + Math.sin(angle) * width * 0.75, rx: 0, ry: 0, rz: 0, sx: 0.035, sy: 0.035, sz: 0.035 })
        }
      }
    }
  }
  instanced(roughen(new THREE.IcosahedronGeometry(1, 0), 0.35), forestMats.blueberry, shrubs, false, 0, 90)
  instanced(new THREE.IcosahedronGeometry(1, 0), forestMats.berry, berries, false, 0, 45)

  // Ferns: a rosette of tapered fronds arching outward.
  const frondCount = 7
  const fronds: THREE.BufferGeometry[] = []
  for (let index = 0; index < frondCount; index += 1) {
    const frond = new THREE.ConeGeometry(0.11, 0.85, 3)
    frond.scale(1, 1, 0.3)
    frond.translate(0, 0.42, 0)
    frond.rotateX(0.85 + (index % 2) * 0.25)
    frond.rotateY(index / frondCount * Math.PI * 2)
    fronds.push(frond.toNonIndexed())
  }
  const ferns: InstanceSpec[] = []
  for (let cluster = 0; cluster < 150; cluster += 1) {
    const [centerX, centerZ] = spot()
    if (!isForestGround(centerX, centerZ, 1.5, 3)) continue
    const count = 3 + Math.floor(random() * 5)
    for (let index = 0; index < count; index += 1) {
      const x = centerX + (random() - 0.5) * 4
      const z = centerZ + (random() - 0.5) * 4
      if (distanceToRoad(x, z) < 0.8 || hitsObstacle(x, z, 0.1)) continue
      const size = 0.7 + random() * 0.7
      ferns.push({ x, y: 0, z, rx: 0, ry: random() * 6.3, rz: 0, sx: size, sy: size * (0.8 + random() * 0.4), sz: size, tint: 0.8 + random() * 0.35 })
    }
  }
  instanced(mergeParts(fronds), forestMats.fern, ferns, false, 0, 90)

  // Stumps and fallen logs.
  const stumps: InstanceSpec[] = []
  for (let attempt = 0; attempt < 200 && stumps.length < 85; attempt += 1) {
    const [x, z] = spot()
    if (!isForestGround(x, z, 1.5, 3) || hitsObstacle(x, z, 0.5)) continue
    const size = 0.7 + random() * 0.7
    stumps.push({ x, y: 0, z, rx: (random() - 0.5) * 0.1, ry: random() * 6.3, rz: (random() - 0.5) * 0.1, sx: size, sy: size * (0.7 + random() * 0.6), sz: size })
    addObstacle(x, z, 0.3 * size)
  }
  const stumpBark = new THREE.CylinderGeometry(0.25, 0.32, 0.5, 9)
  stumpBark.translate(0, 0.25, 0)
  const stumpTop = new THREE.CylinderGeometry(0.245, 0.245, 0.02, 9)
  stumpTop.translate(0, 0.505, 0)
  instanced(stumpBark, forestMats.stumpBark, stumps, true, 0, 140)
  instanced(stumpTop, forestMats.stumpTop, stumps, false, 0, 140)

  const logs: InstanceSpec[] = []
  for (let attempt = 0; attempt < 160 && logs.length < 45; attempt += 1) {
    const [x, z] = spot()
    if (!isForestGround(x, z, 3, 3) || hitsObstacle(x, z, 1.5)) continue
    const length = 3 + random() * 4
    const thickness = 0.8 + random() * 0.5
    const angle = random() * Math.PI * 2
    logs.push({ x, y: 0.2 * thickness, z, rx: 0, ry: angle, rz: (random() - 0.5) * 0.06, sx: length, sy: thickness, sz: thickness })
    // Block the log along its length with a few circles.
    for (const along of [-0.35, 0, 0.35]) addObstacle(x + Math.cos(angle) * length * along, z - Math.sin(angle) * length * along, 0.3 * thickness)
  }
  const logGeometry = roughen(new THREE.CylinderGeometry(0.24, 0.27, 1, 8, 3), 0.05)
  logGeometry.rotateZ(Math.PI / 2)
  instanced(logGeometry, forestMats.log, logs, true, 0, 140)
}

const gltfLoader = new GLTFLoader()

// Small props are built from primitives at real scale (metres, base at y = 0) to match the low-poly look.
const propMats = {
  stoolSeat: new THREE.MeshStandardMaterial({ color: '#b88f5c', roughness: 0.85 }),
  stoolLeg: new THREE.MeshStandardMaterial({ color: '#8e6a42', roughness: 0.9 }),
  jerrycan: new THREE.MeshStandardMaterial({ color: '#56603f', roughness: 0.55, metalness: 0.35 }),
  pot: new THREE.MeshStandardMaterial({ color: '#a65a3d', roughness: 0.92 }),
  stem: new THREE.MeshStandardMaterial({ color: '#4c6b3a', roughness: 0.8 }),
  leaf: new THREE.MeshStandardMaterial({ color: '#2d5431', roughness: 0.42 }),
  spathe: new THREE.MeshStandardMaterial({ color: '#c12f2a', roughness: 0.35 }),
  spadix: new THREE.MeshStandardMaterial({ color: '#e6cf76', roughness: 0.7 }),
}

function rod(parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material): void {
  const direction = to.clone().sub(from)
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 5), material)
  mesh.position.copy(from).add(to).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
  mesh.castShadow = true
  parent.add(mesh)
}

// A flat, pointed leaf whose base sits at `tip`, reaching outward along `angle` and tilted down by `droop`.
function leafBlade(parent: THREE.Object3D, tip: THREE.Vector3, angle: number, droop: number, width: number, length: number, material: THREE.Material): void {
  const pivot = new THREE.Group()
  pivot.position.copy(tip)
  pivot.rotation.set(droop, Math.PI / 2 - angle, 0, 'YXZ')
  const blade = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 5), material)
  blade.scale.set(width / 2, 0.006, length / 2)
  blade.position.z = length / 2
  blade.castShadow = true
  pivot.add(blade)
  parent.add(pivot)
}

function makeFoldingStool(): THREE.Group {
  const stool = new THREE.Group()
  for (const z of [-0.075, 0, 0.075]) box(stool, 0, 0.43, z, 0.46, 0.025, 0.065, propMats.stoolSeat)
  for (const z of [-0.15, 0.15]) {
    box(stool, 0, 0.21, z, 0.035, 0.58, 0.03, propMats.stoolLeg, 0.76)
    box(stool, 0, 0.21, z + Math.sign(z) * 0.03, 0.035, 0.58, 0.03, propMats.stoolLeg, -0.76)
  }
  const pin = cylinder(stool, 0, 0.21, 0, 0.012, 0.012, 0.42, mats.metal, 6)
  pin.rotation.x = Math.PI / 2
  for (const x of [-0.2, 0.2]) box(stool, x, 0.02, 0, 0.035, 0.035, 0.38, propMats.stoolLeg)
  return stool
}

function makeJerrycan(): THREE.Group {
  const can = new THREE.Group()
  box(can, 0, 0.2, 0, 0.34, 0.4, 0.16, propMats.jerrycan)
  box(can, 0, 0.405, 0, 0.3, 0.02, 0.14, propMats.jerrycan)
  // The pressed X on each flat side.
  for (const z of [-0.082, 0.082]) {
    for (const tilt of [0.86, -0.86]) box(can, 0, 0.2, z, 0.42, 0.022, 0.012, propMats.jerrycan, tilt)
  }
  // Triple carry handle and the spout cap.
  box(can, -0.05, 0.465, 0, 0.2, 0.025, 0.03, propMats.jerrycan)
  for (const x of [-0.14, -0.05, 0.04]) box(can, x, 0.435, 0, 0.022, 0.05, 0.028, propMats.jerrycan)
  const spout = cylinder(can, 0.125, 0.44, 0, 0.028, 0.032, 0.07, mats.metal, 8)
  spout.rotation.z = -0.45
  return can
}

function makeAnthurium(): THREE.Group {
  const plant = new THREE.Group()
  cylinder(plant, 0, 0.11, 0, 0.16, 0.12, 0.22, propMats.pot, 12)
  cylinder(plant, 0, 0.225, 0, 0.17, 0.17, 0.03, propMats.pot, 12)
  cylinder(plant, 0, 0.232, 0, 0.145, 0.145, 0.02, mats.dirt, 12)
  const base = new THREE.Vector3(0, 0.23, 0)
  const leafCount = 7
  for (let index = 0; index < leafCount; index += 1) {
    const angle = index / leafCount * Math.PI * 2 + Math.sin(index * 3.1) * 0.25
    const reach = 0.1 + (index % 3) * 0.03
    const tip = new THREE.Vector3(Math.cos(angle) * reach, 0.42 + (index % 3) * 0.06, Math.sin(angle) * reach)
    rod(plant, base, tip, 0.006, propMats.stem)
    leafBlade(plant, tip, angle, 0.55 + (index % 2) * 0.25, 0.13, 0.2, propMats.leaf)
  }
  for (let index = 0; index < 3; index += 1) {
    const angle = index / 3 * Math.PI * 2 + 0.5
    const tip = new THREE.Vector3(Math.cos(angle) * 0.07, 0.56 + index * 0.04, Math.sin(angle) * 0.07)
    rod(plant, base, tip, 0.005, propMats.stem)
    leafBlade(plant, tip, angle, -0.15, 0.09, 0.12, propMats.spathe)
    const outward = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
    rod(plant, tip, tip.clone().add(outward.multiplyScalar(0.02)).add(new THREE.Vector3(0, 0.07, 0)), 0.008, propMats.spadix)
  }
  return plant
}

type PropPlacement = { position: [number, number, number]; rotation?: number; scale?: number; parent?: THREE.Object3D }

function placeProp(build: () => THREE.Group, placements: PropPlacement[]): void {
  placements.forEach(({ position, rotation = 0, scale = 1, parent = scene }) => {
    const prop = build()
    prop.position.set(...position)
    prop.rotation.y = rotation
    prop.scale.setScalar(scale)
    parent.add(prop)
  })
}

const deckTop = 1.19
const pierDeckTop = 0.6

function placeProps(): void {
  // Folding stools set out on the deck.
  placeProp(makeFoldingStool, [
    { position: [-3.2, deckTop, 11.6], rotation: 0.4 },
    { position: [-1.5, deckTop, 12.3], rotation: -0.7 },
    { position: [4.8, deckTop, 8.2], rotation: 1.9 },
  ])
  // Potted anthuriums by the railing and the house wall.
  placeProp(makeAnthurium, [
    { position: [7.2, deckTop, 13.1], rotation: 0.3 },
    { position: [-9.6, deckTop, 7.0], rotation: 2.4 },
  ])
  // Jerrycans: one by the garage door, one on the long pier for the boats.
  const longPierLength = pierFrame(piers[0]).length
  placeProp(makeJerrycan, [
    { position: [25.0, 0, 0.5], rotation: -0.35 },
    { position: [piers[0].width / 2 - 0.55, pierDeckTop, longPierLength / 2 - 4.5], rotation: 1.3, parent: pierGroups[0] },
  ])
}

function loadHouseModel(): void {
  gltfLoader.load('/assets/9_16_2025.glb', (gltf) => {
    const house = gltf.scene
    house.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.castShadow = true
      object.receiveShadow = true
      if (!object.geometry.getAttribute('normal')) object.geometry.computeVertexNormals()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return
        material.metalness = 0
        material.roughness = 0.9
      })
    })

    house.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(house)
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    const horizontalSize = Math.max(size.x, size.z)
    const scale = horizontalSize > 0 ? 26 / horizontalSize : 1

    house.scale.setScalar(scale)
    house.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
    house.updateMatrixWorld(true)
    scene.add(house)
    solidColliders.push(new THREE.Box3().setFromObject(house))
  }, undefined, (error) => {
    console.error('Could not load the 9_16_2025.glb house model.', error)
  })
}

function makeDeck(): void {
  const deck = new THREE.Group()
  scene.add(deck)
  box(deck, 0, 0.93, 10.0, 23.8, 0.42, 8.6, mats.timber)
  for (let x = -11.5; x <= 11.5; x += 0.45) box(deck, x, 1.16, 10.0, 0.12, 0.055, 8.35, mats.paleWood)
  for (const x of [-10.8, -5.5, 0, 5.5, 10.8]) cylinder(deck, x, 0.05, 12.8, 0.22, 0.24, 1.75, mats.timber, 6)
  for (const x of [-11.6, -8.2, -4.8, -1.4, 2, 5.4, 8.8]) {
    box(deck, x, 2.05, 13.95, 0.18, 2.35, 0.18, mats.timber)
    box(deck, x, 3.02, 13.95, 0.18, 0.2, 0.18, mats.paleWood)
  }
  box(deck, -1.4, 3.0, 13.95, 20.6, 0.2, 0.2, mats.paleWood)
  box(deck, -1.4, 1.5, 13.95, 20.6, 0.16, 0.16, mats.timber)
  for (let x = -10; x < 8.5; x += 3.4) {
    box(deck, x + 1.7, 2.22, 13.95, 3.05, 0.11, 0.12, mats.paleWood, 0.57)
    box(deck, x + 1.7, 2.22, 13.95, 3.05, 0.11, 0.12, mats.paleWood, -0.57)
  }
  for (let step = 0; step < 5; step += 1) {
    box(deck, 10.7 + step * 0.18, 0.19 + step * 0.17, 15.5 + step * 0.6, 3.3, 0.25, 1.0, mats.paleWood)
  }
}

function makeGarage(): void {
  const garage = new THREE.Group()
  garage.position.set(19, 0, -4)
  scene.add(garage)
  box(garage, 0, 2.1, 0, 10, 4, 7.5, mats.red)
  box(garage, 0, 0.5, 0, 10.4, 0.8, 7.8, mats.concrete)
  box(garage, 0, 4.18, 0, 11.2, 0.36, 8.5, mats.roof)
  box(garage, -1.1, 1.8, 3.82, 5.6, 3.0, 0.25, mats.trim)
  box(garage, -1.1, 1.8, 4.0, 5.2, 2.65, 0.12, mats.glass)
  box(garage, 2.3, 1.8, 3.9, 3.1, 3.25, 0.2, mats.paleWood)
  solidColliders.push(new THREE.Box3().setFromObject(garage))
}

function makeSauna(): void {
  const sauna = new THREE.Group()
  sauna.position.set(-20, 0, -3)
  scene.add(sauna)
  box(sauna, 0, 1.65, 0, 6.5, 3.3, 5.8, mats.paleWood)
  for (let x = -3; x <= 3; x += 0.36) box(sauna, x, 1.7, 2.96, 0.09, 3.1, 0.12, mats.timber)
  const roof = box(sauna, 0, 3.55, 0, 7.6, 0.36, 6.9, mats.roof)
  roof.rotation.x = 0.05
  box(sauna, 1.65, 1.4, 3.04, 1.2, 2.75, 0.16, mats.trim)
  box(sauna, 1.65, 1.4, 3.16, 0.96, 2.5, 0.1, mats.paleWood)
  box(sauna, -1.0, 1.8, 3.04, 1.7, 1.2, 0.12, mats.warm)
  cylinder(sauna, -2.3, 1.5, 0, 0.5, 0.55, 1.2, mats.metal, 8)
  cylinder(sauna, -2.3, 2.5, 0, 0.16, 0.16, 1.2, mats.trim, 8)
  const glow = new THREE.PointLight('#f0a25f', 6, 11)
  glow.position.set(-1.1, 2.0, 4.2)
  sauna.add(glow)
  solidColliders.push(new THREE.Box3().setFromObject(sauna))
}

function makeSmoker(): void {
  const smoker = new THREE.Group()
  smoker.position.set(15, 0, 11)
  scene.add(smoker)
  box(smoker, 0, 0.24, 0, 2.2, 0.22, 1.7, mats.timber)
  for (const x of [-0.8, 0.8]) box(smoker, x, 0.7, 0, 0.12, 0.9, 0.12, mats.metal)
  box(smoker, 0, 1.5, 0, 2.0, 1.7, 1.6, mats.metal)
  box(smoker, 0, 2.38, 0, 2.2, 0.12, 1.8, mats.trim)
  box(smoker, 0.25, 1.5, 0.84, 0.95, 1.0, 0.08, mats.trim)
  box(smoker, 0.25, 1.5, 0.91, 0.72, 0.75, 0.04, mats.glass)
  cylinder(smoker, -0.58, 2.0, -0.48, 0.13, 0.16, 1.7, mats.metal, 8)
  box(smoker, -0.58, 2.88, -0.48, 0.32, 0.12, 0.32, mats.trim)
  const glow = new THREE.PointLight('#ed8d3c', 1.8, 5)
  glow.position.set(-0.2, 0.55, 1.2)
  smoker.add(glow)
  solidColliders.push(new THREE.Box3().setFromObject(smoker))
}

function makeChallengeProps(): void {
  const woodpile = new THREE.Group()
  woodpile.position.set(7, 0, 20)
  scene.add(woodpile)
  for (let row = 0; row < 3; row += 1) {
    for (let log = 0; log < 3; log += 1) {
      const length = log === 1 ? 1.25 : 1.7
      box(woodpile, (log - 1) * 0.1, 0.34 + row * 0.32, (log - 1) * 0.42, length, 0.24, 0.25, mats.timber, row % 2 ? 0.04 : 0)
    }
  }

  const bed = new THREE.Group()
  bed.position.set(-8, 0, 21)
  scene.add(bed)
  box(bed, 0, 0.2, 0, 5.2, 0.35, 2.8, mats.timber)
  box(bed, 0, 0.39, 0, 4.8, 0.08, 2.4, mats.grass)
  for (let index = 0; index < 7; index += 1) {
    const plant = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.65, 5), index % 2 ? mats.pineLight : mats.leaf)
    plant.position.set(-1.7 + (index % 4) * 1.1, 0.73, index < 4 ? -0.5 : 0.55)
    plant.castShadow = true
    bed.add(plant)
    const apple = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: index % 3 === 0 ? '#758750' : '#b85d45', roughness: 0.78 }))
    apple.position.set(-1.6 + (index % 4) * 1.05, 0.94, index < 4 ? -0.48 : 0.53)
    bed.add(apple)
  }

  for (const [x, z] of [[-22, 10], [-19, 8], [-16, 6], [-13, 4]] as [number, number][]) {
    cylinder(scene, x, 0.65, z, 0.055, 0.08, 1.3, mats.trim, 6)
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mats.warm)
    lantern.position.set(x, 1.35, z)
    scene.add(lantern)
  }

  for (const [x, z] of [[15, -1], [21, -1], [15, -7], [21, -7]] as [number, number][]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.75, 6), new THREE.MeshStandardMaterial({ color: '#bd6944', roughness: 0.86 }))
    cone.position.set(x, 0.38, z)
    cone.castShadow = true
    scene.add(cone)
  }
}

function makeYard(): void {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mats.grass)
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, -0.04, -80)
  ground.receiveShadow = true
  scene.add(ground)

  makeRoad(mastvagenRoute, 4.6)
  makeRoad(dockRoadRoute, 4.0, 1)
  // Driveway from the garage out to Mastvägen, and the old track heading south-west.
  makeRoad([[16, 4], [24, 4], [33, 1], [42.5, -4]], 3.2, 2)
  makeRoad([[31, 2], [27, 14], [20, 28], [13, 34], [-7, 44], [-29, 55], [-51, 67], [-69, 82]], 2.4, 3)
  makeLakeAndDock()
  makeNeighbourCabin(-48, -36, 0.18)
  makeNeighbourCabin(78, -55, -0.24)
  makeNeighbourCabin(-68, 51, -0.36)
  // Neighbours along Mastvägen, as in the aerial photo.
  makeNeighbourCabin(108, 34, -0.8)
  makeNeighbourCabin(4, -92, -0.75)
  makeNeighbourCabin(-14, -100, -0.75)

  const gardenWall = new THREE.Group()
  scene.add(gardenWall)
  box(gardenWall, -1, 0.54, 18.4, 27, 1.05, 0.6, mats.concrete)
  for (let x = -12; x < 12; x += 4) {
    const diamond = box(gardenWall, x, 0.62, 18.76, 1.25, 0.12, 0.12, mats.grassLight, Math.PI / 4)
    diamond.rotation.y = Math.PI / 2
  }
  for (let i = 0; i < 13; i += 1) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.82 + (i % 3) * 0.12, 1), i % 2 ? mats.leaf : mats.pineLight)
    bush.position.set(-11 + i * 1.85, 1.35, 17.5 + Math.sin(i) * 0.65)
    bush.scale.set(1.4, 0.8, 0.95)
    bush.castShadow = true
    scene.add(bush)
  }

  const treeLine = [
    [-39, -26, 1.35], [-32, -40, 1.1], [-25, -31, 1.25], [-16, -39, 1.3], [-5, -34, 1.2], [6, -43, 1.45],
    [18, -36, 1.35], [30, -40, 1.25], [39, -29, 1.5], [38, -14, 1.2], [-38, -8, 1.1], [-34, 10, 1.25],
    [-38, 23, 1.45], [-29, 34, 1.25], [-16, 39, 1.35], [0, 40, 1.25], [37, 34, 1.4], [41, 18, 1.3], [36, 5, 1.1],
    [-26, -17, 0.85], [31, -22, 0.9], [25, 31, 0.92], [-39, 1, 0.9], [13, -31, 0.9], [-4, 35, 0.9],
  ]
  makeForest(treeLine as [number, number, number][])

  for (let i = 0; i < 38; i += 1) {
    const x = Math.sin(i * 19.2) * 34
    const z = Math.cos(i * 7.4) * 34
    if (Math.abs(x) < 15 && z > -8 && z < 22) continue
    if (distanceToRoad(x, z) < 0.5 || hitsObstacle(x, z, 0.2)) continue
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + (i % 4) * 0.08, 0), i % 2 ? mats.gravel : mats.concrete)
    stone.position.set(x, 0.08, z)
    stone.scale.y = 0.6
    stone.rotation.set(i, i * 0.4, i * 0.2)
    stone.castShadow = true
    scene.add(stone)
  }

  loadHouseModel()
  makeDeck()
  makeGarage()
  makeSauna()
  makeSmoker()
  makeChallengeProps()
  placeProps()

  for (let i = 0; i < 8; i += 1) {
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), new THREE.MeshStandardMaterial({ color: i % 2 ? '#c17b81' : '#dbb1a1', roughness: 0.9 }))
    flower.position.set(13.5 + (i % 4) * 0.42, 0.55, 13.2 + Math.floor(i / 4) * 0.35)
    scene.add(flower)
  }
}

makeYard()

const player = new THREE.Group()
scene.add(player)
player.position.set(0, 0, 21)

const activityMarkers = activityDefinitions.map(({ id, position }) => ({ type: id, position: new THREE.Vector3(position[0], 0, position[1]) }))
const markerMeshes = activityMarkers.map(({ position, type }, index) => {
  const group = new THREE.Group()
  group.position.copy(position)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 8, 24), new THREE.MeshBasicMaterial({ color: index === 0 || type === 'sauna-series' ? '#f2b673' : '#d78a56' }))
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.18
  group.add(ring)
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff2d6' }))
  orb.position.y = 1.05
  group.add(orb)
  scene.add(group)
  return group
})

const keys = new Set<string>()
let yaw = window.innerWidth <= 600 ? Math.PI / 4.5 : 0
let cameraPitch = 0
let pointerDown = false
let lastPointerX = 0
let lastPointerY = 0
let nearbyActivity: Activity | null = null
let activeActivity: Activity | null = null
let activityStarted = false
let completed: Activity[] = loadCompleted()
let saunaElapsed = 0
let saunaHeat = 48
let saunaPulses = 0
let saunaNextCue = 1.8
let saunaCueUntil = 0
let saunaGoal = 6
let smokerTemp = 48
let smokerDamper = 0.42
let smokerStable = 0
let smokerElapsed = 0
let smokerTarget = 63
let smokerChoice: 'fish' | 'meat' = 'fish'
let eventProgress = 0
let eventMistakes = 0
let eventRemaining = 0
let eventFeedback = ''
let toastTimeout = 0
let renderTimer = 0
let ambientContext: AudioContext | null = null
let ambientMaster: GainNode | null = null

const overlay = document.querySelector<HTMLElement>('#challenge-overlay')!
const prompt = document.querySelector<HTMLElement>('#interaction-prompt')!
const content = document.querySelector<HTMLElement>('#challenge-content')!
const toast = document.querySelector<HTMLElement>('#toast')!
const activityList = document.querySelector<HTMLElement>('#activity-list')!
const mapPlayer = document.querySelector<SVGGElement>('#map-player')!

// ---------------------------------------------------------------------------
// Player figure and wardrobe. The figure is built from primitives at real scale (about 1.85 m tall),
// facing local +z. Clothes are colours and extra parts on the body, so changing an outfit rebuilds it.

type HairStyle = 'buzz' | 'short' | 'long' | 'bun'
type TopStyle = 'tshirt' | 'tank' | 'sweater' | 'hoodie' | 'raincoat'
type BottomsStyle = 'trousers' | 'shorts' | 'towel'
type ShoeStyle = 'sneakers' | 'boots' | 'rubber-boots'
type HatStyle = 'none' | 'cap' | 'beanie' | 'fishing-hat' | 'sauna-hat'
type WardrobeSlot = 'hair' | 'top' | 'bottoms' | 'shoes' | 'hat'
type Discovery = 'pier-end'

type Outfit = {
  skin: string
  hair: HairStyle
  hairColor: string
  top: TopStyle
  topColor: string
  bottoms: BottomsStyle
  bottomsColor: string
  shoes: ShoeStyle
  hat: HatStyle
  hatColor: string
}

type WardrobeItem = { id: string; label: string; unlock?: { activity?: Activity; discovery?: Discovery; hint: string } }

const wardrobeItems: Record<WardrobeSlot, WardrobeItem[]> = {
  hair: [
    { id: 'short', label: 'Short' },
    { id: 'buzz', label: 'Buzz cut' },
    { id: 'long', label: 'Long' },
    { id: 'bun', label: 'Bun' },
  ],
  top: [
    { id: 'sweater', label: 'Knit sweater' },
    { id: 'tshirt', label: 'T-shirt' },
    { id: 'tank', label: 'Tank top' },
    { id: 'hoodie', label: 'Hoodie' },
    { id: 'raincoat', label: 'Rain jacket', unlock: { activity: 'deck-storm', hint: 'Win the deck-before-the-rain dash' } },
  ],
  bottoms: [
    { id: 'trousers', label: 'Trousers' },
    { id: 'shorts', label: 'Shorts' },
    { id: 'towel', label: 'Sauna towel', unlock: { activity: 'sauna', hint: 'Win the sauna contest' } },
  ],
  shoes: [
    { id: 'boots', label: 'Boots' },
    { id: 'sneakers', label: 'Sneakers' },
    { id: 'rubber-boots', label: 'Rubber boots', unlock: { activity: 'garden', hint: 'Finish the garden harvest' } },
  ],
  hat: [
    { id: 'none', label: 'No hat' },
    { id: 'cap', label: 'Cap' },
    { id: 'beanie', label: 'Beanie', unlock: { activity: 'trail-run', hint: 'Finish the twilight trail run' } },
    { id: 'fishing-hat', label: 'Fishing hat', unlock: { discovery: 'pier-end', hint: 'Walk to the end of the long pier' } },
    { id: 'sauna-hat', label: 'Sauna hat', unlock: { activity: 'sauna-series', hint: 'Finish the sauna-night series' } },
  ],
}

const wardrobeSlotTitles: Record<WardrobeSlot, string> = { hair: 'Hair', top: 'Top', bottoms: 'Bottoms', shoes: 'Shoes', hat: 'Hat' }
const skinTones = ['#f1c9a5', '#d9a47c', '#b27a52', '#7d4e33', '#4f3123']
const wardrobeColours: Partial<Record<WardrobeSlot, string[]>> = {
  hair: ['#2b231d', '#5a3a22', '#a86b3c', '#d8b36a', '#b8b2a6', '#8f2f22'],
  top: ['#7f3028', '#e9e4d6', '#3d4f63', '#56603f', '#d9a441', '#2e3130'],
  bottoms: ['#3b4a5e', '#2e3130', '#7a6a52', '#5e6b4a', '#c9bfa6'],
  hat: ['#3d4f63', '#7f3028', '#d9a441', '#e9e4d6', '#56603f'],
}
const colourKeys: Partial<Record<WardrobeSlot, 'hairColor' | 'topColor' | 'bottomsColor' | 'hatColor'>> = { hair: 'hairColor', top: 'topColor', bottoms: 'bottomsColor', hat: 'hatColor' }

const defaultOutfit: Outfit = {
  skin: '#d9a47c', hair: 'short', hairColor: '#5a3a22', top: 'sweater', topColor: '#7f3028',
  bottoms: 'trousers', bottomsColor: '#3b4a5e', shoes: 'boots', hat: 'none', hatColor: '#3d4f63',
}

let discoveries: Discovery[] = loadDiscoveries()
let outfit: Outfit = loadOutfit()
let wardrobeOpen = false
let wardrobeBlend = 0
let wardrobeFacing = 0
let wardrobeCamera: { look: THREE.Vector3; position: THREE.Vector3 } | null = null
const cameraRay = new THREE.Raycaster()

// Pick a close-up camera spot in front of the figure with nothing in the way: low and close first,
// then higher and looking down, so hedges, railings and walls don't block the view.
function planWardrobeCamera(narrowView: boolean): { look: THREE.Vector3; position: THREE.Vector3 } {
  const front = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))
  const right = new THREE.Vector3(front.z, 0, -front.x)
  // Keep the figure clear of the wardrobe panel: to its right on wide screens, above it on narrow ones.
  const look = player.position.clone().add(new THREE.Vector3(0, narrowView ? 0.55 : 1.05, 0)).addScaledVector(right, narrowView ? 0 : -0.6)
  // Test sight lines from the knees, chest and head, so a low wall can't hide the legs.
  const checkpoints = [0.45, 1.2, 1.75].map((height) => player.position.clone().add(new THREE.Vector3(0, height, 0)))
  const obstacles = scene.children.filter((object) => object !== player)
  const scale = narrowView ? 1.3 : 1
  const options: [number, number][] = [[0.3, 3.4], [0.3, 2.7], [1.3, 3.3], [2.4, 3.1], [3.6, 2.9], [5.2, 2.6]]
  let best = { position: look.clone(), clear: -1 }
  for (const [lift, distance] of options) {
    const position = look.clone().addScaledVector(front, distance * scale).add(new THREE.Vector3(0, lift, 0))
    const clear = checkpoints.filter((point) => {
      // Cast from the camera toward the body, so obstacles the player stands inside still count.
      const toPoint = point.clone().sub(position)
      cameraRay.set(position, toPoint.clone().normalize())
      cameraRay.far = toPoint.length()
      return !cameraRay.intersectObjects(obstacles, true).length
    }).length
    if (clear > best.clear) best = { position, clear }
    if (clear === checkpoints.length) break
  }
  return { look, position: best.position }
}
let walkPhase = 0
let walkBlend = 0

type Rig = {
  hips: THREE.Group; spine: THREE.Group; head: THREE.Group
  leftShoulder: THREE.Group; rightShoulder: THREE.Group; leftElbow: THREE.Group; rightElbow: THREE.Group
  leftHip: THREE.Group; rightHip: THREE.Group; leftKnee: THREE.Group; rightKnee: THREE.Group
}
const hipHeight = 0.92
let rig: Rig = buildFigure(outfit)

function loadDiscoveries(): Discovery[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem('logarn-local-legends-discoveries') || '[]')
    return Array.isArray(saved) ? saved.filter((entry): entry is Discovery => entry === 'pier-end') : []
  } catch {
    return []
  }
}

function isItemUnlocked(item: WardrobeItem): boolean {
  if (!item.unlock) return true
  if (item.unlock.activity) return completed.includes(item.unlock.activity)
  return !!item.unlock.discovery && discoveries.includes(item.unlock.discovery)
}

function loadOutfit(): Outfit {
  let saved: Partial<Outfit> = {}
  try {
    saved = JSON.parse(window.localStorage.getItem('logarn-local-legends-outfit') || '{}') || {}
  } catch {
    saved = {}
  }
  const result: Outfit = { ...defaultOutfit }
  for (const slot of Object.keys(wardrobeItems) as WardrobeSlot[]) {
    const item = wardrobeItems[slot].find((entry) => entry.id === saved[slot])
    if (item && isItemUnlocked(item)) (result as Record<string, string>)[slot] = item.id
    const colourKey = colourKeys[slot]
    if (colourKey && wardrobeColours[slot]!.includes(saved[colourKey] as string)) result[colourKey] = saved[colourKey] as string
  }
  if (skinTones.includes(saved.skin as string)) result.skin = saved.skin as string
  return result
}

function saveOutfit(): void {
  try {
    window.localStorage.setItem('logarn-local-legends-outfit', JSON.stringify(outfit))
  } catch {
    // Keep the outfit for this visit only.
  }
}

function figureMaterial(color: string, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness })
}

function limb(parent: THREE.Object3D, radius: number, length: number, material: THREE.Material, y = 0): THREE.Mesh {
  // A capsule hanging down from its parent's pivot.
  const total = length + radius * 2
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 5, 14), material)
  mesh.position.y = y - total / 2
  mesh.castShadow = true
  parent.add(mesh)
  return mesh
}

function part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  parent.add(mesh)
  return mesh
}

function pivot(parent: THREE.Object3D, x: number, y: number, z = 0): THREE.Group {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  parent.add(group)
  return group
}

function disposeFigure(): void {
  const old = player.getObjectByName('figure')
  if (!old) return
  old.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    object.geometry.dispose()
    ;(Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => material.dispose())
  })
  player.remove(old)
}

function buildFigure(look: Outfit): Rig {
  disposeFigure()
  const skin = figureMaterial(look.skin, 0.7)
  const hairMat = figureMaterial(look.hairColor, 0.9)
  hairMat.side = THREE.DoubleSide
  const topMat = figureMaterial(look.topColor, look.top === 'raincoat' ? 0.45 : 0.88)
  const bottomsMat = figureMaterial(look.bottoms === 'towel' ? '#eeeae0' : look.bottomsColor, 0.9)
  const hatMat = figureMaterial(look.hat === 'sauna-hat' ? '#cdbb99' : look.hatColor, 0.92)
  hatMat.side = THREE.DoubleSide
  const darkMat = figureMaterial('#1f211e', 0.5)
  const shoeColours: Record<ShoeStyle, string> = { sneakers: '#ece8de', boots: '#5b3f2a', 'rubber-boots': '#3f5a3a' }
  const shoeMat = figureMaterial(shoeColours[look.shoes], look.shoes === 'rubber-boots' ? 0.4 : 0.8)
  const soleMat = figureMaterial('#2a2a27', 0.9)

  const figure = new THREE.Group()
  figure.name = 'figure'
  player.add(figure)

  const hips = pivot(figure, 0, hipHeight)
  const pelvis = part(hips, new THREE.CapsuleGeometry(0.11, 0.14, 5, 14), bottomsMat, 0, 0.02, 0)
  pelvis.rotation.z = Math.PI / 2
  pelvis.scale.set(1, 1, 0.78)

  // Legs: hip pivot, thigh, knee pivot, shin, foot.
  const legs = [1, -1].map((side) => {
    const hip = pivot(hips, side * 0.1, 0)
    const coveredShin = look.bottoms === 'trousers'
    const thighMat = look.bottoms === 'towel' ? skin : bottomsMat
    limb(hip, look.bottoms === 'shorts' ? 0.082 : 0.075, 0.3, thighMat)
    const knee = pivot(hip, 0, -0.45)
    limb(knee, coveredShin ? 0.066 : 0.06, 0.27, coveredShin ? bottomsMat : skin)
    const foot = part(knee, new THREE.BoxGeometry(0.11, 0.08, 0.25), shoeMat, 0, -0.43, 0.045)
    part(knee, new THREE.BoxGeometry(0.115, 0.025, 0.26), look.shoes === 'sneakers' ? soleMat : shoeMat, 0, -0.458, 0.045)
    part(foot, new THREE.SphereGeometry(0.056, 12, 8), shoeMat, 0, 0, 0.11).scale.set(1, 0.72, 0.6)
    if (look.shoes !== 'sneakers') {
      const height = look.shoes === 'rubber-boots' ? 0.3 : 0.15
      part(knee, new THREE.CylinderGeometry(0.072, 0.066, height, 14), shoeMat, 0, -0.39 + height / 2, 0)
    }
    return { hip, knee }
  })

  if (look.bottoms === 'towel') {
    const towel = part(hips, new THREE.CylinderGeometry(0.19, 0.22, 0.36, 18), bottomsMat, 0, -0.1, 0)
    towel.scale.set(1.12, 1, 0.82)
    const fold = part(hips, new THREE.BoxGeometry(0.06, 0.34, 0.03), figureMaterial('#d9d3c4', 0.9), 0.1, -0.1, 0.165)
    fold.rotation.z = 0.08
  }

  // Torso and clothing details.
  const spine = pivot(hips, 0, 0.04)
  const torso = part(spine, new THREE.CapsuleGeometry(0.16, 0.3, 6, 18), topMat, 0, 0.33, 0)
  torso.scale.set(1.12, 1, 0.74)
  if (look.top === 'sweater') {
    const band = part(spine, new THREE.CylinderGeometry(0.166, 0.166, 0.07, 18, 1, true), figureMaterial(look.topColor === '#e9e4d6' ? '#3d4f63' : '#e9e4d6', 0.9), 0, 0.42, 0)
    band.scale.set(1.12, 1, 0.74)
    const hem = part(spine, new THREE.CylinderGeometry(0.168, 0.168, 0.04, 18, 1, true), topMat, 0, 0.08, 0)
    hem.scale.set(1.12, 1, 0.76)
  }
  if (look.top === 'hoodie') {
    part(spine, new THREE.SphereGeometry(0.13, 16, 10, 0, Math.PI * 2, 0, Math.PI / 1.7), topMat, 0, 0.6, -0.09).scale.set(1, 0.75, 0.75)
    for (const x of [-0.04, 0.04]) rod(spine, new THREE.Vector3(x, 0.6, 0.11), new THREE.Vector3(x * 1.2, 0.46, 0.125), 0.007, figureMaterial('#e9e4d6', 0.9))
    const pocketMat = figureMaterial(`#${new THREE.Color(look.topColor).multiplyScalar(0.82).getHexString()}`, 0.9)
    part(spine, new THREE.BoxGeometry(0.19, 0.08, 0.02), pocketMat, 0, 0.18, 0.112)
  }
  if (look.top === 'raincoat') {
    const skirt = part(spine, new THREE.CylinderGeometry(0.17, 0.2, 0.32, 18, 1, true), topMat, 0, -0.08, 0)
    skirt.scale.set(1.14, 1, 0.82)
    const collar = part(spine, new THREE.TorusGeometry(0.08, 0.025, 8, 18), topMat, 0, 0.62, 0)
    collar.rotation.x = Math.PI / 2
    for (let index = 0; index < 4; index += 1) part(spine, new THREE.SphereGeometry(0.012, 8, 6), darkMat, 0, 0.5 - index * 0.13, 0.122 + (index === 3 ? 0.03 : 0))
  }

  part(spine, new THREE.CylinderGeometry(0.048, 0.055, 0.1, 12), skin, 0, 0.66, 0)

  // Head, face, hair and hat.
  const head = pivot(spine, 0, 0.7)
  const skull = part(head, new THREE.SphereGeometry(0.125, 24, 18), skin, 0, 0.1, 0)
  skull.scale.set(0.95, 1.06, 1)
  for (const x of [-0.045, 0.045]) part(head, new THREE.SphereGeometry(0.014, 10, 8), darkMat, x, 0.115, 0.112)
  part(head, new THREE.SphereGeometry(0.02, 10, 8), skin, 0, 0.085, 0.124).scale.set(1, 1.2, 1)
  for (const x of [-0.118, 0.118]) part(head, new THREE.SphereGeometry(0.026, 10, 8), skin, x, 0.1, 0).scale.set(0.5, 1, 0.8)

  const hairCap = (radius: number, coverage: number, tilt: number): void => {
    const cap = part(head, new THREE.SphereGeometry(radius, 24, 14, 0, Math.PI * 2, 0, coverage), hairMat, 0, 0.1, -0.005)
    cap.rotation.x = -tilt
    cap.scale.set(0.96, 1.08, 1.02)
  }
  if (look.hair === 'buzz') hairCap(0.129, 1.45, 0.35)
  else hairCap(0.134, 1.5, 0.45)
  if (look.hair === 'long') {
    const curtain = part(head, new THREE.CapsuleGeometry(0.1, 0.14, 5, 14), hairMat, 0, 0.0, -0.065)
    curtain.scale.set(1.15, 1, 0.55)
  }
  if (look.hair === 'bun') part(head, new THREE.SphereGeometry(0.055, 14, 10), hairMat, 0, 0.215, -0.07)

  if (look.hat !== 'none') {
    const hat = pivot(head, 0, 0.1)
    if (look.hat === 'cap') {
      hat.rotation.x = -0.12
      part(hat, new THREE.SphereGeometry(0.139, 24, 12, 0, Math.PI * 2, 0, 1.35), hatMat, 0, 0, 0).scale.set(0.98, 1.05, 1.02)
      const brim = part(hat, new THREE.CylinderGeometry(0.095, 0.095, 0.012, 20, 1, false, -Math.PI / 2, Math.PI), hatMat, 0, 0.03, 0.115)
      brim.scale.set(1, 1, 0.95)
      brim.rotation.x = 0.12
      part(hat, new THREE.SphereGeometry(0.012, 8, 6), hatMat, 0, 0.145, 0)
    } else if (look.hat === 'beanie') {
      hat.rotation.x = -0.2
      part(hat, new THREE.SphereGeometry(0.142, 24, 14, 0, Math.PI * 2, 0, 1.55), hatMat, 0, 0, 0).scale.set(0.98, 1.12, 1.02)
      part(hat, new THREE.CylinderGeometry(0.145, 0.145, 0.055, 24, 1, true), hatMat, 0, 0.02, 0).scale.set(0.98, 1, 1.02)
      part(hat, new THREE.SphereGeometry(0.042, 12, 8), figureMaterial('#e9e4d6', 0.95), 0, 0.17, 0)
    } else if (look.hat === 'fishing-hat') {
      hat.rotation.x = -0.1
      part(hat, new THREE.CylinderGeometry(0.11, 0.14, 0.11, 24), hatMat, 0, 0.09, 0)
      part(hat, new THREE.CylinderGeometry(0.14, 0.22, 0.035, 28, 1, true), hatMat, 0, 0.03, 0)
    } else {
      // Felt sauna hat: a soft bell with a rolled brim.
      part(hat, new THREE.CylinderGeometry(0.05, 0.145, 0.19, 24), hatMat, 0, 0.11, 0)
      part(hat, new THREE.SphereGeometry(0.05, 12, 8), hatMat, 0, 0.205, 0)
      part(hat, new THREE.TorusGeometry(0.15, 0.03, 10, 28), hatMat, 0, 0.03, 0).rotation.x = Math.PI / 2
    }
  }

  // Arms: shoulder pivot, upper arm, elbow pivot, forearm, hand.
  const arms = [1, -1].map((side) => {
    const shoulder = pivot(spine, side * 0.2, 0.55)
    const upperMat = look.top === 'tank' ? skin : topMat
    const lowerMat = look.top === 'tshirt' || look.top === 'tank' ? skin : topMat
    limb(shoulder, look.top === 'tank' ? 0.05 : 0.058, 0.2, upperMat)
    const elbow = pivot(shoulder, 0, -0.3)
    limb(elbow, lowerMat === skin ? 0.045 : 0.052, 0.18, lowerMat)
    part(elbow, new THREE.SphereGeometry(0.052, 14, 10), skin, 0, -0.31, 0.005).scale.set(0.75, 1.15, 0.6)
    if (look.top !== 'tshirt' && look.top !== 'tank') part(elbow, new THREE.CylinderGeometry(0.054, 0.054, 0.04, 14), topMat, 0, -0.26, 0)
    return { shoulder, elbow }
  })

  return {
    hips, spine, head,
    leftShoulder: arms[0].shoulder, rightShoulder: arms[1].shoulder, leftElbow: arms[0].elbow, rightElbow: arms[1].elbow,
    leftHip: legs[0].hip, rightHip: legs[1].hip, leftKnee: legs[0].knee, rightKnee: legs[1].knee,
  }
}

function animateFigure(delta: number, moving: boolean): void {
  walkBlend = THREE.MathUtils.damp(walkBlend, moving ? 1 : 0, 10, delta)
  if (moving) walkPhase += delta * 9.5
  const time = performance.now() * 0.001
  const swing = Math.sin(walkPhase)
  const lift = Math.cos(walkPhase)
  const breathe = Math.sin(time * 1.7) * (1 - walkBlend)

  rig.leftHip.rotation.x = -swing * 0.7 * walkBlend
  rig.rightHip.rotation.x = swing * 0.7 * walkBlend
  rig.leftKnee.rotation.x = (Math.max(0, lift) * 1.1 + 0.08) * walkBlend
  rig.rightKnee.rotation.x = (Math.max(0, -lift) * 1.1 + 0.08) * walkBlend
  rig.leftShoulder.rotation.set(swing * 0.6 * walkBlend + breathe * 0.02, 0, 0.09 + breathe * 0.01)
  rig.rightShoulder.rotation.set(-swing * 0.6 * walkBlend + breathe * 0.02, 0, -0.09 - breathe * 0.01)
  rig.leftElbow.rotation.x = -0.18 - walkBlend * (0.55 + Math.max(0, -swing) * 0.3)
  rig.rightElbow.rotation.x = -0.18 - walkBlend * (0.55 + Math.max(0, swing) * 0.3)
  rig.hips.position.y = hipHeight + (Math.abs(lift) * 0.05 - 0.03) * walkBlend
  rig.spine.rotation.set(0.13 * walkBlend + breathe * 0.012, swing * 0.14 * walkBlend, 0)
  rig.head.rotation.set(-0.08 * walkBlend, -swing * 0.1 * walkBlend, 0)
}

// Turn the figure smoothly toward the direction of travel.
function turnFigure(targetAngle: number, delta: number): void {
  const difference = THREE.MathUtils.euclideanModulo(targetAngle - player.rotation.y + Math.PI, Math.PI * 2) - Math.PI
  player.rotation.y += difference * Math.min(1, delta * 12)
}

const wardrobePanel = document.querySelector<HTMLElement>('#wardrobe')!
const wardrobeSections = document.querySelector<HTMLElement>('#wardrobe-sections')!
const gameShell = document.querySelector<HTMLElement>('.game-shell')!

function renderWardrobe(): void {
  const swatches = (values: string[], current: string, key: string): string => `<div class="swatch-row">${values.map((value) =>
    `<button class="swatch${value === current ? ' selected' : ''}" type="button" data-colour-key="${key}" data-colour="${value}" style="--swatch:${value}" aria-label="Colour ${value}" aria-pressed="${value === current}"></button>`).join('')}</div>`
  let html = `<section class="wardrobe-section"><h3>Skin tone</h3>${swatches(skinTones, outfit.skin, 'skin')}</section>`
  for (const slot of Object.keys(wardrobeItems) as WardrobeSlot[]) {
    const chips = wardrobeItems[slot].map((item) => {
      const unlocked = isItemUnlocked(item)
      const selected = outfit[slot] === item.id
      return `<button class="wardrobe-chip${selected ? ' selected' : ''}${unlocked ? '' : ' locked'}" type="button" data-slot="${slot}" data-item="${item.id}" ${unlocked ? '' : 'disabled'} aria-pressed="${selected}" title="${unlocked ? item.label : item.unlock!.hint}">${item.label}${unlocked ? '' : '<small>LOCKED</small>'}</button>`
    }).join('')
    const colourKey = colourKeys[slot]
    const showColours = colourKey && !(slot === 'bottoms' && outfit.bottoms === 'towel') && !(slot === 'hat' && (outfit.hat === 'none' || outfit.hat === 'sauna-hat'))
    html += `<section class="wardrobe-section"><h3>${wardrobeSlotTitles[slot]}</h3><div class="chip-row">${chips}</div>${showColours ? swatches(wardrobeColours[slot]!, outfit[colourKey!], colourKey!) : ''}</section>`
  }
  const lockedCount = Object.values(wardrobeItems).flat().filter((item) => !isItemUnlocked(item)).length
  html += `<p class="wardrobe-hint">${lockedCount ? `${lockedCount} more ${lockedCount === 1 ? 'piece' : 'pieces'} to earn around Logarn. Hover a locked piece for a clue.` : 'Every piece found. A true local legend.'}</p>`
  wardrobeSections.innerHTML = html
}

function setWardrobeOpen(open: boolean): void {
  if (open && activeActivity) return
  wardrobeOpen = open
  keys.clear()
  wardrobePanel.classList.toggle('open', open)
  wardrobePanel.setAttribute('aria-hidden', String(!open))
  gameShell.classList.toggle('wardrobe-open', open)
  // Turn to face the camera, so the close-up moves in along a line of sight that is already clear.
  if (open) {
    wardrobeFacing = yaw
    wardrobeCamera = null
    renderWardrobe()
  }
}

function updateOutfit(change: Partial<Outfit>): void {
  outfit = { ...outfit, ...change }
  rig = buildFigure(outfit)
  saveOutfit()
  renderWardrobe()
}

wardrobeSections.addEventListener('click', (event) => {
  const target = event.target as HTMLElement
  const chip = target.closest<HTMLButtonElement>('[data-slot]')
  if (chip && !chip.disabled) updateOutfit({ [chip.dataset.slot!]: chip.dataset.item } as Partial<Outfit>)
  const swatch = target.closest<HTMLButtonElement>('[data-colour-key]')
  if (swatch) updateOutfit({ [swatch.dataset.colourKey!]: swatch.dataset.colour } as Partial<Outfit>)
})
document.querySelectorAll<HTMLElement>('[data-wardrobe-close]').forEach((button) => button.addEventListener('click', () => setWardrobeOpen(false)))
document.querySelector<HTMLButtonElement>('#wardrobe-toggle')!.addEventListener('click', () => setWardrobeOpen(!wardrobeOpen))

function announceUnlocks(activity: Activity): void {
  const labels = Object.values(wardrobeItems).flat().filter((item) => item.unlock?.activity === activity).map((item) => item.label)
  if (labels.length) window.setTimeout(() => showToast(`New in the wardrobe: ${labels.join(', ')}. Press C to try it on.`), 2700)
}

function discover(discovery: Discovery, message: string): void {
  if (discoveries.includes(discovery)) return
  discoveries = [...discoveries, discovery]
  try {
    window.localStorage.setItem('logarn-local-legends-discoveries', JSON.stringify(discoveries))
  } catch {
    // Keep it for this visit only.
  }
  showToast(message)
  if (wardrobeOpen) renderWardrobe()
}

function showToast(message: string): void {
  toast.textContent = message
  toast.classList.add('visible')
  window.clearTimeout(toastTimeout)
  toastTimeout = window.setTimeout(() => toast.classList.remove('visible'), 2600)
}

function loadCompleted(): Activity[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem('logarn-local-legends-progress') || '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter((activity): activity is Activity => activityDefinitions.some((definition) => definition.id === activity))
  } catch {
    return []
  }
}

function getActivityDefinition(activity: Activity): ActivityDefinition {
  return activityDefinitions.find((definition) => definition.id === activity)!
}

function isActivityUnlocked(activity: Activity): boolean {
  return getActivityDefinition(activity).requires.every((required) => completed.includes(required))
}

function openActivity(activity: Activity): void {
  if (!isActivityUnlocked(activity)) return
  if (wardrobeOpen) setWardrobeOpen(false)
  activeActivity = activity
  activityStarted = false
  overlay.classList.add('open')
  overlay.setAttribute('aria-hidden', 'false')
  renderChallenge()
}

function closeActivity(): void {
  overlay.classList.remove('open')
  overlay.setAttribute('aria-hidden', 'true')
  activeActivity = null
  activityStarted = false
}

function renderChallenge(): void {
  if (!activeActivity) return
  const definition = getActivityDefinition(activeActivity)
  const index = activityDefinitions.findIndex((entry) => entry.id === activeActivity) + 1
  const title = document.querySelector<HTMLElement>('#challenge-title')!
  const kicker = document.querySelector<HTMLElement>('#challenge-kicker')!
  const description = document.querySelector<HTMLElement>('#challenge-description')!
  if (!activityStarted) {
    kicker.textContent = `LOCAL LEGENDS / ${String(index).padStart(2, '0')}`
    title.textContent = definition.title
    description.textContent = definition.description
    const artLabel = activeActivity === 'sauna' || activeActivity === 'sauna-series' ? 'THE LAST ONE OUT' : activeActivity === 'smoker' ? 'SLOW FIRE / GOOD COMPANY' : 'A LOGARN LOCAL LEGEND'
    const artClass = activeActivity === 'sauna' || activeActivity === 'sauna-series' ? 'sauna-art' : activeActivity === 'smoker' ? 'smoker-art' : `mini-art ${activeActivity}-art`
    const artDetails = activeActivity === 'sauna' || activeActivity === 'sauna-series' ? '<span class="steam steam-one"></span><span class="steam steam-two"></span><span class="sauna-glow"></span>' : activeActivity === 'smoker' ? '<span class="smoke-puff smoke-one"></span><span class="smoke-puff smoke-two"></span>' : ''
    let intro = `<div class="challenge-art ${artClass}">${artDetails}<div class="art-label">${artLabel}</div></div>`
    if (activeActivity === 'smoker') {
      intro += `<label class="select-label" for="smoke-cut">CHOOSE YOUR CATCH</label><select class="cut-select" id="smoke-cut"><option value="fish">Lake fish / target 63 C</option><option value="meat">Pork shoulder / target 71 C</option></select>`
    }
    const startLabel = activeActivity === 'sauna' || activeActivity === 'sauna-series' ? 'Step inside' : activeActivity === 'smoker' ? 'Light the fire' : 'Start challenge'
    const hint = activeActivity === 'sauna' || activeActivity === 'sauna-series' ? '<span class="action-hint"><kbd>SPACE</kbd> BREATHE ON CUE</span>' : activeActivity === 'smoker' ? '<span class="action-hint">WOOD-FIRED / LOW &amp; SLOW</span>' : ''
    content.innerHTML = `${intro}<div class="challenge-meta"><span>THE RULE</span><strong>${definition.rule}</strong></div><div class="challenge-actions"><button class="primary-action" id="begin-challenge" type="button">${startLabel} <span>↗</span></button>${hint}</div>`
    if (activeActivity === 'smoker') {
      const select = document.querySelector<HTMLSelectElement>('#smoke-cut')!
      select.value = smokerChoice
      select.addEventListener('change', () => {
        smokerChoice = select.value as 'fish' | 'meat'
        smokerTarget = smokerChoice === 'fish' ? 63 : 71
      })
    }
    document.querySelector<HTMLButtonElement>('#begin-challenge')!.addEventListener('click', startChallenge)
    return
  }

  kicker.textContent = `LOCAL LEGENDS / ${String(index).padStart(2, '0')} / IN PROGRESS`
  if (activeActivity === 'sauna' || activeActivity === 'sauna-series') {
    kicker.textContent = `LOCAL LEGENDS / ${String(index).padStart(2, '0')} / IN PROGRESS`
    title.textContent = activeActivity === 'sauna-series' ? 'Final sauna set' : 'Stay in the heat.'
    description.textContent = saunaCueUntil > saunaElapsed ? 'Now. Slow breath, steady head.' : 'Watch the ring. Breathe only when the cue lights.'
    content.innerHTML = `<div class="live-readings"><div><span>BODY HEAT</span><strong id="sauna-heat-value">${Math.round(saunaHeat)}<small>°</small></strong></div><div><span>GOOD BREATHS</span><strong id="sauna-score-value">${saunaPulses}<small> / ${saunaGoal}</small></strong></div></div><div class="heat-track"><i id="sauna-heat-bar"></i><span class="heat-limit"></span></div><div class="breath-track" id="breath-track"><span class="breath-ring"></span><strong id="breath-label">${saunaCueUntil > saunaElapsed ? 'BREATHE NOW' : 'WAIT FOR THE CUE'}</strong></div><button class="primary-action full-action" id="breathe-button" type="button">Take a slow breath <kbd>SPACE</kbd></button><button class="text-action" data-abandon type="button">Leave the sauna</button>`
    document.querySelector<HTMLButtonElement>('#breathe-button')!.addEventListener('click', breathe)
  } else if (activeActivity === 'smoker') {
    title.textContent = 'Tend the fire.'
    description.textContent = 'Watch the centre temperature. Trim the damper, then keep it in the green.'
    content.innerHTML = `<div class="smoker-readings"><div class="thermo"><div class="thermo-face"><span>CENTRE TEMP</span><strong id="smoker-temp-value">${smokerTemp.toFixed(1)}<small>°C</small></strong><div class="thermo-scale"><i id="thermo-fill"></i><b></b></div><div class="target-read">TARGET <strong id="smoker-target-value">${smokerTarget}°C</strong></div></div><div class="smoker-gauge"><span>WOOD FIRE</span><strong id="damper-value">${Math.round(smokerDamper * 100)}<small>%</small></strong><div class="damper-track"><i id="damper-fill"></i></div></div></div><div class="steady-track"><span>IN THE WINDOW</span><strong id="steady-value">${smokerStable.toFixed(1)} <small>/ 5 sec</small></strong><div class="steady-bar"><i id="steady-fill"></i></div></div><div class="damper-controls"><button class="stepper" data-damper="-0.08" type="button" aria-label="Lower air flow">−</button><span>FIRE DAMPER <kbd>←</kbd> <kbd>→</kbd></span><button class="stepper" data-damper="0.08" type="button" aria-label="Raise air flow">+</button></div></div><button class="text-action" data-abandon type="button">Bank the batch and leave</button>`
  } else {
    title.textContent = definition.title
    description.textContent = definition.description
    content.innerHTML = renderMiniGame(activeActivity)
  }
}

function renderMiniGame(activity: Activity): string {
  let goal = 0
  let target = ''
  let actions = ''
  switch (activity) {
    case 'woodpile':
      goal = woodpileOrder.length
      target = `Stack a ${woodpileOrder[eventProgress] || 'finished'} log`
      actions = `<button class="mini-option" data-action="short">Short</button><button class="mini-option" data-action="medium">Medium</button><button class="mini-option" data-action="long">Long</button>`
      break
    case 'garden':
      goal = 5
      target = 'The red apples are ripe'
      actions = '<button class="mini-option good-pick" data-action="ripe">Pick a red apple</button><button class="mini-option bad-pick" data-action="green">Pick a green apple</button>'
      break
    case 'deck-storm':
      goal = deckStowOrder.length
      target = `Stow the ${deckStowOrder[eventProgress] || 'deck'} next`
      actions = '<button class="mini-option" data-action="cushions">Cushions</button><button class="mini-option" data-action="lantern">Lantern</button><button class="mini-option" data-action="chairs">Chairs</button><button class="mini-option" data-action="umbrella">Umbrella</button>'
      break
    case 'lost-key':
      goal = keyClues.length
      target = keyClues[eventProgress]?.clue || 'Key found'
      actions = '<button class="mini-option" data-action="deck">Deck</button><button class="mini-option" data-action="garden">Flower bed</button><button class="mini-option" data-action="shed">Shed</button>'
      break
    case 'lantern-route':
      goal = lanternOrder.length
      target = `Light the ${lanternOrder[eventProgress] || 'route'} lantern`
      actions = '<button class="mini-option" data-action="gate">Gate</button><button class="mini-option" data-action="steps">Steps</button><button class="mini-option" data-action="flower bed">Flower bed</button><button class="mini-option" data-action="sauna">Sauna</button>'
      break
    case 'trail-run':
      goal = trailOrder.length
      target = `Next checkpoint: ${trailOrder[eventProgress] || 'home'}`
      actions = '<button class="mini-option direction" data-action="north">N</button><button class="mini-option direction" data-action="west">W</button><button class="mini-option direction" data-action="east">E</button><button class="mini-option direction" data-action="south">S</button>'
      break
    case 'garage-rally':
      goal = rallyOrder.length
      target = `Next cone: ${rallyOrder[eventProgress] || 'finish'}`
      actions = '<button class="mini-option" data-action="left">Left</button><button class="mini-option" data-action="straight">Straight</button><button class="mini-option" data-action="right">Right</button>'
      break
    default:
      break
  }
  const timer = getActivityDefinition(activity).timeLimit ? `<div class="event-timer"><span>TIME LEFT</span><strong id="event-timer">${Math.ceil(eventRemaining)}s</strong><div class="steady-bar"><i id="event-timer-fill"></i></div></div>` : ''
  return `<div class="mini-game"><div class="mini-status"><span>EVENT PROGRESS</span><strong>${eventProgress} / ${goal}</strong></div>${timer}<div class="mini-target"><span>NEXT MOVE</span><strong>${target}</strong></div><p class="mini-feedback">${eventFeedback || 'Choose carefully and keep the streak alive.'}</p><div class="mini-options">${actions}</div><button class="text-action" data-abandon type="button">Leave this event</button></div>`
}

function startChallenge(): void {
  if (!activeActivity) return
  activityStarted = true
  if (activeActivity === 'sauna' || activeActivity === 'sauna-series') {
    saunaElapsed = 0
    saunaHeat = 50
    saunaPulses = 0
    saunaGoal = activeActivity === 'sauna-series' ? 10 : 6
    saunaNextCue = activeActivity === 'sauna-series' ? 1.4 : 1.8
    saunaCueUntil = 0
  } else if (activeActivity === 'smoker') {
    const select = document.querySelector<HTMLSelectElement>('#smoke-cut')
    smokerChoice = (select?.value as 'fish' | 'meat') || smokerChoice
    smokerTarget = smokerChoice === 'fish' ? 63 : 71
    smokerTemp = 47
    smokerDamper = 0.48
    smokerStable = 0
    smokerElapsed = 0
  } else {
    eventProgress = 0
    eventMistakes = 0
    eventRemaining = getActivityDefinition(activeActivity).timeLimit ?? Number.POSITIVE_INFINITY
    eventFeedback = ''
  }
  renderChallenge()
}

function breathe(): void {
  if ((activeActivity !== 'sauna' && activeActivity !== 'sauna-series') || !activityStarted || saunaCueUntil <= saunaElapsed || saunaPulses >= saunaGoal) return
  saunaPulses += 1
  saunaHeat = Math.max(42, saunaHeat - 5)
  saunaCueUntil = 0
  saunaNextCue = saunaElapsed + (activeActivity === 'sauna-series' ? 2.75 : 1.8)
  if (saunaPulses >= saunaGoal) finishActivity(activeActivity, activeActivity === 'sauna-series' ? 'Local legend. Ten calm breaths, no rush.' : 'You outlasted the heat. Sauna champion.')
  else renderChallenge()
}

function finishActivity(activity: Activity, message: string, success = true): void {
  activityStarted = false
  if (success) {
    if (!completed.includes(activity)) {
      completed.push(activity)
      announceUnlocks(activity)
    }
    try {
      window.localStorage.setItem('logarn-local-legends-progress', JSON.stringify(completed))
    } catch {
      showToast('Progress saved for this visit.')
    }
    updateActivityRows()
  }
  showToast(message)
  renderChallenge()
  window.setTimeout(() => {
    if (activeActivity === activity) closeActivity()
  }, 1800)
}

function updateActivityRows(): void {
  activityList.innerHTML = activityDefinitions.map((definition, index) => {
    const done = completed.includes(definition.id)
    const unlocked = isActivityUnlocked(definition.id)
    const lockedBy = definition.requires.filter((required) => !completed.includes(required)).map((required) => getActivityDefinition(required).title).join(' + ')
    const summary = done ? 'Complete / replay anytime' : unlocked ? definition.short : `Locked / finish ${lockedBy}`
    const status = done ? 'DONE' : unlocked ? 'OPEN' : 'LOCKED'
    const icon = definition.title.split(' ').map((word) => word[0]).slice(0, 2).join('')
    return `<button class="activity-row${done ? ' complete' : ''}${unlocked ? '' : ' is-locked'}" data-launch="${definition.id}" type="button" ${unlocked ? '' : 'disabled'} title="${unlocked ? `Start ${definition.title}` : `Complete ${lockedBy} to unlock`}"><span class="activity-number">${String(index + 1).padStart(2, '0')}</span><span class="activity-icon quest-icon" aria-hidden="true">${icon}</span><span class="activity-copy"><strong>${definition.title}</strong><small>${summary}</small></span><span class="row-state">${done ? '✓' : unlocked ? '↗' : status}</span></button>`
  }).join('')
  const count = completed.length
  document.querySelector<HTMLElement>('#progress-label')!.textContent = `${String(count).padStart(2, '0')} / ${activityDefinitions.length}`
  document.querySelector<HTMLElement>('#progress-fill')!.style.width = `${count / activityDefinitions.length * 100}%`
  document.querySelector<HTMLElement>('#progress-hint')!.textContent = count === activityDefinitions.length ? 'Every local legend is yours.' : 'Finish events to open the next chapter.'
}

activityList.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-launch]')
  if (button && !button.disabled) openActivity(button.dataset.launch as Activity)
})
updateActivityRows()

function handleChallengeAction(action: string): void {
  if (!activeActivity || !activityStarted) return
  const activity = activeActivity
  const wrong = (message: string, reset = false): boolean => {
    eventMistakes += 1
    if (reset) eventProgress = 0
    eventFeedback = message
    if (eventMistakes >= 3) {
      finishActivity(activity, 'Three missed calls. Take a breath and try again.', false)
      return true
    }
    return false
  }
  let goal = 0
  let successMessage = 'Nicely done. The next local legend is open.'
  switch (activity) {
    case 'woodpile':
      goal = woodpileOrder.length
      if (action === woodpileOrder[eventProgress]) {
        eventProgress += 1
        eventFeedback = 'Good fit. Keep the stack level.'
      } else if (wrong('That length breaks the pattern. Start the stack again.', true)) return
      break
    case 'garden':
      goal = 5
      if (action === 'ripe') {
        eventProgress += 1
        eventFeedback = 'Ripe and ready. Basket is looking good.'
      } else if (wrong('Leave the green apples to ripen.')) return
      successMessage = 'Five ripe picks. The garden is in good hands.'
      break
    case 'deck-storm':
      goal = deckStowOrder.length
      if (action === deckStowOrder[eventProgress]) {
        eventProgress += 1
        eventFeedback = 'Safe and dry. What goes away next?'
      } else if (wrong('That was the wrong thing. Start the stow list again.', true)) return
      successMessage = 'The deck is ready before the rain.'
      break
    case 'lost-key':
      goal = keyClues.length
      if (action === keyClues[eventProgress]?.place) {
        eventProgress += 1
        eventFeedback = eventProgress === goal ? 'There it is, tucked beside the shed.' : 'A useful clue. Follow the next one.'
      } else if (wrong('Nothing here. Follow the clue and search again.')) return
      successMessage = 'Key found. Saved the evening.'
      break
    case 'lantern-route':
      goal = lanternOrder.length
      if (action === lanternOrder[eventProgress]) {
        eventProgress += 1
        eventFeedback = 'A warm pool of light. Follow the path.'
      } else if (wrong('That lantern is out of order. Start the route again.', true)) return
      successMessage = 'Every step is lit. The trail is ready.'
      break
    case 'trail-run':
      goal = trailOrder.length
      if (action === trailOrder[eventProgress]) {
        eventProgress += 1
        eventFeedback = 'Checkpoint found. Keep moving.'
      } else if (wrong('Missed the marker. Find the trail again.', true)) return
      successMessage = 'Back before dusk. A clean trail run.'
      break
    case 'garage-rally':
      goal = rallyOrder.length
      if (action === rallyOrder[eventProgress]) {
        eventProgress += 1
        eventFeedback = 'Clean line. Watch for the next cone.'
      } else if (wrong('Cone clipped. Reset the lap and try a smoother line.', true)) return
      successMessage = 'A tidy lap. The garage rally is yours.'
      break
    default:
      return
  }
  if (eventProgress >= goal) finishActivity(activity, successMessage)
  else renderChallenge()
}

function nearestActivity(): { type: Activity; distance: number } | null {
  let nearest: { type: Activity; distance: number } | null = null
  for (const activity of activityMarkers) {
    if (!isActivityUnlocked(activity.type)) continue
    const distance = player.position.distanceTo(activity.position)
    if (distance < 4.1 && (!nearest || distance < nearest.distance)) nearest = { type: activity.type, distance }
  }
  return nearest
}

document.querySelectorAll<HTMLElement>('[data-close]').forEach((button) => button.addEventListener('click', closeActivity))
document.querySelector<HTMLButtonElement>('#sound-toggle')!.addEventListener('click', (event) => {
  const button = event.currentTarget as HTMLButtonElement
  if (!ambientContext) {
    ambientContext = new AudioContext()
    ambientMaster = ambientContext.createGain()
    ambientMaster.gain.value = 0
    ambientMaster.connect(ambientContext.destination)

    const noiseBuffer = ambientContext.createBuffer(1, ambientContext.sampleRate * 2, ambientContext.sampleRate)
    const noiseData = noiseBuffer.getChannelData(0)
    for (let index = 0; index < noiseData.length; index += 1) noiseData[index] = (Math.random() * 2 - 1) * 0.12
    const wind = ambientContext.createBufferSource()
    wind.buffer = noiseBuffer
    wind.loop = true
    const filter = ambientContext.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 420
    const windGain = ambientContext.createGain()
    windGain.gain.value = 0.34
    wind.connect(filter).connect(windGain).connect(ambientMaster)
    wind.start()
  }
  const isMuted = button.classList.toggle('muted')
  button.setAttribute('aria-pressed', String(!isMuted))
  ambientContext.resume()
  ambientMaster!.gain.setTargetAtTime(isMuted ? 0 : 0.22, ambientContext.currentTime, 0.3)
  showToast(isMuted ? 'Evening ambience off' : 'Evening ambience on')
})

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase()
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault()
  if (event.repeat && activeActivity) return
  if (key === 'escape' && wardrobeOpen) setWardrobeOpen(false)
  if (key === 'c' && !activeActivity && !event.repeat) setWardrobeOpen(!wardrobeOpen)
  if (!activeActivity && !wardrobeOpen) keys.add(key)
  if (key === 'e' && nearbyActivity && !activeActivity && !wardrobeOpen) openActivity(nearbyActivity)
  if (key === ' ' && (activeActivity === 'sauna' || activeActivity === 'sauna-series') && activityStarted) breathe()
  if (activeActivity === 'smoker' && activityStarted && key === 'arrowleft') changeDamper(-0.08)
  if (activeActivity === 'smoker' && activityStarted && key === 'arrowright') changeDamper(0.08)
  if (activeActivity === 'trail-run' && activityStarted) {
    const directions: Record<string, string> = { arrowup: 'north', w: 'north', arrowdown: 'south', s: 'south', arrowleft: 'west', a: 'west', arrowright: 'east', d: 'east' }
    if (directions[key]) handleChallengeAction(directions[key])
  }
  if (activeActivity === 'garage-rally' && activityStarted) {
    const steering: Record<string, string> = { arrowleft: 'left', a: 'left', arrowup: 'straight', w: 'straight', arrowright: 'right', d: 'right' }
    if (steering[key]) handleChallengeAction(steering[key])
  }
})
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()))
window.addEventListener('blur', () => keys.clear())

function changeDamper(amount: number): void {
  smokerDamper = THREE.MathUtils.clamp(smokerDamper + amount, 0, 1)
  const value = document.querySelector<HTMLElement>('#damper-value')
  const fill = document.querySelector<HTMLElement>('#damper-fill')
  if (value) value.innerHTML = `${Math.round(smokerDamper * 100)}<small>%</small>`
  if (fill) fill.style.width = `${smokerDamper * 100}%`
}

content.addEventListener('click', (event) => {
  const target = event.target as HTMLElement
  const damper = target.closest<HTMLElement>('[data-damper]')
  if (damper) changeDamper(Number(damper.dataset.damper))
  const action = target.closest<HTMLElement>('[data-action]')
  if (action?.dataset.action) handleChallengeAction(action.dataset.action)
  if (target.closest('[data-abandon]')) closeActivity()
})

canvas.addEventListener('pointerdown', (event) => {
  pointerDown = true
  lastPointerX = event.clientX
  lastPointerY = event.clientY
  canvas.setPointerCapture(event.pointerId)
})
canvas.addEventListener('pointerup', () => { pointerDown = false })
canvas.addEventListener('pointermove', (event) => {
  if (!pointerDown) return
  if (wardrobeOpen) {
    wardrobeFacing += (event.clientX - lastPointerX) * 0.01
    lastPointerX = event.clientX
    lastPointerY = event.clientY
    return
  }
  yaw -= (event.clientX - lastPointerX) * 0.004
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + (event.clientY - lastPointerY) * 0.004, -0.12, 0.2)
  lastPointerX = event.clientX
  lastPointerY = event.clientY
})

const clock = new THREE.Timer()
function animate(): void {
  clock.update()
  const delta = Math.min(clock.getDelta(), 0.05)
  const forward = Number(keys.has('w') || keys.has('arrowup')) - Number(keys.has('s') || keys.has('arrowdown'))
  const sideways = Number(keys.has('d')) - Number(keys.has('a'))
  const moving = !wardrobeOpen && !!(forward || sideways)
  if (moving) {
    const direction = new THREE.Vector3(-Math.sin(yaw) * forward + Math.cos(yaw) * sideways, 0, -Math.cos(yaw) * forward - Math.sin(yaw) * sideways).normalize()
    const nextX = THREE.MathUtils.clamp(player.position.x + direction.x * delta * 5.1, -160, 215)
    const nextZ = THREE.MathUtils.clamp(player.position.z + direction.z * delta * 5.1, -170, 185)
    if (canStandAt(nextX, player.position.z)) player.position.x = nextX
    if (canStandAt(player.position.x, nextZ)) player.position.z = nextZ
    player.position.y = isOnPier(player.position.x, player.position.z) ? 0.58 : 0
    turnFigure(Math.atan2(direction.x, direction.z), delta)
  }
  if (wardrobeOpen) turnFigure(wardrobeFacing, delta)
  animateFigure(delta, moving)
  windTime.value = performance.now() * 0.001
  cutawayTarget.value.set(player.position.x, player.position.y + 1.2, player.position.z)
  if (!discoveries.includes('pier-end') && isOnPier(player.position.x, player.position.z)
    && Math.hypot(player.position.x - piers[0].end[0], player.position.z - piers[0].end[1]) < 7) {
    discover('pier-end', 'The end of the long pier. You found a fishing hat. Press C to try it on.')
  }

  const target = player.position.clone().add(new THREE.Vector3(0, 1.35, 0))
  const narrowView = window.innerWidth <= 600
  const followDistance = narrowView ? 19 : 15
  const followHeight = narrowView ? 7.5 : 6.4
  const behind = new THREE.Vector3(Math.sin(yaw) * followDistance, followHeight + cameraPitch * followDistance, Math.cos(yaw) * followDistance)
  camera.position.copy(target).add(behind)
  const lookTarget = new THREE.Vector3(target.x, target.y + 0.55, target.z)
  wardrobeBlend = THREE.MathUtils.damp(wardrobeBlend, wardrobeOpen ? 1 : 0, 5, delta)
  if (wardrobeBlend > 0.001) {
    if (!wardrobeCamera) wardrobeCamera = planWardrobeCamera(narrowView)
    const blend = THREE.MathUtils.smoothstep(wardrobeBlend, 0, 1)
    camera.position.lerp(wardrobeCamera.position, blend)
    lookTarget.lerp(wardrobeCamera.look, blend)
  }
  camera.lookAt(lookTarget)

  const nearest = nearestActivity()
  nearbyActivity = nearest?.type || null
  prompt.classList.toggle('visible', !!nearest && !activeActivity && !wardrobeOpen)
  if (nearest) {
    prompt.querySelector('span')!.textContent = nearest.type === 'sauna' ? 'Enter sauna contest' : 'Tend the smokehouse'
    document.querySelector<HTMLElement>('#distance')!.textContent = `${Math.round(nearest.distance)} m away`
  } else {
    document.querySelector<HTMLElement>('#distance')!.textContent = '~ 24 m'
  }

  markerMeshes.forEach((marker, index) => {
    marker.visible = isActivityUnlocked(activityMarkers[index].type)
    marker.position.y = 0.18 + Math.sin(performance.now() * 0.002 + index) * 0.1
    marker.rotation.y += delta * 0.4
  })

  if (activeActivity && activityStarted) {
    if (activeActivity === 'sauna' || activeActivity === 'sauna-series') {
      saunaElapsed += delta
      saunaHeat += delta * (activeActivity === 'sauna-series' ? 0.34 : 0.42)
      if (saunaElapsed >= saunaNextCue && saunaPulses < saunaGoal) {
        saunaCueUntil = saunaElapsed + 0.72
        saunaNextCue = saunaElapsed + (activeActivity === 'sauna-series' ? 2.75 : 3.2)
      }
      if (saunaCueUntil && saunaElapsed > saunaCueUntil) saunaCueUntil = 0
      if (saunaHeat >= (activeActivity === 'sauna-series' ? 82 : 76) || saunaElapsed > (activeActivity === 'sauna-series' ? 42 : 32)) finishActivity(activeActivity, 'The heat won this round. Give it another go.', false)
    } else if (activeActivity === 'smoker') {
      smokerElapsed += delta
      smokerTemp = THREE.MathUtils.clamp(smokerTemp + (smokerDamper - 0.42) * delta * 11, 30, 96)
      if (Math.abs(smokerTemp - smokerTarget) <= 1.4) smokerStable += delta
      else smokerStable = Math.max(0, smokerStable - delta * 0.65)
      if (smokerStable >= 5) finishActivity('smoker', 'Beautifully held. The batch is ready.')
      if (smokerElapsed > 90) finishActivity('smoker', 'The fire drifted. Try another batch.', false)
    } else {
      const timeLimit = getActivityDefinition(activeActivity).timeLimit
      if (timeLimit) {
        eventRemaining -= delta
        if (eventRemaining <= 0) finishActivity(activeActivity, 'Time ran out. Reset and give it another go.', false)
      }
    }
    renderTimer += delta
    if (renderTimer > 0.12 && activeActivity && activityStarted) {
      renderTimer = 0
      if (activeActivity === 'sauna' || activeActivity === 'sauna-series') {
        document.querySelector<HTMLElement>('#sauna-heat-value')!.innerHTML = `${Math.round(saunaHeat)}<small>°</small>`
        document.querySelector<HTMLElement>('#sauna-score-value')!.innerHTML = `${saunaPulses}<small> / ${saunaGoal}</small>`
        document.querySelector<HTMLElement>('#sauna-heat-bar')!.style.width = `${Math.min(100, (saunaHeat - 38) / 40 * 100)}%`
        document.querySelector<HTMLElement>('#breath-track')!.classList.toggle('cue', saunaCueUntil > saunaElapsed)
        document.querySelector<HTMLElement>('#breath-label')!.textContent = saunaCueUntil > saunaElapsed ? 'BREATHE NOW' : 'WAIT FOR THE CUE'
      } else if (activeActivity === 'smoker') {
        document.querySelector<HTMLElement>('#smoker-temp-value')!.innerHTML = `${smokerTemp.toFixed(1)}<small>°C</small>`
        document.querySelector<HTMLElement>('#smoker-target-value')!.textContent = `${smokerTarget}°C`
        document.querySelector<HTMLElement>('#thermo-fill')!.style.height = `${THREE.MathUtils.clamp((smokerTemp - 30) / 66 * 100, 2, 100)}%`
        document.querySelector<HTMLElement>('.thermo-face')!.classList.toggle('in-range', Math.abs(smokerTemp - smokerTarget) <= 1.4)
        document.querySelector<HTMLElement>('#steady-value')!.innerHTML = `${smokerStable.toFixed(1)} <small>/ 5 sec</small>`
        document.querySelector<HTMLElement>('#steady-fill')!.style.width = `${Math.min(smokerStable / 5 * 100, 100)}%`
      } else {
        const timeLimit = getActivityDefinition(activeActivity).timeLimit
        if (timeLimit) {
          document.querySelector<HTMLElement>('#event-timer')!.textContent = `${Math.ceil(eventRemaining)}s`
          document.querySelector<HTMLElement>('#event-timer-fill')!.style.width = `${Math.max(0, eventRemaining / timeLimit * 100)}%`
        }
      }
    }
  }

  // Minimap uses 0.35 map units per metre with the house at (71, 78).
  mapPlayer.setAttribute('transform', `translate(${(71 + player.position.x * 0.35).toFixed(1)} ${(78 + player.position.z * 0.35).toFixed(1)})`)

  updateForestChunks(camera.position)
  renderer.render(scene, camera)
  requestAnimationFrame(animate)
}
animate()

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
