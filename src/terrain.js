import * as THREE from 'three';

// Low-poly pasture terrain for Pasture Manager.
//
// The pasture is a 120 m x 120 m plane whose vertices are lifted by a
// deterministic height function, so the same (x, z) always gives the
// same height. Fences, goats and everything else that stands on the
// ground ask getHeight() for their y position instead of guessing.
//
// The centre crossing (where the paddock gates meet) and the south
// farm entrance are flattened, so gates sit level and the herder
// crosses on flat ground.

export const PASTURE_SIZE = 120;
export const PASTURE_HALF = PASTURE_SIZE / 2;

// Clamp helper: smoothstep(0, 18, d) is 0 at d = 0 and 1 at d = 18,
// easing smoothly between the two.
function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Deterministic "random" value from a position, in the range 0..1.
// Same input always gives the same output, so the grass patchiness
// never changes between page loads.
function hash2(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// Ground height in metres at a point on the pasture. Gentle rolling
// hills: two low-frequency sine waves plus a smaller ripple.
export function getHeight(x, z) {
  const hills =
    Math.sin(x * 0.045) * Math.cos(z * 0.04) * 1.6 +
    Math.sin((x + z) * 0.02) * 1.1 +
    Math.cos(z * 0.075 + 1.3) * 0.5;

  // Flatten near the centre crossing (gates) ...
  const fromCentre = Math.sqrt(x * x + z * z);
  const centreFlat = smoothstep(0, 18, fromCentre);
  // ... and near the south entrance gate.
  const fromGate = Math.sqrt(x * x + (z - PASTURE_HALF) ** 2);
  const gateFlat = smoothstep(0, 12, fromGate);

  return hills * centreFlat * gateFlat;
}

// Colour of one terrain vertex. Higher ground is drier and yellower;
// lower ground is lusher green. A patchy hash adds variation so the
// pasture does not look like a flat green sheet.
function vertexColor(x, z, y, target) {
  // 0 = lush low ground, 1 = dry high ground.
  const dryness = Math.min(1, Math.max(0, (y + 0.4) / 2.6));
  const patch = hash2(Math.floor(x / 3), Math.floor(z / 3));

  const lush = new THREE.Color(0x4d8a3d);
  const dry = new THREE.Color(0x8aa84f);
  target.copy(lush).lerp(dry, dryness);

  // Patchiness: darken or lighten each 3 m patch a little.
  const shade = 0.88 + patch * 0.2;
  target.multiplyScalar(shade);
  return target;
}

export function createTerrain() {
  const segments = 64;
  const geometry = new THREE.PlaneGeometry(
    PASTURE_SIZE,
    PASTURE_SIZE,
    segments,
    segments,
  );
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const y = getHeight(x, z);
    positions.setY(i, y);

    vertexColor(x, z, y, color);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  // flatShading is what makes it look low-poly: each triangle gets
  // one flat colour instead of a smooth gradient.
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1.0,
    metalness: 0.0,
  });

  const terrain = new THREE.Mesh(geometry, material);
  terrain.receiveShadow = true;
  return terrain;
}
