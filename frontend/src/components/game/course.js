// Game mode course: rings to fly through in order, plus obstacles to avoid.
// World axes match the simulator: +Z is forward from the pad, +Y is up, and
// the drone's right (facing +Z) is -X. The course is a corridor heading down +Z.

export const RING_RADIUS = 3.2;      // inner radius of each ring (m)
export const DRONE_RADIUS = 0.7;     // collision size of the drone

// Difficulty presets. passRadius is how close to a ring's centre counts as
// flying through it (the ring itself is RING_RADIUS); towers/mines are how
// many to place between each pair of rings (a random count in [min, max]).
export const DIFFICULTIES = {
  easy: { label: 'Easy', lives: 5, passRadius: 4.2, towers: [0, 1], mines: [0, 1] },
  normal: { label: 'Normal', lives: 3, passRadius: 3.4, towers: [1, 1], mines: [1, 2] },
  hard: { label: 'Hard', lives: 2, passRadius: 2.7, towers: [1, 2], mines: [2, 3] },
};
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];
export const RING_POINTS = 100;
export const CRASH_PENALTY = 50;
export const INVULNERABLE_MS = 2000; // grace period after a crash

export const RINGS = [
  { x: 0, y: 4, z: 20 },
  { x: 6, y: 4, z: 40 },
  { x: 6, y: 7, z: 60 },
  { x: -4, y: 5, z: 80 },
  { x: -12, y: 4.5, z: 100 },
  { x: -12, y: 8, z: 120 },
  { x: 0, y: 10, z: 140 },
  { x: 10, y: 6, z: 160 },
  { x: 10, y: 4, z: 180 },
  { x: 0, y: 4, z: 200 },
];

// Where the drone takes off (the home pad, at hover height)
const START = { x: 0, y: 2, z: 0 };

// No obstacle may sit in the last APPROACH metres in front of a ring, nor
// closer than CLEAR_MARGIN (plus sizes) to a ring, so every ring stays fair.
const APPROACH = 12;
const CLEAR_MARGIN = 2.5;
const MAX_X = 28; // stay inside the cleared corridor

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Horizontal distance from point (px, pz) to the segment a-b. */
function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/**
 * The lanes a pilot uses to line up for ring i: the last stretch of the
 * straight line from the previous ring, and a straight-on run along +Z
 * (the drone only moves along the axes, so pilots often line up that way).
 */
function approachLanes(i) {
  const ring = RINGS[i];
  const prev = i === 0 ? START : RINGS[i - 1];
  const dx = ring.x - prev.x, dz = ring.z - prev.z;
  const t = Math.min(1, APPROACH / (Math.hypot(dx, dz) || 1));
  return [
    [ring.x - dx * t, ring.z - dz * t, ring.x, ring.z],
    [ring.x, ring.z - APPROACH, ring.x, ring.z],
  ];
}

/** True when an obstacle of this radius at (x, z) leaves every ring fair. */
export function isClearOfRings(x, z, radius) {
  for (let i = 0; i < RINGS.length; i++) {
    const ring = RINGS[i];
    if (Math.hypot(x - ring.x, z - ring.z) < RING_RADIUS + radius + CLEAR_MARGIN) return false;
    for (const [ax, az, bx, bz] of approachLanes(i)) {
      if (distToSegment(x, z, ax, az, bx, bz) < radius + DRONE_RADIUS + CLEAR_MARGIN) return false;
    }
  }
  return true;
}

/**
 * A fresh random set of obstacles: striped towers and floating mines between
 * each pair of rings, how many depending on the difficulty. Positions that
 * would crowd a ring or its approach are rejected and re-rolled.
 */
export function generateLayout(difficulty = 'normal', seed = Math.floor(Math.random() * 2 ** 31)) {
  const preset = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
  const rand = mulberry32(seed);
  const count = ([min, max]) => min + Math.floor(rand() * (max - min + 1));
  const towers = [];
  const mines = [];
  const spacedOut = (x, z, radius) =>
    [...towers, ...mines].every((o) => Math.hypot(x - o.x, z - o.z) > radius + o.radius + 2);

  for (let i = 1; i < RINGS.length; i++) {
    const a = RINGS[i - 1];
    const b = RINGS[i];

    const towerCount = count(preset.towers);
    for (let n = 0; n < towerCount; n++) for (let tries = 0; tries < 40; tries++) {
      const f = 0.2 + rand() * 0.6;
      const offset = (rand() < 0.5 ? -1 : 1) * (3 + rand() * 9);
      const radius = 1.2 + rand() * 0.5;
      const x = a.x + (b.x - a.x) * f + offset;
      const z = a.z + (b.z - a.z) * f;
      if (Math.abs(x) > MAX_X || !isClearOfRings(x, z, radius) || !spacedOut(x, z, radius)) continue;
      towers.push({ x, z, radius, height: 14 + rand() * 12 });
      break;
    }

    const mineCount = count(preset.mines);
    for (let m = 0; m < mineCount; m++) {
      for (let tries = 0; tries < 40; tries++) {
        const f = 0.15 + rand() * 0.7;
        const radius = 0.9;
        const x = a.x + (b.x - a.x) * f + (rand() * 2 - 1) * 6;
        const z = a.z + (b.z - a.z) * f;
        if (Math.abs(x) > MAX_X || !isClearOfRings(x, z, radius) || !spacedOut(x, z, radius)) continue;
        const pathY = a.y + (b.y - a.y) * f;
        mines.push({
          x, z, radius,
          baseY: Math.max(2.6, pathY + (rand() * 2 - 1) * 1.5),
          amp: 0.8 + rand() * 1.0,
          speed: 0.7 + rand() * 0.8,
          phase: rand() * Math.PI * 2,
        });
        break;
      }
    }
  }
  return { seed, difficulty, towers, mines };
}

/** Height of a mine at time t (seconds). Shared by rendering and collisions. */
export function mineY(mine, t) {
  return mine.baseY + Math.sin(t * mine.speed + mine.phase) * mine.amp;
}

/** Clock shared by the 3D scene and the game logic so mines line up. */
export function gameClock() {
  return performance.now() / 1000;
}

/** True when (x, z) lies in the cleared corridor where the course runs. */
export function inCourseCorridor(x, z) {
  return Math.abs(x) < 32 && z > -15 && z < 215;
}
