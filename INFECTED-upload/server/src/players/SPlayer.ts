import type { Anim, Role } from '../../../shared/types';
import type { AbilityId, ItemId } from '../../../shared/config';

/** Server-side player record. Never sent to clients directly. */
export interface SPlayer {
  id: string;
  name: string;
  isBot: boolean;
  socketId: string | null;
  connected: boolean;
  disconnectedAt: number;
  ready: boolean;
  skin: string;
  zombieSkin: string;
  level: number;
  title: string;
  // match state
  x: number; y: number; z: number; ry: number;
  anim: Anim; crouch: boolean; sprint: boolean;
  lastInputAt: number;
  role: Role;
  isPatientZero: boolean;
  escaped: boolean;
  stamina: number;
  battery: number;
  flashlight: boolean;
  items: Record<ItemId, number>;
  cd: Record<AbilityId | 'infect', number>;
  speedBurstT: number;
  stunnedT: number;
  slowT: number;
  senseT: number;
  detectorT: number;
  transformT: number;
  attackT: number;
  emote?: string; emoteT: number;
  interacting?: string;
  fakeProgress: number;
  infections: number;
  objectivesDone: number;
  ghost: boolean; meetingsLeft: number; closeCalls: number; closeCallT: number; stunHits: number; dist: number; correctVote: boolean;
  // bot brain
  bot?: { tx: number; tz: number; stuckT: number; detourT: number; dx: number; dz: number; lastX: number; lastZ: number; thinkT: number; wanderT: number };
}

export function newPlayer(id: string, name: string, isBot: boolean): SPlayer {
  return {
    id, name, isBot, socketId: null, connected: true, disconnectedAt: 0, ready: isBot,
    skin: 'default', zombieSkin: 'zdefault', level: 1, title: isBot ? 'Bot' : 'Newcomer',
    x: 0, y: 0, z: 0, ry: 0, anim: 'idle', crouch: false, sprint: false, lastInputAt: 0,
    role: 'survivor', isPatientZero: false, escaped: false, stamina: 100, battery: 120, flashlight: false,
    items: { stun: 1, medkit: 1, detector: 1 }, cd: { infect: 0, sense: 0, speedBurst: 0, howl: 0 },
    speedBurstT: 0, stunnedT: 0, slowT: 0, senseT: 0, detectorT: 0, transformT: 0, attackT: 0, emoteT: 0,
    fakeProgress: 0, infections: 0, objectivesDone: 0,
    ghost: false, meetingsLeft: 1, closeCalls: 0, closeCallT: 0, stunHits: 0, dist: 0, correctVote: false,
  };
}
