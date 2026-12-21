import * as THREE from 'three';

// Sky for Pasture Manager: a warm sun, soft hemisphere light, pale
// blue background with haze, and a few slow-drifting low-poly clouds.
// The sun casts the shadows that make the low-poly terrain readable.

const SKY_COLOR = 0xbfd9ff;
const FOG_COLOR = 0xcfd9e8;

// A cloud is a small cluster of flattened white spheres, merged into
// one group so it can drift as a single object.
function makeCloud() {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
  });

  // Puffs are placed relative to the cloud centre, so each cloud has
  // its own lumpy shape.
  const puffs = [
    [0, 0, 0, 4.5],
    [4, -0.6, 0.5, 3.2],
    [-4, -0.5, -0.5, 3.4],
    [1.5, 0.8, -1, 2.6],
    [-2, 0.6, 1, 2.4],
  ];

  for (const [x, y, z, r] of puffs) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 5), material);
    puff.position.set(x, y, z);
    puff.scale.y = 0.55; // flatten: clouds are wide, not tall
    group.add(puff);
  }

  return group;
}

export function createSky(scene) {
  scene.background = new THREE.Color(SKY_COLOR);
  // Haze hides the far edge of the pasture so the world feels bigger.
  scene.fog = new THREE.Fog(FOG_COLOR, 120, 260);

  // Sun: warm directional light, the only shadow caster.
  const sun = new THREE.DirectionalLight(0xfff2d9, 2.2);
  sun.position.set(60, 80, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // The shadow camera must cover the whole 120 m pasture.
  sun.shadow.camera.left = -75;
  sun.shadow.camera.right = 75;
  sun.shadow.camera.top = 75;
  sun.shadow.camera.bottom = -75;
  sun.shadow.camera.far = 220;
  sun.shadow.bias = -0.0005; // keeps shadow edges from shimmering
  scene.add(sun);

  // Hemisphere light: blue sky above, green ground below. This is
  // what fills in the shadows so they are soft, not black.
  const skyLight = new THREE.HemisphereLight(0xbfd9ff, 0x6a8f4f, 1.1);
  scene.add(skyLight);

  // Six clouds at different heights and speeds.
  const clouds = [];
  const cloudSpots = [
    [-70, 42, -50, 1.2],
    [20, 48, -70, 1.5],
    [70, 40, -20, 1.0],
    [-40, 46, 60, 1.3],
    [55, 52, 55, 1.1],
    [0, 44, 10, 0.9],
  ];
  for (const [x, y, z, scale] of cloudSpots) {
    const cloud = makeCloud();
    cloud.position.set(x, y, z);
    cloud.scale.setScalar(scale);
    scene.add(cloud);
    clouds.push(cloud);
  }

  return { clouds, sun };
}

// Clouds drift slowly east and wrap around when they leave the area.
export function updateSky({ clouds }, deltaSeconds) {
  for (const cloud of clouds) {
    cloud.position.x += deltaSeconds * 1.2;
    if (cloud.position.x > 110) {
      cloud.position.x = -110;
    }
  }
}
