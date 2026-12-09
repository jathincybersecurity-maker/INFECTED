import { CONFIG } from '../../../shared/config';
import type { SPlayer } from '../players/SPlayer';
import type { Match } from '../game/Match';

const dist = (a: SPlayer, b: SPlayer) => Math.hypot(a.x - b.x, a.z - b.z);

/** Server decides whether an infection succeeds. Client only says "I pressed E". */
export function tryInfect(m: Match, z: SPlayer): string | null {
  if (m.phase !== 'hunt' && m.phase !== 'escape') return 'Not hunting yet';
  if (z.role !== 'zombie') return 'Not a zombie';
  if (z.stunnedT > 0 || z.transformT > 0) return 'Stunned';
  if (z.cd.infect > 0) return 'Infection on cooldown';
  z.attackT = 0.5;
  m.emitAll('event', { type: 'attack', id: z.id });
  let best: SPlayer | null = null, bd = Infinity;
  for (const p of m.players.values()) {
    if (p.role !== 'survivor' || p.escaped || p.ghost || p.transformT > 0) continue;
    const d = dist(z, p);
    if (d < CONFIG.infectRange && d < bd) { bd = d; best = p; }
  }
  if (!best) { z.cd.infect = 0.6; return 'Missed'; }
  infect(m, z, best);
  return null;
}

export function infect(m: Match, z: SPlayer, v: SPlayer) {
  if (v.role === 'zombie') return; // duplicate request protection
  v.role = 'zombie';
  v.interacting = undefined; v.flashlight = false; v.crouch = false;
  v.transformT = 1.4; v.stunnedT = 0; v.slowT = 0;
  v.cd = { infect: 2, sense: 5, speedBurst: 5, howl: 10 };
  z.cd.infect = CONFIG.infectCooldown;
  z.infections++;
  const wasDisguised = m.pzDisguised && z.isPatientZero;
  if (wasDisguised) { m.pzDisguised = false; z.transformT = 1.4; }
  m.infectionLog.push({ t: m.elapsed, zombieId: z.id, victimId: v.id, zombieName: z.name, victimName: v.name });
  m.emitAll('event', { type: 'infected', zombieId: z.id, victimId: v.id, zombieName: wasDisguised ? z.name : z.name, victimName: v.name, pos: [v.x, 0, v.z] });
  if (wasDisguised) m.emitAll('event', { type: 'revealed', id: z.id });
  m.emitTo(v.id, 'event', { type: 'role', role: 'zombie', isPatientZero: false });
  m.checkFinalMode();
  m.checkLastStand();
}
