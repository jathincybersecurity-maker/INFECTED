import { useGame } from '../store/useGame';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function Results() {
  const r = useGame((s) => s.result)!;
  const me = useGame((s) => s.playerId);
  const room = useGame((s) => s.room);
  const mine = r.rewards[me];
  const myRow = r.players.find((p) => p.id === me);
  const won = myRow && (r.winner === 'survivor' ? myRow.finalRole === 'survivor' : myRow.finalRole === 'zombie');
  const back = () => useGame.getState().set({ result: null, snap: null, screen: room ? 'lobby' : 'menu' });
  return (
    <div className="results">
      <div className={`results-card ${r.winner}`}>
        <div className="results-title">{r.winner === 'survivor' ? 'SURVIVORS WIN' : 'ZOMBIES WIN'}</div>
        <div className="results-sub">{r.reason}</div>
        {myRow && <div className={`results-you ${won ? 'good' : 'bad'}`}>{won ? 'VICTORY' : 'DEFEAT'}</div>}
        <div className="results-grid">
          <div><h4>Initial zombie</h4><p className="bad">🧟 {r.patientZeroName}</p></div>
          <div><h4>Escaped</h4><p className="good">{r.escaped.length ? r.escaped.join(', ') : 'Nobody'}</p></div>
          <div><h4>Mission time</h4><p>{r.missionTime != null ? fmt(r.missionTime) : 'Not completed'}</p></div>
          {mine && <div><h4>Rewards</h4><p>+{mine.xp} XP · +{mine.coins} coins</p></div>}
        </div>
        {r.awards?.length > 0 && <>
          <h4>Match awards</h4>
          <div className="awards">
            {r.awards.map((a, i) => (
              <div key={a.title} className={`award ${a.playerId === me ? 'mine' : ''}`} style={{ animationDelay: `${i * 0.15}s` }}>
                <div className="award-icon">{a.icon}</div><div className="award-title">{a.title}</div><div className="award-name">{a.name}</div><div className="award-detail">{a.detail}</div>
              </div>
            ))}
          </div>
        </>}
        <h4>Infection history</h4>
        <ol className="infections">
          {r.infections.length ? r.infections.map((e, i) => <li key={i}><span className="mono">{fmt(e.t)}</span> {e.zombieName} infected <b>{e.victimName}</b></li>) : <li>No infections</li>}
        </ol>
        <h4>Players</h4>
        <div className="result-players">
          {r.players.map((p) => (
            <div key={p.id} className="status-row"><span>{p.name}</span><span className={p.escaped ? 'good' : p.finalRole === 'zombie' ? 'bad' : ''}>{p.ghost ? 'Ghost' : p.escaped ? 'Escaped' : p.finalRole === 'zombie' ? 'Zombie' : 'Survived'} · {p.infections} infections · +{r.rewards[p.id]?.xp ?? 0} XP</span></div>
          ))}
        </div>
        <button className="btn primary" onClick={back}>Back to lobby — play again</button>
      </div>
    </div>
  );
}
