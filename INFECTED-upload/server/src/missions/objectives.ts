import type { Objective, ObjectiveType } from '../../../shared/types';
import { OBJECTIVE_DEFS, OBJECTIVE_POOL } from '../../../shared/map';

export function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

/** Pick 3 random objective types with randomized station locations. */
export function rollObjectives(count = 3): Objective[] {
  const types = shuffle(OBJECTIVE_POOL).slice(0, count) as ObjectiveType[];
  return types.map((type, i) => {
    const def = OBJECTIVE_DEFS[type];
    const spots = shuffle(def.spots).slice(0, def.count);
    return {
      id: `obj${i}`, type, title: def.title, done: false,
      stations: spots.map(([x, z], j) => ({ id: `obj${i}-s${j}`, pos: [x, 0, z] as [number, number, number], done: false, progress: 0, label: def.label })),
    };
  });
}

export function findStation(objs: Objective[], stationId: string) {
  for (const o of objs) for (const s of o.stations) if (s.id === stationId) return { obj: o, st: s };
  return null;
}

export const stationSeconds = (type: ObjectiveType) => OBJECTIVE_DEFS[type].seconds;
