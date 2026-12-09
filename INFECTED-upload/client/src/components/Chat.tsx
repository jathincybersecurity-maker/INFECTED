import { useEffect, useRef, useState } from 'react';
import { useGame } from '../store/useGame';
import { getSocket } from '../multiplayer/socket';

export function Chat({ always = false }: { always?: boolean }) {
  const chat = useGame((s) => s.chat);
  const open = useGame((s) => s.chatOpen);
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) ref.current?.focus(); }, [open]);
  const show = always || open;
  const send = () => {
    if (text.trim()) getSocket().emit('chat', text.trim());
    setText('');
    if (!always) useGame.getState().set({ chatOpen: false });
  };
  return (
    <div className={`chat ${show ? 'open' : ''}`}>
      <div className="chat-log">
        {chat.slice(show ? -12 : -4).map((m, i) => (
          <div key={m.t + '' + i} className={`chat-msg ${m.channel}`}>
            {m.channel !== 'all' && <b>[{m.channel === 'zombie' ? 'ZOMBIES' : 'TEAM'}] </b>}<b>{m.name}:</b> {m.text}
          </div>
        ))}
      </div>
      {show && (
        <input ref={ref} value={text} maxLength={140} placeholder="Say something… (Enter to send, Esc to close)" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') send(); if (e.key === 'Escape' && !always) useGame.getState().set({ chatOpen: false }); }} />
      )}
    </div>
  );
}
