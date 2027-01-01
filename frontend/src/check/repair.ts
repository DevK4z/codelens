// Runs the learner's program on a test set and, when it fails, looks for the smallest change to
// that same program which makes every test pass. The server access is injected so the whole search
// can be tested against a local compiler.
import type { BatchVerdict, CompareMode } from './driver.ts';
import { batchInput, parseBatch, parseRepair, repairInput, wrapProgram, type EditSet } from './driver.ts';
import { applyPatches, buildEdits, wholeProgramEdits, type Edit } from './mutants.ts';
import type { Checker } from './checker.ts';

export interface RunOutcome { stdout: string; compileError?: string; durationMs?: number }
export interface Runner {
  /** Runs once per stdin. `reuse` marks stdin chunks of one generated program (stdout may be cut at 2000 characters). */
  run(code: string, stdins: string[]): Promise<RunOutcome[]>;
  /** Plain runs without the driver, for programs the driver cannot wrap. */
  plain(code: string, stdins: string[]): Promise<{ results: { verdict: BatchVerdict; stdout: string; stderr?: string; durationMs?: number }[]; compileError?: string }>;
}

export interface TestCase { input: string; expected: string }
export type Verdict = 'accepted' | 'wrong_answer' | 'runtime_error' | 'time_limit_exceeded' | 'skipped';
export interface TestResult extends TestCase { verdict: Verdict; actual: string; durationMs?: number }

export class CompileError extends Error { name = 'CompileError'; }

const MAX_STDIN = 9500; // the API accepts 10 000 bytes

/** Runs a program on every input in as few requests as possible. */
export async function runAll(runner: Runner, code: string, inputs: string[]): Promise<{ verdict: BatchVerdict; stdout: string; durationMs?: number }[]> {
  const chunks: string[][] = [[]];
  for (const input of inputs) {
    if (chunks[chunks.length - 1].length && batchInput([...chunks[chunks.length - 1], input]).length > MAX_STDIN) chunks.push([]);
    chunks[chunks.length - 1].push(input);
  }
  const wrapped = wrapProgram(code);
  if (wrapped.length <= 50000 && chunks.every(c => batchInput(c).length <= 10000)) {
    const runs = await runner.run(wrapped, chunks.map(c => batchInput(c)));
    if (!runs.some(r => r.compileError)) {
      const parsed = runs.map((r, i) => parseBatch(r.stdout, chunks[i].length));
      if (parsed.every(p => p)) return parsed.flatMap((p, i) => {
        const perTest = typeof runs[i].durationMs === 'number' && chunks[i].length > 0 ? Math.round((runs[i].durationMs! / chunks[i].length) * 10) / 10 : undefined;
        return p!.map(item => perTest !== undefined ? { ...item, durationMs: perTest } : item);
      });
    }
  }
  const { results, compileError } = await runner.plain(code, inputs);
  if (compileError) throw new CompileError(compileError);
  return results;
}

export async function grade(runner: Runner, code: string, tests: TestCase[], checker: Checker): Promise<TestResult[]> {
  const out = await runAll(runner, code, tests.map(t => t.input));
  return tests.map((t, i) => ({
    ...t, actual: out[i].stdout,
    ...(out[i].durationMs !== undefined ? { durationMs: out[i].durationMs } : {}),
    verdict: out[i].verdict === 'ok' ? (checker.accepts(t.input, t.expected, out[i].stdout) ? 'accepted' : 'wrong_answer') : out[i].verdict as Verdict,
  }));
}

export interface Fix { edits: Edit[]; code: string }
export interface RepairOptions {
  onProgress?: (text: string) => void;
  cancelled?: () => boolean;
  /** Last word on a fix that passes every test, e.g. grading it on freshly generated ones. */
  verify?: (fixedCode: string) => Promise<boolean>;
}

const SETS_PER_RUN = 25;
const PER_REQUEST = 24;
const ALWAYS = 6;
const PAIRS_PER_REQUEST = SETS_PER_RUN * PER_REQUEST / 2;
const MAX_PAIRS = 2 * SETS_PER_RUN * PER_REQUEST;

/** Failing tests first (smallest first), mixed with passing ones that a wrong edit would break. */
export function repairTests(results: TestResult[]): TestCase[] {
  const size = (t: TestCase) => t.input.length + t.expected.length;
  const usable = results.filter(r => r.verdict !== 'skipped').sort((a, b) => size(a) - size(b));
  const failing = usable.filter(r => r.verdict !== 'accepted'), passing = usable.filter(r => r.verdict === 'accepted');
  const ordered = [...failing.slice(0, 3), ...passing.slice(-3), ...failing.slice(3), ...passing.slice(0, -3)];
  let total = 0;
  return ordered.filter(t => (total += size(t) * 1.3 + 12) < 7000);
}

/**
 * The edits a compiler error points at: the switch right before the reported column, or every edit
 * on that line when there is none. The learner's own code compiles, so an edit must be at fault.
 */
export function rejectedEdits(message: string, program: string, edits: Edit[]): Edit[] {
  const lines = program.split('\n'), bad = new Set<Edit>();
  for (const m of message.matchAll(/code\.cpp:(\d+):(\d+): (?:fatal )?error/g)) {
    const line = Number(m[1]), text = lines[line - 1] ?? '';
    let end = 0; // GCC counts columns as displayed: a tab reaches the next multiple of 8
    for (let column = 1; end < text.length && column < Number(m[2]); end++) column += text[end] === '\t' ? 8 - (column - 1) % 8 : 1;
    const switches = [...text.slice(0, end + 1).matchAll(/CLsw_\((\d+)/g)];
    const at = edits.find(e => e.id === Number(switches[switches.length - 1]?.[1]));
    if (at) bad.add(at); else edits.filter(e => e.line === line).forEach(e => bad.add(e));
  }
  return [...bad];
}

export async function findFix(runner: Runner, code: string, results: TestResult[], checker: Checker, opts: RepairOptions = {}): Promise<Fix | null> {
  let mode: CompareMode | undefined = checker.native;
  const tests = repairTests(results);
  if (!mode || !tests.length) return null;
  const space = buildEdits(code, { expected: results.map(r => r.expected).join(' ') });
  const without = new Set<number>();
  let program = '';

  /** Tries edit sets in order. With `batch`, stops after the first batch that has a passing one. */
  const attempt = async (sets: EditSet[], batch = SETS_PER_RUN * PER_REQUEST, stopEarly = batch < SETS_PER_RUN * PER_REQUEST): Promise<Map<number, string> | null> => {
    const found = new Map<number, string>();
    for (let at = 0; at < sets.length; at += batch) {
      const chunks: string[] = [];
      for (let k = at; k < Math.min(sets.length, at + batch); k += SETS_PER_RUN) chunks.push(repairInput(tests, sets.slice(k, k + SETS_PER_RUN), mode!, ALWAYS));
      const runs = await runner.run(program, chunks);
      const error = runs.find(r => r.compileError)?.compileError;
      if (error) {
        const bad = rejectedEdits(error, space.render(without), space.edits.filter(e => !without.has(e.id)));
        if (!bad.length) return null;
        bad.forEach(e => without.add(e.id));
        return new Map([[-1, '']]); // asks the caller to rebuild
      }
      for (const run of runs) for (const [id, letters] of parseRepair(run.stdout)) found.set(id, letters);
      if (opts.cancelled?.()) return null;
      if (stopEarly && [...found.values()].some(passes)) break;
    }
    return found;
  };
  const passes = (letters: string | undefined) => !!letters && letters.length === tests.length && /^A+$/.test(letters);
  /** Confirms on the real, readable source: no switches, no driver tricks. */
  const confirm = async (edits: Edit[]): Promise<Fix | null> => {
    const fixed = applyPatches(code, edits.flatMap(e => e.patches));
    try {
      if (!(await grade(runner, fixed, results, checker)).every(r => r.verdict === 'accepted')) return null;
      return !opts.verify || await opts.verify(fixed) ? { edits, code: fixed } : null;
    }
    catch (error) { if (error instanceof CompileError) return null; throw error; }
  };

  let singles: Map<number, string> | null = null;
  if (space.edits.length) {
    opts.onProgress?.(`Đang thử ${space.edits.length} cách sửa nhỏ trên code của bạn…`);
    for (let round = 0; round < 8; round++) {
      program = wrapProgram(space.render(without));
      if (program.length > 50000) { // keep the most likely edits that fit
        const live = space.edits.filter(e => !without.has(e.id));
        live.slice(Math.floor(live.length * 0.6)).forEach(e => without.add(e.id));
        continue;
      }
      const live = space.edits.filter(e => !without.has(e.id));
      if (!live.length) break;
      singles = await attempt([{ id: 0, edits: [0, 0] }, ...live.map(e => ({ id: e.id, edits: [e.id, 0] as [number, number] }))]);
      if (opts.cancelled?.()) return null;
      if (!singles?.has(-1)) {
        // The quick comparison only looks at the best value and cannot see this mistake, which is in
        // the rest of the answer: ask for the reference answer exactly instead.
        if (mode !== 'tokens' && passes(singles?.get(0))) { mode = 'tokens'; continue; }
        break;
      }
      singles = null;
    }
    const winners = space.edits.filter(e => passes(singles?.get(e.id)));
    for (const edit of winners.slice(0, 3)) { const fix = await confirm([edit]); if (fix) return fix; if (opts.cancelled?.()) return null; }
  }

  for (const edit of wholeProgramEdits(code)) {
    if (opts.cancelled?.()) return null;
    const fix = await confirm([edit]);
    if (fix) return fix;
  }

  // Two mistakes at once: combine the edits that helped most with every other one.
  // With only a couple of tests, some pair would fit them by accident.
  if (singles && tests.length >= 3) {
    const score = (letters = '') => [...letters].reduce((sum, c) => sum + (c === 'A' ? 10 : /\d/.test(c) ? 1 + Number(c) / 2 : 0), 0);
    const base = score(singles.get(0)), baseText = singles.get(0) ?? '';
    const live = space.edits.filter(e => !without.has(e.id));
    // Edits that helped come first. Two mistakes can hide each other (a product that starts at 0
    // behind an extra prompt), so the rest of the budget goes to the most common mistakes.
    const helped = (e: Edit) => score(singles!.get(e.id)) > base || (singles!.get(e.id) ?? '') !== baseText && score(singles!.get(e.id)) >= base;
    const seeds = [...live].sort((a, b) => Number(helped(b)) - Number(helped(a)) || score(singles!.get(b.id)) - score(singles!.get(a.id)) || a.rank - b.rank)
      .slice(0, Math.max(8, Math.floor(MAX_PAIRS / live.length)));
    const found: [Edit, Edit][] = [];
    for (const [k, a] of seeds.entries()) for (const b of live) {
      if (b === a || seeds.indexOf(b) >= 0 && seeds.indexOf(b) < k) continue;
      if (!a.patches.some(p => b.patches.some(q => p.start < q.end && q.start < p.end))) found.push([a, b]);
    }
    const unlikely = ([a, b]: [Edit, Edit]) => a.rank + b.rank + (helped(a) ? 0 : 4) + (helped(b) ? 0 : 4);
    found.sort((x, y) => unlikely(x) - unlikely(y)).splice(MAX_PAIRS);
    const pairs = new Map(found.map((pair, i) => [i + 1, pair]));
    const sets: EditSet[] = found.map(([a, b], i) => ({ id: i + 1, edits: [a.id, b.id] }));
    if (sets.length) {
      opts.onProgress?.('Một chỗ sửa chưa đủ, đang thử kết hợp hai chỗ…');
      const tried = await attempt(sets, PAIRS_PER_REQUEST);
      const winners = [...(tried ?? [])].filter(([, letters]) => passes(letters)).map(([id]) => pairs.get(id)!)
        .sort((x, y) => x[0].rank + x[1].rank - y[0].rank - y[1].rank);
      for (const pair of winners.slice(0, 3)) { const fix = await confirm(pair); if (fix) return fix; if (opts.cancelled?.()) return null; }
    }
  }
  return null;
}
