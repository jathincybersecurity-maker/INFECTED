import type { Server } from 'socket.io';
import { CONFIG } from '../../../shared/config';
import type { ChatMsg, MatchResult, Phase, RoomInfo } from '../../../shared/types';
import { newPlayer, type SPlayer } from '../players/SPlayer';
import { Match } from '../game/Match';
import { store, applyMatch } from '../database/store';

const BOT_NAMES = ['Ash', 'Briar', 'Cole', 'Dusk', 'Ember', 'Flint', 'Grim', 'Hollow', 'Ivy', 'Jinx'];

export class Room {
  players = new Map<string, SPlayer>();
  /** Players who switched voice chat on (only they exchange WebRTC offers). */
  voice = new Set<string>();
  broadcastVoice() { this.io.to(this.code).emit('voicePeers', [...this.voice].filter((id) => this.players.get(id)?.connected)); }
  hostId = '';
  match: Match | null = null;
  lastResult: MatchResult | null = null;
  recentZeros: string[] = [];
  botMode = false;
  resultsT = 0;
  emptySince = 0;

  constructor(public code: string, public isPrivate: boolean, private io: Server) {}

  get phase(): Phase { return this.match ? this.match.phase : this.lastResult && this.resultsT > 0 ? 'results' : 'lobby'; }
  humans() { return [...this.players.values()].filter((p) => !p.isBot); }
  isFull() { return this.players.size >= CONFIG.maxPlayers && !this.players.size; }
  canJoin() { return this.humans().length < CONFIG.maxPlayers && this.phase === 'lobby'; }

  addHuman(id: string, name: string, socketId: string): SPlayer {
    let p = this.players.get(id);
    if (!p) {
      // make room by removing a bot if needed
      if (this.players.size >= CONFIG.maxPlayers) {
        const bot = [...this.players.values()].find((b) => b.isBot); if (bot) this.players.delete(bot.id);
      }
      p = newPlayer(id, name, false);
      const prof = store.get(id, name);
      p.skin = prof.skin; p.zombieSkin = prof.zombieSkin; p.level = prof.level; p.title = prof.title;
      this.players.set(id, p);
    }
    p.socketId = socketId; p.connected = true; p.name = name;
    if (!this.hostId || !this.players.get(this.hostId)?.connected) this.hostId = id;
    this.emptySince = 0;
    return p;
  }

  removePlayer(id: string) {
    if (this.voice.delete(id)) this.broadcastVoice();
    this.players.delete(id);
    if (this.hostId === id) this.hostId = this.humans().find((h) => h.connected)?.id ?? '';
    if (this.humans().length === 0) { for (const b of [...this.players.values()]) if (b.isBot) this.players.delete(b.id); this.emptySince = Date.now(); }
    this.broadcastRoom();
  }

  setBotMode(on: boolean) {
    this.botMode = on;
    for (const p of [...this.players.values()]) if (p.isBot) this.players.delete(p.id);
    if (on) {
      let i = 0;
      while (this.players.size < CONFIG.botFillTarget) {
        const id = `bot_${this.code}_${i}`;
        const b = newPlayer(id, `[BOT] ${BOT_NAMES[i % BOT_NAMES.length]}`, true);
        b.skin = ['default', 'hoodie', 'ranger', 'medic'][i % 4];
        this.players.set(id, b); i++;
      }
    }
    this.broadcastRoom();
  }

  info(): RoomInfo {
    return {
      code: this.code, isPrivate: this.isPrivate, hostId: this.hostId, phase: this.phase, botMode: this.botMode,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, ready: p.ready, isBot: p.isBot, isHost: p.id === this.hostId, connected: p.connected, skin: p.skin, level: p.level, title: p.title })),
    };
  }
  broadcastRoom() { this.io.to(this.code).emit('room', this.info()); }

  chat(from: SPlayer, text: string) {
    const clean = text.replace(/[<>]/g, '').slice(0, 140).trim();
    if (!clean) return;
    // In a match: zombies talk on the zombie channel. Survivors (and a still-disguised patient zero) on the survivor channel.
    let channel: ChatMsg['channel'] = 'all';
    if (this.match && !this.match.ended) {
      const disguised = from.isPatientZero && this.match.pzDisguised;
      channel = from.role === 'zombie' && !disguised ? 'zombie' : 'survivor';
    }
    const msg: ChatMsg = { from: from.id, name: from.name, text: clean, channel, t: Date.now() };
    for (const p of this.players.values()) {
      if (p.isBot || !p.socketId) continue;
      if (channel === 'all') { this.io.to(p.socketId).emit('chat', msg); continue; }
      const disguised = p.isPatientZero && this.match!.pzDisguised;
      const pChan = p.role === 'zombie' && !disguised ? 'zombie' : 'survivor';
      // the disguised patient zero also secretly hears the zombie channel
      if (pChan === channel || (disguised && channel === 'zombie') || p.escaped) this.io.to(p.socketId).emit('chat', msg);
    }
  }

  start(byId: string): string | null {
    if (byId !== this.hostId) return 'Only the host can start';
    if (this.phase !== 'lobby') return 'Match already running';
    const humans = this.humans().filter((h) => h.connected);
    if (this.players.size < CONFIG.minPlayersToStart) return `Need at least ${CONFIG.minPlayersToStart} players (enable Bot testing mode to practice)`;
    if (humans.some((h) => !h.ready && h.id !== this.hostId)) return 'Everyone must be ready';
    for (const p of [...this.players.values()]) if (!p.isBot && !p.connected) this.players.delete(p.id);
    this.lastResult = null;
    this.match = new Match(this.players, {
      emitTo: (id, ev, data) => { const s = this.players.get(id)?.socketId; if (s) this.io.to(s).emit(ev, data); },
      emitAll: (ev, data) => this.io.to(this.code).emit(ev, data),
      onMatchEnd: (r) => this.onMatchEnd(r),
    }, this.recentZeros);
    this.recentZeros = [this.match.patientZeroId, ...this.recentZeros].slice(0, Math.max(1, Math.floor(this.players.size / 2)));
    this.broadcastRoom();
    return null;
  }

  private onMatchEnd(r: MatchResult) {
    this.lastResult = r;
    for (const p of this.humans()) {
      const rw = r.rewards[p.id]; if (!rw) continue;
      const prof = store.get(p.id, p.name);
      const pr = r.players.find((x) => x.id === p.id)!;
      const win = r.winner === 'survivor' ? pr.finalRole === 'survivor' : pr.finalRole === 'zombie';
      applyMatch(prof, { win, xp: rw.xp, coins: rw.coins, infections: pr.infections, escaped: pr.escaped, objectives: this.match?.players.get(p.id)?.objectivesDone ?? 0 });
      prof.recent = [...r.players.filter((x) => x.id !== p.id && !x.id.startsWith('bot_')).map((x) => ({ id: x.id, name: x.name, t: Date.now() })), ...prof.recent.filter((x) => !r.players.some((y) => y.id === x.id))].slice(0, 20);
      p.level = prof.level;
      store.save(prof);
      if (p.socketId) this.io.to(p.socketId).emit('profile', prof);
    }
    this.io.to(this.code).emit('results', r);
    this.resultsT = CONFIG.resultsSeconds;
  }

  tick(dt: number) {
    if (this.match) {
      this.match.tick(dt);
      // drop players whose reconnect grace expired
      const now = Date.now();
      for (const p of [...this.players.values()]) {
        if (!p.isBot && !p.connected && now - p.disconnectedAt > CONFIG.reconnectGraceSeconds * 1000) {
          this.players.delete(p.id);
          if (this.hostId === p.id) this.hostId = this.humans().find((h) => h.connected)?.id ?? '';
          this.io.to(this.code).emit('event', { type: 'toast', text: `${p.name} left the match` });
        }
      }
      if (this.humans().length === 0) this.match.end('zombie', 'All players left');
      if (this.match.ended) { this.match = null; this.broadcastRoom(); return; }
      for (const p of this.players.values()) if (p.socketId && p.connected) this.io.to(p.socketId).emit('snap', this.match.snapshot(p.id));
    } else if (this.resultsT > 0) {
      this.resultsT -= dt;
      if (this.resultsT <= 0) {
        for (const p of this.players.values()) { p.ready = p.isBot; p.role = 'survivor'; }
        this.lastResult = null;
        this.broadcastRoom();
      }
    }
  }
}
