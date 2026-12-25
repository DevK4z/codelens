// Small, line-preserving edits to the learner's own program: off-by-one bounds, wrong operators,
// wrong starting values, forgotten resets… Every edit is compiled into ONE program behind a switch
// (see driver.ts), so hundreds can be tried in a single request. An edit is only ever suggested
// after the edited source, as plain C++, passes every test.
import { JUNK, SWITCH } from './driver.ts';
import { printEdits } from './prints.ts';

export type EditKind =
  | 'bound' | 'compare' | 'equality' | 'assign-in-condition' | 'logic' | 'arithmetic' | 'accumulate' | 'step'
  | 'initial' | 'uninitialized' | 'reset' | 'index' | 'index-variable' | 'index-swap' | 'assigned-value'
  | 'return-value' | 'literal' | 'minmax' | 'negate' | 'real-division' | 'prompt' | 'spelling' | 'separator'
  | 'overflow' | 'array-size' | 'child' | 'link' | 'null-check' | 'argument' | 'base-case' | 'extra-print';

/** Replaces source[start, end) with text. */
export interface Patch { start: number; end: number; text: string }
export interface Edit {
  id: number;
  kind: EditKind;
  line: number;
  patches: Patch[];
  /** Variable the edit is about, when there is one. */
  name?: string;
  /** Lower is offered first when several edits work. */
  rank: number;
}

type Kind = 'id' | 'num' | 'str' | 'char' | 'op';
interface Token { text: string; kind: Kind; start: number; end: number; line: number }

const OPS = ['<<=', '>>=', '<=>', '->*', '...', '::', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='];

export function tokenize(code: string): Token[] {
  const out: Token[] = [];
  let i = 0, line = 1, fresh = true; // fresh: only blanks so far on this line
  const push = (kind: Kind, end: number) => { const text = code.slice(i, end); out.push({ text, kind, start: i, end, line }); line += text.split('\n').length - 1; i = end; fresh = false; };
  while (i < code.length) {
    const c = code[i], two = code.slice(i, i + 2);
    if (c === '\n') { line++; i++; fresh = true; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (two === '//' || (c === '#' && fresh)) {
      while (i < code.length && code[i] !== '\n') { if (code[i] === '\\' && code[i + 1] === '\n') { i++; line++; } i++; }
      continue;
    }
    if (two === '/*') { const end = code.indexOf('*/', i + 2), stop = end < 0 ? code.length : end + 2; line += code.slice(i, stop).split('\n').length - 1; i = stop; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < code.length && code[j] !== c && code[j] !== '\n') j += code[j] === '\\' ? 2 : 1; push(c === '"' ? 'str' : 'char', Math.min(code.length, j + 1)); continue; }
    const word = /^[A-Za-z_]\w*/.exec(code.slice(i, i + 80)); if (word) { push('id', i + word[0].length); continue; }
    const num = /^(?:0[xX][\da-fA-F]+|\d[\d']*(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+)[a-zA-Z]*/.exec(code.slice(i, i + 80)); if (num) { push('num', i + num[0].length); continue; }
    const op = OPS.find(o => code.startsWith(o, i)); push('op', i + (op?.length ?? 1));
  }
  return out;
}

const TYPES = new Set(['int', 'long', 'short', 'unsigned', 'signed', 'char', 'bool', 'float', 'double', 'auto', 'string', 'void', 'll', 'ull', 'ld', 'size_t', 'int64_t', 'int32_t', 'vector', 'array', 'pair', 'map', 'set', 'queue', 'stack', 'deque', 'list', 'priority_queue']);
const NUMERIC = new Set(['int', 'long', 'short', 'unsigned', 'signed', 'float', 'double', 'll', 'ull', 'ld', 'int64_t', 'int32_t', 'auto', 'char', 'bool', 'size_t']);
const TEMPLATES = new Set(['vector', 'array', 'pair', 'tuple', 'map', 'set', 'multimap', 'multiset', 'unordered_map', 'unordered_set', 'queue', 'stack', 'deque', 'list', 'priority_queue', 'greater', 'less', 'function', 'template', 'bitset', 'static_cast', 'numeric_limits', 'unique_ptr', 'shared_ptr', 'make_unique', 'make_shared', 'hash', 'initializer_list']);
const STOP_WORDS = new Set(['return', 'else', 'do', 'case', 'throw', 'goto', 'if', 'for', 'while', 'switch']);
const PREC: Record<string, number> = {
  ',': 0, ';': 0, ':': 0, '=': 1, '+=': 1, '-=': 1, '*=': 1, '/=': 1, '%=': 1, '&=': 1, '|=': 1, '^=': 1, '<<=': 1, '>>=': 1, '?': 1,
  '||': 2, or: 2, '&&': 3, and: 3, '|': 4, '^': 5, '&': 6, '==': 7, '!=': 7, '<': 8, '>': 8, '<=': 8, '>=': 8, '<<': 9, '>>': 9, '+': 10, '-': 10, '*': 11, '/': 11, '%': 11,
};
const EDIT_LIMIT = 700;

export class Source {
  readonly tokens: Token[];
  readonly match: number[] = [];
  readonly inType: boolean[] = [];
  /** What the innermost enclosing `{` belongs to. */
  readonly scope: ('top' | 'body' | 'type')[] = [];
  readonly func: (string | undefined)[] = [];
  readonly code: string;
  constructor(code: string) {
    this.code = code;
    this.tokens = tokenize(code);
    const t = this.tokens, stack: number[] = [];
    t.forEach((tok, i) => {
      if (tok.kind !== 'op') return;
      if ('([{'.includes(tok.text)) stack.push(i);
      else if (')]}'.includes(tok.text)) { const j = stack.pop(); if (j !== undefined) { this.match[i] = j; this.match[j] = i; } }
    });
    for (let i = 0; i < t.length; i++) {
      if (t[i].text !== '<' || !t[i - 1] || !(TEMPLATES.has(t[i - 1].text) || t[i - 1].kind === 'id' && TYPES.has(t[i + 1]?.text ?? ''))) continue;
      let depth = 0, j = i;
      for (; j < t.length; j++) {
        if (t[j].text === '<') depth++; else if (t[j].text === '>') depth--; else if (t[j].text === '>>') depth -= 2; else if (/^[;{}]$/.test(t[j].text)) break;
        if (depth <= 0) break;
      }
      if (depth <= 0) for (let k = i; k <= j; k++) this.inType[k] = true;
    }
    const blocks: { kind: 'top' | 'body' | 'type'; func?: string }[] = [{ kind: 'top' }];
    t.forEach((tok, i) => {
      if (tok.text === '}' && blocks.length > 1) blocks.pop();
      const top = blocks[blocks.length - 1];
      this.scope[i] = top.kind; this.func[i] = top.func;
      if (tok.text !== '{') return;
      const prev = t[i - 1]?.text;
      if (top.kind === 'body') { blocks.push({ kind: 'body', func: top.func }); return; }
      let close = i - 1;
      while (close >= 0 && (t[close].text === 'const' || t[close].text === 'override')) close--;
      const isFunction = t[close]?.text === ')';
      blocks.push(isFunction ? { kind: 'body', func: t[(this.match[close] ?? 1) - 1]?.text } : { kind: prev === '=' || prev === ')' ? 'body' : 'type' });
    });
  }
  text(from: number, to: number) { return this.code.slice(this.tokens[from].start, this.tokens[to].end); }
  /** Whether the operator at i has an operand before it. */
  binary(i: number) {
    const p = this.tokens[i - 1];
    return !!p && (p.kind !== 'op' ? !STOP_WORDS.has(p.text) : p.text === ')' || p.text === ']' || p.text === '++' || p.text === '--') && !this.inType[i];
  }
  prec(i: number): number | undefined {
    const tok = this.tokens[i];
    if (tok.kind === 'str' || tok.kind === 'char' || tok.kind === 'num') return undefined;
    if (STOP_WORDS.has(tok.text)) return -1;
    const p = PREC[tok.text];
    if (p === undefined || p <= 1) return p;
    return this.binary(i) ? p : undefined;
  }
  /** First token of the operand to the left of i, stopping at operators that bind looser than p. */
  left(i: number, p: number): number {
    let j = i - 1;
    for (; j >= 0; j--) {
      const text = this.tokens[j].text;
      if (text === ')' || text === ']') {
        const open = this.match[j] ?? j;
        if (/^(if|for|while|switch)$/.test(this.tokens[open - 1]?.text ?? '')) break; // `if (…) x = 1;`
        j = open; continue;
      }
      if (text === '(' || text === '[' || text === '{' || text === '}') break;
      const q = this.prec(j);
      if (q !== undefined && q < p) break;
    }
    return j + 1;
  }
  /** Last token of the operand to the right of i, stopping at operators that bind as loose as p. */
  right(i: number, p: number): number {
    let j = i + 1;
    for (; j < this.tokens.length; j++) {
      const text = this.tokens[j].text;
      if ((text === '(' || text === '[' || text === '{') && this.match[j] !== undefined) { j = this.match[j]; continue; }
      if (text === ')' || text === ']' || text === '}') break;
      const q = this.prec(j);
      if (q !== undefined && q <= p) break;
    }
    return j - 1;
  }
}

/** E+1 / E-1 written the way a person would: `n - 1` + 1 is `n`, not `n - 1 + 1`. */
export function nudge(text: string, by: 1 | -1): string {
  const e = text.trim();
  if (/^\d+$/.test(e)) return String(Number(e) + by);
  const m = /^(.*[\w)\]])(\s*)([+-])(\s*)(\d+)$/s.exec(e);
  if (m && !/[<>=&|?,]/.test(e)) {
    const value = (m[3] === '+' ? 1 : -1) * Number(m[5]) + by;
    return value === 0 ? m[1] : `${m[1]}${m[2]}${value > 0 ? '+' : '-'}${m[4]}${Math.abs(value)}`;
  }
  return `${/[<>=&|?]/.test(e) ? `(${e})` : e} ${by > 0 ? '+' : '-'} 1`;
}

export interface Declared { name: string; at: number; init?: [number, number]; scopeEnd: number; type: string; array: boolean }

export interface Loop { at: number; vars: string[]; bodyStart: number; end: number; braced: boolean }

/** A stretch of tokens and what may stand there instead. `raw` text is inserted without a ternary. */
interface Slot { from: number; to: number; id: number; alt: string }
export interface Raw {
  offset: number; end: number; text: (on: string) => string; id: number;
  /** The readable change, when it is not simply `text` without a switch; null when another part shows it. */
  shown?: Patch | null;
  /** Where a brace this opens is closed again, so that nested ones open in the right order. Infinity closes one. */
  reach?: number;
}

const PAIRED: Record<string, string> = { left: 'right', right: 'left', prev: 'next', next: 'prev', l: 'r', r: 'l', lc: 'rc', rc: 'lc', trai: 'phai', phai: 'trai' };

export interface EditSpace { edits: Edit[]; /** The program with every edit behind its switch; `without` drops edits that do not compile. */ render(without?: Set<number>): string }

export function buildEdits(code: string, hints: { expected: string } = { expected: '' }): EditSpace {
  const src = new Source(code), t = src.tokens, edits: Edit[] = [], slots: Slot[] = [], raws: Raw[] = [];
  const seen = new Set<string>();
  const add = (kind: EditKind, rank: number, at: number, list: { from: number; to: number; alt: string; shown?: Patch }[], name?: string, extra: Raw[] = []): Edit | undefined => {
    const patches = [...list.map(s => s.shown ?? { start: t[s.from].start, end: t[s.to].end, text: s.alt }), ...extra.flatMap(r => r.shown === null ? [] : [r.shown ?? { start: r.offset, end: r.end, text: r.text('') }])];
    const key = JSON.stringify(patches);
    if (seen.has(key) || patches.every(p => code.slice(p.start, p.end).trim() === p.text.trim())) return undefined;
    seen.add(key);
    const edit: Edit = { id: edits.length + 1, kind, line: t[at].line, patches, name, rank };
    edits.push(edit);
    for (const s of list) slots.push({ from: s.from, to: s.to, id: edit.id, alt: s.alt });
    for (const r of extra) raws.push({ ...r, id: edit.id });
    return edit;
  };

  // --- What each statement is, and what it declares ---
  const statementStart = (i: number) => { let j = i; while (j > 0 && !/^[;{}]$/.test(t[j - 1].text) && !(t[j - 1].text === '(' && t[j - 2]?.text === 'for') && !(t[j - 1].text === ')' && /^(for|while|if)$/.test(t[(src.match[j - 1] ?? 0) - 1]?.text ?? '')) && t[j - 1].text !== 'else') j--; return j; };
  const frozen = (i: number) => /^(const|constexpr|static|typedef|using|enum|template|case|extern)$/.test(t[statementStart(i)]?.text ?? '');
  const blockEnd = (i: number) => { let depth = 0; for (let j = i; j < t.length; j++) { if (t[j].text === '{') depth++; else if (t[j].text === '}' && --depth < 0) return j; } return t.length; };
  const functionEnd = (i: number) => { let depth = 0; for (let j = i; j < t.length; j++) { if (t[j].text === '{') depth++; else if (t[j].text === '}' && --depth <= 0) return j; } return t.length; };
  const declared: Declared[] = [];
  const declarators = new Set<number>(); // `[` that sizes an array rather than indexing it
  for (let i = 0; i < t.length; i++) {
    if (t[i].kind !== 'id' || !TYPES.has(t[i].text) || src.inType[i] || t[i - 1]?.text === '<' || t[i - 1]?.text === '::' && t[i - 2]?.text !== 'std') continue;
    let j = i, type = '';
    while (j < t.length && (TYPES.has(t[j].text) || src.inType[j] || /^[*&]$/.test(t[j].text))) { type += `${t[j].text} `; j++; }
    if (t[j]?.kind !== 'id' || t[j + 1]?.text === '(' && src.scope[i] !== 'body') { i = Math.max(i, j - 1); continue; }
    const inFor = t[i - 1]?.text === '(' && t[i - 2]?.text === 'for';
    let scopeEnd = blockEnd(j);
    if (inFor) {
      const close = src.match[i - 1] ?? j;
      scopeEnd = t[close + 1]?.text === '{' ? src.match[close + 1] ?? close : (() => { let k = close + 1; while (k < t.length && t[k].text !== ';') { if (/^[({[]$/.test(t[k].text)) k = src.match[k] ?? k; if (t[k].text === '}') break; k++; } return k; })();
    }
    const isParam = t[i - 1]?.text === '(' && !inFor || t[i - 1]?.text === ',';
    if (isParam && src.scope[i] === 'body') scopeEnd = functionEnd(j); // a lambda's parameter
    for (;;) { // one round per declarator
      const at = j, item: Declared = { name: t[at].text, at, scopeEnd, type, array: false };
      j++;
      while (t[j]?.text === '[') { item.array = true; declarators.add(j); j = (src.match[j] ?? j) + 1; }
      if (t[j]?.text === '=') { const end = src.right(j, 0); item.init = [j + 1, end]; j = end + 1; }
      else if (t[j]?.text === '(' || t[j]?.text === '{') { item.init = undefined; item.array = item.array || type.includes('vector'); j = (src.match[j] ?? j) + 1; }
      declared.push(item);
      if (isParam || t[j]?.text !== ',' || t[j + 1]?.kind !== 'id') break;
      j++;
    }
    i = Math.max(i, j - 1);
  }
  t.forEach((tok, i) => { if (tok.text === '[' && /^(auto|&|&&)$/.test(t[i - 1]?.text ?? '') && t[statementStart(i)]?.text === 'auto') declarators.add(i); }); // auto [x, y] = …
  const isNumeric = (d: Declared) => !d.array && d.type.trim().split(/\s+/).every(w => NUMERIC.has(w));

  const loops: Loop[] = [];
  t.forEach((tok, i) => {
    if (!/^(for|while)$/.test(tok.text) || t[i + 1]?.text !== '(') return;
    const close = src.match[i + 1]; if (close === undefined) return;
    const braced = t[close + 1]?.text === '{';
    let end = braced ? src.match[close + 1] ?? close : close + 1;
    if (!braced) while (end < t.length && t[end].text !== ';') { if (/^[({[]$/.test(t[end].text)) end = src.match[end] ?? end; if (t[end].text === '}') break; end++; }
    loops.push({ at: i, vars: declared.filter(d => d.at > i && d.at < close && isNumeric(d)).map(d => d.name), bodyStart: close + 1, end, braced });
  });
  // Every number in scope that is used as an index somewhere, whether or not a for loop owns it.
  const indexing = new Set<string>();
  t.forEach((tok, i) => { if (tok.text === '[' && !declarators.has(i) && src.match[i] !== undefined) for (let k = i + 1; k < src.match[i]; k++) if (t[k].kind === 'id') indexing.add(t[k].text); });
  const numbersAt = (i: number) => declared.filter(d => isNumeric(d) && d.at < i && i < (src.scope[d.at] === 'body' ? d.scopeEnd : functionEnd(d.at)));
  const loopVarsAt = (i: number) => numbersAt(i).filter(d => indexing.has(d.name)).map(d => d.name);
  const inCondition = (i: number) => { // inside the parentheses of if/while, or the middle part of for
    for (let j = i; j >= 0; j--) {
      if (t[j].text === ')' || t[j].text === ']') { j = src.match[j] ?? j; continue; }
      if (t[j].text === '{' || t[j].text === '}') return false;
      if (t[j].text === '(' && /^(if|while|for)$/.test(t[j - 1]?.text ?? '')) return t[j - 1].text as 'if' | 'while' | 'for';
    }
    return false;
  };
  const inBaseCase = (i: number) => { const p = t[i - 1]?.text === '{' ? i - 2 : i - 1; return t[p]?.text === ')' && t[(src.match[p] ?? 0) - 1]?.text === 'if'; };
  const coutStatement = (i: number) => { const s = statementStart(i); return t[s]?.text === 'cout' || t[s]?.text === 'std' && t[s + 2]?.text === 'cout'; };

  // Names declared as pointers to the learner's own structs: variables, fields and functions.
  const structs = [...code.matchAll(/\b(?:struct|class)\s+(\w+)/g)].map(m => m[1]), pointers = new Set<string>(['nullptr', 'NULL', 'new']);
  if (structs.length) for (const m of code.matchAll(new RegExp(`\\b(?:${structs.join('|')})\\s*\\*[^;(){}]*`, 'g'))) for (const n of m[0].matchAll(/\*\s*&?\s*(\w+)/g)) pointers.add(n[1]);
  const isPointer = (from: number, to: number) => pointers.has(t[from].text) && (from === to || t[from].text === 'new') || pointers.has(t[to].text) && /^(->|[.])$/.test(t[to - 1]?.text ?? '') || t[to].text === ')' && pointers.has(t[(src.match[to] ?? 0) - 1]?.text ?? '');
  /** A short sum of numbers and numeric variables, where being one off makes sense. */
  const isCount = (from: number, to: number) => to - from <= 4 && Array.from({ length: to - from + 1 }, (_, k) => from + k).every(k => t[k].kind === 'num' ? /^\d+$/.test(t[k].text) : t[k].kind === 'id' ? declared.some(d => d.name === t[k].text && isNumeric(d) && !/\b(bool|char|float|double)\b/.test(d.type)) : /^[-+*\/]$/.test(t[k].text));
  const functions = new Set(src.func.filter((name): name is string => !!name));
  /** Start of `a->b[i]->c` when `i` is its last name. */
  const chainStart = (i: number): number => {
    if (!/^(->|[.])$/.test(t[i - 1]?.text ?? '')) return i;
    let j = i - 2;
    while (/^[)\]]$/.test(t[j]?.text ?? '') && src.match[j] !== undefined) j = src.match[j] - (t[src.match[j] - 1]?.kind === 'id' || /^[)\]]$/.test(t[src.match[j] - 1]?.text ?? '') ? 1 : 0);
    return chainStart(j);
  };
  const links = new Set([...code.matchAll(/->\s*(\w+)/g)].map(m => m[1]).filter(n => pointers.has(n)));

  // --- Edits ---
  const swapOp = (i: number, p: number, op: string) => { const l = src.left(i, p), r = src.right(i, p); return l < i && r > i ? { from: l, to: r, alt: `${code.slice(t[l].start, t[i].start)}${op}${code.slice(t[i].end, t[r].end)}`, shown: { start: t[i].start, end: t[i].end, text: op } } : undefined; };
  const realAnswers = /\d\.\d/.test(hints.expected);
  const answers = new Map(hints.expected.split(/\s+/).filter(w => /[A-Za-z]/.test(w)).map(w => [w.toLowerCase(), w]));

  t.forEach((tok, i) => {
    if (src.inType[i] || src.scope[i] !== 'body' || frozen(i)) return;
    const op = tok.text, where = tok.kind === 'op' ? inCondition(i) : false;

    if (tok.kind === 'op' && /^(<|>|<=|>=)$/.test(op) && src.binary(i) && t[i - 1].text !== 'operator') {
      const boundary = swapOp(i, 8, op.length === 2 ? op[0] : `${op}=`), flipped = swapOp(i, 8, (op[0] === '<' ? '>' : '<') + op.slice(1));
      if (boundary) add('bound', where === 'for' ? 0 : 1, i, [boundary]);
      if (flipped) add('compare', where === 'for' ? 8 : 2, i, [flipped]);
      const l = i + 1, r = src.right(i, 8), by = op === '<' || op === '>=' ? -1 : 1; // the direction the boundary swap does not cover
      if (r >= l) add('bound', 3, i, [{ from: l, to: r, alt: nudge(src.text(l, r), by) }]);
    }
    if (tok.kind === 'op' && (op === '==' || op === '!=')) {
      const s = swapOp(i, 7, op === '==' ? '!=' : '=='), l = i + 1, r = src.right(i, 7);
      if (s) add('equality', 4, i, [s]);
      if (r >= l && isCount(l, r) && where) for (const by of [-1, 1] as const) add('bound', 5, i, [{ from: l, to: r, alt: nudge(src.text(l, r), by) }]);
    }
    if (tok.kind === 'op' && op === '=' && where === 'if') { const s = swapOp(i, 1, '=='); if (s) add('assign-in-condition', 0, i, [s]); }
    if (tok.kind === 'op' && (op === '&&' || op === '||')) { const s = swapOp(i, op === '&&' ? 3 : 2, op === '&&' ? '||' : '&&'); if (s) add('logic', 3, i, [s]); }

    if (tok.kind === 'op' && /^[-+*/%]$/.test(op) && src.binary(i) && !(op === '*' && structs.includes(t[i - 1].text))) {
      const p = PREC[op];
      for (const other of op === '+' ? ['-', '*'] : op === '-' ? ['+'] : op === '*' ? ['+'] : op === '/' ? ['%', '*'] : ['/']) { const s = swapOp(i, p, other); if (s) add('arithmetic', 5, i, [s]); }
    }
    if (realAnswers && tok.kind === 'op' && op === '/' && src.binary(i)) {
      const l = src.left(i, 11), r = src.right(i, 11);
      add('real-division', 6, i, [{ from: l, to: r, alt: `1.0 * ${src.text(l, r)}` }]);
    }
    if (tok.kind === 'num' && /^\d+$/.test(op) && /^[*/%]$/.test(t[i - 1]?.text ?? '') && src.binary(i - 1)) for (const by of [1, -1] as const) if (Number(op) + by > 0) add('literal', 7, i, [{ from: i, to: i, alt: String(Number(op) + by) }]);

    if (tok.kind === 'op' && /^(\+=|-=|=)$/.test(op) && !where) {
      const from = i + 1, to = src.right(i, 0), target = src.left(i, 1);
      if (to >= from && target < i && t[from].text !== '{') {
        const rhs = src.text(from, to), lhs = src.text(target, i - 1).trim();
        const start = statementStart(i), declaration = t[start]?.text === 'auto' || declared.some(d => d.init && d.init[0] === from);
        const shown = (text: string): Patch => ({ start: tok.start, end: tok.end, text });
        // As a whole statement both forms can be written out, which also works for strings.
        const whole = target === start && t[to + 1]?.text === ';' && !/\+\+|--/.test(lhs);
        const rewrite = (other: string) => add('accumulate', op === '=' ? 4 : 5, i, [{ from: target, to, alt: `(${lhs} ${other} ${rhs}), ${lhs}`, shown: shown(other) }]);
        if (whole && !(op === '=' && (declaration || isPointer(from, to)))) for (const other of op === '=' ? ['+='] : op === '+=' ? ['-=', '='] : ['+=']) rewrite(other);
        else if (op === '+=') { add('accumulate', 5, i, [{ from, to, alt: `-(${rhs})`, shown: shown('-=') }]); add('accumulate', 6, i, [{ from, to, alt: `(${rhs})-(${lhs})`, shown: shown('=') }]); }
        else if (op === '-=') add('accumulate', 5, i, [{ from, to, alt: `-(${rhs})`, shown: shown('+=') }]);
        if (op === '=' && !declaration && !isPointer(from, to)) {
          if (!whole) add('accumulate', 4, i, [{ from, to, alt: `(${lhs})+(${rhs})`, shown: shown('+=') }]);
          if (to - from <= 8 && !/["'{]/.test(rhs) && !/^(true|false|nullptr|NULL)$/.test(rhs)) for (const by of [1, -1] as const) add('assigned-value', 4, i, [{ from, to, alt: nudge(rhs, by) }], t[start]?.text);
        }
      }
    }
    if (tok.kind === 'op' && (op === '++' || op === '--')) {
      const inHeader = where === 'for'; // `for (…; i < n; i--)` never ends
      const other = op === '++' ? '--' : '++', shown = { start: tok.start, end: tok.end, text: other };
      if (t[i - 1]?.kind === 'id' && !STOP_WORDS.has(t[i - 1].text) && !/^[.]|->$/.test(t[i - 2]?.text ?? '')) add('step', inHeader ? 1 : 4, i, [{ from: i - 1, to: i, alt: t[i - 1].text + other, shown }], t[i - 1].text);
      else if (t[i + 1]?.kind === 'id' && !/^([.[(]|->)$/.test(t[i + 2]?.text ?? '')) add('step', inHeader ? 1 : 4, i, [{ from: i, to: i + 1, alt: other + t[i + 1].text, shown }], t[i + 1].text);
    }

    if (op === '[' && !declarators.has(i) && src.binary(i) && src.match[i] !== undefined && t[i - 1].text !== 'delete') {
      const from = i + 1, to = src.match[i] - 1;
      if (to >= from && t[from].kind !== 'str' && t[from].kind !== 'char') {
        const inside = src.text(from, to);
        for (const by of [-1, 1] as const) add('index', 3, i, [{ from, to, alt: nudge(inside, by) }], t[i - 1].text);
        const next = src.match[i] + 1;
        if (t[next]?.text === '[' && src.match[next] !== undefined && src.match[next] - 1 >= next + 1) {
          const other = src.text(next + 1, src.match[next] - 1);
          if (other.trim() !== inside.trim()) add('index-swap', 5, i, [{ from, to, alt: other }, { from: next + 1, to: src.match[next] - 1, alt: inside }], t[i - 1].text);
        }
        for (let k = from; k <= to; k++) if (t[k].kind === 'id' && t[k + 1]?.text !== '(' && t[k + 1]?.text !== '[') {
          const vars = loopVarsAt(k);
          if (vars.includes(t[k].text)) for (const v of new Set(vars)) if (v !== t[k].text) add('index-variable', 5, i, [{ from: k, to: k, alt: v }], t[i - 1].text);
        }
      }
    }

    if (tok.kind === 'id' && (op === 'min' || op === 'max') && t[i + 1]?.text === '(' && src.match[i + 1] !== undefined) {
      const other = op === 'min' ? 'max' : 'min';
      // `min(best, dp[i - x])` where the step itself still has to be counted.
      for (let from = i + 2; from < src.match[i + 1];) {
        const to = src.right(from - 1, 0);
        if (to < from) break;
        if (src.text(from, to).includes('[')) for (const by of [1, -1] as const) add('arithmetic', 5, i, [{ from, to, alt: nudge(src.text(from, to), by) }]);
        if (t[to + 1]?.text !== ',') break;
        from = to + 2;
      }
      // `max(0, sum + a[i])`: the 0 quietly allows an empty choice.
      const cells = [...src.text(i + 2, src.match[i + 1] - 1).matchAll(/\b\w+\[\w+\]/g)].map(m => m[0]);
      for (let k = i + 2; k < src.match[i + 1]; k++) if (t[k].text === '0' && /^[(,]$/.test(t[k - 1].text) && /^[),]$/.test(t[k + 1].text)) for (const cell of new Set(cells)) add('literal', 3, i, [{ from: k, to: k, alt: cell }]);
      add('minmax', 1, i, [{ from: i, to: src.match[i + 1], alt: other + code.slice(tok.end, t[src.match[i + 1]].end), shown: { start: tok.start, end: tok.end, text: other } }]);
    }
    if (op === 'if' && t[i + 1]?.text === '(' && src.match[i + 1] !== undefined) {
      const from = i + 2, to = src.match[i + 1] - 1;
      if (to >= from && !declared.some(d => d.at >= from && d.at <= to)) add('negate', 7, i, [{ from, to, alt: `!(${src.text(from, to)})` }]);
    }
    if (op === 'return' && src.func[i] !== 'main') {
      const from = i + 1, to = src.right(i, 0);
      if (to >= from) {
        const value = src.text(from, to);
        if (value === 'true' || value === 'false') add('return-value', 4, i, [{ from, to, alt: value === 'true' ? 'false' : 'true' }]);
        else if (from === to && t[from].kind === 'id' && !isPointer(from, to) && inBaseCase(i)) for (const v of ['1', '0']) add('return-value', 3, i, [{ from, to, alt: v }]);
        if (!/^(true|false)$/.test(value) && !isPointer(from, to) && to - from <= 6 && !/["'{]/.test(value) && !/^(nullptr|NULL)$/.test(value)) for (const by of [1, -1] as const) add('return-value', 5, i, [{ from, to, alt: nudge(value, by) }]);
      }
    }

    if (tok.kind === 'id' && links.has(op) && t[i - 1]?.text === '->') {
      const from = chainStart(i), before = code.slice(t[from].start, tok.start), other = PAIRED[op];
      if (other && pointers.has(other)) add('child', 3, i, [{ from, to: i, alt: before + other, shown: { start: tok.start, end: tok.end, text: other } }], op);
    }
    if (tok.kind === 'id' && pointers.has(op) && !/^(nullptr|NULL|new)$/.test(op) && /^(\)|&&|\|\||;|!=|==)$/.test(t[i + 1]?.text ?? '') && inCondition(i)) {
      const from = chainStart(i), rank = inCondition(i) === 'if' ? 4 : 2;
      if (links.has('next')) add('link', rank, i, [{ from, to: i, alt: `${src.text(from, i)}->next` }], op);
      if (op === 'next' && from < i) add('link', rank, i, [{ from, to: i, alt: src.text(from, i - 2) }], op);
    }
    // `f(n)` for `f(n - 1)`, `vector<int> d(n)` for `d(n + 1)`, `s.push({l, n})` for `{l, n - 1}`.
    if ((op === '(' || op === '{') && src.match[i] !== undefined && i > 0) {
      let owner = i - 1; if (src.inType[owner]) while (owner >= 0 && src.inType[owner]) owner--;
      const name = t[owner]?.text ?? '', sizes = t.slice(Math.max(0, owner - 1), i).some(x => x.text === 'vector') || src.inType[i - 2] === true || declared.some(d => d.at === i - 1 && /vector|string/.test(d.type));
      const call = op === '(' ? t[owner]?.kind === 'id' && !/^(if|for|while|switch|return|sizeof|main|min|max|swap|abs|sort|printf|scanf|setw|setprecision)$/.test(name) : /^[(,]$/.test(name);
      if (call) for (let from = i + 1; from < src.match[i];) {
        const to = src.right(from - 1, 0);
        if (to < from) break;
        if (isCount(from, to)) for (const by of sizes ? [1] as const : [-1, 1] as const) add(sizes ? 'array-size' : 'argument', functions.has(name) ? 3 : sizes ? 4 : 5, i, [{ from, to, alt: nudge(src.text(from, to), by) }], name);
        if (t[to + 1]?.text !== ',') break;
        from = to + 2;
      }
    }
    if (/^(if|while)$/.test(op) && t[i + 1]?.text === '(' && src.match[i + 1] !== undefined) {
      const from = i + 2, to = src.match[i + 1] - 1, checked = new Set<string>();
      for (let k = from; k < to; k++) if (t[k].kind === 'id' && pointers.has(t[k].text)) {
        const chain = src.text(chainStart(k), k), next = t[k + 1]?.text;
        if (next === '->' && !checked.has(chain)) { checked.add(chain); add('null-check', 2, i, [{ from, to, alt: `${chain} && (${src.text(from, to)})` }], chain); }
        else if (next !== '->') checked.add(chain);
      }
    }

    if (tok.kind === 'str' && coutStatement(i)) {
      const text = op.slice(1, -1), bare = text.replace(/\\n|\\t/g, ' ').trim(), wanted = answers.get(bare.toLowerCase());
      if (wanted && wanted !== bare) add('spelling', 0, i, [{ from: i, to: i, alt: `"${text.replace(bare, wanted)}"` }]);
    }
    if (tok.kind === 'op' && op === '<<' && coutStatement(i)) {
      const to = src.right(i, 9), after = t[to + 1]?.text, literal = (k: number) => t[k]?.kind === 'str' || t[k]?.kind === 'char' || t[k]?.text === 'endl';
      if (to > i && !(to === i + 1 && literal(to)) && !(after === '<<' && literal(to + 2))) add('separator', 6, i, [], undefined, [{ offset: t[to].end, end: t[to].end, text: on => on ? ` << (${on} ? " " : "")` : ' << " "', id: 0 }]);
    }
  });

  // Recursion without a stopping case: offer the usual ones at the top of the function.
  t.forEach((tok, i) => {
    const close = i - 1, open = src.match[close];
    if (tok.text !== '{' || t[close]?.text !== ')' || open === undefined || src.scope[i] !== 'top' && src.scope[i] !== 'type') return;
    const name = t[open - 1]?.text, returns = t[open - 2]?.text ?? '', end = src.match[i] ?? i;
    const param = declared.find(d => d.at > open && d.at < close && isNumeric(d) && !/&/.test(d.type));
    if (!name || !param || !(NUMERIC.has(returns) || returns === 'void') || !t.some((x, k) => k > i && k < end && x.text === name && t[k + 1]?.text === '(')) return;
    const stops = t.some((x, k) => k > i && k < end && /^(if|\?)$/.test(x.text)); // has a stopping case, so correcting it comes first
    for (const limit of [0, 1]) for (const value of returns === 'void' ? [''] : returns === 'bool' ? [' true', ' false'] : [' 1', ' 0', ` ${param.name}`]) {
      const line = `if (${param.name} <= ${limit}) return${value};`;
      add('base-case', stops ? 9 : 2, i, [], name, [{ offset: tok.end, end: tok.end, text: on => on ? ` if (${on}) { ${line} }` : ` ${line}`, id: 0 }]);
    }
  });

  // Prompts: every message printed before the program reads anything goes away together.
  const promptStrings = t.map((_, i) => i).filter(i => t[i].kind === 'str' && src.scope[i] === 'body' && coutStatement(i) && /[A-Za-zÀ-ỹ]/.test(t[i].text) && !answers.has(t[i].text.slice(1, -1).replace(/\\n/g, '').trim().toLowerCase())
    && (() => { let j = i; while (j < t.length && t[j].text !== ';') j++; while (t[j + 1]?.text === 'cout') { j++; while (j < t.length && t[j].text !== ';') j++; } return t[j + 1]?.text === 'cin' || t[j + 1]?.text === 'std' && t[j + 3]?.text === 'cin' || t[j + 1]?.text === 'for' && src.text(j + 1, Math.min(t.length - 1, j + 30)).includes('cin'); })());
  if (promptStrings.length) add('prompt', 0, promptStrings[0], promptStrings.map(i => ({ from: i, to: i, alt: '""' })));
  for (const i of t.keys()) if (t[i].kind === 'str' && src.scope[i] === 'body' && coutStatement(i) && /[A-Za-zÀ-ỹ:=]/.test(t[i].text) && !promptStrings.includes(i)) add('prompt', 6, i, [{ from: i, to: i, alt: /\\n/.test(t[i].text) ? '"\\n"' : '""' }]);

  // Printing too much: after every pass, in every recursive call, the same answer twice.
  for (const e of printEdits({ src, declared, loops, functions, structs, types: TYPES, chainStart })) add('extra-print', e.rank, e.at, [], undefined, e.raws);

  // Starting values, forgotten initialisation, and totals that are not reset for each round.
  for (const d of declared) {
    if (!isNumeric(d) || frozen(d.at)) continue;
    const local = src.scope[d.at] === 'body';
    const uses = t.map((_, i) => i).filter(i => i > d.at && i < d.scopeEnd && t[i].text === d.name && t[i].kind === 'id' && !/^([.]|->|::)$/.test(t[i - 1]?.text ?? ''));
    if (d.init && local) {
      const [from, to] = d.init, text = src.text(from, to), loopVar = loops.some(l => d.at > l.at && d.at < l.bodyStart);
      if (/^-?\d+$/.test(text)) {
        const v = Number(text);
        for (const alt of [v + 1, v - 1]) if (!(loopVar && alt < 0)) add('initial', loopVar ? 1 : 2, d.at, [{ from, to, alt: String(alt) }], d.name);
        if (!loopVar) {
          if (Math.abs(v) < 1000) { add('initial', 3, d.at, [{ from, to, alt: '-1000000000' }], d.name); add('initial', 3, d.at, [{ from, to, alt: '1000000000' }], d.name); }
          for (const a of declared) if (a.array && a.at < d.at && d.at < a.scopeEnd && /int|long|ll|double|float/.test(a.type) && !/< *(vector|pair|string)/.test(a.type)) add('initial', 2, d.at, [{ from, to, alt: `${a.name}[0]` }], d.name);
        }
      } else if ((to - from <= 6 && !/["'{(]/.test(text) || /^(\(int\)\s*)?\w+\.(size|length)\(\)( [-+] 1)?$/.test(text)) && (/\b(int|long|short|unsigned|size_t|ll|double|float)\b/.test(d.type) || /[-+*\/]/.test(text))) for (const by of [1, -1] as const) add('initial', loopVar ? 2 : 4, d.at, [{ from, to, alt: nudge(text, by) }], d.name);
    }
    if (!d.init && local && uses.length && t[d.at + 1]?.text !== ':') { // `for (auto x : list)` needs no value
      const first = uses[0], next = t[first + 1]?.text, before = t[first - 1]?.text;
      const readFirst = /^(\+=|-=|\*=|\+\+|--)$/.test(next ?? '') || /^(\+\+|--)$/.test(before ?? '') || (inCondition(first) && next !== '=' && before !== '>>');
      const param = t[d.at + 1]?.text === ')' || t[d.at + 1]?.text === ',' && t[statementStart(d.at)]?.text !== t[d.at - 1]?.text && src.scope[d.at] !== 'body';
      if (readFirst && !param) {
        // Both values share one initialiser in the generated program; the first edit writes it.
        const at = t[d.at].end, one = `${SWITCH}(${edits.length + 2})`;
        add('uninitialized', 0, d.at, [], d.name, [{ offset: at, end: at, text: on => on ? ` = (${on} ? 0 : ${one} ? 1 : ${JUNK})` : ' = 0', id: 0 }]);
        add('uninitialized', 1, d.at, [], d.name, [{ offset: at, end: at, text: on => on ? '' : ' = 1', id: 0 }]);
      }
    }
    if (d.init && local && /^-?\d+$/.test(src.text(...d.init))) {
      for (const loop of loops) {
        if (!loop.braced || loop.at < d.at || loop.at > d.scopeEnd || !loops.some(l => l.at > loop.bodyStart && l.at < loop.end)) continue;
        const changed = uses.some(u => u > loop.bodyStart && u < loop.end && (/^(\+=|-=|\*=|=|\+\+|--)$/.test(t[u + 1]?.text ?? '') || /^(\+\+|--)$/.test(t[u - 1]?.text ?? '')));
        const value = src.text(...d.init), at = t[loop.bodyStart].end;
        if (changed) add('reset', 2, loop.at, [], d.name, [{ offset: at, end: at, text: on => on ? ` if (${on}) ${d.name} = ${value};` : ` ${d.name} = ${value};`, id: 0 }]);
      }
    }
  }

  edits.sort((a, b) => a.rank - b.rank || a.line - b.line);
  const kept = new Set(edits.slice(0, EDIT_LIMIT).map(e => e.id));

  const render = (without: Set<number> = new Set()) => {
    const live = (id: number) => kept.has(id) && !without.has(id);
    const groups = new Map<string, Slot[]>();
    for (const s of slots) if (live(s.id)) { const key = `${t[s.from].start}:${t[s.to].end}`; groups.set(key, [...(groups.get(key) ?? []), s]); }
    const spans = [...groups].map(([key, list]) => { const [start, end] = key.split(':').map(Number); return { start, end, list }; }).sort((a, b) => a.start - b.start || b.end - a.end);
    // At one offset: closing braces, plain insertions, then opening braces from the widest to the narrowest.
    const reach = (r: Raw) => Math.min(r.reach ?? code.length + 1, code.length + 2);
    const inserts = raws.filter(r => live(r.id)).sort((a, b) => a.offset - b.offset || reach(b) - reach(a));
    let s = 0, r = 0;
    const emit = (from: number, to: number): string => {
      let out = '', at = from;
      for (;;) {
        while (inserts[r] && inserts[r].offset < at) r++; // was inside a skipped span
        const span = spans[s], raw = inserts[r];
        const spanHere = span && span.start < to, rawHere = raw && raw.offset <= to && raw.offset >= from;
        // An insertion right at the end of a span belongs outside it.
        if (rawHere && (!spanHere || raw.offset <= span.start) && !(raw.offset === to && to !== code.length)) { r++; out += code.slice(at, raw.offset) + raw.text(`${SWITCH}(${raw.id})`); at = raw.offset; continue; }
        if (!spanHere) break;
        s++;
        if (span.start < at || span.end > to) continue; // overlaps without nesting: skip it
        out += code.slice(at, span.start) + span.list.map(x => `(${SWITCH}(${x.id})?(${x.alt}):`).join('') + `(${emit(span.start, span.end)})` + ')'.repeat(span.list.length);
        at = span.end;
      }
      return out + code.slice(at, to);
    };
    return emit(0, code.length);
  };
  return { edits: edits.filter(e => kept.has(e.id)), render };
}

export function applyPatches(code: string, patches: Patch[]): string {
  return [...patches].sort((a, b) => b.start - a.start || b.end - a.end).reduce((text, p) => text.slice(0, p.start) + p.text + text.slice(p.end), code);
}

/** Whole-program changes that cannot sit behind a switch because they alter types. */
export function wholeProgramEdits(code: string): Edit[] {
  const t = tokenize(code), out: Edit[] = [];
  const ints = t.filter((tok, i) => tok.text === 'int' && t[i + 1]?.text !== 'main' && !/^(unsigned|long|short|signed)$/.test(t[i - 1]?.text ?? '') && t[i - 1]?.text !== '(' || tok.text === 'int' && t[i - 1]?.text === '(' && t[i + 1]?.text !== ')');
  const formats = t.filter(tok => tok.kind === 'str' && /%d/.test(tok.text));
  if (ints.length) out.push({ id: 0, kind: 'overflow', line: ints[0].line, rank: 0, patches: [...ints.map(i => ({ start: i.start, end: i.end, text: 'long long' })), ...formats.map(f => ({ start: f.start, end: f.end, text: f.text.replace(/%d/g, '%lld') }))] });
  const sizes: Patch[] = []; let line = 0;
  t.forEach((tok, i) => {
    const size = tok.kind === 'num' && /^\d+$/.test(tok.text) && Number(tok.text) >= 2 && Number(tok.text) <= 5000;
    const sized = t[i - 1]?.text === '[' && t[i + 1]?.text === ']' && t[i - 2]?.kind === 'id' && (TYPES.has(t[i - 3]?.text ?? '') || t[i - 3]?.text === ',');
    const constant = t[i - 1]?.text === '=' && t[i - 3]?.text === 'int' && /^(const|constexpr)$/.test(t[i - 4]?.text ?? '') && new RegExp(`\\[\\s*${t[i - 2]?.text}\\b`).test(code);
    if (size && (sized || constant)) { line ||= tok.line; sizes.push({ start: tok.start, end: tok.end, text: String(Number(tok.text) * 10 + 5) }); }
  });
  if (sizes.length) out.push({ id: 0, kind: 'array-size', line, rank: 1, patches: sizes });
  return out;
}
