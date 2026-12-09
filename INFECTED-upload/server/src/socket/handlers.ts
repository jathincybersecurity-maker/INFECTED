import type { Server, Socket } from 'socket.io';
import type { RoomManager } from '../matchmaking/RoomManager';
import type { Room } from '../rooms/Room';
import { RateLimiter, cleanName, isStr } from '../validation/validate';
import { store, buyCosmetic, claimMission } from '../database/store';

type Ack = (res: { ok: boolean; error?: string; [k: string]: unknown }) => void;
const ack = (cb: unknown): Ack => (typeof cb === 'function' ? (cb as Ack) : () => {});

export function registerHandlers(io: Server, rm: RoomManager) {
  const limiter = new RateLimiter();

  io.on('connection', (socket: Socket) => {
    const auth = socket.handshake.auth as { playerId?: string; name?: string };
    const playerId = isStr(auth.playerId, 40) && /^[\w-]+$/.test(auth.playerId) ? auth.playerId : socket.id;
    let name = cleanName(auth.name);
    let room: Room | null = null;
    socket.emit('profile', store.get(playerId, name));

    const join = (r: Room) => {
      if (room && room !== r) leave();
      room = r;
      socket.join(r.code);
      r.addHuman(playerId, name, socket.id);
      rm.playerRoom.set(playerId, r.code);
      r.broadcastRoom();
      if (r.lastResult) socket.emit('results', r.lastResult);
      socket.emit('voicePeers', [...r.voice]);
    };
    const leave = () => {
      if (!room) return;
      socket.leave(room.code);
      if (room.match) { const p = room.players.get(playerId); if (p) { p.connected = false; p.disconnectedAt = 0; } } // immediate drop
      room.removePlayer(playerId);
      rm.playerRoom.delete(playerId);
      room = null;
    };

    // Reconnection: put the player back into the room/match they were in.
    const prev = rm.playerRoom.get(playerId);
    const prevRoom = prev ? rm.get(prev) : undefined;
    if (prevRoom && prevRoom.players.has(playerId)) {
      join(prevRoom);
      socket.emit('rejoined', { code: prevRoom.code, inMatch: !!prevRoom.match });
    }

    socket.on('setName', (n: unknown) => { name = cleanName(n); const p = store.get(playerId, name); store.save(p); socket.emit('profile', p); });
    socket.on('quickPlay', (cb) => { const r = rm.quickPlay(); join(r); ack(cb)({ ok: true, code: r.code }); });
    socket.on('createRoom', (opts: { isPrivate?: boolean }, cb) => { const r = rm.create(opts?.isPrivate !== false); join(r); ack(cb)({ ok: true, code: r.code }); });
    socket.on('joinRoom', (code: unknown, cb) => {
      const r = isStr(code, 8) ? rm.get(code) : undefined;
      if (!r) return ack(cb)({ ok: false, error: 'Room not found' });
      if (!r.players.has(playerId) && !r.canJoin()) return ack(cb)({ ok: false, error: r.phase !== 'lobby' ? 'Match in progress — try again after this round' : 'Room is full' });
      join(r); ack(cb)({ ok: true, code: r.code });
    });
    socket.on('leaveRoom', () => leave());
    socket.on('ready', (v: unknown) => { const p = room?.players.get(playerId); if (p && room?.phase === 'lobby') { p.ready = !!v; room.broadcastRoom(); } });
    socket.on('botMode', (v: unknown) => { if (room && room.hostId === playerId && room.phase === 'lobby') room.setBotMode(!!v); });
    socket.on('kick', (id: unknown) => { if (room && room.hostId === playerId && room.phase === 'lobby' && typeof id === 'string' && id !== playerId) { const s = room.players.get(id)?.socketId; room.removePlayer(id); rm.playerRoom.delete(id); if (s) io.to(s).emit('kicked'); } });
    socket.on('start', (cb) => { const err = room ? room.start(playerId) : 'Not in a room'; ack(cb)(err ? { ok: false, error: err } : { ok: true }); });
    socket.on('chat', (t: unknown) => { const p = room?.players.get(playerId); if (p && typeof t === 'string' && limiter.allow(socket.id + 'chat', 2, 5)) room!.chat(p, t); });

    // in-match actions — all validated in Match
    const inMatch = () => { const p = room?.players.get(playerId); return room?.match && p ? { m: room.match, p } : null; };
    socket.on('input', (inp) => { const c = inMatch(); if (c && limiter.allow(socket.id + 'in', 40, 60)) c.m.input(c.p, inp); });
    socket.on('interact', (id) => { const c = inMatch(); if (c && limiter.allow(socket.id + 'act', 8)) c.m.interact(c.p, id); });
    socket.on('stopInteract', () => { const c = inMatch(); if (c) c.m.stopInteract(c.p); });
    socket.on('infect', () => { const c = inMatch(); if (c && limiter.allow(socket.id + 'inf', 4)) c.m.infectAttempt(c.p); });
    socket.on('ability', (a) => { const c = inMatch(); if (c && limiter.allow(socket.id + 'ab', 4)) c.m.ability(c.p, a); });
    socket.on('useItem', (i) => { const c = inMatch(); if (c && limiter.allow(socket.id + 'it', 3)) c.m.useItem(c.p, i); });
    socket.on('flashlight', () => { const c = inMatch(); if (c && limiter.allow(socket.id + 'fl', 5)) c.m.toggleFlashlight(c.p); });
    socket.on('meeting', () => { const c = inMatch(); if (c && limiter.allow(socket.id + 'mt', 2)) { const err = c.m.callMeeting(c.p); if (err) socket.emit('event', { type: 'toast', text: err }); } });
    socket.on('vote', (t) => { const c = inMatch(); if (c && limiter.allow(socket.id + 'vt', 4)) c.m.vote(c.p, t); });
    // ---- proximity voice: the server only relays WebRTC signalling between voice members of the same room ----
    socket.on('voiceJoin', () => { if (room) { room.voice.add(playerId); room.broadcastVoice(); } });
    socket.on('voiceLeave', () => { if (room && room.voice.delete(playerId)) room.broadcastVoice(); });
    socket.on('rtc', (d: { to?: unknown; data?: unknown }) => {
      if (!room || !d || typeof d.to !== 'string' || !room.voice.has(playerId) || !room.voice.has(d.to)) return;
      if (!limiter.allow(socket.id + 'rtc', 60, 120)) return;
      const json = JSON.stringify(d.data ?? null); if (json.length > 20000) return;
      const s = room.players.get(d.to)?.socketId; if (s) io.to(s).emit('rtc', { from: playerId, data: d.data });
    });
    socket.on('emote', (e) => { const c = inMatch(); if (c && limiter.allow(socket.id + 'em', 1, 2)) c.m.emote(c.p, e); });

    // progression
    socket.on('buy', (d: { kind?: string; id?: string }, cb) => {
      const p = store.get(playerId);
      const kinds = ['survivor', 'zombie', 'titles', 'emotes'] as const;
      if (!d || !kinds.includes(d.kind as never) || typeof d.id !== 'string') return ack(cb)({ ok: false, error: 'Bad request' });
      const err = buyCosmetic(p, d.kind as (typeof kinds)[number], d.id);
      if (!err) { store.save(p); const rp = room?.players.get(playerId); if (rp) { rp.skin = p.skin; rp.zombieSkin = p.zombieSkin; rp.title = p.title; room!.broadcastRoom(); } }
      socket.emit('profile', p); ack(cb)(err ? { ok: false, error: err } : { ok: true });
    });
    socket.on('claim', (id: unknown, cb) => {
      const p = store.get(playerId);
      const err = typeof id === 'string' ? claimMission(p, id) : 'Bad request';
      if (!err) store.save(p);
      socket.emit('profile', p); ack(cb)(err ? { ok: false, error: err } : { ok: true });
    });

    socket.on('disconnect', () => {
      if (!room) return;
      const p = room.players.get(playerId);
      if (!p || p.socketId !== socket.id) return; // a newer socket already took over
      if (room.voice.delete(playerId)) room.broadcastVoice();
      if (room.match) { p.connected = false; p.disconnectedAt = Date.now(); p.socketId = null; room.broadcastRoom(); }
      else { room.removePlayer(playerId); rm.playerRoom.delete(playerId); }
    });
  });
}
