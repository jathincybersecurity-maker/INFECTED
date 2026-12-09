// Abandoned Town — map data shared by client (rendering/collision) and server (validation/bots/objectives).
import type { ObjectiveType } from './types';
import type { ItemId } from './config';

export type Side = 'n' | 's' | 'e' | 'w';
export interface Building { id: string; name: string; kind: 'house' | 'hospital' | 'grocery' | 'police' | 'garage' | 'tunnel'; x: number; z: number; w: number; d: number; h: number; doors: Side[]; color: string; roof: string }
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number; h: number }
export interface Prop { kind: 'car' | 'dumpster' | 'crate' | 'bus' | 'barrier'; x: number; z: number; w: number; d: number; h: number; ry?: number; color?: string }

export const MAP_HALF = 62;
export const WALL_T = 0.5;
export const DOOR_W = 3.4;
export const PLAYER_R = 0.45;

export const BUILDINGS: Building[] = [
  { id: 'hospital', name: 'St. Mercy Hospital', kind: 'hospital', x: -34, z: -32, w: 24, d: 16, h: 6, doors: ['s', 'e'], color: '#b9b4a6', roof: '#5a5d61' },
  { id: 'police', name: 'Police Station', kind: 'police', x: 32, z: -34, w: 18, d: 14, h: 5, doors: ['s', 'w'], color: '#6f7d90', roof: '#3b4149' },
  { id: 'grocery', name: 'Grocery Store', kind: 'grocery', x: 30, z: -13, w: 16, d: 10, h: 4.5, doors: ['s', 'n'], color: '#a3866a', roof: '#4d3b2d' },
  { id: 'garage', name: 'Garage', kind: 'garage', x: 32, z: 30, w: 16, d: 12, h: 5, doors: ['n', 'w'], color: '#7a6f5c', roof: '#383430' },
  { id: 'house1', name: 'Blue House', kind: 'house', x: -14, z: -14, w: 9, d: 8, h: 4, doors: ['s'], color: '#5f7a8f', roof: '#6b2f2a' },
  { id: 'house2', name: 'Yellow House', kind: 'house', x: -14, z: 16, w: 9, d: 8, h: 4, doors: ['n', 'e'], color: '#b8a55b', roof: '#4a3a2a' },
  { id: 'house3', name: 'Red House', kind: 'house', x: 12, z: -40, w: 8, d: 8, h: 4, doors: ['s'], color: '#8a4b43', roof: '#2f2f33' },
  { id: 'house4', name: 'Green House', kind: 'house', x: 12, z: 18, w: 8, d: 9, h: 4, doors: ['n', 'w'], color: '#5d7a55', roof: '#3d2d25' },
  { id: 'house5', name: 'Old Cottage', kind: 'house', x: 14, z: 44, w: 9, d: 8, h: 4, doors: ['n'], color: '#8d8173', roof: '#40302a' },
  { id: 'house6', name: 'Grey House', kind: 'house', x: -40, z: -8, w: 8, d: 8, h: 4, doors: ['e'], color: '#7d7d7d', roof: '#28282d' },
  // Underground tunnel: long low corridor, entrances at both ends (n/s)
  { id: 'tunnel', name: 'Underground Tunnel', kind: 'tunnel', x: -52, z: 30, w: 5, d: 34, h: 3, doors: ['n', 's'], color: '#3c3f3a', roof: '#2a2c29' },
];

export const PROPS: Prop[] = [
  { kind: 'car', x: -6, z: -3, w: 2, d: 4.2, h: 1.5, ry: 0.2, color: '#5c2b2b' },
  { kind: 'car', x: 18, z: 2.5, w: 4.2, d: 2, h: 1.5, color: '#2f4a5c' },
  { kind: 'car', x: 3, z: 25, w: 2, d: 4.2, h: 1.5, ry: -0.1, color: '#666' },
  { kind: 'bus', x: -25, z: 2.5, w: 10, d: 2.8, h: 3, color: '#a68a2a' },
  { kind: 'dumpster', x: 21, z: -9, w: 2.4, d: 1.4, h: 1.5, color: '#2d4d33' },
  { kind: 'dumpster', x: -22, z: -26, w: 2.4, d: 1.4, h: 1.5, color: '#2d4d33' },
  { kind: 'dumpster', x: 24, z: 22, w: 1.4, d: 2.4, h: 1.5, color: '#2d4d33' },
  { kind: 'crate', x: 40, z: 20, w: 1.5, d: 1.5, h: 1.5 },
  { kind: 'crate', x: 42, z: 21.5, w: 1.5, d: 1.5, h: 1.5 },
  { kind: 'crate', x: -30, z: -20, w: 1.5, d: 1.5, h: 1.2 },
  { kind: 'crate', x: 6, z: -22, w: 1.5, d: 1.5, h: 1.2 },
  { kind: 'barrier', x: 0, z: -48, w: 8, d: 0.8, h: 1.1 },
  { kind: 'barrier', x: -46, z: 0, w: 0.8, d: 6, h: 1.1 },
];

// Park: trees + bushes (bushes are walk-through hiding spots)
export const PARK = { x: -28, z: 34, w: 30, d: 22 };
export const TREES: [number, number][] = [
  [-38, 26], [-33, 40], [-24, 28], [-18, 42], [-28, 44], [-40, 38], [-20, 33],
  [44, -50], [50, -46], [-56, -50], [-50, -40], [55, 45], [5, 52], [-4, 56], [48, 10], [56, 14], [-58, 8],
];
export const BUSHES: [number, number][] = [
  [-35, 32], [-30, 30], [-26, 38], [-22, 36], [-36, 44], [-15, 30], [-44, 30],
  [-6, -30], [8, -10], [22, -24], [42, -22], [-26, -12], [6, 34], [28, 44], [44, 36], [-2, 44], [-46, -22],
];
export const LAMPS: [number, number][] = [[-20, -6], [0, -20], [20, 6], [-6, 20], [40, -6], [-40, 6], [6, 40], [-6, -40], [6, 6]];

// Escape zone at the end of the east road, behind a security gate.
export const ESCAPE_ZONE = { x: 56, z: 0, w: 8, d: 10 };
export const ESCAPE_GATE: Box = { minX: 51, maxX: 52, minZ: -5, maxZ: 5, h: 3 };

export const SPAWNS: [number, number][] = [
  [0, 0], [3, 2], [-3, 2], [3, -3], [-3, -3], [6, 0], [-6, 0], [0, 6], [0, -6], [5, 5],
];

/** Candidate positions for each objective type. Each round picks random locations. */
export const OBJECTIVE_DEFS: Record<ObjectiveType, { title: string; count: number; seconds: number; label: string; spots: [number, number][] }> = {
  power: { title: 'Restore electricity', count: 2, seconds: 5, label: 'Fuse box', spots: [[-42, -36], [36, -38], [38, 33], [-12, -16], [26, -14]] },
  keys: { title: 'Find the missing keys', count: 1, seconds: 2, label: 'Keys', spots: [[-15, 18], [12, -41], [14, 45], [-41, -9], [-52, 30], [11, 19]] },
  radio: { title: 'Activate emergency radio', count: 1, seconds: 7, label: 'Radio', spots: [[28, -36], [-28, -30], [12, 16], [-14, -12]] },
  fuel: { title: 'Collect fuel containers', count: 3, seconds: 2, label: 'Fuel can', spots: [[-52, 20], [-52, 42], [22, 28], [36, 28], [-30, 36], [44, 20], [30, -11], [-34, -28], [16, 46]] },
  comms: { title: 'Repair communication equipment', count: 2, seconds: 5, label: 'Antenna relay', spots: [[30, -32], [-20, 44], [46, -16], [-38, -34], [8, -46]] },
  gate: { title: 'Unlock the security gate', count: 1, seconds: 6, label: 'Gate panel', spots: [[48, -7], [48, 7]] },
  vehicle: { title: 'Activate the escape vehicle', count: 1, seconds: 6, label: 'Ignition', spots: [[30, 32], [34, 27]] },
};
export const OBJECTIVE_POOL = Object.keys(OBJECTIVE_DEFS) as ObjectiveType[];

export const PICKUP_SPOTS: { item: ItemId; pos: [number, number] }[] = [
  { item: 'stun', pos: [32, -30] }, { item: 'stun', pos: [-14, 15] }, { item: 'stun', pos: [36, 32] },
  { item: 'medkit', pos: [-36, -30] }, { item: 'medkit', pos: [-30, -34] }, { item: 'medkit', pos: [12, 20] },
  { item: 'detector', pos: [28, -38] }, { item: 'detector', pos: [-52, 34] }, { item: 'detector', pos: [32, -14] },
  { item: 'stun', pos: [-40, -6] },
];

/** Generate wall boxes for a hollow building with door gaps. */
export function buildingWalls(b: Building): Box[] {
  const out: Box[] = [];
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, t = WALL_T;
  const horiz = (z: number, door: boolean) => {
    if (!door) { out.push({ minX: x0, maxX: x1, minZ: z - t / 2, maxZ: z + t / 2, h: b.h }); return; }
    const g0 = b.x - DOOR_W / 2, g1 = b.x + DOOR_W / 2;
    out.push({ minX: x0, maxX: g0, minZ: z - t / 2, maxZ: z + t / 2, h: b.h });
    out.push({ minX: g1, maxX: x1, minZ: z - t / 2, maxZ: z + t / 2, h: b.h });
  };
  const vert = (x: number, door: boolean) => {
    if (!door) { out.push({ minX: x - t / 2, maxX: x + t / 2, minZ: z0, maxZ: z1, h: b.h }); return; }
    const g0 = b.z - DOOR_W / 2, g1 = b.z + DOOR_W / 2;
    out.push({ minX: x - t / 2, maxX: x + t / 2, minZ: z0, maxZ: g0, h: b.h });
    out.push({ minX: x - t / 2, maxX: x + t / 2, minZ: g1, maxZ: z1, h: b.h });
  };
  horiz(z0, b.doors.includes('n'));
  horiz(z1, b.doors.includes('s'));
  vert(x0, b.doors.includes('w'));
  vert(x1, b.doors.includes('e'));
  return out;
}

const propBox = (p: Prop): Box => {
  const rot = p.ry && Math.abs(Math.sin(p.ry)) > 0.7;
  const w = rot ? p.d : p.w, d = rot ? p.w : p.d;
  return { minX: p.x - w / 2, maxX: p.x + w / 2, minZ: p.z - d / 2, maxZ: p.z + d / 2, h: p.h };
};

export const STATIC_COLLIDERS: Box[] = [
  ...BUILDINGS.flatMap(buildingWalls),
  ...PROPS.map(propBox),
  ...TREES.map(([x, z]) => ({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4, h: 6 })),
  // perimeter
  { minX: -MAP_HALF - 1, maxX: -MAP_HALF, minZ: -MAP_HALF, maxZ: MAP_HALF, h: 4 },
  { minX: MAP_HALF, maxX: MAP_HALF + 1, minZ: -MAP_HALF, maxZ: MAP_HALF, h: 4 },
  { minX: -MAP_HALF, maxX: MAP_HALF, minZ: -MAP_HALF - 1, maxZ: -MAP_HALF, h: 4 },
  { minX: -MAP_HALF, maxX: MAP_HALF, minZ: MAP_HALF, maxZ: MAP_HALF + 1, h: 4 },
  // escape compound fence (gate is the only way in)
  { minX: 51, maxX: 52, minZ: -12, maxZ: -5, h: 3 },
  { minX: 51, maxX: 52, minZ: 5, maxZ: 12, h: 3 },
  { minX: 51, maxX: MAP_HALF, minZ: -12.5, maxZ: -11.5, h: 3 },
  { minX: 51, maxX: MAP_HALF, minZ: 11.5, maxZ: 12.5, h: 3 },
];

export function colliders(gateOpen: boolean): Box[] {
  return gateOpen ? STATIC_COLLIDERS : [...STATIC_COLLIDERS, ESCAPE_GATE];
}

/** Push a circle out of all boxes. Returns corrected [x, z]. */
export function resolveCollision(x: number, z: number, boxes: Box[], r = PLAYER_R): [number, number] {
  for (let iter = 0; iter < 2; iter++) {
    for (const b of boxes) {
      const cx = Math.max(b.minX, Math.min(x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - cx, dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * r; z = cz + (dz / d) * r;
      } else {
        // center inside box: push out along shortest axis
        const l = x - b.minX, rr = b.maxX - x, t = z - b.minZ, bt = b.maxZ - z;
        const m = Math.min(l, rr, t, bt);
        if (m === l) x = b.minX - r; else if (m === rr) x = b.maxX + r; else if (m === t) z = b.minZ - r; else z = b.maxZ + r;
      }
    }
  }
  return [x, z];
}

export function insideBuilding(x: number, z: number): Building | undefined {
  return BUILDINGS.find((b) => Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2);
}

export function inEscapeZone(x: number, z: number): boolean {
  return Math.abs(x - ESCAPE_ZONE.x) < ESCAPE_ZONE.w / 2 && Math.abs(z - ESCAPE_ZONE.z) < ESCAPE_ZONE.d / 2;
}

export const COSMETICS = {
  survivor: [
    { id: 'default', name: 'Jacket', color: '#3b6ea5', price: 0 },
    { id: 'hoodie', name: 'Red Hoodie', color: '#a63a3a', price: 150 },
    { id: 'ranger', name: 'Park Ranger', color: '#5b6b2f', price: 250 },
    { id: 'medic', name: 'Medic', color: '#d9d9d9', price: 300 },
    { id: 'neon', name: 'Neon Runner', color: '#22c1c3', price: 500 },
  ],
  zombie: [
    { id: 'zdefault', name: 'Rotter', color: '#6b8f4e', price: 0 },
    { id: 'zpale', name: 'Pale Walker', color: '#a8b3a0', price: 200 },
    { id: 'ztoxic', name: 'Toxic', color: '#7fd13b', price: 400 },
  ],
  titles: [
    { id: 'Newcomer', price: 0 }, { id: 'Survivor', price: 100 }, { id: 'Patient Zero', price: 250 }, { id: 'Escape Artist', price: 400 },
  ],
  emotes: [
    { id: 'wave', name: 'Wave', price: 0 }, { id: 'point', name: 'Point', price: 0 }, { id: 'dance', name: 'Dance', price: 200 }, { id: 'shrug', name: 'Shrug', price: 120 },
  ],
};

export const DAILY_MISSIONS = [
  { id: 'play3', text: 'Play 3 matches', stat: 'games', goal: 3, reward: 60 },
  { id: 'infect2', text: 'Infect 2 survivors', stat: 'infections', goal: 2, reward: 80 },
  { id: 'obj3', text: 'Complete 3 objective steps', stat: 'objectives', goal: 3, reward: 70 },
];
export const WEEKLY_MISSIONS = [
  { id: 'win10', text: 'Win 10 matches', stat: 'wins', goal: 10, reward: 400 },
  { id: 'escape5', text: 'Escape 5 times', stat: 'escapes', goal: 5, reward: 350 },
  { id: 'infect15', text: 'Infect 15 survivors', stat: 'infections', goal: 15, reward: 400 },
];

export const levelForXp = (xp: number) => Math.floor(Math.sqrt(xp / 100)) + 1;
export const xpForLevel = (lvl: number) => (lvl - 1) * (lvl - 1) * 100;
