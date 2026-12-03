import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSky, updateSky } from './sky.js';
import { createTerrain } from './terrain.js';
import { createPaddocks, updateGates } from './paddocks.js';
import { createHerd } from './goats.js';
import { createHerder } from './herder.js';
import { createGrass } from './grass.js';
import { createFeed, SUPPLEMENTS, paddockIndexAt } from './feed.js';

// Pasture Manager — Day 1: skeleton + terrain + paddocks.
// Day 2: goats with wander/graze/follow AI, the herder (WASD, Space
// to call, E to work the gates), and gates that open and shut.
// Day 3: grass that grazing eats down and rest regrows, and the
// phytogenic feed blend (orange peel, oregano, scent leaf) with
// rumen-health and methane meters per goat, shown in the HUD.
// This file wires the scene together: renderer, camera, lights, sky,
// terrain, fences, herd and herder. Each system lives in its own
// module under src/.

// --- Renderer -------------------------------------------------------
// antialias smooths the low-poly edges; shadows make the terrain
// readable. The canvas is attached to #app and sized to the window.
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.querySelector('#app').appendChild(renderer.domElement);

// --- Scene and camera -----------------------------------------------
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  55, // field of view in degrees
  window.innerWidth / window.innerHeight,
  0.1, // near plane
  500, // far plane
);
camera.position.set(48, 38, 48);

// OrbitControls: drag to look around, scroll to zoom. Damped so the
// camera glides instead of snapping. The polar angle cap keeps the
// camera above the ground.
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI / 2 - 0.05;
controls.minDistance = 15;
controls.maxDistance = 160;

// --- Sky, sun and clouds --------------------------------------------
const sky = createSky(scene);

// --- Terrain ----------------------------------------------------------
// Low-poly pasture with gentle height variation. The terrain module
// also exports getHeight(x, z), which fences and goats use later.
const terrain = createTerrain();
scene.add(terrain);

// --- Paddocks ---------------------------------------------------------
// Four fenced paddocks (A–D) with working gates at the centre
// crossing and a farm-entrance gate on the south fence.
// createPaddocks returns the paddock bounds and the gates, which the
// goat and herder systems use.
const { paddocks, gates } = createPaddocks(scene);

// --- Herd and herder --------------------------------------------------
// Six West African Dwarf goats, spread across the paddocks, and the
// farmer the player moves. The herder sets `called` when the player
// presses Space; main.js turns that into a herd call.
const herd = createHerd(scene, paddocks, gates);
const herder = createHerder(scene, camera, gates);

// Day 3: grass levels per paddock, and the feed blend. The grass
// system eats and regrows; the feed system moves each goat's
// health and methane when the player feeds its paddock.
const grass = createGrass(scene, paddocks);
const feed = createFeed(paddocks);

// --- HUD: grass bars, herd meters, feed buttons -------------------
// The grass bars are built once (one per paddock); the feed buttons
// once per supplement. updateHud() only moves the bar widths and
// text, four times a second, so it never fights the animation loop.
const grassBars = document.querySelector('#grass-bars');
const grassBarFills = paddocks.map((paddock) => {
  const row = document.createElement('div');
  row.className = 'meter-row';
  const label = document.createElement('span');
  label.className = 'meter-label';
  label.textContent = `Grass ${paddock.name}`;
  const meter = document.createElement('div');
  meter.className = 'meter';
  const bar = document.createElement('div');
  bar.className = 'bar grass';
  meter.appendChild(bar);
  const value = document.createElement('span');
  value.className = 'meter-value';
  row.append(label, meter, value);
  grassBars.appendChild(row);
  return { bar, value };
});

const healthBar = document.querySelector('#health-bar');
const healthValue = document.querySelector('#health-value');
const methaneBar = document.querySelector('#methane-bar');
const methaneValue = document.querySelector('#methane-value');
const feedMessage = document.querySelector('#feed-message');
const feedButtons = document.querySelector('#feed-buttons');

function feedHere(supplementId) {
  const paddockIndex = paddockIndexAt(paddocks, herder.group.position.x, herder.group.position.z);
  feed.feedInPaddock(paddockIndex, supplementId, herd.goats);
  updateHud();
}

const feedButtonElements = SUPPLEMENTS.map((supplement) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = `${supplement.key}. ${supplement.name}`;
  button.title = supplement.note;
  button.addEventListener('click', () => feedHere(supplement.id));
  feedButtons.appendChild(button);
  return { button, supplement };
});

function updateHud() {
  const summary = feed.summary(herd.goats);
  healthBar.style.width = `${summary.health}%`;
  healthValue.textContent = `${Math.round(summary.health)}%`;
  methaneBar.style.width = `${summary.methane}%`;
  methaneValue.textContent = `${Math.round(summary.methane)}`;
  grass.levels.forEach((level, i) => {
    grassBarFills[i].bar.style.width = `${level * 100}%`;
    grassBarFills[i].value.textContent = `${Math.round(level * 100)}%`;
  });
  feedMessage.textContent = feed.message;
  feedButtonElements.forEach(({ button, supplement }) => {
    const remaining = summary.cooldowns[supplement.id];
    button.disabled = remaining > 0;
    button.textContent = remaining > 0
      ? `${supplement.name} (${Math.ceil(remaining)}s)`
      : `${supplement.key}. ${supplement.name}`;
  });
}

// Keys 1, 2 and 3 feed the goats in the herder's paddock.
window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  const supplement = SUPPLEMENTS.find((s) => s.key === event.key);
  if (supplement) feedHere(supplement.id);
});

updateHud();

// --- Resize handling --------------------------------------------------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Animation loop ---------------------------------------------------
// requestAnimationFrame calls this before every repaint. The clock
// gives the seconds since the last frame, which is what moving
// things (clouds, later goats) advance by.
const clock = new THREE.Clock();
let hudTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  const delta = clock.getDelta();
  updateSky(sky, delta);
  herder.update(delta);
  if (herder.called) {
    herd.call(herder.group.position);
    herder.called = false;
  }
  herd.update(delta, herder.group.position);
  grass.update(delta, herd.goats);
  feed.update(delta, herd.goats, grass.levels);
  updateGates(gates, delta);
  // The HUD is text and bar widths — four refreshes a second is
  // plenty, and it keeps the DOM out of the frame budget.
  hudTimer += delta;
  if (hudTimer >= 0.25) {
    updateHud();
    hudTimer = 0;
  }
  controls.update();
  renderer.render(scene, camera);
}

animate();
