// Mutable, per-frame network state (kept out of React to avoid re-rendering 60 times a second).
import type { NetPlayer, Snapshot } from '../../../shared/types';
import { useGame } from '../store/useGame';

export interface RenderPlayer extends NetPlayer {
  x: number; z: number; // smoothed render position
  speed: number;
  transformAt: number; // performance.now() of last transformation
  attackAt: number;
}

export const local = {
  x: 0, z: 0, ry: 0, yaw: 0, pitch: 0.35, speed: 0, building: '' as string, initialized: false,
  correction: null as null | [number, number],
};

class NetState {
  players = new Map<string, RenderPlayer>();
  flashes: { p: [number, number, number]; color: string; t: number }[] = [];
  lastSnap: Snapshot | null = null;

  onSnapshot(s: Snapshot) {
    this.lastSnap = s;
    const seen = new Set<string>();
    const me = useGame.getState().playerId;
    for (const p of s.players) {
      seen.add(p.id);
      const cur = this.players.get(p.id);
      if (!cur) {
        this.players.set(p.id, { ...p, x: p.p[0], z: p.p[2], speed: 0, transformAt: 0, attackAt: 0 });
        if (p.id === me && !local.initialized) { local.x = p.p[0]; local.z = p.p[2]; local.initialized = true; }
      } else {
        if (cur.appearance !== p.appearance && p.appearance === 'zombie') cur.transformAt = performance.now();
        Object.assign(cur, p);
      }
    }
    for (const id of [...this.players.keys()]) if (!seen.has(id)) this.players.delete(id);
  }
  onCorrection(p: [number, number, number]) { local.correction = [p[0], p[2]]; }
  onInfected(victim: string, _z: string) { const v = this.players.get(victim); if (v) v.transformAt = performance.now(); }
  onAttack(id: string) { const v = this.players.get(id); if (v) v.attackAt = performance.now(); }
  posOf(id: string) {
    if (id === useGame.getState().playerId) return { x: local.x, y: 1, z: local.z };
    const p = this.players.get(id); return p ? { x: p.x, y: 1, z: p.z } : undefined;
  }
  flash(p: [number, number, number], color: string) { this.flashes.push({ p, color, t: performance.now() }); }
  reset() { this.players.clear(); this.flashes = []; this.lastSnap = null; local.initialized = false; }
}

export const net = new NetState();
