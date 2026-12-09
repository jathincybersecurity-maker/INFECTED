import { useGame } from '../store/useGame';
import { voice } from '../voice/voice';
import { net } from '../game/netState';

/** Mic toggle + "who is talking" list. Used in the lobby and in-game HUD. */
export function VoicePanel() {
  const on = useGame((s) => s.voiceOn);
  const speaking = useGame((s) => s.voiceSpeaking);
  const mode = useGame((s) => s.settings.voiceMode);
  const me = useGame((s) => s.playerId);
  const room = useGame((s) => s.room);
  const nameOf = (id: string) => (id === me ? 'You' : net.players.get(id)?.name ?? room?.players.find((p) => p.id === id)?.name ?? '…');
  const toggle = async () => {
    if (on) return voice.disable();
    const err = await voice.enable();
    if (err) useGame.getState().toast(err, 'danger');
  };
  return (
    <div className="voice-panel">
      <button className={`btn voice-btn ${on ? 'on' : ''}`} onClick={toggle} title="Proximity voice chat">
        {on ? '🎙 Voice ON' : '🔇 Voice OFF'}
      </button>
      {on && <div className="voice-mode">{mode === 'ptt' ? 'Hold V to talk' : 'Open mic'} · nearby players only</div>}
      {speaking.map((id) => <div key={id} className="voice-speaker">🔊 {nameOf(id)}</div>)}
    </div>
  );
}
