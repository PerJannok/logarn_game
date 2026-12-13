import './style.css'
import * as THREE from 'three'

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
  { id: 'smoker', title: 'Smokehouse', short: 'Dial in the fire. Nail the finish.', description: 'Tend the wood fire and bring the centre of the cut into its target window.', rule: 'Hold the centre temperature steady for 5 seconds.', requires: ['sauna'], position: [15, 11] },
  { id: 'woodpile', title: 'Woodpile puzzle', short: 'Stack the right lengths in the right order.', description: 'The stove needs a tidy stack. Read the next piece and build the pattern.', rule: 'Stack six logs in the requested short-to-long pattern.', requires: ['smoker'], position: [7, 20] },
  { id: 'garden', title: 'Garden harvest', short: 'Pick ripe fruit. Leave the green ones.', description: 'Fill a small basket with ripe garden fruit without taking the unready ones.', rule: 'Pick 5 ripe apples. Three bad picks spoil the basket.', requires: ['woodpile'], position: [-8, 21] },
  { id: 'deck-storm', title: 'Deck-before-the-rain dash', short: 'Get the deck ready before the shower.', description: 'The weather is turning. Put the loose deck things away in the right order.', rule: 'Stow four things before the rain timer runs out.', requires: ['woodpile'], position: [2, 12], timeLimit: 24 },
  { id: 'lost-key', title: 'Lost key search', short: 'Follow the clues around the yard.', description: 'A key has gone missing. Use the little clues to search the right places.', rule: 'Check the deck, flower bed and shed in clue order.', requires: ['garden', 'deck-storm'], position: [-14, 17] },
  { id: 'lantern-route', title: 'Lantern route', short: 'Light a clear path through the garden.', description: 'Set the evening lanterns in order from the gate to the sauna.', rule: 'Light all four lantern stops in route order.', requires: ['lost-key'], position: [-22, 10] },
  { id: 'trail-run', title: 'Twilight trail run', short: 'Find the checkpoints before dusk.', description: 'Follow the compass calls through the nearby trees and back toward home.', rule: 'Hit five direction checkpoints before the timer expires.', requires: ['lantern-route'], position: [-31, -14], timeLimit: 34 },
  { id: 'garage-rally', title: 'Friendly garage rally', short: 'Steer cleanly through the gravel cones.', description: 'A gentle run around the drive. Smooth turns beat a fast, messy lap.', rule: 'Call six steering moves without losing the line.', requires: ['trail-run'], position: [19, -4], timeLimit: 30 },
  { id: 'sauna-series', title: 'Sauna-night series', short: 'The final test: ten calm breaths.', description: 'One more round for the local legend board. Stay calm through a longer set.', rule: 'Catch 10 breath cues in the final sauna set.', requires: ['garage-rally'], position: [-20, -3] },
]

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
      <div class="coordinates"><span class="live-dot"></span> FIELD 01 <b>59.4953 N / 16.9654 E</b></div>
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

    <div class="interaction-prompt" id="interaction-prompt" aria-live="polite"><kbd>E</kbd><span>Start activity</span></div>
    <div class="center-reticle" aria-hidden="true"><i></i><b></b></div>

    <section class="photo-stamp" aria-label="House reference photograph">
      <img src="/assets/logarn-house.jpg" alt="The red timber house and raised deck in Logarn" />
      <div class="photo-caption"><span>FIELD NOTES / 01</span><strong>The home place</strong></div>
      <span class="photo-corner" aria-hidden="true">N</span>
    </section>

    <div class="minimap" aria-label="Area map">
      <div class="map-label">MASTVÄGEN <span>•</span> LOGARN</div>
      <svg viewBox="0 0 170 120" role="img" aria-label="Map showing the house, sauna and smoker">
        <path class="map-road" d="M-5 94 C35 82 48 93 73 70 S119 49 174 58" />
        <path class="map-drive" d="M77 72 C75 60 78 50 86 43" />
        <path class="map-deck" d="M53 52h42v22H53z" />
        <path class="map-sauna-path" d="M58 62 32 43" />
        <rect class="map-house" x="65" y="46" width="20" height="12" rx="1" />
        <circle class="map-sauna" cx="31" cy="42" r="4" />
        <circle class="map-smoker" cx="94" cy="67" r="3" />
        <path class="map-player" d="M126 81a5 5 0 1 0 0-10 5 5 0 0 0 0 10m0-4v8m-4-4h8" />
        <path class="map-trees" d="m17 18 5-10 5 10zm16 11 4-8 4 8zm91-5 6-12 6 12zm20 76 5-10 5 10z" />
      </svg>
      <div class="map-legend"><span><i class="legend-home"></i>HOME</span><span><i class="legend-activity"></i>ACTIVITY</span></div>
    </div>

    <footer class="controlbar">
      <div class="control-group"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><small>MOVE</small></div>
      <div class="control-group"><kbd class="wide-key">DRAG</kbd><small>LOOK</small></div>
      <div class="control-group"><kbd class="wide-key">E</kbd><small>INTERACT</small></div>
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
scene.fog = new THREE.Fog('#a9c6d0', 45, 122)

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 180)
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

function makeTree(x: number, z: number, pine = true, scale = 1): void {
  const tree = new THREE.Group()
  tree.position.set(x, 0, z)
  scene.add(tree)
  cylinder(tree, 0, 1.6 * scale, 0, 0.18 * scale, 0.26 * scale, 3.2 * scale, mats.timber, 6)
  if (pine) {
    for (let layer = 0; layer < 3; layer += 1) {
      const crown = new THREE.Mesh(new THREE.ConeGeometry((1.65 - layer * 0.25) * scale, 3.8 * scale, 7), layer === 1 ? mats.pineLight : mats.pine)
      crown.position.set(0, (3.15 + layer * 1.45) * scale, 0)
      crown.castShadow = true
      tree.add(crown)
    }
  } else {
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7 * scale, 1), mats.leaf)
    crown.position.y = 4.7 * scale
    crown.castShadow = true
    tree.add(crown)
    const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 * scale, 1), mats.pineLight)
    crown2.position.set(0.9 * scale, 5.2 * scale, 0.35 * scale)
    crown2.castShadow = true
    tree.add(crown2)
  }
}

function makeHouse(): void {
  const house = new THREE.Group()
  house.position.set(0, 0, 0)
  scene.add(house)
  box(house, 0, 3.05, 0, 26, 5.3, 11, mats.red)
  box(house, 0, 0.63, 0, 26.8, 1.25, 11.6, mats.concrete)
  for (let x = -12.45; x <= 12.5; x += 0.62) box(house, x, 3.12, 5.57, 0.11, 5.05, 0.12, mats.redBoard)
  for (const z of [-5.47, 5.47]) box(house, 0, 5.73, z, 27, 0.23, 0.28, mats.trim)

  const roofNear = box(house, 0, 6.05, 3.1, 28.5, 0.48, 7.9, mats.roof)
  roofNear.rotation.x = 0.35
  const roofFar = box(house, 0, 6.05, -3.1, 28.5, 0.48, 7.9, mats.roof)
  roofFar.rotation.x = -0.35
  box(house, 0, 5.73, 7.0, 28.8, 0.38, 0.4, mats.trim)
  box(house, 0, 5.73, -7.0, 28.8, 0.38, 0.4, mats.trim)
  box(house, -12.9, 3.0, 0, 0.34, 5.7, 11.7, mats.trim)
  box(house, 12.9, 3.0, 0, 0.34, 5.7, 11.7, mats.trim)
  box(house, -4.8, 3.0, 5.62, 3.05, 2.45, 0.28, mats.trim)
  box(house, -4.8, 3.0, 5.8, 2.68, 2.1, 0.13, mats.glass)
  box(house, -4.8, 3.0, 5.9, 0.08, 2.1, 0.12, mats.trim)
  box(house, -8.7, 3.2, 5.61, 2.4, 2.5, 0.28, mats.trim)
  box(house, -8.7, 3.2, 5.8, 2.04, 2.15, 0.13, mats.glass)
  box(house, 7.7, 3.1, 5.61, 2.7, 2.6, 0.28, mats.trim)
  box(house, 7.7, 3.1, 5.8, 2.32, 2.25, 0.13, mats.glass)

  box(house, 0.25, 2.45, 5.7, 2.25, 3.95, 0.42, mats.paleWood)
  box(house, 0.25, 2.55, 5.94, 1.05, 2.2, 0.08, mats.glass)
  box(house, -1.02, 2.55, 5.92, 0.14, 3.9, 0.14, mats.trim)
  cylinder(house, 1.0, 2.35, 6.0, 0.075, 0.075, 0.12, mats.metal, 8).rotation.x = Math.PI / 2
  box(house, 0.25, 0.85, 5.7, 2.7, 0.18, 1.15, mats.paleWood)

  const chimney = box(house, 4.4, 8.15, -1.7, 0.9, 3.1, 0.85, mats.trim)
  chimney.rotation.z = 0
  box(house, 4.4, 9.72, -1.7, 1.1, 0.22, 1.05, mats.metal)
  cylinder(house, -12.1, 3.05, 5.4, 0.15, 0.15, 5.5, mats.metal, 8)
  cylinder(house, 12.2, 3.05, 5.4, 0.15, 0.15, 5.5, mats.metal, 8)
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
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), mats.grass)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.04
  ground.receiveShadow = true
  scene.add(ground)

  const drive = new THREE.Shape()
  drive.moveTo(6, 38)
  drive.quadraticCurveTo(10, 27, 17, 21)
  drive.quadraticCurveTo(25, 14, 28, 4)
  drive.lineTo(35, 4)
  drive.quadraticCurveTo(31, 17, 22, 25)
  drive.quadraticCurveTo(14, 31, 12, 40)
  drive.closePath()
  const road = new THREE.Mesh(new THREE.ShapeGeometry(drive), mats.gravel)
  road.rotation.x = -Math.PI / 2
  road.position.y = 0.015
  road.receiveShadow = true
  scene.add(road)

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
  treeLine.forEach(([x, z, scale], index) => makeTree(x, z, index % 4 !== 1, scale))

  for (let i = 0; i < 38; i += 1) {
    const x = Math.sin(i * 19.2) * 34
    const z = Math.cos(i * 7.4) * 34
    if (Math.abs(x) < 15 && z > -8 && z < 22) continue
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + (i % 4) * 0.08, 0), i % 2 ? mats.gravel : mats.concrete)
    stone.position.set(x, 0.08, z)
    stone.scale.y = 0.6
    stone.rotation.set(i, i * 0.4, i * 0.2)
    stone.castShadow = true
    scene.add(stone)
  }

  makeHouse()
  makeDeck()
  makeGarage()
  makeSauna()
  makeSmoker()
  makeChallengeProps()

  for (let i = 0; i < 8; i += 1) {
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), new THREE.MeshStandardMaterial({ color: i % 2 ? '#c17b81' : '#dbb1a1', roughness: 0.9 }))
    flower.position.set(13.5 + (i % 4) * 0.42, 0.55, 13.2 + Math.floor(i / 4) * 0.35)
    scene.add(flower)
  }
}

makeYard()

const player = new THREE.Group()
const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.85, 3, 7), new THREE.MeshStandardMaterial({ color: '#d3c7ac', roughness: 0.82 }))
body.position.y = 1.0
body.castShadow = true
player.add(body)
const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), new THREE.MeshStandardMaterial({ color: '#c99972', roughness: 0.88 }))
head.position.y = 1.76
head.castShadow = true
player.add(head)
const hair = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 6), mats.trim)
hair.position.set(0, 1.93, -0.025)
hair.scale.y = 0.55
player.add(hair)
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
    if (!completed.includes(activity)) completed.push(activity)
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
  if (!activeActivity) keys.add(key)
  if (key === 'e' && nearbyActivity && !activeActivity) openActivity(nearbyActivity)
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
  if (forward || sideways) {
    const direction = new THREE.Vector3(-Math.sin(yaw) * forward + Math.cos(yaw) * sideways, 0, -Math.cos(yaw) * forward - Math.sin(yaw) * sideways).normalize()
    player.position.addScaledVector(direction, delta * 5.1)
    player.position.x = THREE.MathUtils.clamp(player.position.x, -43, 43)
    player.position.z = THREE.MathUtils.clamp(player.position.z, -44, 44)
    player.rotation.y = Math.atan2(direction.x, direction.z)
    body.position.y = 1.0 + Math.sin(performance.now() * 0.012) * 0.045
  }

  const target = player.position.clone().add(new THREE.Vector3(0, 1.35, 0))
  const narrowView = window.innerWidth <= 600
  const followDistance = narrowView ? 19 : 15
  const followHeight = narrowView ? 7.5 : 6.4
  const behind = new THREE.Vector3(Math.sin(yaw) * followDistance, followHeight + cameraPitch * followDistance, Math.cos(yaw) * followDistance)
  camera.position.copy(target).add(behind)
  camera.lookAt(target.x, target.y + 0.55, target.z)

  const nearest = nearestActivity()
  nearbyActivity = nearest?.type || null
  prompt.classList.toggle('visible', !!nearest && !activeActivity)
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

  renderer.render(scene, camera)
  requestAnimationFrame(animate)
}
animate()

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
