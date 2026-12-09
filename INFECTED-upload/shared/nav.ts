// Grid A* navigation over the town (used by server bots and automated tests).
import { MAP_HALF, PLAYER_R, colliders, type Box } from './map';

const CELL = 1;
const N = Math.ceil((MAP_HALF * 2) / CELL);
const grids = new Map<boolean, Uint8Array>();

function grid(gateOpen: boolean): Uint8Array {
  let g = grids.get(gateOpen);
  if (g) return g;
  g = new Uint8Array(N * N);
  const pad = PLAYER_R + 0.15;
  const mark = (b: Box) => {
    const x0 = Math.max(0, Math.floor((b.minX - pad + MAP_HALF) / CELL)), x1 = Math.min(N - 1, Math.floor((b.maxX + pad + MAP_HALF) / CELL));
    const z0 = Math.max(0, Math.floor((b.minZ - pad + MAP_HALF) / CELL)), z1 = Math.min(N - 1, Math.floor((b.maxZ + pad + MAP_HALF) / CELL));
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) g![z * N + x] = 1;
  };
  colliders(gateOpen).forEach(mark);
  grids.set(gateOpen, g);
  return g;
}

const toCell = (v: number) => Math.max(0, Math.min(N - 1, Math.floor((v + MAP_HALF) / CELL)));
const center = (c: number) => c * CELL - MAP_HALF + CELL / 2;

function nearestFree(g: Uint8Array, cx: number, cz: number): [number, number] {
  if (!g[cz * N + cx]) return [cx, cz];
  for (let r = 1; r < 6; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const x = cx + dx, z = cz + dz;
    if (x >= 0 && z >= 0 && x < N && z < N && !g[z * N + x]) return [x, z];
  }
  return [cx, cz];
}

/** Returns world-space waypoints from (sx,sz) to (tx,tz), or [] if unreachable. */
export function findPath(sx: number, sz: number, tx: number, tz: number, gateOpen: boolean): [number, number][] {
  const g = grid(gateOpen);
  const [ax, az] = nearestFree(g, toCell(sx), toCell(sz));
  const [bx, bz] = nearestFree(g, toCell(tx), toCell(tz));
  const start = az * N + ax, goal = bz * N + bx;
  const gScore = new Float32Array(N * N).fill(Infinity);
  const came = new Int32Array(N * N).fill(-1);
  const closed = new Uint8Array(N * N);
  // binary heap
  const heap: [number, number][] = [];
  const push = (f: number, i: number) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0]; const last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const h = (i: number) => Math.hypot((i % N) - bx, Math.floor(i / N) - bz);
  gScore[start] = 0; push(h(start), start);
  let iter = 0;
  while (heap.length && iter++ < 40000) {
    const [, cur] = pop();
    if (cur === goal) break;
    if (closed[cur]) continue; closed[cur] = 1;
    const cx = cur % N, cz = Math.floor(cur / N);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const ni = nz * N + nx;
      if (g[ni] || closed[ni]) continue;
      if (dx && dz && (g[cz * N + nx] || g[nz * N + cx])) continue; // no corner cutting
      const ng = gScore[cur] + (dx && dz ? 1.414 : 1);
      if (ng < gScore[ni]) { gScore[ni] = ng; came[ni] = cur; push(ng + h(ni), ni); }
    }
  }
  if (came[goal] === -1 && goal !== start) return [];
  const cells: number[] = [];
  for (let c = goal; c !== -1; c = came[c]) cells.push(c);
  cells.reverse();
  // string-pull: keep only cells where direction changes
  const pts: [number, number][] = [];
  for (let i = 1; i < cells.length; i++) {
    const prev = cells[i - 1], c = cells[i], next = cells[i + 1];
    if (next === undefined || c - prev !== next - c) pts.push([center(c % N), center(Math.floor(c / N))]);
  }
  pts.push([tx, tz]);
  return pts;
}

/** Keeps a path to a (possibly moving) target and returns the next waypoint to steer toward. */
export class PathFollower {
  path: [number, number][] = [];
  tx = Infinity; tz = Infinity; age = 0;
  next(x: number, z: number, tx: number, tz: number, gateOpen: boolean, dt: number): [number, number] {
    this.age += dt;
    if (Math.hypot(tx - this.tx, tz - this.tz) > 2.5 || this.age > 2 || !this.path.length) {
      this.path = findPath(x, z, tx, tz, gateOpen); this.tx = tx; this.tz = tz; this.age = 0;
      if (!this.path.length) return [tx, tz];
    }
    while (this.path.length > 1 && Math.hypot(this.path[0][0] - x, this.path[0][1] - z) < 0.6) this.path.shift();
    return this.path[0];
  }
}
