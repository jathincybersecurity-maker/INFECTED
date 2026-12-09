import { useEffect, useState } from 'react';
import { useGame, type Screen } from '../store/useGame';
import { emitAck, getSocket } from '../multiplayer/socket';
import { audio } from '../audio/audio';

export function MainMenu() {
  const { name, profile, connected, set, toast } = useGame();
  const [nm, setNm] = useState(name);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const saveName = () => {
    const n = nm.replace(/[^\w \-.]/g, '').trim().slice(0, 16) || 'Player';
    try { localStorage.setItem('infected.name', n); } catch { /* ignore */ }
    set({ name: n }); getSocket().emit('setName', n);
    return n;
  };
  const go = async (ev: string, arg?: unknown) => {
    audio.init(); audio.play('click');
    if (!nm.trim()) { toast('Enter a name first', 'danger'); return; }
    saveName(); setBusy(true);
    const r = arg === undefined ? await emitAck(ev) : await emitAck(ev, arg);
    setBusy(false);
    if (!r.ok) return toast(r.error || 'Failed', 'danger');
    set({ screen: 'lobby' });
    history.replaceState(null, '', `?room=${r.code}`);
  };

  // invite links: ?room=CODE
  useEffect(() => {
    const c = new URLSearchParams(location.search).get('room');
    if (c) setCode(c.toUpperCase());
  }, []);

  const nav = (s: Screen) => () => { audio.init(); audio.play('click'); set({ screen: s }); };
  return (
    <div className="menu">
      <div className="menu-bg" />
      <div className="menu-inner">
        <h1 className="logo">INFECTED</h1>
        <p className="tagline">ONE OF YOUR FRIENDS IS THE ZOMBIE.</p>
        <div className="menu-card">
          <label>Your name</label>
          <input value={nm} maxLength={16} placeholder="Enter name" onChange={(e) => setNm(e.target.value)} onBlur={() => nm.trim() && saveName()} />
          <button className="btn primary big" disabled={busy || !connected} onClick={() => go('quickPlay')}>▶ PLAY</button>
          <button className="btn" disabled={busy || !connected} onClick={() => go('quickPlay')}>Quick Match</button>
          <button className="btn" disabled={busy || !connected} onClick={() => go('createRoom', { isPrivate: true })}>Create Private Room</button>
          <div className="row">
            <input value={code} maxLength={5} placeholder="ROOM CODE" onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && code.length === 5 && go('joinRoom', code)} />
            <button className="btn" disabled={busy || code.length !== 5 || !connected} onClick={() => go('joinRoom', code)}>Join Room</button>
          </div>
          {!connected && <div className="warn">Connecting to server…</div>}
        </div>
        <div className="menu-grid">
          <button className="btn ghost" onClick={nav('friends')}>Friends</button>
          <button className="btn ghost" onClick={nav('collection')}>Character Collection</button>
          <button className="btn ghost" onClick={nav('missions')}>Daily Missions</button>
          <button className="btn ghost" onClick={nav('profile')}>Profile</button>
          <button className="btn ghost" onClick={nav('settings')}>Settings</button>
        </div>
        {profile && <div className="menu-profile">Lv {profile.level} · {profile.title} · 🪙 {profile.coins} · {profile.wins}W / {profile.losses}L</div>}
      </div>
    </div>
  );
}
