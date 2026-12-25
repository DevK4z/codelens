// Finds printing a program could do without: the array after every pass, `low high mid` in every
// round, the same answer twice. A suggestion only removes print statements or moves them to after
// the loop. What a printed call also does, as in `cout << s.pop()`, stays.
import type { Declared, Loop, Patch, Raw, Source } from './mutants.ts';

export interface PrintEdit { rank: number; at: number; raws: Raw[] }
export interface PrintContext {
  src: Source; declared: Declared[]; loops: Loop[];
  functions: Set<string>; structs: string[]; types: Set<string>;
  chainStart: (i: number) => number;
}

const PRINT = /^(cout|printf|puts|putchar)$/;
const JUMP = /^(return|break|continue|goto|throw)$/;
const MEMBER = /^(->|[.])$/;
/** Library members that only look; any other one is taken to change its object. */
const READS = /^(empty|size|length|front|back|top|begin|end|rbegin|rend|at|count|find|substr|c_str|str)$/;
const WRITES = /^(swap|sort|stable_sort|reverse|fill|iota|memset|next_permutation|prev_permutation|getline|scanf)$/;
const MAX_PREFIX = 12;

/** Neighbouring statements that only print, or one that prints the result of a call it needs. */
interface Run {
  from: number; to: number; parts: number[];
  /** Calls that have to stay when the printing goes. */
  keep: string;
  /** The whole body of an `if` or a loop written without braces. */
  sole: boolean;
  /** Inside a function whose only job is to print, such as print(a). */
  helper: boolean;
  main: boolean;
}

export function printEdits({ src, declared, loops, functions, structs, types, chainStart }: PrintContext): PrintEdit[] {
  const t = src.tokens, code = src.code, word = (i: number) => t[i]?.text ?? '';
  const some = (from: number, to: number, test: (i: number) => boolean) => { for (let k = from; k <= to; k++) if (test(k)) return true; return false; };

  // --- Statements ---
  /** Last token of the statement that starts at i. */
  const endOf = (i: number): number => {
    if (word(i) === '{') return src.match[i] ?? i;
    if (word(i) === 'do') { const body = endOf(i + 1); return (src.match[body + 2] ?? body) + 1; }
    if (/^(for|while|if|switch)$/.test(word(i)) && word(i + 1) === '(') {
      const end = endOf((src.match[i + 1] ?? i + 1) + 1);
      return word(i) === 'if' && word(end + 1) === 'else' ? endOf(end + 2) : end;
    }
    let j = i;
    while (j < t.length && !/^[;}]$/.test(word(j))) j = (/^[({[]$/.test(word(j)) ? src.match[j] ?? j : j) + 1;
    return word(j) === ';' ? j : Math.max(i, j - 1);
  };
  const inside = (open: number): number[] => {
    const out: number[] = [], close = src.match[open] ?? open;
    for (let j = open + 1; j < close;) {
      if (/^(case|default)$/.test(word(j))) { while (j < close && word(j) !== ':') j++; j++; continue; }
      out.push(j); j = endOf(j) + 1;
    }
    return out;
  };
  /** The source of t[from..to] on one line, without comments. */
  const oneLine = (from: number, to: number) => {
    let out = '';
    for (let k = from; k <= to; k++) { const gap = k > from ? code.slice(t[k - 1].end, t[k].start) : ''; out += (/[^ \t]/.test(gap) ? ' ' : gap) + t[k].text; }
    return out;
  };

  /** Statements laid out as they were, with \v for each line break: C++ reads it as a blank, so line numbers stay put. */
  const layout = (parts: number[]) => {
    const indent = (i: number) => /^[ \t]*/.exec(code.slice(code.lastIndexOf('\n', t[i].start - 1) + 1))![0];
    const outer = indent(parts[0]);
    let out = '', prev = -1;
    for (const s of parts) for (let k = s; k <= endOf(s); k++) {
      const gap = prev < 0 ? '' : code.slice(t[prev].end, t[k].start), inner = indent(k);
      out += (gap.includes('\n') ? `\v${inner.startsWith(outer) ? inner.slice(outer.length) : ''}` : /[^ \t]/.test(gap) ? ' ' : gap) + t[k].text;
      prev = k;
    }
    return out;
  };

  // --- What code changes ---
  const known = new Set(declared.map(d => d.at));
  const isType = (i: number): boolean => /^[*&]$/.test(word(i)) ? isType(i - 1) : !!src.inType[i] || types.has(word(i)) || structs.includes(word(i));
  const declares = (i: number) => t[i]?.kind === 'id' && !src.inType[i] && !types.has(word(i)) && !structs.includes(word(i)) && (known.has(i) || isType(i - 1));
  /** The variable that `a[i].b` starts with, given its last token. */
  const base = (i: number): number => {
    let j = i;
    while (/^[)\]]$/.test(word(j)) && src.match[j] !== undefined) j = src.match[j] - 1;
    return MEMBER.test(word(j - 1)) ? base(j - 2) : j;
  };
  const changers = new Set<string>();
  /** Whether t[from..to] changes anything besides its own variables; `head` is where a function's parameters start. */
  const changes = (from: number, to: number, head = from): boolean => {
    // `deep`: changed through an index, a member or a pointer, which reaches the caller's data.
    const own = (i: number, deep: boolean) => {
      for (let k = head; k <= to; k++) if (word(k) === word(i) && declares(k)) return word(k - 1) !== '&' && !(deep && (word(k - 1) === '*' || k < from && word(k + 1) === '['));
      return false;
    };
    return some(from, to, k => {
      const text = word(k), called = t[k].kind === 'id' && word(k + 1) === '(';
      if (/^(cin|new|delete)$/.test(text)) return true;
      if (called && functions.has(text)) return changers.has(text);
      if (called) return MEMBER.test(word(k - 1)) ? !READS.test(text) && !own(base(k - 2), true) : WRITES.test(text) && !own(k + 2, true);
      const step = /^(\+\+|--)$/.test(text), after = t[k - 1]?.kind === 'id' || /^[)\]]$/.test(word(k - 1));
      if (step && !after) return !own(k + 1, /^(\[|->|[.])$/.test(word(k + 2)));
      if (!step && !/^([-+*/%&|^]|<<|>>)?=$/.test(text)) return false;
      const target = base(k - 1);
      return !own(target, target !== k - 1 || word(target - 1) === '*' && !declares(target));
    });
  };

  // --- Which functions print, and which do more than that ---
  const bodies = t.flatMap((tok, open) => {
    if (tok.text !== '{' || src.scope[open] === 'body' || src.scope[open + 1] !== 'body' || !src.func[open + 1]) return [];
    let close = open - 1;
    while (/^(const|override)$/.test(word(close))) close--;
    return [{ name: src.func[open + 1]!, open, close: src.match[open] ?? open, head: (src.match[close] ?? open) + 1, isVoid: word((src.match[close] ?? 0) - 2) === 'void' }];
  });
  const printing = new Set<string>();
  const prints = (from: number, to: number) => some(from, to, k => PRINT.test(word(k)) || printing.has(word(k)) && word(k + 1) === '(');
  const spread = (names: Set<string>, test: (f: typeof bodies[number]) => boolean) => {
    for (let size = -1; size !== names.size;) { size = names.size; for (const f of bodies) if (!names.has(f.name) && test(f)) names.add(f.name); }
  };
  spread(changers, f => changes(f.open + 1, f.close - 1, f.head));
  spread(printing, f => prints(f.open + 1, f.close - 1));

  // --- Print statements, grouped with their neighbours ---
  const names = (s: number) => {
    const out: string[] = [];
    if (types.has(word(s)) || structs.includes(word(s)) || word(s) === 'const' || word(s) === 'std' && types.has(word(s + 2))) for (let k = s; k <= endOf(s); k++) if (declares(k)) out.push(word(k));
    return out;
  };
  const uses = (from: number, to: number, list: string[]) => some(from, to, k => t[k].kind === 'id' && list.includes(word(k)) && !MEMBER.test(word(k - 1)));
  const jumps = (from: number, to: number) => some(from, to, k => JUMP.test(word(k)));
  /** The calls to keep when a statement prints what they return, or '' when that is not what it does. */
  const calls = (s: number): string => {
    const end = endOf(s), limit = word(s) === 'if' ? src.match[s + 1] ?? s : end, out: string[] = [];
    if (!/^(cout|std|printf|if)$/.test(word(s)) || !prints(s, end) || jumps(s, end)) return '';
    let from = s;
    for (let k = s; k <= limit; k++) if (changers.has(word(k)) && word(k + 1) === '(') {
      const start = chainStart(k), close = src.match[k + 1] ?? k + 1;
      if (start > from && changes(from, start - 1)) return '';
      out.push(oneLine(start, close)); from = close + 1; k = close;
    }
    return out.length && !(from <= end && changes(from, end)) ? `${out.join('; ')};` : '';
  };
  type Where = Pick<Run, 'sole' | 'helper' | 'main'>;
  /**
   * `withOwn` lets a run bring variables only it uses, as in `auto copy = q; while (!copy.empty()) …`.
   * A whole calculation can look like that too, so the statements are also gone through without it.
   */
  const collect = (withOwn: boolean): Run[] => {
    const runs: Run[] = [];
    const visit = (list: number[], where: Where) => {
      const last = list.length ? endOf(list[list.length - 1]) : 0;
      for (let a = 0; a < list.length; a++) {
        let end = -1, tail = a;
        for (let b = a; b < list.length; b++) {
          const from = list[b], to = endOf(from), printed = prints(from, to), declaring = names(from).length > 0;
          if (declaring ? !withOwn : !printed) break;
          if (jumps(from, to) || changes(list[a], to)) break;
          if (printed) { end = to; tail = b; }
        }
        const parts = list.slice(a, tail + 1);
        // Something declared among the print statements can only go when nothing after them needs it.
        if (end >= 0 && !uses(end + 1, last, parts.flatMap(names))) { runs.push({ ...where, from: list[a], to: end, parts, keep: '' }); a = tail; continue; }
        const keep = calls(list[a]);
        if (keep) runs.push({ ...where, from: list[a], to: endOf(list[a]), parts: [list[a]], keep });
        else descend(list[a], where);
      }
    };
    const enter = (s: number, where: Where) => word(s) === '{' ? visit(inside(s), { ...where, sole: false }) : visit([s], { ...where, sole: true });
    const descend = (s: number, where: Where) => {
      if (word(s) === '{' || word(s) === 'do') return enter(word(s) === 'do' ? s + 1 : s, where);
      if (!/^(for|while|if|switch)$/.test(word(s)) || word(s + 1) !== '(') return;
      const first = (src.match[s + 1] ?? s + 1) + 1, end = endOf(first);
      enter(first, where);
      if (word(s) === 'if' && word(end + 1) === 'else') enter(end + 2, where);
    };
    for (const f of bodies) {
      const helper = f.isVoid && printing.has(f.name) && !changers.has(f.name), before = runs.length;
      visit(inside(f.open), { sole: false, helper, main: f.name === 'main' });
      // print(a) itself is not extra; calling it too often is.
      if (helper && runs.length === before + 1 && runs[before].from === f.open + 1 && runs[before].to === f.close - 1) runs.pop();
    }
    return runs;
  };

  // --- Edits ---
  const blank = (start: number, end: number) => code.slice(start, end).replace(/[^\n]+/g, '');
  /** Behind its switch, `alt` stands where t[from..to] was. */
  const replace = (from: number, to: number, alt: string, shown: Patch): Raw[] => [
    { offset: t[from].start, end: t[to].end, reach: t[to].end, shown, id: 0, text: on => `if (${on}) { ${alt} } else { ` },
    { offset: t[to].end, end: t[to].end, reach: Infinity, shown: null, id: 0, text: () => ' }' },
  ];
  const hide = (from: number, to: number, keep: string, sole: boolean): Raw[] => {
    let start = t[from].start, end = t[to].end;
    const alt = keep || (sole ? ';' : ''), comment = /^[ \t]*\/\/[^\n]*/.exec(code.slice(end))?.[0].length ?? 0;
    if (!alt) { // leave an empty line behind, not blanks or a comment about nothing
      const line = code.lastIndexOf('\n', start - 1) + 1;
      if (!code.slice(line, start).trim()) { start = line; end += comment; }
      else if (/[ \t]/.test(code[start - 1])) end += /^[ \t]*/.exec(code.slice(end))![0].length;
    }
    return replace(from, to, keep, { start, end, text: alt + blank(start, end) });
  };
  const hideRun = (r: Run) => hide(r.from, r.to, r.keep, r.sole);
  const isPrint = (s: number) => prints(s, endOf(s));
  const around = (r: Run) => loops.filter(l => l.bodyStart <= r.from && r.to <= endOf(l.at));

  /** Every way to print a run once, right after a loop it is in, without what only the loop knows. */
  const after = (r: Run): Raw[][] => {
    const inLoops = around(r), out: Raw[][] = [];
    if (r.keep) return out;
    for (const loop of new Set([inLoops[inLoops.length - 1], inLoops[0]])) {
      if (!loop) continue;
      const own: string[] = [];
      for (let k = loop.at; k < r.from; k++) if (declares(k)) own.push(word(k));
      const local = (s: number) => { const mine: string[] = []; for (let k = s; k <= endOf(s); k++) if (declares(k)) mine.push(word(k)); return uses(s, endOf(s), own.filter(n => !mine.includes(n))); };
      if (r.parts.some(s => !isPrint(s) && local(s))) continue;
      const offset = t[endOf(loop.at)].end, printed = r.parts.filter(s => isPrint(s) && !local(s));
      for (const first of printed) {
        const text = layout(r.parts.filter(s => isPrint(s) ? printed.includes(s) && s >= first : true));
        out.push([{ offset, end: offset, id: 0, text: on => on ? ` if (${on}) { ${text} }` : ` ${text}` }]);
      }
    }
    return out;
  };

  const edits: PrintEdit[] = [], offer = (rank: number, at: number, raws: Raw[]) => edits.push({ rank, at, raws });
  const suggest = (runs: Run[]) => {
    const own = runs.filter(r => !r.helper), last = own.filter(r => r.main).pop() ?? own[own.length - 1], earlier = own.filter(r => r !== last);
    for (const r of runs) {
      if (r !== last || around(r).length) offer(1, r.from, hideRun(r));
      for (const moved of after(r)) offer(1, r.from, [...hideRun(r), ...moved]);
      if (r.parts.length > 1) for (const s of r.parts.filter(isPrint)) offer(3, s, hide(s, endOf(s), '', false));
    }
    if (last && earlier.length) for (const moved of after(last)) offer(2, earlier[0].from, [...earlier.flatMap(hideRun), ...hideRun(last), ...moved]);

    // Everything before the answer: the first two print statements, the first three…
    const flat = own.flatMap(r => r.parts.filter(isPrint).map(s => ({ r, s })));
    for (let k = 2; k < Math.min(flat.length, MAX_PREFIX); k++) {
      const raws = own.flatMap(r => {
        const mine = flat.slice(0, k).filter(p => p.r === r).map(p => p.s);
        return mine.length === r.parts.filter(isPrint).length ? hideRun(r) : mine.flatMap(s => hide(s, endOf(s), '', false));
      });
      offer(2, flat[0].s, raws);
    }
  };
  const plain = collect(false);
  suggest(plain); suggest(collect(true));

  // One statement that prints several lines: cout << a << "\n" << b << "\n";
  for (const r of plain) for (const s of r.parts) {
    if (!/^(cout|std)$/.test(word(s))) continue;
    const end = endOf(s), lines: [number, number][] = [];
    let from = 0;
    for (let k = s; k < end; k++) {
      if (/^[({[]$/.test(word(k))) k = src.match[k] ?? k;
      if (!from) { if (word(k) === '<<') from = k + 1; continue; }
      if (k >= from && (word(k) === 'endl' || /\\n["']$/.test(word(k)))) { lines.push([from, k]); from = k + 2; }
    }
    if (from && from < end) lines.push([from, end - 1]);
    if (lines.length < 2) continue;
    const head = oneLine(s, lines[0][0] - 1), [firstFrom, firstTo] = lines[0], [lastFrom] = lines[lines.length - 1];
    offer(1, s, replace(s, end, `${head} ${oneLine(lastFrom, end)}`, { start: t[firstFrom].start, end: t[lastFrom].start, text: blank(t[firstFrom].start, t[lastFrom].start) }));
    offer(2, s, replace(s, end, `${head} ${oneLine(firstFrom, firstTo)};`, { start: t[firstTo].end, end: t[end].start, text: blank(t[firstTo].end, t[end].start) }));
  }
  return edits;
}
