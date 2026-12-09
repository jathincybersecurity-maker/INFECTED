// End-to-end multiplayer test: boots the real server and drives 3 independent Socket.IO clients
// through two full rounds (zombie win, then survivor win), checking the rules along the way.
import { spawn } from 'node:child_process';
import { io, type Socket } from 'socket.io-client';
import type { GameEvent, MatchResult, RoomInfo, Snapshot } from '../shared/types';
import { ESCAPE_ZONE, colliders, resolveCollision } from '../shared/map';
import { PathFollower } from '../shared/nav';

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
let failures = 0;
const check = (cond: unknown, msg: string) => { console.log(`${cond ? '  ✔' : '  ✘'} ${msg}`); if (!cond) failures++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Client {
  s: Socket; room?: RoomInfo; snap?: Snapshot; events: GameEvent[] = []; result?: MatchResult; role?: string; pz = false;
  x = 0; z = 0;
  constructor(public id: string, public name: string) {
    this.s = io(URL, { auth: { playerId: id, name }, transports: ['websocket'], forceNew: true });
    this.s.on('room', (r) => (this.room = r));
    this.s.on('snap', (s: Snapshot) => {
      this.snap = s;
      const me = s.players.find((p) => p.id === this.id);
      if (me && !this.moving) { this.x = me.p[0]; this.z = me.p[2]; }
    });
    this.s.on('event', (e: GameEvent) => { this.events.push(e); if (e.type === 'role') { this.role = e.role; this.pz = e.isPatientZero; } });
    this.s.on('results', (r) => (this.result = r));
    this.s.on('correction', (c) => { this.x = c.p[0]; this.z = c.p[2]; });
  }
  moving = false;
  nav = new PathFollower();
  emit<T = { ok: boolean; error?: string; code?: string }>(ev: string, ...args: unknown[]): Promise<T> { return new Promise((r) => this.s.emit(ev, ...args, r)); }
  /** Walk like a real player: 5 m/s, door-aware routing, same collision as the client. */
  async walkTo(tx: number, tz: number, within = 1.2, maxMs = 40000) {
    this.moving = true;
    const t0 = Date.now();
    while (Math.hypot(tx - this.x, tz - this.z) > within && Date.now() - t0 < maxMs) {
      const [wx, wz] = this.nav.next(this.x, this.z, tx, tz, !!this.snap?.escapeOpen, 0.05);
      const dx = wx - this.x, dz = wz - this.z, d = Math.hypot(dx, dz) || 1;
      const step = Math.min(d, 0.22);
      [this.x, this.z] = resolveCollision(this.x + (dx / d) * step, this.z + (dz / d) * step, colliders(!!this.snap?.escapeOpen));
      this.s.emit('input', { p: [this.x, 0, this.z], ry: Math.atan2(dx, dz), anim: 'walk', crouch: false, sprint: false, seq: 0 });
      await wait(50);
    }
    this.moving = false;
    return Math.hypot(tx - this.x, tz - this.z) <= within;
  }
  me() { return this.snap?.players.find((p) => p.id === this.id); }
}

async function main() {
  const server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/src/index.ts'], {
    env: { ...process.env, GAME_PORT: String(PORT), INFECTED_PREP: '2', INFECTED_RESULTS: '2' }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((res) => server.stdout!.on('data', (d) => String(d).includes('server on') && res()));
  try {
    const run = Date.now().toString(36);
    const A = new Client(`tA${run}`, 'Alice'), B = new Client(`tB${run}`, 'Bob'), C = new Client(`tC${run}`, 'Cara');
    const all = [A, B, C];
    await wait(400);

    console.log('\n[Lobby]');
    const cr = await A.emit('createRoom', { isPrivate: true });
    check(cr.ok && cr.code, `room created (${cr.code})`);
    const bad = await B.emit('joinRoom', 'ZZZZZ');
    check(!bad.ok, 'joining a non-existent code is rejected');
    check((await B.emit('joinRoom', cr.code)).ok && (await C.emit('joinRoom', cr.code)).ok, 'two friends joined by room code');
    await wait(200);
    check(all.every((c) => c.room?.players.length === 3), 'all 3 clients see the same 3-player list');
    check(A.room?.players.every((p) => !p.isBot), 'no fake players in the room');
    const notReady = await A.emit('start');
    check(!notReady.ok, `start blocked until everyone is ready ("${notReady.error}")`);
    B.s.emit('ready', true); C.s.emit('ready', true); await wait(200);
    const nonHost = await B.emit('start');
    check(!nonHost.ok, 'non-host cannot start');

    // ---------------- Round 1: zombies win ----------------
    console.log('\n[Round 1 — infection]');
    check((await A.emit('start')).ok, 'host started the match');
    await wait(500);
    const zombies = all.filter((c) => c.role === 'zombie');
    check(zombies.length === 1 && zombies[0].pz, 'server picked exactly one initial zombie');
    const Z = zombies[0]; const S = all.filter((c) => c !== Z);
    const zeroId1 = Z.id;
    for (const s of S) {
      const view = s.snap!.players.find((p) => p.id === Z.id)!;
      check(view.appearance === 'survivor' && view.role === undefined, `${s.name} sees ${Z.name} as a normal human (role hidden)`);
    }
    check(Z.snap!.self?.role === 'zombie', 'the zombie knows its own role');
    // zombie tries to complete an objective → must not progress
    await wait(2200); // prep over (INFECTED_PREP=2)
    check(A.snap?.phase === 'hunt', 'prep → hunt phase');
    const st = Z.snap!.objectives[0].stations[0];
    await Z.walkTo(st.pos[0], st.pos[2], 1.5);
    Z.s.emit('interact', st.id); await wait(1500);
    const st2 = A.snap!.objectives[0].stations.find((x) => x.id === st.id)!;
    check(st2.progress === 0 && !st2.done, 'a zombie cannot progress survivor objectives');
    Z.s.emit('stopInteract');
    // cheat attempt: teleport
    const before = { x: Z.x, z: Z.z };
    Z.s.emit('input', { p: [before.x + 40, 0, before.z], ry: 0, anim: 'run', crouch: false, sprint: true, seq: 0 });
    await wait(300);
    const after = A.snap!.players.find((p) => p.id === Z.id)!;
    check(Math.hypot(after.p[0] - before.x, after.p[2] - before.z) < 5, 'teleport cheat rejected by server movement validation');

    for (const [i, s] of S.entries()) {
      const target = s.me()!.p;
      await Z.walkTo(target[0], target[2], 1.2);
      Z.s.emit('infect'); Z.s.emit('infect'); // duplicate request
      await wait(600);
      check(s.role === 'zombie', `${s.name} was infected and is now a zombie`);
      const seen = all.map((c) => c.snap!.players.find((p) => p.id === s.id)!.appearance === 'zombie' || c.events.some((e) => e.type === 'infected' && e.victimId === s.id));
      check(seen.every(Boolean), `every client sees ${s.name} transformed`);
      if (i === 0) {
        const pzSeen = S[1].snap!.players.find((p) => p.id === Z.id)!.appearance;
        check(pzSeen === 'zombie', 'initial zombie is revealed to everyone after the first infection');
        check(A.events.filter((e) => e.type === 'infected' && e.victimId === s.id).length === 1, 'duplicate infection request produced only one infection');
        await wait(CONFIGinfectCooldownMs);
      }
    }
    await wait(800);
    check(all.every((c) => c.result?.winner === 'zombie'), 'zombie victory when every survivor is infected');
    check(A.result?.patientZeroId === zeroId1 && A.result?.infections.length === 2, 'results list initial zombie + infection history');
    check(Object.keys(A.result?.rewards ?? {}).length === 3, 'XP/coins awarded to every player');

    // ---------------- Round 2: survivors win ----------------
    console.log('\n[Round 2 — mission + escape]');
    await wait(2600); // results → lobby
    check(A.room?.phase === 'lobby', 'room returned to lobby after results');
    all.forEach((c) => { c.result = undefined; c.events = []; c.role = undefined; });
    B.s.emit('ready', true); C.s.emit('ready', true); await wait(200);
    check((await A.emit('start')).ok, 'second round started');
    await wait(500);
    const Z2 = all.find((c) => c.role === 'zombie')!;
    check(Z2.id !== zeroId1, `next round picked a different initial zombie (${Z2.name})`);
    const S2 = all.filter((c) => c !== Z2);
    await wait(2200);
    // survivors split the stations
    const stations = A.snap!.objectives.flatMap((o) => o.stations);
    let k = 0;
    await Promise.all(S2.map(async (s, si) => {
      for (const sta of stations.filter((_, j) => j % 2 === si)) {
        await s.walkTo(sta.pos[0], sta.pos[2], 1.6);
        s.s.emit('interact', sta.id);
        const t0 = Date.now();
        while (!s.snap!.objectives.flatMap((o) => o.stations).find((x) => x.id === sta.id)!.done && Date.now() - t0 < 10000) await wait(100);
        k++;
      }
    }));
    await wait(300);
    check(A.snap!.objectives.every((o) => o.done), `survivors completed all objectives (${k} stations) — synced to every client`);
    check(A.snap!.missionComplete && A.snap!.phase === 'escape' && Z2.snap!.escapeOpen, 'escape phase opened for everyone');
    for (const s of S2) await s.walkTo(40, 0, 1.5);
    await Promise.all(S2.map((s) => s.walkTo(ESCAPE_ZONE.x, ESCAPE_ZONE.z, 1.0)));
    await wait(800);
    check(all.every((c) => c.result?.winner === 'survivor'), 'survivor victory when survivors escape');
    check(A.result?.escaped.length === 2, 'results list escaped players');

    // ---------------- Reconnection ----------------
    console.log('\n[Reconnect]');
    await wait(2600);
    B.s.emit('ready', true); C.s.emit('ready', true); await wait(200);
    await A.emit('start'); await wait(400);
    C.s.disconnect(); await wait(400);
    check(A.room?.players.find((p) => p.id === C.id)?.connected === false, 'disconnect is shown to others, player kept during grace period');
    const C2 = new Client(C.id, 'Cara');
    let rejoined = false; C2.s.on('rejoined', () => (rejoined = true));
    await wait(800);
    check(rejoined && !!C2.snap && C2.snap.players.length === 3, 'reconnecting client is returned to the running match');

    all.concat(C2).forEach((c) => c.s.disconnect());
  } finally {
    server.kill();
  }
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll multiplayer checks passed');
  process.exit(failures ? 1 : 0);
}
const CONFIGinfectCooldownMs = 4200;
main().catch((e) => { console.error(e); process.exit(1); });
