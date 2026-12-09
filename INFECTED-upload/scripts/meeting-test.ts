// Rule-level test for emergency meetings, ghosts, last stand and awards (no network).
import { Match } from '../server/src/game/Match';
import { newPlayer } from '../server/src/players/SPlayer';
import type { MatchResult } from '../shared/types';
import { infect } from '../server/src/infection/infection';

let fails = 0;
const ok = (c: unknown, msg: string) => { console.log(`  ${c ? '✔' : '✘'} ${msg}`); if (!c) fails++; };
function setup(n: number) {
  const players = new Map(Array.from({ length: n }, (_, i) => { const p = newPlayer('p' + i, 'P' + i, false); return [p.id, p] as const; }));
  const events: any[] = []; let result: MatchResult | null = null;
  const m = new Match(players, { emitTo: () => {}, emitAll: (_e, d) => events.push(d), onMatchEnd: (r) => { result = r; } }, []);
  m.tick(11); // prep → hunt
  return { m, players, events, res: () => result };
}
const run = (m: Match, s: number) => { for (let t = 0; t < s; t += 0.05) m.tick(0.05); };

console.log('[Meeting]');
{
  const { m, players, events } = setup(5);
  const pz = players.get(m.patientZeroId)!;
  const humans = [...players.values()].filter((p) => p !== pz);
  ok(m.callMeeting(humans[0]) !== null, 'meeting refused in the first seconds of the hunt');
  m.huntElapsed = 20;
  ok(m.callMeeting(humans[0]) === null, 'survivor can call a meeting');
  ok(m.callMeeting(humans[1]) !== null, 'second meeting refused while one is running');
  const x = humans[1].x; m.input(humans[1], { p: [x + 1, 0, humans[1].z], ry: 0, anim: 'walk' } as any);
  ok(humans[1].x === x, 'movement frozen during meeting');
  const tl = m.timeLeft; run(m, 1); ok(m.timeLeft === tl, 'match timer paused during meeting');
  for (const h of humans) m.vote(h, pz.id); m.vote(pz, humans[0].id);
  m.vote(humans[0], humans[2].id); // double-vote ignored
  run(m, 0.2);
  ok(events.some((e) => e.type === 'meeting_result' && e.wasZombie), 'majority vote exposes the hidden zombie');
  ok(!m.pzDisguised && pz.stunnedT > 5, 'exposed zombie is revealed and frozen');
  ok(humans.every((h) => h.correctVote), 'correct voters marked for bonus');
  run(m, 6); ok(m.meeting === null, 'meeting closes after result screen');
  ok(m.callMeeting(humans[2]) !== null, 'no meetings once the zombie is revealed');
}
{
  const { m, players } = setup(5);
  const pz = players.get(m.patientZeroId)!; const humans = [...players.values()].filter((p) => p !== pz);
  m.huntElapsed = 20; m.callMeeting(humans[0]);
  for (const h of [...humans, pz]) m.vote(h, h === humans[3] ? 'skip' : humans[3].id);
  run(m, 0.2);
  run(m, 6);
  ok(humans[3].ghost, 'innocent voted out becomes a ghost');
  pz.x = humans[3].x; pz.z = humans[3].z; m.meeting = null; pz.cd.infect = 0;
  m.infectAttempt(pz); ok(humans[3].role === 'survivor', 'ghosts cannot be infected');
  ok(!m.activeSurvivors().includes(humans[3]), 'ghosts do not block a zombie win');
  ok(m.callMeeting(humans[1]) !== null, 'meetings need a 30s gap');
  m.huntElapsed += 40;
  ok(m.callMeeting(humans[0]) !== null, 'each player gets only one meeting');
}
{
  const { m, players } = setup(4);
  const pz = players.get(m.patientZeroId)!; const humans = [...players.values()].filter((p) => p !== pz);
  m.huntElapsed = 20; m.callMeeting(humans[0]);
  m.vote(humans[0], humans[1].id); m.vote(humans[1], humans[2].id); m.vote(humans[2], 'skip'); m.vote(pz, humans[0].id);
  run(m, 0.2); ok(m.meeting?.result?.ejectedName === null, 'a tie ejects nobody');
}
console.log('[Last stand + awards]');
{
  const { m, players, events, res } = setup(4);
  const pz = players.get(m.patientZeroId)!; const humans = [...players.values()].filter((p) => p !== pz);
  humans[0].objectivesDone = 2; humans[1].dist = 200;
  infect(m, pz, humans[0]); infect(m, pz, humans[1]);
  ok(events.some((e) => e.type === 'last_stand' && e.id === humans[2].id), 'last remaining survivor triggers last stand');
  infect(m, pz, humans[2]); run(m, 0.1);
  const r = res()!;
  ok(r && r.winner === 'zombie', 'match ends with zombie win');
  const t = (title: string) => r.awards.find((a) => a.title === title);
  ok(t('Patient Zero')?.playerId === pz.id, 'Patient Zero award');
  ok(t('Mechanic')?.playerId === humans[0].id, 'Mechanic award');
  ok(t('Marathon')?.playerId === humans[1].id, 'Marathon award');
  ok(t('First to Fall')?.playerId === humans[0].id, 'First to Fall award');
  ok(t('Last One Standing')?.playerId === humans[2].id, 'Last One Standing award');
  ok(r.rewards[humans[1].id].xp > r.rewards[humans[0].id].xp - 50 - 15 * 3, 'award XP is added to rewards');
}
console.log(fails ? `\n${fails} check(s) FAILED` : '\nAll meeting/award checks passed');
process.exit(fails ? 1 : 0);
