import { CONFIG } from '../../../shared/config';
import { MAP_HALF } from '../../../shared/map';
import type { SPlayer } from '../players/SPlayer';

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isStr = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
export const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/[^\w \-.]/g, '').trim().slice(0, 16) : '') || 'Player';

export function maxSpeed(p: SPlayer, finalMode: boolean): number {
  const z = p.role === 'zombie';
  let s = z ? CONFIG.zombieSprintSpeed : CONFIG.sprintSpeed;
  if (p.speedBurstT > 0) s *= CONFIG.abilities.speedBurst.multiplier;
  if (!z && finalMode) s *= CONFIG.finalSurvivorSpeedBonus;
  return s;
}

/** Accepts a client position if physically plausible; otherwise returns a clamped position. */
export function validateMove(p: SPlayer, nx: number, nz: number, now: number, finalMode: boolean): { x: number; z: number; corrected: boolean } {
  const dt = Math.min(0.3, Math.max(0.05, (now - p.lastInputAt) / 1000));
  if (p.stunnedT > 0 || p.transformT > 0.6) return { x: p.x, z: p.z, corrected: Math.hypot(nx - p.x, nz - p.z) > 0.3 };
  const allowed = maxSpeed(p, finalMode) * dt * 1.4 + 0.5;
  const dx = nx - p.x, dz = nz - p.z, d = Math.hypot(dx, dz);
  let x = nx, z = nz, corrected = false;
  if (d > allowed) { x = p.x + (dx / d) * allowed; z = p.z + (dz / d) * allowed; corrected = d > allowed * 2; }
  x = Math.max(-MAP_HALF, Math.min(MAP_HALF, x)); z = Math.max(-MAP_HALF, Math.min(MAP_HALF, z));
  return { x, z, corrected };
}

/** Very small token-bucket per socket to stop action spam. */
export class RateLimiter {
  private buckets = new Map<string, { t: number; n: number }>();
  allow(key: string, perSecond: number, burst = perSecond * 2): boolean {
    const now = Date.now();
    const b = this.buckets.get(key) || { t: now, n: burst };
    b.n = Math.min(burst, b.n + ((now - b.t) / 1000) * perSecond); b.t = now;
    if (b.n < 1) { this.buckets.set(key, b); return false; }
    b.n -= 1; this.buckets.set(key, b); return true;
  }
}
