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
import { createEconomy, formatNaira } from './economy.js';
import { createSeasons } from './seasons.js';
import { createSound } from './sound.js';
import { saveGame, loadGame, clearSave } from './save.js';

// Pasture Manager — Day 1: skeleton + terrain + paddocks.
// Day 2: goats with wander/graze/follow AI, the herder (WASD, Space
// to call, E to work the gates), and gates that open and shut.
// Day 3: grass that grazing eats down and rest regrows, and the
// phytogenic feed blend (orange peel, oregano, scent leaf) with
// rumen-health and methane meters per goat, shown in the HUD.
// Day 4: market days with moving prices, money and the profit
// target, and the wet/dry season cycle with win and lose screens.
// Day 5: polish — a start screen, pause, synthesized sound, and
// an autosaved season you can continue where you left off.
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

// Day 4: the market and the seasons. The economy holds the money
// and the profit target; the seasons run the wet/dry cycle and
// turn the sky dry when the rains stop.
const economy = createEconomy();
const seasons = createSeasons(scene, sky);
const sound = createSound();

// Day 5 game flow: the start screen ('menu') over a living
// pasture, then 'playing', with 'paused' on P. The season only
// advances while playing, so the market clock never runs behind
// the title card.
let mode = 'menu';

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
const moneyValue = document.querySelector('#money-value');
const targetValue = document.querySelector('#target-value');
const seasonValue = document.querySelector('#season-value');
const marketStatus = document.querySelector('#market-status');
const marketMessage = document.querySelector('#market-message');
const sellButton = document.querySelector('#sell-button');
const buyButton = document.querySelector('#buy-button');
const endScreen = document.querySelector('#end-screen');
const endTitle = document.querySelector('#end-title');
const endReason = document.querySelector('#end-reason');
const endStats = document.querySelector('#end-stats');
let gameOver = false;

document.querySelector('#play-again-button').addEventListener('click', () => {
  clearSave();
  window.location.reload();
});

// --- Day 5: start screen, pause, sound toggle, autosave ---------
const startScreen = document.querySelector('#start-screen');
const pauseScreen = document.querySelector('#pause-screen');
const continueButton = document.querySelector('#continue-button');
const saveSummary = document.querySelector('#save-summary');
const soundButton = document.querySelector('#sound-button');

function refreshSoundButton() {
  soundButton.textContent = sound.muted ? 'Sound: off' : 'Sound: on';
}
refreshSoundButton();

function toggleSound() {
  sound.toggleMute();
  refreshSoundButton();
  if (!sound.muted) sound.chime();
}
soundButton.addEventListener('click', toggleSound);

// Snapshot the whole season for the save slot.
function snapshotGame() {
  return {
    ...economy.snapshot(),
    ...seasons.snapshot(),
    grassLevels: [...grass.levels],
    goats: herd.snapshot(),
    herder: { x: herder.group.position.x, z: herder.group.position.z },
  };
}

function autosave() {
  if (mode === 'playing' && !gameOver) saveGame(snapshotGame());
}
window.addEventListener('beforeunload', autosave);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autosave();
});

// A saved season from an earlier visit? Offer to continue it,
// with enough detail to recognise it.
const savedGame = loadGame();
if (savedGame) {
  continueButton.hidden = false;
  saveSummary.hidden = false;
  const year = Math.floor((savedGame.seasonIndex ?? 0) / 2) + 1;
  const seasonName = (savedGame.seasonIndex ?? 0) % 2 === 0 ? 'Wet season' : 'Dry season';
  saveSummary.textContent = `Saved season: ${formatNaira(savedGame.money)} · ${savedGame.goats.length} goats · ${seasonName}, Year ${year}.`;
}

function beginPlaying() {
  startScreen.hidden = true;
  mode = 'playing';
  sound.bleat();
  updateHud();
}

document.querySelector('#start-button').addEventListener('click', () => {
  clearSave();
  beginPlaying();
});

continueButton.addEventListener('click', () => {
  if (!savedGame) return;
  economy.restore(savedGame);
  seasons.restore(savedGame);
  grass.levels.splice(0, grass.levels.length, ...savedGame.grassLevels);
  herd.restore(savedGame.goats);
  if (savedGame.herder) {
    herder.group.position.x = savedGame.herder.x;
    herder.group.position.z = savedGame.herder.z;
  }
  beginPlaying();
});

function togglePause() {
  if (mode === 'playing') {
    mode = 'paused';
    pauseScreen.hidden = false;
    autosave();
  } else if (mode === 'paused') {
    mode = 'playing';
    pauseScreen.hidden = true;
  }
}

function sellHere() {
  if (mode !== 'playing') return;
  const before = economy.money;
  economy.sellNearest(herd, herder.group.position);
  if (economy.money !== before) sound.coin();
  updateHud();
}

function buyHere() {
  if (mode !== 'playing') return;
  const before = economy.money;
  const paddockIndex = paddockIndexAt(paddocks, herder.group.position.x, herder.group.position.z);
  economy.buyGoat(herd, paddocks, herder.group.position, paddockIndex);
  if (economy.money !== before) sound.coin();
  updateHud();
}

sellButton.addEventListener('click', sellHere);
buyButton.addEventListener('click', buyHere);

function feedHere(supplementId) {
  if (mode !== 'playing') return;
  const paddockIndex = paddockIndexAt(paddocks, herder.group.position.x, herder.group.position.z);
  // Feeding costs money, and only a feed that actually happens is
  // charged: check the paddock, the goats and the cooldown first,
  // so a failed feed never takes the player's money.
  const fed = paddockIndex >= 0
    ? herd.goats.filter((goat) => goat.paddock === paddockIndex)
    : [];
  const coolingDown = feed.summary(herd.goats).cooldowns[supplementId] > 0;
  if (paddockIndex >= 0 && fed.length > 0 && !coolingDown && !economy.spend(economy.feedCost)) {
    feed.message = `Feeding costs ${formatNaira(economy.feedCost)} — you have ${formatNaira(economy.money)}.`;
    updateHud();
    return;
  }
  feed.feedInPaddock(paddockIndex, supplementId, herd.goats);
  // A feed that happened starts its cooldown — chime for that,
  // stay quiet for the refusals the message already explains.
  if (feed.summary(herd.goats).cooldowns[supplementId] > 0) sound.chime();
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
  moneyValue.textContent = formatNaira(economy.money);
  targetValue.textContent = `target ${formatNaira(economy.target)}`;
  seasonValue.textContent = seasons.status();
  marketStatus.textContent = economy.marketStatus();
  marketMessage.textContent = economy.message;
  sellButton.disabled = !economy.marketOpen;
  sellButton.textContent = `4. Sell a goat (${formatNaira(economy.sellPrice)})`;
  buyButton.disabled = !economy.marketOpen;
  buyButton.textContent = `5. Buy a goat (${formatNaira(economy.buyPrice)})`;
  // Win or lose? Once the season ends the overlay takes over and
  // the world stops — the pasture stays visible behind it.
  if (!gameOver) {
    const end = economy.checkEnd(herd.goats);
    if (end) {
      gameOver = true;
      clearSave();
      if (end.result === 'win') sound.win();
      else sound.lose();
      endTitle.textContent = end.result === 'win' ? 'Season complete — you made it!' : 'Season over';
      endReason.textContent = end.reason;
      endStats.textContent = `Money ${formatNaira(economy.money)} · Herd ${herd.goats.length} goats · Avg health ${Math.round(summary.health)}% · ${seasons.name}, Year ${seasons.seasonNumber}`;
      endScreen.hidden = false;
    }
  }
}

// Keys 1, 2 and 3 feed the goats in the herder's paddock.
// Keys 4 and 5 trade at the market when it is open.
// P pauses, M toggles sound.
window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  const key = event.key.toLowerCase();
  if (key === 'p') togglePause();
  if (key === 'm') toggleSound();
  if (mode !== 'playing') return;
  const supplement = SUPPLEMENTS.find((s) => s.key === event.key);
  if (supplement) feedHere(supplement.id);
  if (event.key === '4') sellHere();
  if (event.key === '5') buyHere();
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
let saveTimer = 0;
let marketWasOpen = false;
let gateStates = gates.map((gate) => gate.open);

function animate() {
  requestAnimationFrame(animate);
  const delta = clock.getDelta();
  updateSky(sky, delta);
  if (mode === 'menu') {
    // Behind the title card the pasture lives: goats wander and
    // graze, clouds drift, but no clock runs against the player.
    herd.update(delta, herder.group.position);
  } else if (mode === 'playing' && !gameOver) {
    herder.update(delta);
    if (herder.called) {
      herd.call(herder.group.position);
      herder.called = false;
      sound.bleat();
    }
    herd.update(delta, herder.group.position);
    // The dry season slows regrowth: the same seconds pass, but
    // the grass comes back at half speed. (Eating slows with it —
    // a dry paddock has less to eat in the first place.)
    grass.update(delta * seasons.grassFactor, herd.goats);
    feed.update(delta, herd.goats, grass.levels);
    seasons.update(delta, herd.goats);
    economy.update(delta);
    // Market bell the moment market day opens.
    if (economy.marketOpen && !marketWasOpen) sound.bell();
    marketWasOpen = economy.marketOpen;
    // Autosave the season every few seconds.
    saveTimer += delta;
    if (saveTimer >= 5) {
      autosave();
      saveTimer = 0;
    }
  }
  // A wooden knock whenever a gate flips, in any mode.
  gates.forEach((gate, i) => {
    if (gate.open !== gateStates[i]) {
      gateStates[i] = gate.open;
      if (mode === 'playing') sound.knock();
    }
  });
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
