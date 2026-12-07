import { it } from 'vitest';
import { playProgram, type Program } from './master';
import type { Order } from './types';
import { profileOf, twistTurns, strikePm, meanWall } from './score';
import { pieceLength } from './kernel';

const base = (glass: Order['glass'] = 'clear', forgiving = false): Order => ({
  v: 1, kind: 'daily', day: '2026-12-12', dayNumber: 5, seed: 12345, theme: 'breath', shape: 'sphere', glass,
  stripes: null, casing: null, forgiving, difficulty: 1, title: 'x', festive: false, techniques: [],
  target: { len: 0, r: [], h: [] }, conditions: [], par: { score: 0, timeTicks: 0, reheats: 0, matchPm: 0 },
  master: { v: 1, day: '2026-12-12', ev: [], endTick: 0 }, author: null,
});

const out = (x: string) => process.stdout.write(x + '\n');

function report(name: string, o: Order, p: Program) {
  const t0 = performance.now();
  const run = playProgram(o, p);
  const ms = performance.now() - t0;
  const s = run.state;
  const v = run.view();
  const prof = profileOf(s);
  out(`${name.padEnd(28)} ${String(s.outcome).padEnd(9)} t=${(s.tick / 60).toFixed(1)}s len=${pieceLength(s).toFixed(1)} maxR=${v.maxR.toFixed(2)} wall=${(meanWall(s) * 10).toFixed(2)}mm stress=${s.stress.toFixed(2)} maxT=${v.maxT.toFixed(0)} reh=${s.reheats} tw=${twistTurns(s).toFixed(2)} strike=${strikePm(s)} ev=${run.log().ev.length / 3} ${ms.toFixed(0)}ms ${((ms * 1000) / s.tick).toFixed(0)}us/tick`);
  out('   r: ' + prof.r.filter((_, i) => i % 4 === 0).map((x) => ((x * 12) / 255).toFixed(1)).join(' '));
}

it('lab', () => {
  report('puffs 4x0.6', base(), [{ do: 'puff', n: 4, on: 0.6, off: 0.8 }]);
  report('puffs 6x0.8', base(), [{ do: 'puff', n: 6, on: 0.8, off: 0.8 }]);
  report('flask recipe', base(), [{ do: 'puff', n: 4, on: 0.6, off: 0.8 }, { do: 'jacks', from: 0.7, to: 3.2, t: 1.4 }, { do: 'fire', t: 1.5 }, { do: 'puff', n: 2, on: 0.7, off: 0.8 }]);
  report('longneck recipe', base(), [{ do: 'puff', n: 3, on: 0.9, off: 0.9 }, { do: 'jacks', from: 0.7, to: 4.5, t: 1.8 }, { do: 'fire', t: 2 }, { do: 'tilt', v: 100, t: 7 }, { do: 'puff', n: 2, on: 1, off: 0.9 }, { do: 'fire', t: 0.8 }, { do: 'puff', n: 1, on: 1, off: 0.9 }]);
  report('fire big', base('cobalt'), [{ do: 'puff', n: 4, on: 0.7, off: 0.8 }, { do: 'fire', t: 2 }, { do: 'puff', n: 4, on: 0.8, off: 0.8 }, { do: 'fire', t: 2 }, { do: 'puff', n: 3, on: 0.8, off: 0.8 }]);
  report('fire big no fire', base('cobalt'), [{ do: 'puff', n: 4, on: 0.7, off: 0.8 }, { do: 'puff', n: 4, on: 0.8, off: 0.8 }, { do: 'puff', n: 3, on: 0.8, off: 0.8 }]);
  report('spin disc', base(), [{ do: 'puff', n: 4, on: 0.7, off: 0.8 }, { do: 'spin', t: 3, keep: 14 }]);
  report('twist', { ...base(), stripes: { count: 4, color: 'cobalt' } }, [{ do: 'puff', n: 3, on: 0.7, off: 0.8 }, { do: 'spin', t: 0.5, keep: 12 }, { do: 'tilt', v: 100, t: 4 }]);
  report('ruby', base('ruby'), [{ do: 'puff', n: 4, on: 0.6, off: 0.8 }, { do: 'fire', t: 2.5 }, { do: 'puff', n: 2, on: 0.7, off: 0.8 }]);
  report('apprentice', base('clear', true), [{ do: 'puff', n: 4, on: 0.7, off: 0.8 }]);
  report('long blow', base(), [{ do: 'puff', n: 1, on: 12, off: 0.8 }]);
});
