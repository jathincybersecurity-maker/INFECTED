import type { AbilityId, ItemId } from './config';

export type Phase = 'lobby' | 'prep' | 'hunt' | 'escape' | 'results';
export type Role = 'survivor' | 'zombie';
export type Appearance = 'survivor' | 'zombie';
export type Anim = 'idle' | 'walk' | 'run' | 'crouch' | 'attack' | 'stunned' | 'transform' | 'emote';

export interface Vec3 { x: number; y: number; z: number }

export interface LobbyPlayer {
  id: string;
  name: string;
  ready: boolean;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  skin: string;
  level: number;
  title: string;
}

export interface RoomInfo {
  code: string;
  isPrivate: boolean;
  hostId: string;
  phase: Phase;
  botMode: boolean;
  players: LobbyPlayer[];
}

/** What a client is allowed to know about another player. Role is only filled when the viewer may know it. */
export interface NetPlayer {
  id: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  p: [number, number, number];
  ry: number;
  anim: Anim;
  appearance: Appearance;
  role?: Role; // only for self, or teammates of a zombie viewer
  escaped: boolean;
  flashlight: boolean;
  crouch: boolean;
  stunned: boolean;
  skin: string;
  emote?: string;
  ghost?: boolean;
}

export interface ObjectiveStation { id: string; pos: [number, number, number]; done: boolean; progress: number; label: string }
export interface Objective { id: string; type: ObjectiveType; title: string; stations: ObjectiveStation[]; done: boolean }
export type ObjectiveType = 'power' | 'keys' | 'radio' | 'fuel' | 'comms' | 'gate' | 'vehicle';

export interface Pickup { id: string; item: ItemId; pos: [number, number, number]; active: boolean }

export interface SelfState {
  role: Role;
  isPatientZero: boolean;
  stamina: number;
  battery: number;
  items: Record<ItemId, number>;
  cooldowns: Record<AbilityId | 'infect', number>; // seconds remaining
  speedBurst: number; // seconds remaining
  interacting?: string; // station id
  interactProgress: number; // 0..1 (fake for a disguised zombie)
  slowed: number;
}

export interface Reveal { id: string; p: [number, number, number]; kind: 'sense' | 'howl' | 'hint' | 'detector' }

export interface Snapshot {
  t: number;
  phase: Phase;
  timeLeft: number;
  players: NetPlayer[];
  objectives: Objective[];
  missionComplete: boolean;
  escapeOpen: boolean;
  pickups: Pickup[];
  self?: SelfState;
  reveals: Reveal[];
  survivorsLeft: number;
  zombieCount: number;
  escapedCount: number;
  finalMode: boolean;
  meeting?: MeetingState;
  lastStandId?: string;
  meetingsLeft: number;
}

export interface MeetingState {
  callerName: string;
  timeLeft: number;
  candidates: { id: string; name: string }[];
  voterIds: string[];
  votedIds: string[];
  myVote?: string;
  result?: { ejectedName: string | null; wasZombie: boolean; tally: Record<string, number> };
}

export interface Award { title: string; icon: string; playerId: string; name: string; detail: string }

export interface InfectionEvent { t: number; zombieId: string; victimId: string; zombieName: string; victimName: string }

export interface MatchResult {
  winner: Role;
  reason: string;
  patientZeroId: string;
  patientZeroName: string;
  infections: InfectionEvent[];
  escaped: string[];
  missionTime: number | null;
  rewards: Record<string, { xp: number; coins: number }>;
  players: { id: string; name: string; finalRole: Role; escaped: boolean; infections: number; ghost?: boolean }[];
  awards: Award[];
}

export type GameEvent =
  | { type: 'infected'; zombieId: string; victimId: string; victimName: string; zombieName: string; pos: [number, number, number] }
  | { type: 'revealed'; id: string }
  | { type: 'objective'; objectiveId: string; title: string; done: boolean }
  | { type: 'mission_complete' }
  | { type: 'final_mode' }
  | { type: 'meeting'; callerName: string }
  | { type: 'meeting_result'; ejectedName: string | null; wasZombie: boolean; ejectedId: string | null }
  | { type: 'last_stand'; id: string; name: string }
  | { type: 'escaped'; id: string; name: string }
  | { type: 'stun'; by: string; target: string | null; pos: [number, number, number] }
  | { type: 'ability'; id: string; ability: AbilityId }
  | { type: 'attack'; id: string }
  | { type: 'pickup'; id: string; item: ItemId; by: string }
  | { type: 'phase'; phase: Phase }
  | { type: 'toast'; text: string }
  | { type: 'role'; role: Role; isPatientZero: boolean };

export interface ChatMsg { from: string; name: string; text: string; channel: 'all' | 'survivor' | 'zombie'; t: number }

export interface Profile {
  id: string;
  name: string;
  level: number;
  xp: number;
  coins: number;
  wins: number;
  losses: number;
  games: number;
  infections: number;
  escapes: number;
  objectives: number;
  owned: string[];
  skin: string;
  zombieSkin: string;
  title: string;
  titles: string[];
  emotes: string[];
  daily: { date: string; progress: Record<string, number>; claimed: string[] };
  weekly: { week: string; progress: Record<string, number>; claimed: string[] };
  recent: { id: string; name: string; t: number }[];
}

export interface ClientInput {
  p: [number, number, number];
  ry: number;
  anim: Anim;
  crouch: boolean;
  sprint: boolean;
  seq: number;
}
