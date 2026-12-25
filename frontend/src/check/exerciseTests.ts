// Valid random inputs for the exercise bank. Expected outputs always come from running the
// reference solution, never from here. `k` grows from 0, so early tests are the smallest.
import { rng, type Rng } from './random.ts';
import { ACTIVITIES, ANY_ORDER, KNAPSACK, KNIGHT, LAST_LINE, LCS, LIS, MAZE, TOKENS, WALLET, type Checker } from './checker.ts';

type Gen = (r: Rng, k: number) => string;
export interface ExerciseCheck { gen?: Gen; checker?: Checker; /** Why this exercise cannot be graded by tests. */ skip?: string }

const upto = (k: number, lo: number, hi: number) => Math.min(hi, lo + Math.floor(k / 2));
const list = (r: Rng, n: number, lo: number, hi: number) => Array.from({ length: n }, () => r.int(lo, hi));
const unique = (r: Rng, n: number, lo: number, hi: number) => {
  const seen = new Set<number>();
  while (seen.size < n) seen.add(r.int(lo, hi));
  return [...seen];
};
const array = (min: number, max: number, lo: number, hi: number): Gen => (r, k) => { const n = upto(k, min, max); return `${n}\n${list(r, n, lo, hi).join(' ')}`; };
// Step-by-step sorts print every pass, so equal keys would punish an equally valid tie-break.
const distinctArray = (min: number, max = 8): Gen => (r, k) => { const n = upto(k, min, max); return `${n}\n${unique(r, n, 1, 60).join(' ')}`; };
const number = (lo: number, hi: number, big: number[] = []): Gen => (r, k) => String(k <= Math.min(hi - lo, 7) ? lo + k : big[k - 8] ?? r.int(lo, hi));
const pairOf = (f: (r: Rng, k: number) => [number, number]): Gen => (r, k) => f(r, k).join(' ');
const search: Gen = (r, k) => { const a = unique(r, upto(k, 1, 10), 1, 60).sort((x, y) => x - y); return `${a.length}\n${a.join(' ')}\n${r.chance(0.6) ? r.pick(a) : r.int(1, 60)}`; };
const drop = (max: number): Gen => pairOf((r, k) => { const h = Math.min(max, 1 + k * 2); return [h, r.int(1, h + 1)]; });
const knapsack: Gen = (r, k) => { const n = upto(k, 1, 7); return `${n} ${r.int(3, 20)}\n${list(r, n, 1, 10).join(' ')}\n${list(r, n, 1, 15).join(' ')}`; };
const activities: Gen = (r, k) => { const n = upto(k, 1, 8), s = list(r, n, 0, 10); return `${n}\n${s.join(' ')}\n${s.map(x => x + r.int(1, 5)).join(' ')}`; };
const change = (coins: number[], max: number, unit: number): Gen => r => `${coins.length} ${r.int(1, max / unit) * unit}\n${coins.join(' ')}`;
const wallet: Gen = (r, k) => {
  const coins = Array.from({ length: upto(k, 2, 8) }, () => r.pick([10, 10, 50, 50, 100, 400, 500]));
  const amount = r.chance(0.8) ? r.shuffle(coins).slice(0, r.int(1, coins.length)).reduce((s, c) => s + c, 0) : r.int(1, 60) * 10;
  return `${coins.length} ${amount}\n${coins.join(' ')}`;
};
const matrix = (r: Rng, n: number, lo: number, hi: number) => Array.from({ length: n }, () => list(r, n, lo, hi).join(' ')).join('\n');
const pushPop: Gen = (r, k) => {
  const out: string[] = []; let size = 0;
  for (let i = 0; i < 2 + upto(k, 0, 6); i++) { if (size && r.chance(0.4)) { out.push('-'); size--; } else { out.push(String(r.int(1, 30))); size++; } }
  return out.join(' ');
};
const infix = (ops: string): Gen => (r, k) => {
  let letter = 0;
  const atom = (depth: number): string => depth > 0 && r.chance(0.45) ? `(${expr(depth - 1)})` : letter < 26 ? String.fromCharCode(65 + letter++) : 'Z';
  // No A^B^C and no chained power, whose grouping learners may read either way.
  const expr = (depth: number): string => {
    let text = atom(depth), last = '';
    for (let i = 0, n = r.int(1, 3); i < n; i++) { let op = r.pick([...ops]); if (op === '^' && last === '^') op = '+'; text += op + atom(depth); last = op; }
    return text;
  };
  return expr(Math.min(3, Math.floor(k / 5)));
};
const postfix: Gen = (r, k) => {
  const build = (depth: number): string => depth <= 0 ? String(r.int(1, 9)) : `${build(depth - (r.chance(0.3) ? 2 : 1))} ${build(depth - (r.chance(0.5) ? 2 : 1))} ${r.pick(['+', '-', '*'])}`;
  return build(1 + Math.min(3, Math.floor(k / 5)));
};
const ROMAN: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const roman: Gen = (r, k) => { let v = k < 9 ? [1, 4, 6, 9, 14, 40, 90, 400, 944][k] : r.int(10, 3999), s = ''; for (const [n, t] of ROMAN) while (v >= n) { s += t; v -= n; } return s; };
const menu: Gen = (r, k) => {
  const out: string[] = []; let a: number[] = [];
  const value = () => r.int(1, 9);
  if (k % 3 === 2) { // command 13 needs a list that is already ascending
    for (let i = 0; i < 3 + Math.floor(k / 3); i++) out.push(`13 ${value()}`);
    return [...out, '6', '9', '12', '0'].join('\n');
  }
  for (let i = 0; i < 3 + Math.floor(k / 2); i++) {
    const op = r.pick(a.length ? [1, 2, 3, 4, 5, 7, 8, 9, 10, 12] : [1, 2, 3, 4]);
    const x = value();
    if (op === 1) { out.push(`1 ${x}`); a.unshift(x); }
    else if (op === 2) { out.push(`2 ${x}`); a.push(x); }
    else if (op === 3 || op === 4) { const xs = list(r, r.int(1, 3), 1, 9); out.push(`${op} ${xs.length} ${xs.join(' ')}`); a = op === 3 ? [...[...xs].reverse(), ...a] : [...a, ...xs]; }
    else if (op === 5) { const q = r.pick(a); out.push(`5 ${q} ${x}`); a.splice(a.indexOf(q) + 1, 0, x); }
    else if (op === 8) out.push(`8 ${r.int(1, a.length + 1)}`);
    else if (op === 10) { const q = r.pick(a); out.push(`10 ${q}`); a.splice(a.indexOf(q), 1); }
    else out.push(op === 7 ? `7 ${x}` : String(op));
  }
  return [...out, ...(a.length ? ['6'] : []), '9', '0'].join('\n');
};
const digits = (r: Rng, n: number, max: number) => list(r, n, 1, max).join('');

const passes: ExerciseCheck = { gen: distinctArray(2) };
const bst: ExerciseCheck = { gen: distinctArray(1, 7) };

export const EXERCISE_CHECKS: Record<string, ExerciseCheck> = {
  'L1-01': { gen: array(1, 8, -9, 30) },
  'L1-02': { gen: (r, k) => { const n = Math.min(3, 1 + Math.floor(k / 5)); return `${n}\n${matrix(r, n, -5, 9)}\n${matrix(r, n, -5, 9)}`; } },
  'L2-01': { gen: pairOf(r => { const g = r.int(1, 6); return [g * r.int(1, 12), g * r.int(1, 12)]; }) },
  'L2-02': { gen: number(0, 20, [12, 13, 15, 20]) },
  'L2-03': { gen: number(0, 20) },
  'L2-04': { gen: number(1, 5) },
  'L2-05': { gen: number(0, 5) },
  'L2-06': { gen: number(1, 5) },
  'L2-07': { gen: number(1, 5) },
  'L2-08': { gen: pairOf((r, k) => { const n = 1 + Math.min(5, k); return [n, r.int(1, n)]; }) },
  'L2-09': { gen: number(1, 6) },
  'L2-10': { gen: (r, k) => { const n = upto(k, 1, 6); return `${n} ${r.int(1, 10)}\n${list(r, n, -3, 8).join(' ')}`; }, checker: ANY_ORDER },
  'L2-11': { gen: number(1, 5), checker: KNIGHT },
  'L2-12': { gen: array(1, 8, 1, 12) },
  'L2-13': {
    gen: (r, k) => { const n = upto(k, 1, 6), c = Array.from({ length: n * n }, () => (r.chance(0.3) ? 1 : 0)); c[0] = c[n * n - 1] = 0; return `${n}\n${Array.from({ length: n }, (_, i) => c.slice(i * n, i * n + n).join(' ')).join('\n')}`; },
    checker: MAZE,
  },
  'L2-14': { gen: number(1, 8) },
  'L3.1-01': { gen: number(0, 60, [100, 130, 200, 300]) },
  'L3.1-02': { gen: number(0, 60, [100, 130, 200, 300]) },
  'L3.1-03': { gen: number(1, 40, [47, 50, 93, 100]) },
  'L3.1-04': { gen: array(1, 9, 1, 15), checker: LIS },
  'L3.1-05': { gen: knapsack, checker: KNAPSACK },
  'L3.1-06': { gen: (r, k) => [0, 1].map(() => r.shuffle(['A', ...Array.from({ length: upto(k, 1, 7) }, () => r.pick([...'ABCD']))]).join('')).join('\n'), checker: LCS },
  'L3.1-07': { gen: (r, k) => { const n = upto(k, 1, 8); return `${n} ${r.int(0, 1)} ${r.int(0, 1)} ${r.int(4, 6)} ${r.int(4, 6)}\n${Array.from({ length: n }, () => `${r.int(0, 7)} ${r.int(0, 7)}`).join('\n')}`; } },
  'L3.1-08': { gen: (r, k) => { const p = Array.from({ length: upto(k, 1, 8) }, (_, i) => i + 1); return `${p.length}\n${r.shuffle(p).join(' ')}\n${r.shuffle(p).join(' ')}`; } },
  'L3.1-09': { skip: 'Đây là câu hỏi lý thuyết, không có đáp án để chấm bằng test.' },
  'L3.1-10': { gen: (r, k) => `${digits(r, upto(k, 1, 8), k < 6 ? 4 : 9)}\n${digits(r, upto(k, 1, 8), k < 6 ? 4 : 9)}` },
  'L3.1-11': { gen: (r, k) => { const n = upto(k, 1, 6); return `${n}\n${list(r, n + 1, 1, 20).join(' ')}`; } },
  'L3.2-01': { gen: activities, checker: ACTIVITIES },
  'L3.2-02': { gen: change([500, 100, 50, 10], 2000, 10) },
  'L3.2-03': { gen: change([500, 200, 100, 50, 20, 10, 5, 2, 1], 3000, 1) },
  'L3.2-04': { gen: activities, checker: ACTIVITIES },
  'L3.2-05': { gen: knapsack, checker: KNAPSACK },
  'L3.2-06': { gen: change([500, 400, 100, 50, 10], 2000, 10) },
  'L3.2-07': { gen: wallet, checker: WALLET },
  'L3.2-08': { gen: wallet, checker: WALLET },
  'L4-01': { gen: menu },
  'L4-05': { skip: 'Đề để bạn tự chọn dữ liệu nên không có một đáp án chung để so.' },
  'L5-01': { gen: pushPop },
  'L5-04': { ...passes, checker: LAST_LINE },
  'L5-05': { gen: pairOf((r, k) => [k === 0 ? 0 : r.int(1, 1000), k < 6 ? 2 : r.int(2, 36)]) },
  'L5-07': { gen: postfix },
  'L5-08': { gen: infix('+-*/') },
  'L5-09': { gen: infix('+-*/^') },
  'L5-10': { gen: pushPop },
  'L6-07': bst, 'L6-08': bst, 'L6-13': bst,
  'L7-01': passes, 'L7-02': passes, 'L7-03': passes, 'L7-04': passes, 'L7-05': passes, 'L7-06': passes,
  'L7-07': passes, 'L7-08': passes, 'L7-09': passes, 'L7-10': passes, 'L7-11': passes, 'L7-12': passes,
  'L8-02': passes, 'L8-03': passes, 'L8-04': passes, 'L8-05': passes,
  'L8-06': { checker: { ...LAST_LINE, note: 'Thứ tự hai bên pivot tùy cách phân hoạch nên chỉ so dòng cuối.' } },
  'L8-07': { ...passes, checker: LAST_LINE },
  'L8-08': { ...passes, checker: LAST_LINE },
  'L8-09': { ...passes, checker: LAST_LINE },
  'L8-10': { ...passes, checker: LAST_LINE },
  'L9-01': { gen: drop(20) },
  'L9-02': { gen: (r, k) => { const a = unique(r, upto(k, 1, 8), 1, 60); return `${a.length}\n${a.join(' ')}\n${r.chance(0.7) ? r.pick(a) : r.int(1, 60)}`; } },
  'L9-03': { gen: number(1, 30) },
  'L9-04': { gen: (r, k) => { const a = unique(r, upto(k, 1, 8), -30, 60); return `${a.length}\n${(k % 5 === 4 ? a.map(v => v - 61) : a).join(' ')}`; } },
  'L9-05': { gen: number(1, 100, [100, 36, 37]) },
  'L9-06': { gen: drop(30) },
  'L9-07': { gen: search }, 'L9-08': { gen: search }, 'L9-09': { gen: search },
  'L9-10': { gen: drop(60) },
  'L9-11': { gen: roman },
};

export const checkerFor = (id?: string | null): Checker => (id && EXERCISE_CHECKS[id]?.checker) || TOKENS;

/** The sample first, then up to `count` different random inputs. Problems without input have just one test. */
export function exerciseInputs(id: string, sample: string, seed: number, count = 20): string[] {
  const { gen } = EXERCISE_CHECKS[id] ?? {};
  return gen ? collect(sample, seed, count, gen) : [sample];
}

export function collect(sample: string | undefined, seed: number, count: number, gen: Gen): string[] {
  const seen = new Set<string>(sample?.trim() ? [sample.trim()] : []);
  for (let k = 0; k < count * 3 && seen.size < count; k++) seen.add(gen(rng(seed + k * 7919), Math.min(k, count)).trim());
  return [...seen];
}
