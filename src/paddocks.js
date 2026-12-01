import * as THREE from 'three';
import { getHeight, PASTURE_HALF } from './terrain.js';

// Four fenced paddocks for Pasture Manager.
//
// The 120 m pasture is divided into quadrants by two cross fences,
// with an outer fence around the whole field. Each cross fence has a
// gate gap at the centre crossing, and the south outer fence has a
// gate gap for the farm entrance. Each gap has a real wooden gate,
// hinged at one end: the herder opens and closes it with E, and
// goats can only cross between paddocks through an open gate.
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

// --- Gates ------------------------------------------------------------
// Each fence gap has a wooden gate, hinged at one end, that swings
// open and shut. The two centre gates are the ones that matter for
// moving goats between paddocks; the south gate is the farm entrance.
// A gate is a group whose origin is the hinge post: the panel is
// built along local +Z and the whole group rotates about Y to open.

const GATE_LENGTH = 5.8;
const GATE_SWING = 1.8; // radians the gate swings when opened

const gateMaterial = new THREE.MeshStandardMaterial({
  color: 0x7a5a34,
  flatShading: true,
  roughness: 1.0,
});

// The gate panel: two horizontal rails and three vertical slats,
// built along local +Z from the hinge, so the panel is GATE_LENGTH
// long when shut.
function makeGatePanel() {
  const panel = new THREE.Group();
  for (const height of [0.45, 0.9]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, GATE_LENGTH),
      gateMaterial,
    );
    rail.position.set(0, height, GATE_LENGTH / 2);
    rail.castShadow = true;
    panel.add(rail);
  }
  for (const along of [0.9, 2.9, 4.9]) {
    const slat = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.0, 0.08),
      gateMaterial,
    );
    slat.position.set(0, 0.5, along);
    slat.castShadow = true;
    panel.add(slat);
  }
  return panel;
}

// One gate: a hinge post plus a panel that swings around it.
// `closedAngle` is the group's Y rotation when shut (panel lying
// along the fence line); `openAngle` is the rotation when open.
// `axis` tells the goats which fence line this gate guards: 'x'
// for the x = 0 fence, 'z' for the z = 0 fence, 'outer' for the
// farm entrance, which no paddock crossing uses.
function addGate(group, id, name, hingeX, hingeZ, closedAngle, openAngle, axis) {
  const gate = new THREE.Group();
  gate.position.set(hingeX, getHeight(hingeX, hingeZ), hingeZ);
  gate.rotation.y = closedAngle;

  const hingePost = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 1.35, 0.18),
    postMaterial,
  );
  hingePost.position.y = 0.675;
  hingePost.castShadow = true;
  gate.add(hingePost);

  gate.add(makeGatePanel());
  group.add(gate);

  return {
    id,
    name,
    axis,
    x: hingeX,
    z: hingeZ,
    group: gate,
    open: false,
    angle: closedAngle,
    closedAngle,
    openAngle,
  };
}

// Flip a gate open or shut. The swing itself is animated by
// updateGates() each frame.
export function toggleGate(gate) {
  gate.open = !gate.open;
}

// Ease every gate toward its target angle so the swing looks like
// a swing, not a snap.
export function updateGates(gates, deltaSeconds) {
  for (const gate of gates) {
    const target = gate.open ? gate.openAngle : gate.closedAngle;
    gate.angle += (target - gate.angle) * Math.min(1, deltaSeconds * 5);
    gate.group.rotation.y = gate.angle;
  }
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

  // One gate per gap. The centre gates guard the two cross fences;
  // the south gate is the farm entrance.
  const gates = [
    // Centre gate on the north–south fence (x = 0): panel along z.
    addGate(group, 'centre-ns', 'Centre gate (north–south)', 0, -3, 0, GATE_SWING, 'x'),
    // Centre gate on the east–west fence (z = 0): panel along x.
    addGate(group, 'centre-ew', 'Centre gate (east–west)', -3, 0, Math.PI / 2, Math.PI / 2 - GATE_SWING, 'z'),
    // Farm entrance on the south fence: panel along x.
    addGate(group, 'south', 'Farm entrance', -3, H, Math.PI / 2, Math.PI / 2 + GATE_SWING, 'outer'),
  ];

  scene.add(group);

  // Bounds for the grass and goat systems, plus the gates the herder
  // opens and the goats cross through.
  return {
    paddocks: [
      { name: 'A', minX: -H, maxX: 0, minZ: -H, maxZ: 0 },
      { name: 'B', minX: 0, maxX: H, minZ: -H, maxZ: 0 },
      { name: 'C', minX: -H, maxX: 0, minZ: 0, maxZ: H },
      { name: 'D', minX: 0, maxX: H, minZ: 0, maxZ: H },
    ],
    gates,
  };
}
