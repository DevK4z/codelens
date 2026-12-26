import { STARTERS } from './starters.js';

// Second line of defence against pasted code: the browser reports the code every few seconds and
// new text may not appear faster than anyone types, however it got into the editor.
const CHARS_PER_SECOND = 12;   // sustained; fast programmers average about 5
const ALLOWANCE = 80;          // accepted autocompletion and bursts
const MAX_ELAPSED_S = 180;
const MAX_HISTORY = 60_000;     // characters
const MAX_CANDIDATES = 100;

const squash = (line: string) => line.replace(/\s+/g, '');
const linesOf = (code: string) => code.split('\n').map(squash).filter(Boolean);
const length = (lines: Iterable<string>) => { let n = 0; for (const line of lines) n += line.length; return n; };
const TEMPLATE = new Set(Object.values(STARTERS).flatMap(linesOf));

function shared(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let start = 0, end = 0;
  while (start < max && a[start] === b[start]) start++;
  while (end < max - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return start + end;
}

/** What one problem's code looked like at the last report. */
export class PaceGuard {
  private lines: string[] = [];
  private seen = new Set<string>(); // lines that were in the code before: undo, moving and copying are free
  /** Characters kept in memory. */
  size = 0;

  /** Characters of `code` that are new since the last report. */
  update(code: string): number {
    const next = linesOf(code), had = new Set(this.lines), has = new Set(next);
    const removed = this.lines.filter(l => !has.has(l)).slice(0, MAX_CANDIDATES);
    let typed = 0;
    for (const line of has) {
      if (had.has(line) || this.seen.has(line) || TEMPLATE.has(line)) continue;
      typed += line.length - Math.max(0, ...removed.map(old => shared(line, old)));
    }
    for (const line of this.lines) this.seen.add(line);
    this.lines = next;
    let history = length(this.seen);
    for (const line of this.seen) {
      if (history <= MAX_HISTORY) break;
      this.seen.delete(line); // oldest first
      history -= line.length;
    }
    this.size = history + length(next);
    return typed;
  }
}

export const maxTyped = (elapsedMs: number) => ALLOWANCE + CHARS_PER_SECOND * Math.min(MAX_ELAPSED_S, Math.max(0, elapsedMs / 1000));
