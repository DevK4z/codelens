// Decides whether an output is right. Most problems have one answer; the rest list here what makes
// another answer just as good (any longest subsequence, any path through the maze…).
import type { CompareMode } from './driver.ts';

export interface Checker {
  /** What the repair search may compare natively; undefined when only TypeScript can judge. */
  native?: CompareMode;
  accepts(input: string, expected: string, actual: string): boolean;
  /** Told to the learner when something other than plain comparison is used. */
  note?: string;
}

export const words = (text: string) => text.split(/\s+/).filter(Boolean);
const rows = (text: string) => text.split(/\r?\n/).map(words).filter(row => row.length);
const equal = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  // 1e-6 tolerance, only when a decimal point says the answer is not an integer.
  if (!/^-?\d+(\.\d+)?$/.test(a) || !/^-?\d+(\.\d+)?$/.test(b) || !(a.includes('.') || b.includes('.'))) return false;
  const x = Number(a), y = Number(b);
  return Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(y));
}

export const TOKENS: Checker = {
  native: 'tokens',
  accepts: (_input, expected, actual) => {
    const a = words(actual), b = words(expected);
    return a.length === b.length && a.every((w, i) => sameWord(w, b[i]));
  },
};

export const LAST_LINE: Checker = {
  native: 'last-line',
  accepts: (_i, expected, actual) => equal(rows(actual).pop() ?? [], rows(expected).pop() ?? []),
  note: 'Thứ tự hai bên pivot tùy cách phân hoạch nên chỉ so dòng cuối.',
};

export const ANY_ORDER: Checker = {
  native: 'lines',
  accepts: (_i, expected, actual) => {
    const norm = (t: string) => rows(t).map(row => [...row].sort().join(' ')).sort();
    return equal(norm(actual), norm(expected));
  },
  note: 'Các dòng được in theo thứ tự tùy ý.',
};

const ints = (text: string) => words(text).map(Number);
const whole = (values: number[]) => values.every(Number.isInteger);
const distinct = (values: number[]) => new Set(values).size === values.length;

/** Input: n, then n numbers. Output: the length, then one strictly increasing subsequence. */
export const LIS: Checker = {
  native: 'first',
  accepts: (input, expected, actual) => {
    const seq = ints(input).slice(1), out = ints(actual), len = ints(expected)[0];
    if (!whole(out) || out[0] !== len || out.length !== len + 1) return false;
    let at = 0;
    return out.slice(1).every((v, i, all) => {
      if (i && all[i - 1] >= v) return false;
      while (at < seq.length && seq[at] !== v) at++;
      return at++ < seq.length;
    });
  },
  note: 'Có thể có nhiều dãy con cùng độ dài; dãy nào hợp lệ cũng được chấp nhận.',
};

/** Input: n M, weights, values. Output: best value, then the 1-based items chosen. */
export const KNAPSACK: Checker = {
  native: 'first',
  accepts: (input, expected, actual) => {
    const [n, M, ...rest] = ints(input), out = ints(actual), best = ints(expected)[0], items = out.slice(1);
    if (!whole(out) || out[0] !== best || !distinct(items) || items.some(i => i < 1 || i > n)) return false;
    const sum = (offset: number) => items.reduce((s, i) => s + rest[offset + i - 1], 0);
    return sum(0) <= M && sum(n) === best;
  },
  note: 'Cách chọn nào đạt giá trị lớn nhất cũng được chấp nhận.',
};

/** Input: n, starts, finishes. Output: how many, then the 0-based activities chosen. */
export const ACTIVITIES: Checker = {
  native: 'first',
  accepts: (input, expected, actual) => {
    const [n, ...t] = ints(input), out = ints(actual), items = out.slice(1);
    if (!whole(out) || out[0] !== ints(expected)[0] || items.length !== out[0] || !distinct(items) || items.some(i => i < 0 || i >= n)) return false;
    const order = [...items].sort((a, b) => t[a] - t[b] || t[n + a] - t[n + b]);
    return order.every((id, k) => !k || t[id] >= t[n + order[k - 1]]);
  },
  note: 'Cách chọn nào đủ số lượng và không chồng giờ cũng được chấp nhận.',
};

/** Input: n amount, coins at hand. Output: NO, or how many coins and which. */
export const WALLET: Checker = {
  native: 'first',
  accepts: (input, expected, actual) => {
    if (words(expected)[0] === 'NO') return equal(words(actual), ['NO']);
    const [, amount, ...coins] = ints(input), out = ints(actual), used = out.slice(1);
    if (!whole(out) || out[0] !== ints(expected)[0] || used.length !== out[0]) return false;
    const left = [...coins];
    for (const c of used) { const at = left.indexOf(c); if (at < 0) return false; left.splice(at, 1); }
    return used.reduce((s, c) => s + c, 0) === amount;
  },
  note: 'Cách chọn xu nào dùng ít xu nhất cũng được chấp nhận.',
};

const isSubsequence = (small: string, big: string) => { let at = 0; for (const ch of big) if (ch === small[at]) at++; return at === small.length; };
export const LCS: Checker = {
  native: 'length',
  accepts: (input, expected, actual) => {
    const [x, y] = words(input), out = words(actual), z = out[0] ?? '';
    return out.length <= 1 && z.length === (words(expected)[0] ?? '').length && isSubsequence(z, x) && isSubsequence(z, y);
  },
  note: 'Có thể có nhiều xâu cùng độ dài; xâu nào hợp lệ cũng được chấp nhận.',
};

export const KNIGHT: Checker = {
  accepts: (input, expected, actual) => {
    if (words(expected)[0] === 'NO') return equal(words(actual), ['NO']);
    const n = ints(input)[0], board = ints(actual);
    if (board.length !== n * n || !whole(board)) return false;
    const at = new Map(board.map((step, i) => [step, [Math.floor(i / n), i % n]]));
    if (board[0] !== 1) return false;
    for (let k = 1; k < n * n; k++) {
      const a = at.get(k), b = at.get(k + 1);
      if (!a || !b || Math.abs(a[0] - b[0]) * Math.abs(a[1] - b[1]) !== 2) return false;
    }
    return true;
  },
  note: 'Hành trình nào hợp lệ cũng được chấp nhận.',
};

export const MAZE: Checker = {
  accepts: (input, expected, actual) => {
    if (words(expected)[0] === 'NO') return equal(words(actual), ['NO']);
    const [n, ...cells] = ints(input), path = words(actual).map(w => w.split(',').map(Number));
    const free = ([x, y]: number[]) => x >= 1 && y >= 1 && x <= n && y <= n && cells[(x - 1) * n + y - 1] === 0;
    if (!path.length || !path.every(p => p.length === 2 && whole(p) && free(p))) return false;
    const last = path[path.length - 1];
    return equal(path[0], [1, 1]) && equal(last, [n, n])
      && path.every((p, i) => !i || Math.abs(p[0] - path[i - 1][0]) + Math.abs(p[1] - path[i - 1][1]) === 1);
  },
  note: 'Đường đi nào hợp lệ cũng được chấp nhận.',
};

export interface Difference {
  kind: 'empty' | 'spacing' | 'prompt' | 'steps' | 'letter-case' | 'missing' | 'extra' | 'value';
  index: number; expected?: string; actual?: string;
  /** For `steps`: how many lines come before the right answer. */
  lines?: number;
}

/** Where a wrong output first leaves the expected one, and whether only the formatting is off. */
export function firstDifference(expected: string, actual: string): Difference {
  const a = words(actual), b = words(expected);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const at = { index: i, expected: b[i], actual: a[i] };
  if (!a.length) return { kind: 'empty', ...at };
  if (a.join('') === b.join('')) return { kind: 'spacing', ...at };
  if (a.join(' ').toLowerCase() === b.join(' ').toLowerCase()) return { kind: 'letter-case', ...at };
  // The whole answer is there, below lines nobody asked for: the array after every pass, a prompt…
  const got = rows(actual), want = rows(expected), lines = got.length - want.length;
  if (want.length && lines > 0 && want.every((row, k) => equal(row, got[lines + k]))) return { kind: 'steps', index: 0, actual: got[0].join(' '), lines };
  // Prompts such as "Nhap n: " put extra words before (or between) the right answer.
  if (b.length && a.length > b.length && a.some(w => /[A-Za-zÀ-ỹ]/.test(w)) && isWordSubsequence(b, a)) return { kind: 'prompt', ...at };
  return { kind: i >= a.length ? 'missing' : i >= b.length ? 'extra' : 'value', ...at };
}
function isWordSubsequence(small: string[], big: string[]): boolean {
  let at = 0;
  // The answer may be glued to the prompt: "Tong:15".
  for (const w of big) if (at < small.length && (w === small[at] || w.endsWith(small[at]))) at++;
  return at === small.length;
}
