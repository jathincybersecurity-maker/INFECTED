import { voice } from '../voice/voice';
import { io, type Socket } from 'socket.io-client';
import type { ChatMsg, GameEvent, MatchResult, Profile, RoomInfo, Snapshot } from '../../../shared/types';
import { useGame } from '../store/useGame';
import { audio } from '../audio/audio';
import { net } from '../game/netState';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (socket) return socket;
  const { playerId, name } = useGame.getState();
  // VITE_SERVER_URL points a separately hosted frontend (e.g. Vercel) at the game server; empty = same origin
  const url = import.meta.env.VITE_SERVER_URL as string | undefined;
  socket = io(url || undefined, { auth: { playerId, name: name || 'Player' }, transports: ['websocket', 'polling'], reconnectionDelay: 500 });
  const g = () => useGame.getState();

  socket.on('connect', () => g().set({ connected: true }));
  socket.on('disconnect', () => { g().set({ connected: false }); if (g().screen === 'game') g().toast('Connection lost — reconnecting…', 'danger'); });
  socket.on('profile', (p: Profile) => g().set({ profile: p }));
  socket.on('room', (r: RoomInfo) => {
    const s = g();
    s.set({ room: r });
    if (r.phase === 'prep' || r.phase === 'hunt' || r.phase === 'escape') { if (s.screen !== 'game') s.set({ screen: 'game', result: null }); }
    else if (r.phase === 'lobby' && s.screen === 'game' && !s.result) s.set({ screen: 'lobby', snap: null });
    else if (s.screen === 'menu' || s.screen === 'game') { if (r.phase === 'lobby' && s.screen === 'menu') s.set({ screen: 'lobby' }); }
  });
  socket.on('rejoined', (d: { inMatch: boolean }) => { g().set({ screen: d.inMatch ? 'game' : 'lobby' }); g().toast('Reconnected to your room', 'good'); });
  socket.on('kicked', () => { g().set({ room: null, screen: 'menu' }); g().toast('You were removed from the room', 'danger'); });
  socket.on('snap', (s: Snapshot) => { net.onSnapshot(s); g().set({ snap: s, role: s.self?.role ?? g().role }); });
  socket.on('correction', (c: { p: [number, number, number] }) => net.onCorrection(c.p));
  socket.on('chat', (m: ChatMsg) => g().set({ chat: [...g().chat.slice(-40), m] }));
  socket.on('results', (r: MatchResult) => { g().set({ result: r, screen: 'game' }); audio.setTension(false); audio.play(r.winner === 'survivor' ? 'escape' : 'growl'); });
  socket.on('howl', (d: { p: [number, number, number] }) => audio.play('howl', { x: d.p[0], y: 1.6, z: d.p[2] }, 1.4));
  socket.on('event', (e: GameEvent) => handleEvent(e));
  socket.on('voicePeers', (ids: string[]) => voice.setMembers(Array.isArray(ids) ? ids : []));
  socket.on('rtc', (d: { from: string; data: never }) => void voice.onSignal(d.from, d.data));
  return socket;
}

let streak = 0, lastInfect = 0;
const STREAK = ['INFECTED!', 'DOUBLE INFECT!', 'TRIPLE INFECT!', 'RAMPAGE!', 'APOCALYPSE!'];
function handleEvent(e: GameEvent) {
  const s = useGame.getState();
  const me = s.playerId;
  const pos = (p: [number, number, number]) => ({ x: p[0], y: 1, z: p[2] });
  switch (e.type) {
    case 'role':
      s.set({ role: e.role, isPatientZero: e.isPatientZero });
      if (e.isPatientZero) s.toast('YOU ARE THE ZOMBIE. Blend in… then infect them all.', 'danger');
      else if (e.role === 'survivor') s.toast('You are a SURVIVOR. One of your friends is the zombie.', 'good');
      break;
    case 'phase':
      if (e.phase === 'hunt') { s.toast('The hunt has begun', 'danger'); audio.play('growl', undefined, 0.4); }
      if (e.phase === 'prep') { net.reset(); s.set({ result: null, screen: 'game', chatOpen: false }); audio.init(); audio.startAmbience(); }
      break;
    case 'infected':
      net.onInfected(e.victimId, e.zombieId);
      audio.play('infect', pos(e.pos)); setTimeout(() => audio.play('transform', pos(e.pos)), 200);
      if (e.zombieId === me) {
        const t = performance.now(); streak = t - lastInfect < 12000 ? streak + 1 : 0; lastInfect = t;
        s.popup(STREAK[Math.min(streak, STREAK.length - 1)], '#a8ff3a', `+${50 + streak * 25} XP · ${e.victimName}`);
      } else if (e.victimId === me) s.popup('YOU TURNED', '#ff4a4a', 'Now hunt them down');
      s.toast(e.victimId === me ? 'You have been INFECTED! Hunt the survivors.' : `${e.victimName} has been infected!`, 'danger');
      break;
    case 'revealed':
      net.onInfected(e.id, e.id);
      s.toast(`${net.players.get(e.id)?.name ?? 'Someone'} was the first zombie!`, 'danger');
      break;
    case 'objective': if (e.done && s.role !== 'zombie') s.popup('OBJECTIVE DONE', '#ffd166', '+40 XP · ' + e.title); audio.play(e.done ? 'complete' : 'objective'); s.toast(e.done ? `✔ ${e.title}` : e.title, 'good'); break;
    case 'mission_complete': audio.play('alarm'); audio.play('gate', { x: 51.5, y: 1, z: 0 }); s.toast('MISSION COMPLETE — the gate is open! Reach the escape vehicle (east road)!', 'good'); break;
    case 'meeting': audio.play('alarm'); s.popup('EMERGENCY MEETING', '#ff5d5d', `called by ${e.callerName}`); break;
    case 'meeting_result':
      if (e.wasZombie) { audio.play('complete'); s.popup('ZOMBIE CAUGHT!', '#a8ff3a', `${e.ejectedName} was Patient Zero`); }
      else if (e.ejectedName) s.popup(e.ejectedId === me ? 'YOU ARE A GHOST' : 'WRONG CHOICE', '#b9b9ff', e.ejectedId === me ? 'You can still fix objectives' : `${e.ejectedName} was innocent`);
      break;
    case 'last_stand':
      audio.setTension(true); audio.play('alarm');
      s.popup(e.id === me ? 'LAST ONE STANDING' : 'ONE SURVIVOR LEFT', '#ff7a2a', e.id === me ? 'Escape alone for +100 XP' : `Catch ${e.name}!`);
      break;
    case 'final_mode': audio.setTension(true); s.toast(s.role === 'zombie' ? 'Only a few survivors left — their locations flicker on your radar' : 'FINAL SURVIVORS — you are faster now. Finish the mission!', 'danger'); break;
    case 'escaped': audio.play('escape'); if (e.id === me) s.popup('ESCAPED!', '#7fe3ff', '+120 XP'); s.toast(e.id === me ? 'You escaped!' : `${e.name} escaped!`, 'good'); break;
    case 'stun': audio.play('stun', pos(e.pos)); if (e.target === me) s.toast('You were stunned!', 'danger'); if (e.by === me && e.target) s.popup('STUNNED!', '#9fe8ff', 'Run!'); net.flash(e.pos, '#9fe8ff'); break;
    case 'ability':
      if (e.ability === 'howl') audio.play('howl', net.posOf(e.id), 1);
      if (e.ability === 'speedBurst') audio.play('whoosh', net.posOf(e.id));
      if (e.id === me) s.toast({ sense: 'Zombie Sense — survivors revealed', speedBurst: 'Speed Burst!', howl: 'HOWL — survivors revealed to your team' }[e.ability], 'info');
      break;
    case 'attack': net.onAttack(e.id); audio.play('growl', net.posOf(e.id), 0.5); break;
    case 'pickup': audio.play('pickup', net.posOf(e.by)); if (e.by === me) s.toast(`Picked up ${e.item}`, 'good'); break;
    case 'toast': s.toast(e.text); break;
  }
}

export function emitAck<T = { ok: boolean; error?: string; code?: string }>(ev: string, ...args: unknown[]): Promise<T> {
  return new Promise((resolve) => {
    const s = getSocket();
    const timer = setTimeout(() => resolve({ ok: false, error: 'Server did not respond' } as T), 5000);
    s.emit(ev, ...args, (r: T) => { clearTimeout(timer); resolve(r); });
  });
}
