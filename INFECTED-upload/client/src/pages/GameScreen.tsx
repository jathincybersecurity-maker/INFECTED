import { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { CONFIG } from '../../../shared/config';
import { useGame } from '../store/useGame';
import { GameWorld } from '../game/GameWorld';
import { HUD } from '../components/HUD';
import { Results } from '../components/Results';
import { Meeting } from '../components/Meeting';
import { MobileControls } from '../components/MobileControls';
import { input, resetInput } from '../game/input';
import { local, net } from '../game/netState';
import { getSocket } from '../multiplayer/socket';
import { audio } from '../audio/audio';

const EMOTES = ['wave', 'point', 'dance', 'shrug'];

/** Shared action logic (keyboard + mobile buttons). */
export function doAction(a: 'interact' | 'interactUp' | 'q' | 'r' | 'f' | 'x' | 'crouch' | 'emote') {
  const g = useGame.getState(); const s = g.snap; const self = s?.self; const sock = getSocket();
  if (!s || !self) return;
  const zombie = self.role === 'zombie';
  const me = net.players.get(g.playerId);
  const disguised = zombie && me?.appearance === 'survivor';
  const nearStation = () => s.objectives.flatMap((o) => o.stations).filter((st) => !st.done).map((st) => ({ st, d: Math.hypot(st.pos[0] - local.x, st.pos[2] - local.z) })).sort((a, b) => a.d - b.d)[0];
  switch (a) {
    case 'interact': {
      if (zombie) {
        const victimNear = [...net.players.values()].some((p) => p.id !== g.playerId && p.appearance === 'survivor' && !p.escaped && Math.hypot(p.x - local.x, p.z - local.z) < CONFIG.infectRange + 0.5);
        const ns = nearStation();
        if (disguised && !victimNear && ns && ns.d < CONFIG.interactRange) { sock.emit('interact', ns.st.id); return; }
        if (s.phase !== 'prep') sock.emit('infect');
        return;
      }
      const pk = s.pickups.find((p) => p.active && Math.hypot(p.pos[0] - local.x, p.pos[2] - local.z) < CONFIG.interactRange);
      if (pk) { sock.emit('interact', pk.id); return; }
      const ns = nearStation();
      if (ns && ns.d < CONFIG.interactRange) sock.emit('interact', ns.st.id);
      return;
    }
    case 'interactUp': if (self.interacting) sock.emit('stopInteract'); return;
    case 'q': if (zombie) sock.emit('ability', 'sense'); else sock.emit('useItem', g.selectedItem); return;
    case 'x': if (zombie) sock.emit('ability', 'speedBurst'); return;
    case 'r': if (zombie) sock.emit('ability', 'howl'); return;
    case 'f': if (!zombie || disguised) sock.emit('flashlight'); else sock.emit('ability', 'speedBurst'); return;
    case 'crouch': input.crouch = !input.crouch; return;
    case 'emote': { const owned = g.profile?.emotes ?? ['wave']; const i = (EMOTES.indexOf(String(me?.emote)) + 1) % EMOTES.length; const e = owned.includes(EMOTES[i]) ? EMOTES[i] : owned[0]; sock.emit('emote', e); return; }
  }
}

export function GameScreen() {
  const result = useGame((s) => s.result);
  const [touch] = useState(() => 'ontouchstart' in window || navigator.maxTouchPoints > 0);
  const [locked, setLocked] = useState(false);
  const [ready, setReady] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const settings = useGame((s) => s.settings);

  useEffect(() => {
    net.reset(); resetInput();
    audio.init(); audio.startAmbience(); audio.setVolume(settings.volume);
    return () => { audio.stopAmbience(); net.reset(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => audio.setVolume(settings.volume), [settings.volume]);

  useEffect(() => {
    const key = (e: KeyboardEvent, down: boolean) => {
      const g = useGame.getState();
      if (g.chatOpen) return;
      const k = e.code;
      if (k === 'Tab') { e.preventDefault(); g.set({ showStatus: down }); return; }
      if (k === 'KeyW' || k === 'ArrowUp') input.f = down ? 1 : 0;
      if (k === 'KeyS' || k === 'ArrowDown') input.b = down ? 1 : 0;
      if (k === 'KeyA' || k === 'ArrowLeft') input.l = down ? 1 : 0;
      if (k === 'KeyD' || k === 'ArrowRight') input.r = down ? 1 : 0;
      if (k === 'ShiftLeft' || k === 'ShiftRight') input.sprint = down;
      if (e.repeat) return;
      if (k === 'KeyE') doAction(down ? 'interact' : 'interactUp');
      if (!down) return;
      if (k === 'Enter') { e.preventDefault(); resetInput(); document.exitPointerLock?.(); g.set({ chatOpen: true }); }
      if (k === 'KeyQ') doAction('q');
      if (k === 'KeyR') doAction('r');
      if (k === 'KeyF') doAction('f');
      if (k === 'KeyX') doAction('x');
      if (k === 'KeyC') doAction('crouch');
      if (k === 'KeyT') doAction('emote');
      if (k === 'KeyM') getSocket().emit('meeting');
      if (k === 'Digit1') g.set({ selectedItem: 'stun' });
      if (k === 'Digit2') g.set({ selectedItem: 'medkit' });
      if (k === 'Digit3') g.set({ selectedItem: 'detector' });
    };
    const kd = (e: KeyboardEvent) => key(e, true), ku = (e: KeyboardEvent) => key(e, false);
    const mm = (e: MouseEvent) => { if (document.pointerLockElement) { input.lookDX += e.movementX; input.lookDY += e.movementY; } };
    const pl = () => setLocked(!!document.pointerLockElement);
    const blur = () => resetInput();
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('mousemove', mm);
    document.addEventListener('pointerlockchange', pl); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('mousemove', mm); document.removeEventListener('pointerlockchange', pl); window.removeEventListener('blur', blur); };
  }, []);

  const meeting = useGame((s) => !!s.snap?.meeting);
  useEffect(() => { if (result || meeting) { document.exitPointerLock?.(); resetInput(); } }, [result, meeting]);

  const lock = () => { audio.init(); if (!touch && !result) wrap.current?.querySelector('canvas')?.requestPointerLock?.(); };

  return (
    <div className="game" ref={wrap}>
      <Canvas shadows={settings.quality === 'high'} dpr={settings.quality === 'high' ? [1, 1.5] : 1} camera={{ fov: 65, near: 0.1, far: 140, position: [0, 6, 8] }}
        gl={{ antialias: settings.quality === 'high', powerPreference: 'high-performance' }} onCreated={() => setReady(true)} onClick={lock}>
        <Suspense fallback={null}><GameWorld /></Suspense>
      </Canvas>
      {!ready && <div className="loading">Loading Abandoned Town…</div>}
      <HUD />
      {!touch && !locked && !result && ready && <div className="click-to-play" onClick={lock}>Click to control the camera (Esc to release)</div>}
      {touch && !result && <MobileControls />}
      <Meeting />
      {result && <Results />}
    </div>
  );
}
