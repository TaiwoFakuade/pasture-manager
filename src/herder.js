import * as THREE from 'three';
import { getHeight, PASTURE_HALF } from './terrain.js';
import { toggleGate } from './paddocks.js';

// The herder — the player. A low-poly farmer in a blue shirt and a
// straw hat, moved with WASD or the arrow keys. Space calls the herd,
// E opens or closes the nearest gate.

const HERDER_SPEED = 4.5; // m/s, a brisk walk
const CALL_COOLDOWN = 1.2; // s between calls
const GATE_REACH = 5.5; // m, how close you must be to work a gate
const RING_MAX_SCALE = 50; // the call ring grows to the 25 m call radius
const RING_GROWTH = 60; // scale units per second

// Keys that move the herder. Both WASD and the arrow keys work.
const KEY_UP = ['KeyW', 'ArrowUp'];
const KEY_DOWN = ['KeyS', 'ArrowDown'];
const KEY_LEFT = ['KeyA', 'ArrowLeft'];
const KEY_RIGHT = ['KeyD', 'ArrowRight'];

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

// Shortest-angle lerp: turns `current` toward `target` without
// spinning the long way around.
function lerpAngle(current, target, t) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}

// Build the farmer. He faces local +X, like the goats. Legs and arms
// are pivoted at the hip and shoulder, so walking is a small rotation.
function buildHerderMesh() {
  const group = new THREE.Group();
  const shirt = new THREE.MeshStandardMaterial({
    color: 0x3a6ea5,
    flatShading: true,
    roughness: 1.0,
  });
  const trousers = new THREE.MeshStandardMaterial({
    color: 0x4a3b2a,
    flatShading: true,
    roughness: 1.0,
  });
  const skin = new THREE.MeshStandardMaterial({
    color: 0x8d5a3b,
    flatShading: true,
    roughness: 1.0,
  });
  const straw = new THREE.MeshStandardMaterial({
    color: 0xd9b36c,
    flatShading: true,
    roughness: 1.0,
  });

  // Legs, pivoted at the hip.
  const legGeometry = new THREE.BoxGeometry(0.16, 0.8, 0.16);
  legGeometry.translate(0, -0.4, 0);
  const legs = {};
  for (const [name, z] of [
    ['left', 0.11],
    ['right', -0.11],
  ]) {
    const leg = new THREE.Mesh(legGeometry, trousers);
    leg.position.set(0, 0.8, z);
    leg.castShadow = true;
    group.add(leg);
    legs[name] = leg;
  }

  // Torso: blue shirt.
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.52), shirt);
  torso.position.set(0, 1.11, 0);
  torso.castShadow = true;
  group.add(torso);

  // Arms, pivoted at the shoulder.
  const armGeometry = new THREE.BoxGeometry(0.12, 0.55, 0.12);
  armGeometry.translate(0, -0.275, 0);
  const arms = {};
  for (const [name, z] of [
    ['left', 0.32],
    ['right', -0.32],
  ]) {
    const arm = new THREE.Mesh(armGeometry, shirt);
    arm.position.set(0, 1.38, z);
    arm.castShadow = true;
    group.add(arm);
    arms[name] = arm;
  }

  // Head.
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), skin);
  head.position.set(0, 1.56, 0);
  head.castShadow = true;
  group.add(head);

  // Straw hat: a wide flat brim and a short crown.
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 12), straw);
  brim.position.set(0, 1.7, 0);
  brim.castShadow = true;
  group.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.14, 12), straw);
  crown.position.set(0, 1.77, 0);
  crown.castShadow = true;
  group.add(crown);

  return { group, legs, arms };
}

export function createHerder(scene, camera, gates) {
  const { group, legs, arms } = buildHerderMesh();
  // Start at the centre crossing, next to the two centre gates.
  group.position.set(0, getHeight(0, 0), 0);
  scene.add(group);

  const keys = new Set();
  const rings = []; // expanding call rings, fading as they grow
  const hintElement = document.querySelector('#gate-hint');
  let lastHint = '';
  let heading = 0;
  let phase = 0;
  let callCooldown = 0;

  const herder = {
    group,
    // Set to true when the player calls the herd. main.js reads it
    // and clears it after calling herd.call().
    called: false,
    update(deltaSeconds) {
      callCooldown = Math.max(0, callCooldown - deltaSeconds);

      // Direction the camera is looking, flattened onto the ground.
      // Movement is relative to the camera, so W always walks away
      // from the viewer no matter how the camera is turned.
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      const right = new THREE.Vector3()
        .crossVectors(forward, new THREE.Vector3(0, 1, 0));

      let moveX = 0;
      let moveZ = 0;
      if (KEY_UP.some((k) => keys.has(k))) {
        moveX += forward.x;
        moveZ += forward.z;
      }
      if (KEY_DOWN.some((k) => keys.has(k))) {
        moveX -= forward.x;
        moveZ -= forward.z;
      }
      if (KEY_RIGHT.some((k) => keys.has(k))) {
        moveX += right.x;
        moveZ += right.z;
      }
      if (KEY_LEFT.some((k) => keys.has(k))) {
        moveX -= right.x;
        moveZ -= right.z;
      }

      const moving = moveX !== 0 || moveZ !== 0;
      if (moving) {
        const length = Math.hypot(moveX, moveZ);
        moveX /= length;
        moveZ /= length;
        const step = HERDER_SPEED * deltaSeconds;
        const nextX = clamp(group.position.x + moveX * step, -PASTURE_HALF + 1, PASTURE_HALF - 1);
        const nextZ = clamp(group.position.z + moveZ * step, -PASTURE_HALF + 1, PASTURE_HALF - 1);
        group.position.x = nextX;
        group.position.z = nextZ;
        // Face where he is walking, turning smoothly.
        heading = lerpAngle(heading, Math.atan2(-moveZ, moveX), deltaSeconds * 8);
        group.rotation.y = heading;
        // Walk cycle: legs and arms swing opposite each other.
        phase += deltaSeconds * HERDER_SPEED * 2.2;
        const swing = Math.sin(phase) * 0.5;
        legs.left.rotation.z = swing;
        legs.right.rotation.z = -swing;
        arms.left.rotation.z = -swing * 0.8;
        arms.right.rotation.z = swing * 0.8;
      } else {
        // Standing: limbs ease back to neutral.
        for (const limb of [...Object.values(legs), ...Object.values(arms)]) {
          limb.rotation.z += (0 - limb.rotation.z) * Math.min(1, deltaSeconds * 8);
        }
      }

      // Space calls the herd. Holding it re-calls once the cooldown
      // runs out; each call shows a ring racing out to the call radius.
      if (keys.has('Space') && callCooldown <= 0) {
        herder.called = true;
        callCooldown = CALL_COOLDOWN;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.45, 0.55, 40),
          new THREE.MeshBasicMaterial({
            color: 0xffe08a,
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(
          group.position.x,
          group.position.y + 0.08,
          group.position.z,
        );
        scene.add(ring);
        rings.push(ring);
      }

      // Rings expand to the call radius and fade out.
      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        ring.scale.addScalar(deltaSeconds * RING_GROWTH);
        ring.material.opacity = 0.9 * (1 - ring.scale.x / RING_MAX_SCALE);
        if (ring.scale.x >= RING_MAX_SCALE) {
          scene.remove(ring);
          ring.geometry.dispose();
          ring.material.dispose();
          rings.splice(i, 1);
        }
      }

      // Hint: when the herder stands close to a gate, say what E does.
      let hint = '';
      const nearGate = nearestGate(gates, group.position);
      if (nearGate) {
        hint = nearGate.open
          ? `Press E to close the ${nearGate.name}`
          : `Press E to open the ${nearGate.name}`;
      }
      if (hint !== lastHint && hintElement) {
        hintElement.textContent = hint;
        lastHint = hint;
      }

      // Stay glued to the terrain.
      group.position.y = getHeight(group.position.x, group.position.z);
    },
  };

  // Nearest gate within reach of the herder, if any.
  function nearestGate(gatesList, position) {
    let nearest = null;
    let nearestDistance = GATE_REACH;
    for (const gate of gatesList) {
      const distance = Math.hypot(gate.x - position.x, gate.z - position.z);
      if (distance < nearestDistance) {
        nearest = gate;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  // E opens or closes the nearest gate. keydown fires once per press
  // (auto-repeat is ignored), so one press is one toggle.
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyE') {
      const gate = nearestGate(gates, group.position);
      if (gate) toggleGate(gate);
    }
  });

  // Track held keys. Space and the arrows are stopped from scrolling
  // the page.
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space' || event.code.startsWith('Arrow')) {
      event.preventDefault();
    }
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  return herder;
}
