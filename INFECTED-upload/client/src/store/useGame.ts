import { create } from 'zustand';
import type { ChatMsg, MatchResult, Profile, RoomInfo, Snapshot, Role } from '../../../shared/types';

export type Screen = 'menu' | 'lobby' | 'game' | 'collection' | 'missions' | 'profile' | 'settings' | 'friends';

export interface Settings { volume: number; sensitivity: number; quality: 'low' | 'high'; showFps: boolean; voiceMode: 'open' | 'ptt'; voiceVolume: number }
const loadSettings = (): Settings => {
  try { return { volume: 0.8, sensitivity: 1, quality: 'high', showFps: false, voiceMode: 'ptt' as const, voiceVolume: 1, ...JSON.parse(localStorage.getItem('infected.settings') || '{}') }; }
  catch { return { volume: 0.8, sensitivity: 1, quality: 'high', showFps: false, voiceMode: 'ptt' as const, voiceVolume: 1 }; }
};

export interface Toast { id: number; text: string; kind?: 'danger' | 'good' | 'info' }

interface GameState {
  screen: Screen;
  connected: boolean;
  playerId: string;
  name: string;
  profile: Profile | null;
  room: RoomInfo | null;
  snap: Snapshot | null;
  role: Role | null;
  isPatientZero: boolean;
  result: MatchResult | null;
  chat: ChatMsg[];
  toasts: Toast[];
  voiceOn: boolean;
  voiceSpeaking: string[];
  pop: { id: number; text: string; sub?: string; color: string } | null;
  popup: (text: string, color: string, sub?: string) => void;
  settings: Settings;
  showStatus: boolean;
  chatOpen: boolean;
  selectedItem: 'stun' | 'medkit' | 'detector';
  set: (p: Partial<GameState>) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  setSettings: (s: Partial<Settings>) => void;
}

function persistentId() {
  try {
    let id = localStorage.getItem('infected.playerId');
    // ?fresh in the URL gives each tab its own identity (handy for testing several players in one browser)
    if (!id || new URLSearchParams(location.search).has('fresh')) {
      id = 'p_' + Math.random().toString(36).slice(2, 12);
      if (!new URLSearchParams(location.search).has('fresh')) localStorage.setItem('infected.playerId', id);
    }
    return id;
  } catch { return 'p_' + Math.random().toString(36).slice(2, 12); }
}

let toastId = 0;
export const useGame = create<GameState>((set, get) => ({
  screen: 'menu',
  connected: false,
  playerId: persistentId(),
  name: (() => { try { return localStorage.getItem('infected.name') || ''; } catch { return ''; } })(),
  profile: null,
  room: null,
  snap: null,
  role: null,
  isPatientZero: false,
  result: null,
  chat: [],
  toasts: [],
  voiceOn: false,
  voiceSpeaking: [],
  pop: null,
  popup: (text, color, sub) => {
    const id = ++toastId;
    set({ pop: { id, text, sub, color } });
    setTimeout(() => { if (get().pop?.id === id) set({ pop: null }); }, 1600);
  },
  settings: loadSettings(),
  showStatus: false,
  chatOpen: false,
  selectedItem: 'stun',
  set: (p) => set(p),
  toast: (text, kind = 'info') => {
    const id = ++toastId;
    set({ toasts: [...get().toasts.slice(-4), { id, text, kind }] });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), 3500);
  },
  setSettings: (s) => {
    const settings = { ...get().settings, ...s };
    try { localStorage.setItem('infected.settings', JSON.stringify(settings)); } catch { /* ignore */ }
    set({ settings });
  },
}));
