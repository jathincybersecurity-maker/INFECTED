import { useGame } from '../store/useGame';
import { getSocket } from '../multiplayer/socket';

/** Emergency meeting: discuss in chat, vote someone out (or skip). Votes stay secret until the reveal. */
export function Meeting() {
  const m = useGame((s) => s.snap?.meeting);
  const me = useGame((s) => s.playerId);
  if (!m) return null;
  const canVote = m.voterIds.includes(me) && !m.myVote && !m.result;
  const vote = (id: string) => canVote && getSocket().emit('vote', id);
  const r = m.result;
  return (
    <div className="meeting">
      <div className="meeting-card">
        <div className="meeting-title">🚨 EMERGENCY MEETING</div>
        <div className="meeting-sub">Called by <b>{m.callerName}</b> · {r ? 'Results' : `${Math.ceil(m.timeLeft)}s to vote`} · Discuss in chat (Enter)</div>
        {r ? (
          <div className={`meeting-result ${r.wasZombie ? 'good' : r.ejectedName ? 'bad' : ''}`}>
            {r.ejectedName == null ? 'Nobody was voted out.'
              : r.wasZombie ? <>🎯 <b>{r.ejectedName}</b> WAS THE ZOMBIE! Exposed and frozen — RUN!</>
              : <>👻 <b>{r.ejectedName}</b> was human… they're a ghost now. The zombie is still hiding.</>}
          </div>
        ) : (
          <>
            <div className="vote-grid">
              {m.candidates.map((c) => (
                <button key={c.id} className={`vote ${m.myVote === c.id ? 'mine' : ''}`} disabled={!canVote || c.id === me} onClick={() => vote(c.id)}>
                  <span className="vote-name">{c.name}{c.id === me ? ' (you)' : ''}</span>
                  {m.votedIds.includes(c.id) && <span className="voted">VOTED</span>}
                </button>
              ))}
            </div>
            <button className={`btn ${m.myVote === 'skip' ? 'primary' : ''}`} disabled={!canVote} onClick={() => vote('skip')}>Skip vote</button>
            <div className="meeting-sub">{m.votedIds.length}/{m.voterIds.length} voted{!m.voterIds.includes(me) ? ' · you cannot vote (zombie/ghost)' : m.myVote ? ' · vote locked in' : ''}</div>
          </>
        )}
      </div>
    </div>
  );
}
