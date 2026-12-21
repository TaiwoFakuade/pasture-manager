import * as THREE from 'three';
import { getHeight } from './terrain.js';

// West African Dwarf goats for Pasture Manager.
//
// Each goat is a small herd animal built from boxes: body, head with
// ears and short horns, four legs and a tail. A goat is a little state
// machine — idle, wander, graze, follow — with a timer that picks the
// next behaviour. Goats stay inside their own paddock; only a goat
// following the herder can cross a fence, and only through an open
// gate at the centre crossing.

const HERD_SIZE = 6;
const WANDER_SPEED = 0.9; // m/s, unhurried walk
const FOLLOW_SPEED = 2.6; // m/s, a trot to keep up with the herder
const CALL_RADIUS = 25; // m, how far a call reaches
const FOLLOW_GIVE_UP = 34; // m, herder this far away and the goat stops
const ARRIVE_DISTANCE = 2.5; // m, close enough to the herder to stop
const GATE_PASS_HALF_WIDTH = 3.5; // m, the gate gap is 6 m wide
const GATE_WAYPOINT_DISTANCE = 3.5; // m, close enough to the crossing

// West African Dwarf coats: brown, dark brown, white, black, tan.
const COATS = [0x8a5a2b, 0x5d3a1a, 0xe8e0d0, 0x2e2620, 0xc49a5e];

const darkMaterial = new THREE.MeshStandardMaterial({
  color: 0x2a2019,
  flatShading: true,
  roughness: 1.0,
});

function randomInRange(min, max) {
  return min + Math.random() * (max - min);
}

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

// Build one low-poly goat. The head is its own group pivoted at the
// neck, so grazing is just rotating it down. Each leg is pivoted at
// the hip, so walking is a small rotation. The goat faces local +X.
function buildGoatMesh(coatColor) {
  const coat = new THREE.MeshStandardMaterial({
    color: coatColor,
    flatShading: true,
    roughness: 1.0,
  });
  const group = new THREE.Group();

  // Body: a box a little longer than it is wide, belly at ~0.4 m.
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.42, 0.4), coat);
  body.position.set(0, 0.58, 0);
  body.castShadow = true;
  group.add(body);

  // Head group, pivoted at the neck (front-top of the body).
  const head = new THREE.Group();
  head.position.set(0.42, 0.72, 0);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.24), coat);
  skull.position.set(0.12, 0.04, 0);
  skull.castShadow = true;
  head.add(skull);
  // Snout, pointing forward.
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), coat);
  snout.position.set(0.3, -0.02, 0);
  snout.castShadow = true;
  head.add(snout);
  // Nose tip.
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.12), darkMaterial);
  nose.position.set(0.39, -0.02, 0);
  head.add(nose);
  // Ears, sticking out sideways and slightly back.
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.1), coat);
    ear.position.set(0.02, 0.1, side * 0.18);
    ear.rotation.x = side * 0.4;
    ear.castShadow = true;
    head.add(ear);
  }
  // Short horns, curving back. Small cones tilted toward the rear.
  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 5), darkMaterial);
    horn.position.set(-0.02, 0.2, side * 0.08);
    horn.rotation.z = 0.7; // lean back over the head
    horn.castShadow = true;
    head.add(horn);
  }
  group.add(head);

  // Tail: a short box angled up at the rear.
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.05), coat);
  tail.position.set(-0.42, 0.72, 0);
  tail.rotation.z = 0.6;
  tail.castShadow = true;
  group.add(tail);

  // Legs, each pivoted at the hip so the walk swing is a rotation.
  // The geometry is shifted down so the pivot sits at the top.
  const legGeometry = new THREE.BoxGeometry(0.09, 0.4, 0.09);
  legGeometry.translate(0, -0.2, 0);
  const legs = {};
  const legSpots = {
    frontLeft: [0.28, 0.14],
    frontRight: [0.28, -0.14],
    backLeft: [-0.28, 0.14],
    backRight: [-0.28, -0.14],
  };
  for (const [name, [x, z]] of Object.entries(legSpots)) {
    const leg = new THREE.Mesh(legGeometry, darkMaterial);
    leg.position.set(x, 0.4, z);
    leg.castShadow = true;
    group.add(leg);
    legs[name] = leg;
  }

  return { group, head, legs };
}

// Which paddock contains (x, z)? -1 if outside the pasture.
function paddockAt(paddocks, x, z) {
  for (let i = 0; i < paddocks.length; i++) {
    const p = paddocks[i];
    if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) return i;
  }
  return -1;
}

// Is the gate guarding `axis` open? axis is 'x' (the x = 0 fence)
// or 'z' (the z = 0 fence).
function gateOpen(gates, axis) {
  const gate = gates.find((g) => g.axis === axis);
  return gate ? gate.open : false;
}

// Paddock layout: A = 0 and C = 2 are west, B = 1 and D = 3 are east;
// A = 0 and B = 1 are north, C = 2 and D = 3 are south.
const isWest = (i) => i === 0 || i === 2;
const isNorth = (i) => i === 0 || i === 1;

// Try to move the goat to (nx, nz). Inside its own paddock the goat
// walks freely. Crossing into another paddock is only allowed
// through an open gate: crossing the x = 0 fence needs the
// centre-north–south gate open and the crossing point inside the
// 6 m gap, and likewise for z = 0. Otherwise the goat holds at the
// fence. Returns true if the move was allowed.
function tryMove(goat, paddocks, gates, nx, nz) {
  const bounds = paddocks[goat.paddock];
  const MARGIN = 0.5; // keep the goat's body off the fence line

  // Where would this step land?
  const next = paddockAt(paddocks, nx, nz);

  if (next === goat.paddock) {
    // Still in its own paddock, even right up against the fence.
    goat.group.position.x = nx;
    goat.group.position.z = nz;
    return true;
  }

  if (next === -1) {
    // Outside the pasture: hold at the outer fence.
    goat.group.position.x = clamp(nx, bounds.minX + MARGIN, bounds.maxX - MARGIN);
    goat.group.position.z = clamp(nz, bounds.minZ + MARGIN, bounds.maxZ - MARGIN);
    return false;
  }

  // A different paddock: check each fence line crossed.
  const crossedX = isWest(goat.paddock) !== isWest(next);
  const crossedZ = isNorth(goat.paddock) !== isNorth(next);
  let allowed = true;
  if (crossedX) allowed = allowed && gateOpen(gates, 'x') && Math.abs(nz) < GATE_PASS_HALF_WIDTH;
  if (crossedZ) allowed = allowed && gateOpen(gates, 'z') && Math.abs(nx) < GATE_PASS_HALF_WIDTH;

  if (allowed) {
    goat.group.position.x = nx;
    goat.group.position.z = nz;
    goat.paddock = next;
    return true;
  }

  // Gate shut: hold at the fence line of its own paddock.
  goat.group.position.x = clamp(nx, bounds.minX + MARGIN, bounds.maxX - MARGIN);
  goat.group.position.z = clamp(nz, bounds.minZ + MARGIN, bounds.maxZ - MARGIN);
  return false;
}

function createGoat(scene, paddocks, gates, paddockIndex, x, z) {
  const coat = COATS[Math.floor(Math.random() * COATS.length)];
  const { group, head, legs } = buildGoatMesh(coat);
  group.position.set(x, getHeight(x, z), z);
  group.rotation.y = randomInRange(0, Math.PI * 2);
  scene.add(group);

  return {
    group,
    head,
    legs,
    paddock: paddockIndex,
    state: 'idle',
    timer: randomInRange(1, 4),
    target: new THREE.Vector3(x, 0, z),
    heading: group.rotation.y,
    phase: randomInRange(0, Math.PI * 2), // leg-swing phase
    // Day 3: rumen health (0..100) and a methane index (0..100,
    // lower is better). The feed system moves these; the herd
    // starts healthy, on a rested pasture.
    health: 85,
    methane: 40,
  };
}

function updateGoat(goat, paddocks, gates, herderPos, herderPaddock, delta) {
  goat.timer -= delta;

  // Behaviour changes when the timer runs out: an idle goat picks
  // wander or graze, a grazing goat stands back up.
  if (goat.timer <= 0) {
    if (goat.state === 'idle') {
      goat.state = Math.random() < 0.5 ? 'wander' : 'graze';
      if (goat.state === 'wander') {
        const b = paddocks[goat.paddock];
        goat.target.set(
          randomInRange(b.minX + 4, b.maxX - 4),
          0,
          randomInRange(b.minZ + 4, b.maxZ - 4),
        );
      } else {
        goat.timer = randomInRange(4, 8);
      }
    } else if (goat.state === 'graze') {
      goat.state = 'idle';
      goat.timer = randomInRange(1, 4);
    }
  }

  let moving = false;
  let speed = 0;
  let targetX = goat.target.x;
  let targetZ = goat.target.z;

  if (goat.state === 'follow') {
    const dxH = herderPos.x - goat.group.position.x;
    const dzH = herderPos.z - goat.group.position.z;
    const distH = Math.hypot(dxH, dzH);
    if (distH > FOLLOW_GIVE_UP) {
      // Herder walked too far away: give up and go back to grazing life.
      goat.state = 'idle';
      goat.timer = randomInRange(1, 3);
    } else {
      // Head for the centre crossing first if the herder is in
      // another paddock — the fences only open at the gates.
      targetX = herderPos.x;
      targetZ = herderPos.z;
      if (goat.paddock !== herderPaddock) {
        const distToGate = Math.hypot(goat.group.position.x, goat.group.position.z);
        if (distToGate > GATE_WAYPOINT_DISTANCE) {
          targetX = 0;
          targetZ = 0;
        }
      }
      const dx = targetX - goat.group.position.x;
      const dz = targetZ - goat.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < ARRIVE_DISTANCE && goat.paddock === herderPaddock) {
        // Reached the herder: stop and look around.
        goat.state = 'idle';
        goat.timer = randomInRange(2, 5);
      } else {
        moving = true;
        speed = FOLLOW_SPEED;
      }
    }
  } else if (goat.state === 'wander') {
    const dx = targetX - goat.group.position.x;
    const dz = targetZ - goat.group.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.6) {
      goat.state = 'idle';
      goat.timer = randomInRange(2, 5);
    } else {
      moving = true;
      speed = WANDER_SPEED;
    }
  }
  // Graze and idle: standing still, head down for graze.

  if (moving) {
    const dx = targetX - goat.group.position.x;
    const dz = targetZ - goat.group.position.z;
    const dist = Math.hypot(dx, dz) || 1;
    const step = speed * delta;
    const nx = goat.group.position.x + (dx / dist) * step;
    const nz = goat.group.position.z + (dz / dist) * step;
    // Face where it is going, turning smoothly.
    const targetYaw = Math.atan2(-dz, dx);
    goat.heading = lerpAngle(goat.heading, targetYaw, delta * 6);
    goat.group.rotation.y = goat.heading;
    // Walk cycle: diagonal pairs of legs swing together.
    goat.phase += delta * speed * 4;
    const swing = Math.sin(goat.phase) * 0.45;
    goat.legs.frontLeft.rotation.z = swing;
    goat.legs.backRight.rotation.z = swing;
    goat.legs.frontRight.rotation.z = -swing;
    goat.legs.backLeft.rotation.z = -swing;
    tryMove(goat, paddocks, gates, nx, nz);
  } else {
    // Standing: legs ease back to neutral.
    for (const leg of Object.values(goat.legs)) {
      leg.rotation.z += (0 - leg.rotation.z) * Math.min(1, delta * 8);
    }
  }

  // Head: down to graze, up otherwise. A little side-to-side nibble
  // while grazing.
  const headTarget = goat.state === 'graze' ? -0.85 : 0;
  goat.head.rotation.z += (headTarget - goat.head.rotation.z) * Math.min(1, delta * 4);
  if (goat.state === 'graze') {
    goat.phase += delta * 2.5;
    goat.head.rotation.y = Math.sin(goat.phase) * 0.15;
  } else {
    goat.head.rotation.y += (0 - goat.head.rotation.y) * Math.min(1, delta * 4);
  }

  // Stay glued to the terrain.
  goat.group.position.y = getHeight(goat.group.position.x, goat.group.position.z);
}

export function createHerd(scene, paddocks, gates) {
  // Two goats in A, two in B, one in C, one in D.
  const spots = [0, 0, 1, 1, 2, 3];
  const goats = spots.map((paddockIndex) => {
    const b = paddocks[paddockIndex];
    const x = randomInRange(b.minX + 6, b.maxX - 6);
    const z = randomInRange(b.minZ + 6, b.maxZ - 6);
    return createGoat(scene, paddocks, gates, paddockIndex, x, z);
  });

  return {
    goats,
    // Add a young goat to the herd in one paddock. Used by the
    // market when the player buys. It starts healthy, at 80.
    addGoat(paddockIndex, x, z) {
      const goat = createGoat(scene, paddocks, gates, paddockIndex, x, z);
      goat.health = 80;
      goat.methane = 40;
      goats.push(goat);
      return goat;
    },
    // Take the goat nearest `position` (within maxDistance) out of
    // the herd and the scene. Used by the market when the player
    // sells. Returns the goat, or null when none is close enough.
    removeNearest(position, maxDistance) {
      let nearest = null;
      let nearestDist = maxDistance;
      for (const goat of goats) {
        const dist = Math.hypot(
          goat.group.position.x - position.x,
          goat.group.position.z - position.z,
        );
        if (dist < nearestDist) {
          nearest = goat;
          nearestDist = dist;
        }
      }
      if (!nearest) return null;
      scene.remove(nearest.group);
      goats.splice(goats.indexOf(nearest), 1);
      return nearest;
    },
    // Save-game snapshot: every goat's paddock, position and
    // rumen numbers. Coats are re-rolled on restore — the herd
    // is the same animals where it counts.
    snapshot() {
      return goats.map((goat) => ({
        paddock: goat.paddock,
        x: goat.group.position.x,
        z: goat.group.position.z,
        health: goat.health,
        methane: goat.methane,
      }));
    },
    restore(savedGoats) {
      for (const goat of goats) scene.remove(goat.group);
      goats.length = 0;
      for (const saved of savedGoats.slice(0, 10)) {
        const paddockIndex = Math.min(Math.max(saved.paddock ?? 0, 0), paddocks.length - 1);
        const goat = createGoat(scene, paddocks, gates, paddockIndex, saved.x ?? 0, saved.z ?? 0);
        goat.health = saved.health ?? 85;
        goat.methane = saved.methane ?? 40;
        goats.push(goat);
      }
    },
    // Call the herd: every goat close enough to the herder starts
    // following. Goats further away carry on with their own day.
    call(position) {
      for (const goat of goats) {
        const dx = goat.group.position.x - position.x;
        const dz = goat.group.position.z - position.z;
        if (Math.hypot(dx, dz) <= CALL_RADIUS) {
          goat.state = 'follow';
          goat.timer = 0;
        }
      }
    },
    update(deltaSeconds, herderPos) {
      const herderPaddock = paddockAt(paddocks, herderPos.x, herderPos.z);
      for (const goat of goats) {
        updateGoat(goat, paddocks, gates, herderPos, herderPaddock, deltaSeconds);
      }
    },
  };
}
