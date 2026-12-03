import * as THREE from 'three';
import { getHeight } from './terrain.js';

// Grass for Pasture Manager.
//
// Each paddock has a grass level from 0 (eaten bare) to 1 (full).
// Grazing goats eat it down; left alone, it regrows. That is the
// whole rotation puzzle: a paddock grazed flat needs rest, so the
// herd has to move on before the grass — and the goats — run out.
//
// The grass is drawn as instanced tufts, one batch for the whole
// pasture. Each tuft belongs to a paddock, so its height and colour
// follow that paddock's level: tall and green when the grass is
// full, short and straw-coloured when it is eaten down.

const TUFTS_PER_PADDOCK = 160;
const REGROW_PER_SECOND = 0.008; // ~2 minutes from bare to full
const EATEN_PER_GRAZING_GOAT = 0.02; // per second, per grazing goat
const MARGIN = 4; // keep tufts off the fence lines

// Deterministic "random" value from a position, in the range 0..1.
// Same input always gives the same output, so the tufts never move
// between page loads.
function hash2(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

const lush = new THREE.Color(0x4d8a3d);
const straw = new THREE.Color(0xa8a05a);
const tuftColor = new THREE.Color();

export function createGrass(scene, paddocks) {
  const total = TUFTS_PER_PADDOCK * paddocks.length;
  const geometry = new THREE.ConeGeometry(0.16, 0.8, 4);
  geometry.translate(0, 0.4, 0); // pivot at the base, so scaling grows it up
  const material = new THREE.MeshStandardMaterial({
    flatShading: true,
    roughness: 1.0,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, total);
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  // One fixed spot per tuft, scattered inside its paddock with a
  // per-tuft size variation. Positions never change; only the scale
  // and colour move with the grass level.
  const tufts = [];
  for (let p = 0; p < paddocks.length; p++) {
    const bounds = paddocks[p];
    for (let i = 0; i < TUFTS_PER_PADDOCK; i++) {
      const x = bounds.minX + MARGIN + hash2(i * 3.1, p * 7.7) * (bounds.maxX - bounds.minX - MARGIN * 2);
      const z = bounds.minZ + MARGIN + hash2(i * 5.3, p * 11.1) * (bounds.maxZ - bounds.minZ - MARGIN * 2);
      tufts.push({
        paddock: p,
        x,
        z,
        y: getHeight(x, z),
        size: 0.7 + hash2(i * 9.2, p * 3.3) * 0.7,
        sway: hash2(i * 1.7, p * 5.9) * Math.PI * 2,
      });
    }
  }

  scene.add(mesh);

  const grass = {
    // Every paddock starts full: the herd arrives to a rested pasture.
    levels: paddocks.map(() => 1),
    update(deltaSeconds, goats) {
      // Grazing goats eat the grass under them.
      for (const goat of goats) {
        if (goat.state === 'graze') {
          const level = grass.levels[goat.paddock];
          grass.levels[goat.paddock] = Math.max(0, level - EATEN_PER_GRAZING_GOAT * deltaSeconds);
        }
      }
      // Every paddock regrows, grazed or not — rest is what brings
      // a flat paddock back.
      for (let p = 0; p < grass.levels.length; p++) {
        grass.levels[p] = Math.min(1, grass.levels[p] + REGROW_PER_SECOND * deltaSeconds);
      }

      // Redraw the tufts: height and colour follow the level.
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const scale = new THREE.Vector3();
      const rotation = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < tufts.length; i++) {
        const tuft = tufts[i];
        const level = grass.levels[tuft.paddock];
        const height = 0.2 + level * 0.8;
        position.set(tuft.x, tuft.y, tuft.z);
        rotation.setFromAxisAngle(up, tuft.sway);
        scale.set(tuft.size, tuft.size * height, tuft.size);
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(i, matrix);
        tuftColor.copy(straw).lerp(lush, level);
        mesh.setColorAt(i, tuftColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };

  return grass;
}
