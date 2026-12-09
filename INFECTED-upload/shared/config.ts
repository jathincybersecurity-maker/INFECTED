// All balancing values live here so they can be tuned in one place.
// A few timers can be overridden by env vars on the server (used by automated tests).
const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const num = (k: string, d: number) => (env[k] ? Number(env[k]) : d);

export const CONFIG = {
  minPlayersToStart: 2, // real design target is 6–10; 2 allows small friend tests
  maxPlayers: 10,
  botFillTarget: 8, // bot testing mode fills the room to this many
  tickRate: 20,
  prepSeconds: num('INFECTED_PREP', 10),
  matchSeconds: 480,
  escapeSeconds: 75, // after mission is complete, how long the escape stays open
  resultsSeconds: num('INFECTED_RESULTS', 15),
  reconnectGraceSeconds: 30,

  walkSpeed: 4.2,
  sprintSpeed: 6.6,
  crouchSpeed: 2.2,
  zombieWalkSpeed: 4.4,
  zombieSprintSpeed: 6.4,
  finalSurvivorSpeedBonus: 1.1,
  staminaMax: 100,
  staminaDrain: 22, // per second while sprinting
  staminaRegen: 14,

  infectRange: 2.3,
  infectCooldown: 4,
  infectWindup: 0.0,

  abilities: {
    sense: { cooldown: 25, duration: 4, range: 28 },
    speedBurst: { cooldown: 30, duration: 4, multiplier: 1.45 },
    howl: { cooldown: 45, duration: 6, range: 45 },
  },
  items: {
    stun: { range: 5.5, duration: 3.5, startCount: 1 },
    medkit: { range: 4, startCount: 1 },
    detector: { range: 32, duration: 7, startCount: 1 },
    flashlightBattery: 120, // seconds of light
  },
  interactRange: 2.6,
  finalSurvivorThreshold: 2,
  finalHintInterval: 15,
  pickupRespawn: 60,

  meeting: { voteSeconds: 25, resultSeconds: 5, perPlayer: 1, maxPerRound: 2, minHuntSeconds: 15, gapSeconds: 30, caughtStun: 12 },
  rewards: { award: 15, lastStand: 100, correctVote: 30, base: 40, win: 100, infection: 30, escape: 60, objective: 25, coinRate: 0.2 },
} as const;

export type AbilityId = 'sense' | 'speedBurst' | 'howl';
export type ItemId = 'stun' | 'medkit' | 'detector';
