// Server-side bots for the clearly labelled "Bot testing mode". They obey the same rules as humans
// (they call the same Match action methods) — they just decide where to go.
import { CONFIG } from '../../../shared/config';
import { BUILDINGS, ESCAPE_ZONE, colliders, resolveCollision } from "../../../shared/map";
import { PathFollower } from "../../../shared/nav";

const followers = new Map<string, PathFollower>();
import type { SPlayer } from '../players/SPlayer';
import type { Match } from './Match';


export function updateBot(m: Match, b: SPlayer, dt: number) {
  if (!b.bot) b.bot = { tx: b.x, tz: b.z, stuckT: 0, detourT: 0, dx: 0, dz: 0, lastX: b.x, lastZ: b.z, thinkT: 0, wanderT: 0 };
  const br = b.bot;
  if (b.escaped || b.stunnedT > 0 || b.transformT > 0 || m.ended) { b.sprint = false; return; }
  br.thinkT -= dt;
  let speed = 0, sprint = false;
  const others = [...m.players.values()].filter((o) => o !== b && !o.escaped);

  if (b.role === 'zombie') {
    if (m.phase === 'prep') { speed = 0; }
    else {
      const targets = others.filter((o) => o.role === 'survivor');
      let t: SPlayer | null = null, td = Infinity;
      for (const o of targets) { const d = Math.hypot(o.x - b.x, o.z - b.z); if (d < td) { td = d; t = o; } }
      if (t) {
        br.tx = t.x; br.tz = t.z;
        const disguised = b.isPatientZero && m.pzDisguised;
        sprint = !disguised || td < 6;
        speed = sprint ? CONFIG.zombieSprintSpeed * 0.92 : CONFIG.zombieWalkSpeed;
        if (td < CONFIG.infectRange * 0.85 && b.cd.infect <= 0) m.infectAttempt(b);
        if (b.cd.speedBurst <= 0 && td < 12 && td > 4 && !disguised) m.ability(b, 'speedBurst');
        if (b.cd.sense <= 0 && Math.random() < 0.002) m.ability(b, 'sense');
      }
    }
  } else {
    if (m.pzDisguised && Math.random() < dt / 90) m.callMeeting(b);
    // survivor: flee visible zombies, otherwise work objectives, then escape
    const threat = others.filter((o) => o.role === 'zombie' && !(o.isPatientZero && m.pzDisguised))
      .map((o) => ({ o, d: Math.hypot(o.x - b.x, o.z - b.z) })).sort((a, c) => a.d - c.d)[0];
    if (threat && threat.d < 11) {
      b.interacting = undefined;
      const ax = b.x - threat.o.x, az = b.z - threat.o.z, l = Math.hypot(ax, az) || 1;
      br.tx = b.x + (ax / l) * 10 + (Math.random() - 0.5) * 4; br.tz = b.z + (az / l) * 10 + (Math.random() - 0.5) * 4;
      sprint = b.stamina > 5; speed = sprint ? CONFIG.sprintSpeed * 0.95 : CONFIG.walkSpeed;
      if (threat.d < 3.5 && b.items.stun > 0 && m.phase !== 'prep' && Math.random() < 0.05) m.useItem(b, 'stun');
      if (b.stamina < 10 && b.items.medkit > 0) m.useItem(b, 'medkit');
    } else if (m.missionComplete) {
      br.tx = ESCAPE_ZONE.x; br.tz = ESCAPE_ZONE.z; speed = CONFIG.walkSpeed; sprint = b.stamina > 40;
      if (sprint) speed = CONFIG.sprintSpeed * 0.9;
    } else {
      if (b.interacting) { speed = 0; }
      else {
        let st: { id: string; pos: [number, number, number] } | null = null, sd = Infinity;
        for (const o of m.objectives) for (const s of o.stations) if (!s.done) {
          const d = Math.hypot(s.pos[0] - b.x, s.pos[2] - b.z) + (others.some((x) => x.interacting === s.id) ? 25 : 0);
          if (d < sd) { sd = d; st = s; }
        }
        if (st) {
          br.tx = st.pos[0]; br.tz = st.pos[2]; speed = CONFIG.walkSpeed;
          if (sd < CONFIG.interactRange * 0.8) { m.interact(b, st.id); speed = 0; }
        }
      }
    }
  }

  if (speed <= 0) { b.anim = 'idle'; b.sprint = false; return; }
  if (sprint && b.stamina <= 0) { sprint = false; speed = Math.min(speed, CONFIG.walkSpeed); }
  let f = followers.get(b.id); if (!f) { f = new PathFollower(); followers.set(b.id, f); }
  let [wx, wz] = f.next(b.x, b.z, br.tx, br.tz, m.missionComplete, dt);
  if (br.detourT > 0) { br.detourT -= dt; wx = b.x + br.dx; wz = b.z + br.dz; }
  const dx = wx - b.x, dz = wz - b.z, d = Math.hypot(dx, dz);
  if (d < 0.2) { b.anim = 'idle'; return; }
  const step = Math.min(d, speed * dt);
  const [nx, nz] = resolveCollision(b.x + (dx / d) * step, b.z + (dz / d) * step, colliders(m.missionComplete));
  b.x = nx; b.z = nz; b.ry = Math.atan2(dx, dz);
  b.sprint = sprint; b.anim = sprint ? 'run' : 'walk';
  // stuck detection → random detour
  br.stuckT += dt;
  if (br.stuckT > 0.8) {
    if (Math.hypot(b.x - br.lastX, b.z - br.lastZ) < speed * 0.2) {
      const a = Math.random() * Math.PI * 2; br.dx = Math.cos(a) * 6; br.dz = Math.sin(a) * 6; br.detourT = 1.0;
    }
    br.stuckT = 0; br.lastX = b.x; br.lastZ = b.z;
  }
}

export { BUILDINGS };
