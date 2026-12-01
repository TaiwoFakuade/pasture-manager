import * as THREE from 'three';
import { getHeight, PASTURE_HALF } from './terrain.js';

// Four fenced paddocks for Pasture Manager.
//
// The 120 m pasture is divided into quadrants by two cross fences,
// with an outer fence around the whole field. Each cross fence has a
// gate gap at the centre crossing, and the south outer fence has a
// gate gap for the farm entrance. Gates are just gaps for now —
// opening and closing them is a Day 4 job.
//
// A fence run is a list of wooden posts (every ~4 m) with two
// horizontal rails between each pair of posts. Every post and rail
// sits on the terrain, so fences follow the hills.

const POST_SPACING = 4;
const POST_HEIGHT = 1.25;
const RAIL_HEIGHTS = [0.55, 1.0];
const GATE_WIDTH = 6;

const postMaterial = new THREE.MeshStandardMaterial({
  color: 0x6b4a2f,
  flatShading: true,
  roughness: 1.0,
});
const railMaterial = new THREE.MeshStandardMaterial({
  color: 0x8a6238,
  flatShading: true,
  roughness: 1.0,
});

// A sign board texture, drawn on a canvas. One per paddock so the
// player can tell them apart later when grass and health differ.
function makeSignTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#5d3d22';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 118);
  ctx.fillStyle = '#fdf6e3';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// One fence post: a box standing on the terrain at (x, z).
function addPost(group, x, z) {
  const post = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, POST_HEIGHT, 0.16),
    postMaterial,
  );
  post.position.set(x, getHeight(x, z) + POST_HEIGHT / 2, z);
  post.castShadow = true;
  post.receiveShadow = true;
  group.add(post);
  return post;
}

// One rail between two points. The box is built with its length along
// Z, then lookAt() points it from a to b, so rails follow slopes.
function addRail(group, ax, az, bx, bz, height) {
  const a = new THREE.Vector3(ax, getHeight(ax, az) + height, az);
  const b = new THREE.Vector3(bx, getHeight(bx, bz) + height, bz);
  const length = a.distanceTo(b);
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.09, length),
    railMaterial,
  );
  rail.position.copy(a).add(b).multiplyScalar(0.5);
  rail.lookAt(b);
  rail.castShadow = true;
  rail.receiveShadow = true;
  group.add(rail);
}

// A straight fence run from (x1, z1) to (x2, z2). `gaps` is a list
// of { centre, width } measured in metres along the run — each gap
// leaves an opening with no posts or rails.
function addFenceRun(group, x1, z1, x2, z2, gaps = []) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const runLength = Math.sqrt(dx * dx + dz * dz);
  const dirX = dx / runLength;
  const dirZ = dz / runLength;

  // Split the run into solid stretches between the gaps.
  const stretches = [];
  let cursor = 0;
  const sortedGaps = [...gaps].sort((a, b) => a.centre - b.centre);
  for (const gap of sortedGaps) {
    stretches.push([cursor, gap.centre - gap.width / 2]);
    cursor = gap.centre + gap.width / 2;
  }
  stretches.push([cursor, runLength]);

  const pointAt = (distance) => ({
    x: x1 + dirX * distance,
    z: z1 + dirZ * distance,
  });

  for (const [start, end] of stretches) {
    if (end - start < 0.5) continue; // gap ate the whole stretch
    const intervals = Math.max(1, Math.round((end - start) / POST_SPACING));
    const step = (end - start) / intervals;
    let previous = null;
    for (let i = 0; i <= intervals; i++) {
      const point = pointAt(start + i * step);
      addPost(group, point.x, point.z);
      if (previous) {
        for (const height of RAIL_HEIGHTS) {
          addRail(group, previous.x, previous.z, point.x, point.z, height);
        }
      }
      previous = point;
    }
  }
}

// A sign board on two short posts, facing the centre of the pasture.
function addSign(group, x, z, text) {
  const sign = new THREE.Group();
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.2),
    new THREE.MeshStandardMaterial({
      map: makeSignTexture(text),
      side: THREE.DoubleSide,
      roughness: 0.9,
    }),
  );
  board.position.y = 1.7;
  board.castShadow = true;
  sign.add(board);

  for (const offset of [-0.9, 0.9]) {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.2, 0.12),
      postMaterial,
    );
    leg.position.set(offset, 0.6, 0);
    leg.castShadow = true;
    sign.add(leg);
  }

  const groundY = getHeight(x, z);
  sign.position.set(x, groundY, z);
  sign.lookAt(0, groundY, 0); // face the centre crossing
  group.add(sign);
}

export function createPaddocks(scene) {
  const group = new THREE.Group();
  const H = PASTURE_HALF;

  // Outer fence, with the farm-entrance gate on the south side.
  addFenceRun(group, -H, -H, H, -H); // north
  addFenceRun(group, -H, H, H, H, [{ centre: H, width: GATE_WIDTH }]); // south
  addFenceRun(group, -H, -H, -H, H); // west
  addFenceRun(group, H, -H, H, H); // east

  // Cross fences, each with a gate gap at the centre crossing.
  addFenceRun(group, 0, -H, 0, H, [{ centre: H, width: GATE_WIDTH }]);
  addFenceRun(group, -H, 0, H, 0, [{ centre: H, width: GATE_WIDTH }]);

  // One sign per paddock, near its centre.
  addSign(group, -30, -30, 'Paddock A');
  addSign(group, 30, -30, 'Paddock B');
  addSign(group, -30, 30, 'Paddock C');
  addSign(group, 30, 30, 'Paddock D');

  scene.add(group);

  // Bounds for the grass and goat systems on later days.
  return {
    paddocks: [
      { name: 'A', minX: -H, maxX: 0, minZ: -H, maxZ: 0 },
      { name: 'B', minX: 0, maxX: H, minZ: -H, maxZ: 0 },
      { name: 'C', minX: -H, maxX: 0, minZ: 0, maxZ: H },
      { name: 'D', minX: 0, maxX: H, minZ: 0, maxZ: H },
    ],
  };
}
