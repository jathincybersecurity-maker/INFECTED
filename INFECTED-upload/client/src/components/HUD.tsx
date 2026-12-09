import { VoicePanel } from './VoicePanel';
import { CONFIG } from '../../../shared/config';
import { useGame } from '../store/useGame';
import { local, net } from '../game/netState';
import { Chat } from './Chat';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const ITEM_LABEL = { stun: 'Stun', medkit: 'Medkit', detector: 'Detector' } as const;

function Bar({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  return (
    <div className="bar"><span>{label}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(100 * value) / max}%`, background: color }} /></div></div>
  );
}

function Cooldown({ k, label, value, max }: { k: string; label: string; value: number; max: number }) {
  return (
    <div className={`ability ${value > 0 ? 'cooling' : 'ready'}`}>
      <div className="ability-key">{k}</div>
      <div className="ability-name">{label}</div>
      <div className="ability-cd">{value > 0 ? `${Math.ceil(value)}s` : 'READY'}</div>
      {value > 0 && <div className="ability-fill" style={{ height: `${(100 * value) / max}%` }} />}
    </div>
  );
}

export function HUD() {
  const snap = useGame((s) => s.snap);
  const selected = useGame((s) => s.selectedItem);
  const showStatus = useGame((s) => s.showStatus);
  const toasts = useGame((s) => s.toasts);
  const pop = useGame((s) => s.pop);
  const myId = useGame((s) => s.playerId);
  if (!snap || !snap.self) return <div className="hud"><div className="center-msg">Connecting to match…</div></div>;
  const self = snap.self;
  const zombie = self.role === 'zombie';
  const disguised = zombie && self.isPatientZero && net.players.get(myId)?.appearance === 'survivor';
  const totalStations = snap.objectives.reduce((n, o) => n + o.stations.length, 0);
  const doneStations = snap.objectives.reduce((n, o) => n + o.stations.filter((s) => s.done).length, 0);

  // contextual prompt
  let prompt = '';
  if (!zombie || disguised) {
    const st = snap.objectives.flatMap((o) => o.stations).find((s) => !s.done && Math.hypot(s.pos[0] - local.x, s.pos[2] - local.z) < CONFIG.interactRange);
    const pk = !zombie ? snap.pickups.find((p) => p.active && Math.hypot(p.pos[0] - local.x, p.pos[2] - local.z) < CONFIG.interactRange) : undefined;
    if (self.interacting) prompt = 'Hold E…';
    else if (pk) prompt = `E — pick up ${ITEM_LABEL[pk.item]}`;
    else if (st) prompt = `Hold E — ${st.label}`;
  }
  if (zombie && snap.phase !== 'prep') {
    const near = [...net.players.values()].some((p) => p.id !== myId && p.appearance === 'survivor' && !p.escaped && Math.hypot(p.x - local.x, p.z - local.z) < CONFIG.infectRange + 0.3);
    if (near) prompt = self.cooldowns.infect > 0 ? 'Infection recharging…' : 'E — INFECT';
  }

  return (
    <div className={`hud ${zombie ? 'hud-zombie' : ''} ${snap.finalMode ? 'hud-final' : ''}`}>
      {/* top bar */}
      <div className="topbar">
        <div className="pill">{snap.phase === 'prep' ? 'PREPARE' : snap.phase === 'escape' ? 'ESCAPE!' : 'HUNT'} · {fmt(snap.timeLeft)}</div>
        <div className="pill survivors">🧍 {snap.survivorsLeft} survivors</div>
        <div className="pill zombies">🧟 {snap.zombieCount} zombie{snap.zombieCount === 1 ? '' : 's'}</div>
        {snap.escapedCount > 0 && <div className="pill good">🚚 {snap.escapedCount} escaped</div>}
      </div>
      <div className={`role-badge ${zombie ? 'z' : 's'}`}>
        {zombie ? (disguised ? 'ZOMBIE (DISGUISED)' : 'ZOMBIE') : 'SURVIVOR'}
        <small>{zombie ? (disguised ? 'Others see you as human. Infect someone to reveal yourself.' : 'Infect every survivor') : 'Finish the mission and escape'}</small>
      </div>
      {snap.finalMode && <div className="final-banner">{zombie ? 'FINAL SURVIVORS — hunt them down' : `FINAL SURVIVORS — ${totalStations - doneStations} step${totalStations - doneStations === 1 ? '' : 's'} left${snap.missionComplete ? ' · RUN TO THE GATE' : ''}`}</div>}

      {/* mission panel */}
      <div className="panel mission">
        <h4>MISSION {doneStations}/{totalStations}</h4>
        {snap.objectives.map((o) => (
          <div key={o.id} className={`obj ${o.done ? 'done' : ''}`}>
            {o.done ? '✔' : '○'} {o.title} {o.stations.length > 1 && <span>({o.stations.filter((s) => s.done).length}/{o.stations.length})</span>}
          </div>
        ))}
        <div className={`obj ${snap.escapeOpen ? 'escape-open' : 'locked'}`}>{snap.escapeOpen ? '➜ ESCAPE: east road gate (open!)' : '🔒 Escape gate locked'}</div>
      </div>

      {/* bottom-left: vitals / abilities */}
      <div className="panel vitals">
        <Bar label="Stamina" value={self.stamina} max={CONFIG.staminaMax} color="#f6c445" />
        {(!zombie || disguised) && <Bar label="Flashlight" value={self.battery} max={CONFIG.items.flashlightBattery} color="#9fe8ff" />}
        {zombie && !disguised && <div className="hint">Zombies can see each other (orange names). Chat goes to your team only.</div>}
      </div>
      <div className="abilities">
        {zombie ? (
          <>
            <Cooldown k="E" label="Infect" value={self.cooldowns.infect} max={CONFIG.infectCooldown} />
            <Cooldown k="Q" label="Sense" value={self.cooldowns.sense} max={CONFIG.abilities.sense.cooldown} />
            <Cooldown k="X" label="Speed Burst" value={self.cooldowns.speedBurst} max={CONFIG.abilities.speedBurst.cooldown} />
            <Cooldown k="R" label="Howl" value={self.cooldowns.howl} max={CONFIG.abilities.howl.cooldown} />
          </>
        ) : (
          (['stun', 'medkit', 'detector'] as const).map((it, i) => (
            <div key={it} className={`item ${selected === it ? 'selected' : ''} ${self.items[it] ? '' : 'empty'}`} onClick={() => useGame.getState().set({ selectedItem: it })}>
              <div className="ability-key">{i + 1}</div><div className="ability-name">{ITEM_LABEL[it]}</div><div className="ability-cd">×{self.items[it]}</div>
            </div>
          ))
        )}
      </div>
      {!zombie && <div className="keys-hint">Q use item · F flashlight · C crouch · Shift sprint · T emote · Tab status · Enter chat</div>}
      {zombie && <div className="keys-hint">E infect · Q sense · X speed burst · R howl{disguised ? ' · F fake flashlight' : ''} · Enter team chat</div>}

      {prompt && <div className="prompt">{prompt}</div>}
      {self.interacting && <div className="progress"><div style={{ width: `${self.interactProgress * 100}%` }} /></div>}
      {snap.phase === 'prep' && <div className="center-msg big">{zombie ? 'Act natural. The hunt starts in ' : 'Prepare! The zombie wakes in '}{Math.ceil(snap.timeLeft)}</div>}
      {net.players.get(myId)?.escaped && <div className="center-msg big good">YOU ESCAPED — waiting for the round to end</div>}

      {snap.lastStandId && <div className={`last-stand ${snap.lastStandId === myId ? 'me' : ''}`} />}
      {snap.meetingsLeft > 0 && !snap.meeting && (!zombie || disguised) && <div className="meeting-hint">M — call emergency meeting ({snap.meetingsLeft})</div>}
      {net.players.get(myId)?.ghost && <div className="center-msg">👻 You are a ghost — zombies can't touch you. Keep fixing objectives!</div>}
      <VoicePanel />
      {pop && <div key={pop.id} className="pop" style={{ color: pop.color }}>{pop.text}{pop.sub && <small>{pop.sub}</small>}</div>}
      <div className="toasts">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
      <Chat />
      {showStatus && (
        <div className="status-overlay">
          <h3>Players</h3>
          {snap.players.map((p) => (
            <div key={p.id} className="status-row">
              <span>{p.name}{p.id === myId ? ' (you)' : ''}</span>
              <span className={p.escaped ? 'good' : p.appearance === 'zombie' || p.role === 'zombie' ? 'bad' : ''}>
                {p.escaped ? 'Escaped' : p.appearance === 'zombie' ? 'Zombie' : p.role === 'zombie' ? 'Zombie (hidden)' : 'Human?'}{p.connected ? '' : ' · offline'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
