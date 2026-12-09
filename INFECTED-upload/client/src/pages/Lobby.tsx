import { VoicePanel } from '../components/VoicePanel';
import { CONFIG } from '../../../shared/config';
import { useGame } from '../store/useGame';
import { emitAck, getSocket } from '../multiplayer/socket';
import { Chat } from '../components/Chat';
import { audio } from '../audio/audio';
import { COSMETICS } from '../../../shared/map';

export function Lobby() {
  const { room, playerId, toast, set } = useGame();
  if (!room) return <div className="page"><p>Joining room…</p></div>;
  const me = room.players.find((p) => p.id === playerId);
  const isHost = room.hostId === playerId;
  const humans = room.players.filter((p) => !p.isBot);
  const allReady = humans.every((p) => p.ready || p.isHost);
  const link = `${location.origin}${location.pathname}?room=${room.code}`;
  const leave = () => { getSocket().emit('leaveRoom'); set({ room: null, screen: 'menu' }); history.replaceState(null, '', location.pathname); };
  const start = async () => { audio.init(); const r = await emitAck('start'); if (!r.ok) toast(r.error || 'Cannot start', 'danger'); };
  const slots = Array.from({ length: CONFIG.maxPlayers }, (_, i) => room.players[i]);

  return (
    <div className="page lobby">
      <VoicePanel />
      <div className="lobby-head">
        <button className="btn ghost" onClick={leave}>← Leave</button>
        <div>
          <h2>{room.isPrivate ? 'Private room' : 'Public lobby'}</h2>
          <div className="room-code" onClick={() => { navigator.clipboard?.writeText(link); toast('Invite link copied', 'good'); }} title="Click to copy invite link">
            ROOM CODE <b>{room.code}</b> <span>📋 copy invite link</span>
          </div>
        </div>
        <div className="lobby-count">{humans.length} player{humans.length === 1 ? '' : 's'}{room.botMode ? ` + ${room.players.length - humans.length} bots` : ''}</div>
      </div>
      {room.phase !== 'lobby' && <div className="warn">A round is in progress in this room ({room.phase}). You'll join the next one.</div>}
      <div className="slots">
        {slots.map((p, i) => p ? (
          <div key={p.id} className={`slot ${p.ready || p.isHost ? 'ready' : ''} ${p.isBot ? 'bot' : ''}`}>
            <div className="avatar" style={{ background: COSMETICS.survivor.find((c) => c.id === p.skin)?.color ?? '#3b6ea5' }} />
            <div className="slot-name">{p.name}{p.id === playerId && ' (you)'}{!p.connected && ' · offline'}</div>
            <div className="slot-meta">{p.isBot ? 'BOT (testing)' : `Lv ${p.level} · ${p.title}`}</div>
            <div className="slot-status">{p.isHost ? '👑 HOST' : p.ready ? '✔ READY' : 'not ready'}</div>
            {isHost && !p.isHost && !p.isBot && <button className="kick" onClick={() => getSocket().emit('kick', p.id)}>kick</button>}
          </div>
        ) : <div key={i} className="slot empty">Waiting for player…</div>)}
      </div>
      <div className="lobby-actions">
        {!isHost && me && <button className={`btn big ${me.ready ? '' : 'primary'}`} onClick={() => { audio.init(); getSocket().emit('ready', !me.ready); }}>{me.ready ? 'Not ready' : 'READY'}</button>}
        {isHost && (
          <>
            <label className="toggle">
              <input type="checkbox" checked={room.botMode} onChange={(e) => getSocket().emit('botMode', e.target.checked)} />
              Bot testing mode <small>(fills the room with clearly labelled [BOT] players)</small>
            </label>
            <button className="btn primary big" disabled={room.players.length < CONFIG.minPlayersToStart || !allReady || room.phase !== 'lobby'} onClick={start}>
              START MATCH
            </button>
            {room.players.length < CONFIG.minPlayersToStart && <div className="hint">Share the code with friends (6–10 players is best), or enable bot testing mode.</div>}
            {!allReady && <div className="hint">Waiting for everyone to ready up.</div>}
          </>
        )}
      </div>
      <div className="lobby-chat"><Chat always /></div>
      <div className="how">
        <h3>How to play</h3>
        <p>One random player secretly becomes the <b className="bad">first zombie</b> — they still look human. Survivors complete 3 random objectives, then escape through the east gate. Zombies infect survivors by touching them (E). Every infected player joins the zombie team. If everyone is infected, zombies win.</p>
      </div>
    </div>
  );
}
