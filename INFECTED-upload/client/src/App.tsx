import { useEffect } from 'react';
import { useGame } from './store/useGame';
import { getSocket } from './multiplayer/socket';
import { MainMenu } from './pages/MainMenu';
import { Lobby } from './pages/Lobby';
import { GameScreen } from './pages/GameScreen';
import { Collection, Friends, Missions, ProfilePage, SettingsPage } from './pages/MetaPages';

export default function App() {
  const screen = useGame((s) => s.screen);
  const toasts = useGame((s) => s.toasts);
  useEffect(() => { getSocket(); }, []);
  return (
    <>
      {screen === 'menu' && <MainMenu />}
      {screen === 'lobby' && <Lobby />}
      {screen === 'game' && <GameScreen />}
      {screen === 'collection' && <Collection />}
      {screen === 'missions' && <Missions />}
      {screen === 'profile' && <ProfilePage />}
      {screen === 'friends' && <Friends />}
      {screen === 'settings' && <SettingsPage />}
      {screen !== 'game' && <div className="toasts">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>}
    </>
  );
}
