// Progression storage. Uses a local JSON file so the game runs with zero setup.
// The ProfileStore interface is what a Supabase/PostgreSQL adapter would implement (see README).
import fs from 'node:fs';
import path from 'node:path';
import type { Profile } from '../../../shared/types';
import { COSMETICS, DAILY_MISSIONS, WEEKLY_MISSIONS, levelForXp } from '../../../shared/map';

export interface ProfileStore {
  get(id: string, name?: string): Profile;
  save(p: Profile): void;
}

const today = () => new Date().toISOString().slice(0, 10);
const weekKey = () => {
  const d = new Date();
  const onejan = new Date(d.getFullYear(), 0, 1);
  return `${d.getFullYear()}-W${Math.ceil(((+d - +onejan) / 86400000 + onejan.getDay() + 1) / 7)}`;
};

export function freshProfile(id: string, name: string): Profile {
  return {
    id, name, level: 1, xp: 0, coins: 100, wins: 0, losses: 0, games: 0, infections: 0, escapes: 0, objectives: 0,
    owned: ['default', 'zdefault'], skin: 'default', zombieSkin: 'zdefault', title: 'Newcomer', titles: ['Newcomer'],
    emotes: ['wave', 'point'],
    daily: { date: today(), progress: {}, claimed: [] }, weekly: { week: weekKey(), progress: {}, claimed: [] }, recent: [],
  };
}

export class JsonProfileStore implements ProfileStore {
  private data: Record<string, Profile> = {};
  private file: string;
  private timer: NodeJS.Timeout | null = null;
  constructor(file = path.resolve(process.cwd(), 'data/profiles.json')) {
    this.file = file;
    try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.data = {}; }
  }
  get(id: string, name?: string): Profile {
    let p = this.data[id];
    if (!p) { p = freshProfile(id, name || 'Player'); this.data[id] = p; this.flush(); }
    if (name && p.name !== name) p.name = name;
    if (p.daily.date !== today()) p.daily = { date: today(), progress: {}, claimed: [] };
    if (p.weekly.week !== weekKey()) p.weekly = { week: weekKey(), progress: {}, claimed: [] };
    return p;
  }
  save(p: Profile) { this.data[p.id] = p; this.flush(); }
  private flush() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 1));
    }, 300);
  }
}

export const store: ProfileStore = new JsonProfileStore();

/** Apply match stats to a profile, server-side only. */
export function applyMatch(p: Profile, s: { win: boolean; xp: number; coins: number; infections: number; escaped: boolean; objectives: number }) {
  p.games++; if (s.win) p.wins++; else p.losses++;
  p.xp += s.xp; p.coins += s.coins; p.infections += s.infections; p.objectives += s.objectives; if (s.escaped) p.escapes++;
  p.level = levelForXp(p.xp);
  const add = (bag: Record<string, number>, k: string, v: number) => { bag[k] = (bag[k] || 0) + v; };
  for (const bag of [p.daily.progress, p.weekly.progress]) {
    add(bag, 'games', 1); add(bag, 'wins', s.win ? 1 : 0); add(bag, 'infections', s.infections);
    add(bag, 'escapes', s.escaped ? 1 : 0); add(bag, 'objectives', s.objectives);
  }
  if (p.level >= 3 && !p.titles.includes('Survivor')) p.titles.push('Survivor');
}

export function claimMission(p: Profile, id: string): string | null {
  const d = DAILY_MISSIONS.find((m) => m.id === id);
  const w = WEEKLY_MISSIONS.find((m) => m.id === id);
  const m = d || w; if (!m) return 'Unknown mission';
  const slot = d ? p.daily : p.weekly;
  if (slot.claimed.includes(id)) return 'Already claimed';
  if ((slot.progress[m.stat] || 0) < m.goal) return 'Not complete yet';
  slot.claimed.push(id); p.coins += m.reward; p.xp += m.reward; p.level = levelForXp(p.xp);
  return null;
}

export function buyCosmetic(p: Profile, kind: 'survivor' | 'zombie' | 'titles' | 'emotes', id: string): string | null {
  const list = COSMETICS[kind] as { id: string; price: number }[];
  const item = list.find((c) => c.id === id); if (!item) return 'Unknown item';
  const owned = kind === 'titles' ? p.titles : kind === 'emotes' ? p.emotes : p.owned;
  if (!owned.includes(id)) {
    if (p.coins < item.price) return 'Not enough coins';
    p.coins -= item.price; owned.push(id);
  }
  if (kind === 'survivor') p.skin = id; else if (kind === 'zombie') p.zombieSkin = id; else if (kind === 'titles') p.title = id;
  return null;
}
