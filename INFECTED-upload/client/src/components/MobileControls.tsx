import { useRef } from 'react';
import { input } from '../game/input';
import { doAction } from '../pages/GameScreen';
import { useGame } from '../store/useGame';

export function MobileControls() {
  const zombie = useGame((s) => s.snap?.self?.role === 'zombie');
  const knob = useRef<HTMLDivElement>(null);
  const joy = useRef<{ id: number; x: number; y: number } | null>(null);
  const look = useRef<{ id: number; x: number; y: number } | null>(null);

  const onJoyStart = (e: React.TouchEvent) => { const t = e.changedTouches[0]; joy.current = { id: t.identifier, x: t.clientX, y: t.clientY }; };
  const onJoyMove = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) if (joy.current && t.identifier === joy.current.id) {
      const dx = t.clientX - joy.current.x, dy = t.clientY - joy.current.y, l = Math.min(50, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
      input.joyX = (Math.cos(a) * l) / 50; input.joyY = -(Math.sin(a) * l) / 50;
      if (knob.current) knob.current.style.transform = `translate(${Math.cos(a) * l}px, ${Math.sin(a) * l}px)`;
    }
  };
  const onJoyEnd = () => { joy.current = null; input.joyX = 0; input.joyY = 0; if (knob.current) knob.current.style.transform = ''; };
  const onLookStart = (e: React.TouchEvent) => { const t = e.changedTouches[0]; look.current = { id: t.identifier, x: t.clientX, y: t.clientY }; };
  const onLookMove = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) if (look.current && t.identifier === look.current.id) {
      input.lookDX += (t.clientX - look.current.x) * 1.5; input.lookDY += (t.clientY - look.current.y) * 1.5; look.current.x = t.clientX; look.current.y = t.clientY;
    }
  };
  const btn = (label: string, down: () => void, up?: () => void, cls = '') => (
    <button className={`mbtn ${cls}`} onTouchStart={(e) => { e.preventDefault(); down(); }} onTouchEnd={(e) => { e.preventDefault(); up?.(); }}>{label}</button>
  );
  return (
    <div className="mobile">
      <div className="look-area" onTouchStart={onLookStart} onTouchMove={onLookMove} onTouchEnd={() => (look.current = null)} />
      <div className="joystick" onTouchStart={onJoyStart} onTouchMove={onJoyMove} onTouchEnd={onJoyEnd}><div className="knob" ref={knob} /></div>
      <div className="mbtns">
        {btn(zombie ? 'INFECT' : 'USE', () => doAction('interact'), () => doAction('interactUp'), 'big')}
        {btn('SPRINT', () => (input.sprint = true), () => (input.sprint = false))}
        {btn(zombie ? 'SENSE' : 'ITEM', () => doAction('q'))}
        {btn(zombie ? 'BURST' : 'LIGHT', () => doAction(zombie ? 'x' : 'f'))}
        {zombie ? btn('HOWL', () => doAction('r')) : btn('CROUCH', () => doAction('crouch'))}
        {btn('CHAT', () => useGame.getState().set({ chatOpen: true }))}
      </div>
    </div>
  );
}
