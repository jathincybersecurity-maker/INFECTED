import { voice } from '../voice/voice';
import { useState, type ReactNode } from 'react';
import { useGame } from '../store/useGame';
import { emitAck } from '../multiplayer/socket';
import { COSMETICS, DAILY_MISSIONS, WEEKLY_MISSIONS, xpForLevel } from '../../../shared/map';

function Page({ title, children }: { title: string; children: ReactNode }) {
  const set = useGame((s) => s.set);
  const coins = useGame((s) => s.profile?.coins ?? 0);
  return (
    <div className="page">
      <div className="lobby-head"><button className="btn ghost" onClick={() => set({ screen: 'menu' })}>← Back</button><h2>{title}</h2><div className="lobby-count">🪙 {coins}</div></div>
      {children}
    </div>
  );
}

export function Collection() {
  const p = useGame((s) => s.profile);
  const toast = useGame((s) => s.toast);
  const [tab, setTab] = useState<'survivor' | 'zombie' | 'titles' | 'emotes'>('survivor');
  if (!p) return <Page title="Collection"><p>Loading…</p></Page>;
  const buy = async (kind: typeof tab, id: string) => { const r = await emitAck('buy', { kind, id }); toast(r.ok ? 'Equipped!' : r.error || 'Failed', r.ok ? 'good' : 'danger'); };
  const owned = (id: string) => (tab === 'titles' ? p.titles : tab === 'emotes' ? p.emotes : p.owned).includes(id);
  const equipped = (id: string) => (tab === 'survivor' ? p.skin : tab === 'zombie' ? p.zombieSkin : tab === 'titles' ? p.title : '') === id;
  const list = COSMETICS[tab] as { id: string; name?: string; color?: string; price: number }[];
  return (
    <Page title="Character Collection">
      <p className="hint">Cosmetics only — nothing here changes gameplay. Coins are earned by playing.</p>
      <div className="tabs">{(['survivor', 'zombie', 'titles', 'emotes'] as const).map((t) => <button key={t} className={`btn ${tab === t ? 'primary' : 'ghost'}`} onClick={() => setTab(t)}>{t === 'survivor' ? 'Survivor outfits' : t === 'zombie' ? 'Zombie skins' : t[0].toUpperCase() + t.slice(1)}</button>)}</div>
      <div className="cards">
        {list.map((c) => (
          <div key={c.id} className={`card ${equipped(c.id) ? 'equipped' : ''}`}>
            {c.color && <div className="swatch" style={{ background: c.color }} />}
            <div className="card-name">{c.name ?? c.id}</div>
            <div className="card-meta">{owned(c.id) ? (equipped(c.id) ? 'Equipped' : 'Owned') : `🪙 ${c.price}`}</div>
            {tab !== 'emotes' && !equipped(c.id) && <button className="btn" onClick={() => buy(tab, c.id)}>{owned(c.id) ? 'Equip' : 'Buy'}</button>}
            {tab === 'emotes' && !owned(c.id) && <button className="btn" onClick={() => buy(tab, c.id)}>Buy</button>}
          </div>
        ))}
      </div>
    </Page>
  );
}

export function Missions() {
  const p = useGame((s) => s.profile);
  const toast = useGame((s) => s.toast);
  if (!p) return <Page title="Missions"><p>Loading…</p></Page>;
  const claim = async (id: string) => { const r = await emitAck('claim', id); toast(r.ok ? 'Reward claimed!' : r.error || 'Failed', r.ok ? 'good' : 'danger'); };
  const row = (m: (typeof DAILY_MISSIONS)[number], slot: typeof p.daily | typeof p.weekly) => {
    const v = Math.min(m.goal, slot.progress[m.stat] || 0), claimed = slot.claimed.includes(m.id);
    return (
      <div key={m.id} className="mission-row">
        <div><b>{m.text}</b><div className="bar-track"><div className="bar-fill" style={{ width: `${(100 * v) / m.goal}%`, background: '#7cff4f' }} /></div><small>{v}/{m.goal} · reward 🪙{m.reward} + {m.reward} XP</small></div>
        <button className="btn" disabled={claimed || v < m.goal} onClick={() => claim(m.id)}>{claimed ? 'Claimed' : 'Claim'}</button>
      </div>
    );
  };
  return (
    <Page title="Missions">
      <h3>Daily</h3>{DAILY_MISSIONS.map((m) => row(m, p.daily))}
      <h3>Weekly</h3>{WEEKLY_MISSIONS.map((m) => row(m, p.weekly))}
    </Page>
  );
}

export function ProfilePage() {
  const p = useGame((s) => s.profile);
  if (!p) return <Page title="Profile"><p>Loading…</p></Page>;
  const next = xpForLevel(p.level + 1), cur = xpForLevel(p.level);
  const stats: [string, number | string][] = [['Matches', p.games], ['Wins', p.wins], ['Losses', p.losses], ['Win rate', p.games ? `${Math.round((100 * p.wins) / p.games)}%` : '—'], ['Infections', p.infections], ['Escapes', p.escapes], ['Objective steps', p.objectives]];
  return (
    <Page title="Profile">
      <div className="profile-head"><h2>{p.name}</h2><span className="title-tag">{p.title}</span></div>
      <div className="bar"><span>Level {p.level}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(100 * (p.xp - cur)) / (next - cur)}%`, background: '#f6c445' }} /></div><small>{p.xp - cur}/{next - cur} XP</small></div>
      <div className="stats">{stats.map(([k, v]) => <div key={k} className="stat"><b>{v}</b><span>{k}</span></div>)}</div>
    </Page>
  );
}

export function Friends() {
  const p = useGame((s) => s.profile);
  return (
    <Page title="Friends">
      <p>Create a private room from the main menu and share the 5-letter code or the invite link — friends land straight in your lobby.</p>
      <h3>Recently played with</h3>
      {p?.recent.length ? p.recent.map((r) => <div key={r.id} className="status-row"><span>{r.name}</span><span>{new Date(r.t).toLocaleString()}</span></div>) : <p className="hint">Nobody yet — play a match with friends.</p>}
    </Page>
  );
}

export function SettingsPage() {
  const { settings, setSettings } = useGame();
  return (
    <Page title="Settings">
      <div className="setting"><label>Master volume</label><input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => setSettings({ volume: +e.target.value })} /></div>
      <div className="setting"><label>Mouse sensitivity</label><input type="range" min={0.3} max={2.5} step={0.1} value={settings.sensitivity} onChange={(e) => setSettings({ sensitivity: +e.target.value })} /></div>
      <div className="setting"><label>Graphics quality</label>
        <select value={settings.quality} onChange={(e) => setSettings({ quality: e.target.value as 'low' | 'high' })}><option value="high">High (shadows, all lights)</option><option value="low">Low (faster)</option></select>
      </div>
      <h3>Voice chat</h3>
      <div className="setting"><label>Microphone mode</label>
        <select value={settings.voiceMode} onChange={(e) => { setSettings({ voiceMode: e.target.value as 'open' | 'ptt' }); setTimeout(() => voice.applyMic()); }}><option value="ptt">Push to talk (hold V)</option><option value="open">Open mic</option></select>
      </div>
      <div className="setting"><label>Voice volume</label><input type="range" min={0} max={1.5} step={0.05} value={settings.voiceVolume} onChange={(e) => { setSettings({ voiceVolume: +e.target.value }); voice.setVolume(+e.target.value); }} /></div>
      <h3>Controls</h3>
      <div className="controls-grid">
        <div><b>Survivor</b><br />WASD move · Mouse camera · Shift sprint · E interact (hold) · F flashlight · C crouch · Q use item · 1/2/3 pick item · T emote · M emergency meeting · V push-to-talk · Tab players · Enter chat</div>
        <div><b>Zombie</b><br />WASD move · Mouse camera · Shift sprint · E infect · Q zombie sense · X/F speed burst · R howl · Enter team chat</div>
      </div>
    </Page>
  );
}
