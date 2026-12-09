import { CONFIG, type AbilityId, type ItemId } from '../../../shared/config';
import type { Award, MeetingState, ClientInput, GameEvent, InfectionEvent, MatchResult, NetPlayer, Objective, Phase, Pickup, Reveal, Snapshot } from '../../../shared/types';
import { PICKUP_SPOTS, SPAWNS, colliders, inEscapeZone, resolveCollision } from '../../../shared/map';
import type { SPlayer } from '../players/SPlayer';
import { findStation, rollObjectives, shuffle, stationSeconds } from '../missions/objectives';
import { tryInfect } from '../infection/infection';
import { validateMove, isNum, maxSpeed } from '../validation/validate';
import { updateBot } from './bots';

export interface MatchHost {
  emitTo(playerId: string, ev: string, data: unknown): void;
  emitAll(ev: string, data: unknown): void;
  onMatchEnd(result: MatchResult): void;
}

/** One round of INFECTED. All rules are decided here, server-side. */
export class Match {
  phase: Phase = 'prep';
  timeLeft: number = CONFIG.prepSeconds;
  elapsed = 0;
  objectives: Objective[] = rollObjectives(3);
  missionComplete = false;
  missionTime: number | null = null;
  pickups: Pickup[] = PICKUP_SPOTS.map((s, i) => ({ id: `pk${i}`, item: s.item, pos: [s.pos[0], 0, s.pos[1]], active: true }));
  pickupTimers = new Map<string, number>();
  pzDisguised = true;
  patientZeroId: string;
  infectionLog: InfectionEvent[] = [];
  howls: { x: number; z: number; until: number }[] = [];
  hints: { id: string; x: number; z: number; until: number }[] = [];
  hintTimer = 0;
  finalMode = false;
  startCount: number;
  ended = false;
  meeting: { callerName: string; t: number; votes: Map<string, string>; voters: string[]; candidates: string[]; result?: MeetingState['result'] } | null = null;
  meetingsHeld = 0;
  lastMeetingAt = -Infinity;
  huntElapsed = 0;
  lastStandId?: string;
  firstVictim?: string;

  constructor(public players: Map<string, SPlayer>, private host: MatchHost, avoidZero: string[]) {
    const ids = [...players.keys()];
    const pool = ids.filter((id) => !avoidZero.includes(id));
    const pick = (pool.length ? pool : ids)[Math.floor(Math.random() * (pool.length ? pool.length : ids.length))];
    this.patientZeroId = pick;
    const spawns = shuffle(SPAWNS);
    let i = 0;
    for (const p of players.values()) {
      const [sx, sz] = spawns[i++ % spawns.length];
      Object.assign(p, {
        x: sx, y: 0, z: sz, ry: 0, anim: 'idle', role: p.id === pick ? 'zombie' : 'survivor', isPatientZero: p.id === pick,
        escaped: false, stamina: CONFIG.staminaMax, battery: CONFIG.items.flashlightBattery, flashlight: false,
        items: { stun: CONFIG.items.stun.startCount, medkit: CONFIG.items.medkit.startCount, detector: CONFIG.items.detector.startCount },
        cd: { infect: 0, sense: 0, speedBurst: 0, howl: 0 }, speedBurstT: 0, stunnedT: 0, slowT: 0, senseT: 0, detectorT: 0,
        transformT: 0, attackT: 0, emoteT: 0, interacting: undefined, fakeProgress: 0, infections: 0, objectivesDone: 0, ghost: false, meetingsLeft: CONFIG.meeting.perPlayer, closeCalls: 0, closeCallT: 0, stunHits: 0, dist: 0, correctVote: false, lastInputAt: Date.now(), bot: undefined,
      } satisfies Partial<SPlayer>);
    }
    this.startCount = players.size;
    for (const p of players.values()) this.emitTo(p.id, 'event', { type: 'role', role: p.role, isPatientZero: p.isPatientZero });
    this.emitAll('event', { type: 'phase', phase: 'prep' });
  }

  emitTo(id: string, ev: string, data: unknown) { this.host.emitTo(id, ev, data); }
  emitAll(ev: string, data: GameEvent | unknown) { this.host.emitAll(ev, data); }
  private toast(text: string, id?: string) { const e: GameEvent = { type: 'toast', text }; id ? this.emitTo(id, 'event', e) : this.emitAll('event', e); }

  /** Survivors still in play (not infected, not escaped). Disconnected-but-in-grace still count. */
  activeSurvivors() { return [...this.players.values()].filter((p) => p.role === 'survivor' && !p.escaped && !p.ghost); }
  zombies() { return [...this.players.values()].filter((p) => p.role === 'zombie'); }
  escaped() { return [...this.players.values()].filter((p) => p.escaped); }

  // ---------------- client actions ----------------
  input(p: SPlayer, inp: ClientInput) {
    if (this.ended || p.escaped || this.meeting) return;
    if (!inp || !Array.isArray(inp.p) || !isNum(inp.p[0]) || !isNum(inp.p[2]) || !isNum(inp.ry)) return;
    const now = Date.now();
    const v = validateMove(p, inp.p[0], inp.p[2], now, this.finalMode);
    const [cx, cz] = resolveCollision(v.x, v.z, colliders(this.missionComplete));
    const moved = Math.hypot(cx - p.x, cz - p.z);
    const dt = Math.max(0.05, (now - p.lastInputAt) / 1000);
    p.lastInputAt = now;
    p.dist += moved;
    p.x = cx; p.z = cz; p.ry = inp.ry; p.crouch = !!inp.crouch && p.role === 'survivor';
    // stamina is tracked by the server: sprinting is only honoured when stamina is available
    const sprinting = !!inp.sprint && moved / dt > CONFIG.walkSpeed * 1.05;
    p.sprint = sprinting && p.stamina > 0;
    if (v.corrected || (sprinting && p.stamina <= 0 && moved / dt > maxSpeed(p, this.finalMode) * 0.8)) this.emitTo(p.id, 'correction', { p: [p.x, 0, p.z] });
    const allowedAnims = ['idle', 'walk', 'run', 'crouch', 'emote'];
    if (p.stunnedT <= 0 && p.transformT <= 0 && p.attackT <= 0 && allowedAnims.includes(inp.anim)) p.anim = inp.anim;
    if (p.interacting) {
      const f = findStation(this.objectives, p.interacting);
      if (!f || Math.hypot(f.st.pos[0] - p.x, f.st.pos[2] - p.z) > CONFIG.interactRange + 0.6) p.interacting = undefined;
    }
  }

  interact(p: SPlayer, target: unknown) {
    if (this.meeting) return;
    if (typeof target !== 'string' || this.ended || p.escaped) return;
    if (this.phase === 'prep' && p.role === 'zombie' && !p.isPatientZero) return;
    // pickups
    const pk = this.pickups.find((k) => k.id === target);
    if (pk) {
      if (!pk.active || p.role !== 'survivor') return this.toast(p.role === 'zombie' ? 'Zombies cannot use items' : 'Already taken', p.id);
      if (Math.hypot(pk.pos[0] - p.x, pk.pos[2] - p.z) > CONFIG.interactRange) return;
      pk.active = false; this.pickupTimers.set(pk.id, CONFIG.pickupRespawn);
      p.items[pk.item] = Math.min(3, p.items[pk.item] + 1);
      this.emitAll('event', { type: 'pickup', id: pk.id, item: pk.item, by: p.id });
      return;
    }
    const f = findStation(this.objectives, target);
    if (!f || f.st.done) return;
    if (Math.hypot(f.st.pos[0] - p.x, f.st.pos[2] - p.z) > CONFIG.interactRange) return;
    if (p.role === 'zombie' && !(p.isPatientZero && this.pzDisguised)) return this.toast('Zombies cannot complete objectives', p.id);
    p.interacting = f.st.id; p.fakeProgress = 0;
  }

  stopInteract(p: SPlayer) { p.interacting = undefined; p.fakeProgress = 0; }

  infectAttempt(p: SPlayer) {
    if (this.meeting) return;
    const err = tryInfect(this, p);
    if (err && err !== 'Missed') this.toast(err, p.id);
  }

  ability(p: SPlayer, ab: unknown) {
    if (!['sense', 'speedBurst', 'howl'].includes(ab as string)) return;
    const a = ab as AbilityId;
    if (p.role !== 'zombie' || this.meeting) return;
    if (this.phase !== 'hunt' && this.phase !== 'escape') return this.toast('Wait for the hunt to begin', p.id);
    if (p.stunnedT > 0 || p.transformT > 0) return;
    if (p.cd[a] > 0) return this.toast('Ability on cooldown', p.id);
    const cfg = CONFIG.abilities[a];
    p.cd[a] = cfg.cooldown;
    if (a === 'sense') p.senseT = CONFIG.abilities.sense.duration;
    if (a === 'speedBurst') p.speedBurstT = CONFIG.abilities.speedBurst.duration;
    if (a === 'howl') this.howls.push({ x: p.x, z: p.z, until: this.elapsed + CONFIG.abilities.howl.duration });
    for (const z of this.zombies()) this.emitTo(z.id, 'event', { type: 'ability', id: p.id, ability: a });
    if (a === 'howl') for (const s of this.activeSurvivors()) this.emitTo(s.id, 'howl', { p: [p.x, 0, p.z] });
  }

  useItem(p: SPlayer, item: unknown) {
    if (this.meeting) return;
    if (!['stun', 'medkit', 'detector'].includes(item as string)) return;
    const it = item as ItemId;
    // a disguised patient zero pretends to be a survivor but its items do nothing useful
    if (p.role !== 'survivor') return this.toast('Zombies cannot use survivor items', p.id);
    if (p.items[it] <= 0) return this.toast('None left', p.id);
    if (this.phase === 'prep' && it === 'stun') return this.toast('Save it for the hunt', p.id);
    p.items[it]--;
    if (it === 'stun') {
      let best: SPlayer | null = null, bd = Infinity;
      for (const o of this.players.values()) {
        if (o === p || o.escaped) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d < CONFIG.items.stun.range && d < bd) { bd = d; best = o; }
      }
      // stun affects whoever is closest — survivors too — so it cannot be used to test who is secretly infected
      if (best && best.role === 'zombie') p.stunHits++;
      if (best) { best.stunnedT = CONFIG.items.stun.duration; best.anim = 'stunned'; best.interacting = undefined; }
      this.emitAll('event', { type: 'stun', by: p.id, target: best?.id ?? null, pos: [p.x, 0, p.z] });
    } else if (it === 'medkit') {
      p.stamina = CONFIG.staminaMax; p.slowT = 0; if (p.stunnedT > 0 && p.role === 'survivor') p.stunnedT = 0;
      for (const o of this.activeSurvivors()) if (o !== p && Math.hypot(o.x - p.x, o.z - p.z) < CONFIG.items.medkit.range) { o.stamina = CONFIG.staminaMax; o.slowT = 0; o.stunnedT = 0; }
      this.toast('Stamina restored', p.id);
    } else if (it === 'detector') {
      p.detectorT = CONFIG.items.detector.duration;
    }
  }

  toggleFlashlight(p: SPlayer) {
    if (p.role === 'zombie' && !(p.isPatientZero && this.pzDisguised)) return;
    if (!p.flashlight && p.battery <= 0) return this.toast('Battery empty', p.id);
    p.flashlight = !p.flashlight;
  }

  emote(p: SPlayer, e: unknown) {
    if (typeof e !== 'string' || !['wave', 'point', 'dance', 'shrug'].includes(e)) return;
    p.emote = e; p.emoteT = 2.5;
  }

  // ---------------- emergency meeting ----------------
  /** Survivors (and the disguised first zombie, who looks like one) can call one meeting each while the zombie is still hidden. */
  callMeeting(p: SPlayer): string | null {
    if (this.ended || this.meeting) return 'A meeting is already running';
    if (this.phase !== 'hunt') return 'Meetings can only be called during the hunt';
    if (!this.pzDisguised) return 'The zombie is already revealed — run!';
    if (p.escaped || p.ghost || (p.role === 'zombie' && !p.isPatientZero)) return 'You cannot call a meeting';
    if (this.huntElapsed < CONFIG.meeting.minHuntSeconds) return 'Too early — look around first';
    if (p.meetingsLeft <= 0) return 'You already used your meeting';
    if (this.huntElapsed - this.lastMeetingAt < CONFIG.meeting.gapSeconds) return `Next meeting available in ${Math.ceil(CONFIG.meeting.gapSeconds - (this.huntElapsed - this.lastMeetingAt))}s`;
    if (this.meetingsHeld >= CONFIG.meeting.maxPerRound) return 'No meetings left this round';
    p.meetingsLeft--; this.meetingsHeld++;
    const inPlay = [...this.players.values()].filter((o) => !o.escaped && !o.ghost && (o.role === 'survivor' || (o.isPatientZero && this.pzDisguised)));
    this.meeting = { callerName: p.name, t: CONFIG.meeting.voteSeconds, votes: new Map(), voters: inPlay.map((o) => o.id), candidates: inPlay.map((o) => o.id) };
    for (const o of this.players.values()) { o.interacting = undefined; o.sprint = false; o.anim = 'idle'; }
    this.emitAll('event', { type: 'meeting', callerName: p.name });
    return null;
  }

  vote(p: SPlayer, target: unknown) {
    const m = this.meeting;
    if (!m || m.result || typeof target !== 'string' || !m.voters.includes(p.id) || m.votes.has(p.id)) return;
    if (target !== 'skip' && !m.candidates.includes(target)) return;
    m.votes.set(p.id, target);
    if (m.votes.size >= m.voters.filter((id) => this.players.get(id)?.connected).length) m.t = Math.min(m.t, 0);
  }

  private tickMeeting(dt: number) {
    const m = this.meeting!;
    m.t -= dt;
    // bots vote after a short "thinking" pause
    for (const id of m.voters) {
      const b = this.players.get(id);
      if (!b?.isBot || m.votes.has(id) || m.result || Math.random() > dt / 4) continue;
      const others = m.candidates.filter((c) => c !== id);
      this.vote(b, Math.random() < 0.45 || !others.length ? 'skip' : others[Math.floor(Math.random() * others.length)]);
    }
    if (m.t > 0) return;
    if (!m.result) {
      const tally: Record<string, number> = {};
      for (const v of m.votes.values()) tally[v] = (tally[v] ?? 0) + 1;
      const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
      const top = sorted[0];
      const ejectedId = top && top[0] !== 'skip' && (!sorted[1] || sorted[1][1] < top[1]) ? top[0] : null;
      const ej = ejectedId ? this.players.get(ejectedId) : undefined;
      const wasZombie = !!ej && ej.role === 'zombie';
      if (ej && wasZombie) {
        // caught! the first zombie is exposed and frozen; correct voters get a bonus
        this.pzDisguised = false; ej.stunnedT = CONFIG.meeting.caughtStun; ej.transformT = 1.4;
        this.emitAll('event', { type: 'revealed', id: ej.id });
        for (const [vid, t] of m.votes) if (t === ej.id) { const v = this.players.get(vid); if (v) v.correctVote = true; }
      } else if (ej) {
        ej.ghost = true; ej.interacting = undefined; ej.flashlight = false;
      }
      m.result = { ejectedName: ej?.name ?? null, wasZombie, tally };
      m.t = CONFIG.meeting.resultSeconds;
      this.emitAll('event', { type: 'meeting_result', ejectedName: ej?.name ?? null, wasZombie, ejectedId: ej?.id ?? null });
      this.checkLastStand();
      return;
    }
    this.meeting = null;
    this.lastMeetingAt = this.huntElapsed;
    for (const p of this.players.values()) p.lastInputAt = Date.now();
    this.checkEnd();
  }

  checkLastStand() {
    const left = this.activeSurvivors();
    if (!this.lastStandId && this.startCount >= 3 && left.length === 1 && this.escaped().length === 0 && this.phase !== 'prep') {
      this.lastStandId = left[0].id;
      left[0].stamina = CONFIG.staminaMax; left[0].items.stun = Math.max(1, left[0].items.stun);
      this.emitAll('event', { type: 'last_stand', id: left[0].id, name: left[0].name });
    }
  }

  // ---------------- simulation ----------------
  tick(dt: number) {
    if (this.ended) return;
    if (this.meeting) return this.tickMeeting(dt);
    this.elapsed += dt;
    if (this.phase !== 'prep') this.huntElapsed += dt;
    this.timeLeft -= dt;

    if (this.phase === 'prep' && this.timeLeft <= 0) {
      this.phase = 'hunt'; this.timeLeft = CONFIG.matchSeconds;
      this.emitAll('event', { type: 'phase', phase: 'hunt' });
    }

    for (const p of this.players.values()) {
      for (const k of Object.keys(p.cd) as (keyof SPlayer['cd'])[]) p.cd[k] = Math.max(0, p.cd[k] - dt);
      p.speedBurstT = Math.max(0, p.speedBurstT - dt);
      p.stunnedT = Math.max(0, p.stunnedT - dt);
      p.slowT = Math.max(0, p.slowT - dt);
      p.senseT = Math.max(0, p.senseT - dt);
      p.detectorT = Math.max(0, p.detectorT - dt);
      p.transformT = Math.max(0, p.transformT - dt);
      p.attackT = Math.max(0, p.attackT - dt);
      p.emoteT = Math.max(0, p.emoteT - dt); if (p.emoteT <= 0) p.emote = undefined;
      if (p.sprint) p.stamina = Math.max(0, p.stamina - CONFIG.staminaDrain * dt);
      else p.stamina = Math.min(CONFIG.staminaMax, p.stamina + CONFIG.staminaRegen * dt);
      if (p.flashlight) { p.battery = Math.max(0, p.battery - dt); if (p.battery <= 0) p.flashlight = false; }
      if (p.stunnedT > 0) p.anim = 'stunned'; else if (p.transformT > 0) p.anim = 'transform'; else if (p.attackT > 0) p.anim = 'attack';
      else if (p.anim === 'stunned' || p.anim === 'transform' || p.anim === 'attack') p.anim = 'idle';

      // objective channeling
      if (p.interacting) {
        const f = findStation(this.objectives, p.interacting);
        if (!f || f.st.done || p.stunnedT > 0) { p.interacting = undefined; }
        else if (p.role === 'survivor') {
          f.st.progress = Math.min(1, f.st.progress + dt / stationSeconds(f.obj.type));
          if (f.st.progress >= 1) this.completeStation(p, f.obj.id, f.st.id);
        } else {
          p.fakeProgress = Math.min(0.95, p.fakeProgress + dt / stationSeconds(f.obj.type));
        }
      }
      // escape
      // close calls: a survivor with a visible-or-not zombie right next to them who doesn't get caught
      p.closeCallT = Math.max(0, p.closeCallT - dt);
      if (p.role === 'survivor' && !p.ghost && !p.escaped && p.closeCallT <= 0 && this.phase !== 'prep' && this.zombies().some((z) => Math.hypot(z.x - p.x, z.z - p.z) < 2.6 && z.transformT <= 0)) { p.closeCalls++; p.closeCallT = 5; }
      if (this.missionComplete && p.role === 'survivor' && !p.escaped && !p.ghost && inEscapeZone(p.x, p.z)) {
        p.escaped = true; p.interacting = undefined;
        this.emitAll('event', { type: 'escaped', id: p.id, name: p.name });
      }
      if (p.isBot) updateBot(this, p, dt);
    }

    for (const [id, t] of this.pickupTimers) {
      const nt = t - dt;
      if (nt <= 0) { this.pickupTimers.delete(id); const pk = this.pickups.find((k) => k.id === id); if (pk) pk.active = true; }
      else this.pickupTimers.set(id, nt);
    }
    this.howls = this.howls.filter((h) => h.until > this.elapsed);
    this.hints = this.hints.filter((h) => h.until > this.elapsed);

    if (this.finalMode) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) {
        this.hintTimer = CONFIG.finalHintInterval;
        // limited hint: a fuzzy location (offset by up to 6m) shown briefly to zombies
        for (const s of this.activeSurvivors()) this.hints.push({ id: s.id, x: s.x + (Math.random() - 0.5) * 12, z: s.z + (Math.random() - 0.5) * 12, until: this.elapsed + 2.5 });
      }
    }

    // patient zero left before infecting anyone → choose a new one so the round can continue
    if (this.zombies().length === 0 && this.activeSurvivors().length > 1) {
      const c = this.activeSurvivors(); const n = c[Math.floor(Math.random() * c.length)];
      n.role = 'zombie'; n.isPatientZero = true; this.patientZeroId = n.id; this.pzDisguised = true; n.interacting = undefined;
      this.emitTo(n.id, 'event', { type: 'role', role: 'zombie', isPatientZero: true });
    }
    this.checkEnd();
  }

  completeStation(p: SPlayer, objId: string, stId: string) {
    const obj = this.objectives.find((o) => o.id === objId)!;
    const st = obj.stations.find((s) => s.id === stId)!;
    if (st.done) return; // duplicate completion guard
    st.done = true; st.progress = 1; p.objectivesDone++;
    for (const o of this.players.values()) if (o.interacting === stId) o.interacting = undefined;
    if (obj.stations.every((s) => s.done)) {
      obj.done = true;
      this.emitAll('event', { type: 'objective', objectiveId: obj.id, title: obj.title, done: true });
    } else this.emitAll('event', { type: 'objective', objectiveId: obj.id, title: `${obj.title} (${obj.stations.filter((s) => s.done).length}/${obj.stations.length})`, done: false });
    if (!this.missionComplete && this.objectives.every((o) => o.done)) {
      this.missionComplete = true; this.missionTime = this.elapsed;
      this.phase = 'escape'; this.timeLeft = CONFIG.escapeSeconds;
      this.emitAll('event', { type: 'mission_complete' });
      this.emitAll('event', { type: 'phase', phase: 'escape' });
    }
  }

  checkFinalMode() {
    const left = this.activeSurvivors().length;
    if (!this.finalMode && this.startCount > CONFIG.finalSurvivorThreshold + 1 && left <= CONFIG.finalSurvivorThreshold && left > 0) {
      this.finalMode = true; this.hintTimer = 5;
      this.emitAll('event', { type: 'final_mode' });
    }
  }

  private checkEnd() {
    if (this.phase === 'prep') return;
    const active = this.activeSurvivors().length, esc = this.escaped().length;
    if (active === 0) return this.end(esc > 0 ? 'survivor' : 'zombie', esc > 0 ? 'Survivors escaped the town' : 'Everyone was infected');
    if (this.timeLeft <= 0) {
      if (this.phase === 'escape') return this.end(esc > 0 ? 'survivor' : 'zombie', esc > 0 ? 'The escape window closed — some made it out' : 'Nobody reached the escape vehicle');
      return this.end('zombie', 'Time ran out before the mission was finished');
    }
  }

  end(winner: 'survivor' | 'zombie', reason: string) {
    if (this.ended) return;
    this.ended = true; this.phase = 'results';
    const R = CONFIG.rewards;
    const rewards: MatchResult['rewards'] = {};
    const pz = this.players.get(this.patientZeroId);
    const players: MatchResult['players'] = [];
    for (const p of this.players.values()) {
      const won = winner === 'survivor' ? p.role === 'survivor' : p.role === 'zombie';
      const xp = R.base + (won ? R.win : 0) + p.infections * R.infection + (p.escaped ? R.escape : 0) + p.objectivesDone * R.objective
        + (p.correctVote ? R.correctVote : 0) + (p.id === this.lastStandId && p.escaped ? R.lastStand : 0);
      rewards[p.id] = { xp, coins: 0 };
      players.push({ id: p.id, name: p.name, finalRole: p.role, escaped: p.escaped, infections: p.infections, ghost: p.ghost });
    }
    const awards = this.computeAwards(winner);
    for (const a of awards) if (rewards[a.playerId]) rewards[a.playerId].xp += R.award;
    for (const id in rewards) rewards[id].coins = Math.round(rewards[id].xp * R.coinRate);
    this.host.onMatchEnd({
      winner, reason, patientZeroId: this.patientZeroId, patientZeroName: pz?.name ?? '?', infections: this.infectionLog,
      escaped: this.escaped().map((p) => p.name), missionTime: this.missionTime, rewards, players, awards,
    });
  }

  private computeAwards(winner: 'survivor' | 'zombie'): Award[] {
    const all = [...this.players.values()];
    const out: Award[] = [];
    const best = (score: (p: SPlayer) => number, min: number, title: string, icon: string, detail: (p: SPlayer) => string) => {
      const top = all.filter((p) => score(p) >= min).sort((a, b) => score(b) - score(a))[0];
      if (top) out.push({ title, icon, playerId: top.id, name: top.name, detail: detail(top) });
    };
    const pz = this.players.get(this.patientZeroId);
    if (pz) out.push({ title: 'Patient Zero', icon: '🧟', playerId: pz.id, name: pz.name, detail: `Started the outbreak · ${pz.infections} infected` });
    best((p) => (p.isPatientZero ? 0 : p.infections), 1, 'Top Hunter', '🩸', (p) => `${p.infections} infections`);
    best((p) => p.objectivesDone, 1, 'Mechanic', '🔧', (p) => `${p.objectivesDone} tasks fixed`);
    best((p) => p.closeCalls, 2, 'Close Calls', '😰', (p) => `Escaped a zombie's grasp ${p.closeCalls} times`);
    best((p) => p.stunHits, 1, 'Sharp Shooter', '⚡', (p) => `Stunned zombies ${p.stunHits}×`);
    best((p) => p.dist, 60, 'Marathon', '👟', (p) => `Ran ${Math.round(p.dist)} m`);
    const detectives = all.filter((p) => p.correctVote);
    if (detectives.length) out.push({ title: 'Detective', icon: '🔍', playerId: detectives[0].id, name: detectives.map((d) => d.name).join(', '), detail: 'Voted out the hidden zombie' });
    const first = this.infectionLog[0];
    if (first) out.push({ title: 'First to Fall', icon: '💀', playerId: first.victimId, name: first.victimName, detail: `Infected at ${Math.floor(first.t / 60)}:${String(Math.floor(first.t % 60)).padStart(2, '0')}` });
    const ls = this.lastStandId ? this.players.get(this.lastStandId) : undefined;
    if (ls) out.push({ title: 'Last One Standing', icon: '🔥', playerId: ls.id, name: ls.name, detail: ls.escaped ? 'Escaped alone — legend!' : 'Held out to the very end' });
    void winner;
    return out;
  }

  // ---------------- per-viewer snapshot (hides secret info) ----------------
  snapshot(viewerId: string): Snapshot {
    const me = this.players.get(viewerId);
    const meZombie = me?.role === 'zombie';
    const players: NetPlayer[] = [];
    for (const p of this.players.values()) {
      const disguised = p.isPatientZero && this.pzDisguised;
      const appearance = p.role === 'zombie' && !disguised ? 'zombie' : 'survivor';
      const knowRole = p.id === viewerId || (meZombie && p.role === 'zombie') || appearance === 'zombie';
      players.push({
        id: p.id, name: p.name, isBot: p.isBot, connected: p.connected, p: [r2(p.x), 0, r2(p.z)], ry: r2(p.ry), anim: p.anim,
        appearance, role: knowRole ? p.role : undefined, escaped: p.escaped, flashlight: p.flashlight, crouch: p.crouch,
        stunned: p.stunnedT > 0, skin: appearance === 'zombie' ? p.zombieSkin : p.skin, emote: p.emote, ghost: p.ghost || undefined,
      });
    }
    const reveals: Reveal[] = [];
    if (me) {
      if (meZombie) {
        if (me.senseT > 0) for (const s of this.activeSurvivors()) if (Math.hypot(s.x - me.x, s.z - me.z) < CONFIG.abilities.sense.range) reveals.push({ id: s.id, p: [s.x, 0, s.z], kind: 'sense' });
        for (const h of this.howls) for (const s of this.activeSurvivors()) if (Math.hypot(s.x - h.x, s.z - h.z) < CONFIG.abilities.howl.range) reveals.push({ id: s.id, p: [s.x, 0, s.z], kind: 'howl' });
        for (const h of this.hints) reveals.push({ id: h.id, p: [h.x, 0, h.z], kind: 'hint' });
      } else if (me.detectorT > 0) {
        for (const z of this.zombies()) if (Math.hypot(z.x - me.x, z.z - me.z) < CONFIG.items.detector.range) reveals.push({ id: z.id, p: [z.x, 0, z.z], kind: 'detector' });
      }
    }
    const f = me?.interacting ? findStation(this.objectives, me.interacting) : null;
    return {
      t: Date.now(), phase: this.phase, timeLeft: Math.max(0, this.timeLeft), players, objectives: this.objectives, missionComplete: this.missionComplete,
      escapeOpen: this.missionComplete, pickups: this.pickups, reveals,
      survivorsLeft: this.activeSurvivors().length, zombieCount: this.zombies().length, // a count never reveals who
      escapedCount: this.escaped().length, finalMode: this.finalMode,
      lastStandId: this.lastStandId,
      meetingsLeft: me && this.pzDisguised && this.phase === 'hunt' && this.meetingsHeld < CONFIG.meeting.maxPerRound ? me.meetingsLeft : 0,
      meeting: this.meeting ? {
        callerName: this.meeting.callerName, timeLeft: Math.max(0, this.meeting.t),
        candidates: this.meeting.candidates.map((id) => ({ id, name: this.players.get(id)?.name ?? '?' })),
        voterIds: this.meeting.voters, votedIds: [...this.meeting.votes.keys()], myVote: this.meeting.votes.get(viewerId), result: this.meeting.result,
      } : undefined,
      self: me && {
        role: me.role, isPatientZero: me.isPatientZero, stamina: me.stamina, battery: me.battery, items: me.items, cooldowns: me.cd,
        speedBurst: me.speedBurstT, interacting: me.interacting,
        interactProgress: f ? (me.role === 'survivor' ? f.st.progress : me.fakeProgress) : 0, slowed: me.slowT,
      },
    };
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100;
