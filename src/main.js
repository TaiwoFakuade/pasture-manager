import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSky, updateSky } from './sky.js';
import { createTerrain } from './terrain.js';
import { createPaddocks, updateGates } from './paddocks.js';
import { createHerd } from './goats.js';
import { createHerder } from './herder.js';

// Pasture Manager — Day 1: skeleton + terrain + paddocks.
// Day 2: goats with wander/graze/follow AI, the herder (WASD, Space
// to call, E to work the gates), and gates that open and shut.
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
  updateGates(gates, delta);
  controls.update();
  renderer.render(scene, camera);
}

animate();
