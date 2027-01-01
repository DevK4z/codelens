// Connects the checker to the backend: builds the test set, grades, and looks for a fix.
import { executeCodePatiently, judgeCode, RunRejected } from '../engine/api.ts';
import type { Checker } from './checker.ts';
import { checkerFor, collect, EXERCISE_CHECKS, exerciseInputs } from './exerciseTests.ts';
import { CompileError, findFix, grade, runAll, type Fix, type Runner, type TestCase, type TestResult } from './repair.ts';
import { fillTemplate, TemplateError } from './template.ts';

export type Standard = 'gnu++17' | 'gnu++20';
type Report = (text: string) => void;

/** Set once the backend says it has no isolated runner, so later runs skip a request it would refuse. */
let judgeOnly = false;

export function apiRunner(standard: Standard, report: Report = () => {}): Runner {
  const onWait = (seconds: number, reason: string) => report(seconds > 0 ? `${reason}, tự thử lại sau ${seconds} giây…` : `${reason}…`);
  const judge = async (code: string, stdins: string[]) => judgeCode(code, stdins.map(stdin => ({ stdin })), { standard, onWait });
  /** The judge endpoint cuts long outputs and marks the cut; a cut report must not be parsed. */
  const whole = (stdout: string) => (stdout.endsWith('…') ? '' : stdout);

  const native = async (code: string, stdin: string) => {
    const res = await executeCodePatiently(code, stdin, 'run', standard, onWait);
    return { stdout: res.stdout, compileError: res.compilationError, durationMs: res.executionTimeMs };
  };

  return {
    async run(code, stdins) {
      if (stdins.length === 1 && !judgeOnly) {
        try { return [await native(code, stdins[0])]; }
        // A development backend without Docker only runs plain programs through the judge.
        catch (error) { if (!(error instanceof RunRejected) || error.code !== 'mode_unavailable') throw error; judgeOnly = true; }
      }
      const res = await judge(code, stdins);
      if (res.status === 'compile_error') return [{ stdout: '', compileError: res.error ?? 'Lỗi biên dịch.' }];
      return res.tests.map(t => ({ stdout: whole(t.stdout), durationMs: t.durationMs }));
    },
    async plain(code, stdins) {
      const res = await judge(code, stdins);
      if (res.status === 'compile_error') return { results: [], compileError: res.error ?? 'Lỗi biên dịch.' };
      return { results: res.tests.map(t => ({ stdout: t.stdout, stderr: t.stderr, durationMs: t.durationMs, verdict: t.verdict === 'runtime_error' || t.verdict === 'time_limit_exceeded' ? t.verdict : 'ok' as const })) };
    },
  };
}

/** Where the tests come from. */
export type Problem =
  | { kind: 'exercise'; id: string; sample: string; reference: string }
  | { kind: 'custom'; template: string; reference: string; cases: TestCase[]; sample: string };

/** Something the learner has to fix in the problem setup, not in their solution. */
export class SetupError extends Error { name = 'SetupError'; }

export const unavailableReason = (id: string) => EXERCISE_CHECKS[id]?.skip;
export const problemChecker = (problem: Problem): Checker => checkerFor(problem.kind === 'exercise' ? problem.id : null);

export async function makeTests(runner: Runner, problem: Problem, seed: number, count = 20): Promise<TestCase[]> {
  const given = problem.kind === 'custom' ? problem.cases.filter(c => c.expected.trim()) : [];
  let inputs: string[] = [];
  if (problem.kind === 'exercise') inputs = exerciseInputs(problem.id, problem.sample, seed, count);
  else if (problem.reference.trim()) {
    if (!problem.template.trim()) throw new SetupError('Hãy điền mẫu input để sinh test ngẫu nhiên.');
    try { inputs = collect(problem.sample, seed, count, (r, k) => fillTemplate(problem.template, r, Math.min(1, (k + 1) / (count * 0.6)))); }
    catch (error) { throw error instanceof TemplateError ? new SetupError(error.message) : error; }
  }
  if (!inputs.length) {
    if (!given.length) throw new SetupError('Chưa có gì để so kết quả. Hãy dán một code chắc chắn đúng, hoặc nhập ít nhất một test có đáp án.');
    return given;
  }
  let outputs;
  try { outputs = await runAll(runner, problem.reference, inputs); }
  catch (error) { throw error instanceof CompileError ? new SetupError(`Code đúng dùng để so chưa biên dịch được:\n${error.message}`) : error; }
  const tests = inputs.flatMap((input, i) => outputs[i].verdict === 'ok' ? [{ input, expected: outputs[i].stdout }] : []);
  if (!tests.length) throw new SetupError('Code đúng dùng để so bị lỗi hoặc chạy quá lâu với mọi input sinh ra. Hãy kiểm tra lại mẫu input.');
  return [...given, ...tests];
}

export async function check(problem: Problem, code: string, standard: Standard, seed: number, report: Report): Promise<TestResult[]> {
  const runner = apiRunner(standard, report);
  report('Đang sinh test…');
  const tests = await makeTests(runner, problem, seed);
  report(`Đang chấm ${tests.length} test…`);
  return grade(runner, code, tests, problemChecker(problem));
}

/** A fix must also survive tests it was not chosen by. */
export async function repair(problem: Problem, code: string, standard: Standard, results: TestResult[], seed: number, report: Report, cancelled: () => boolean): Promise<Fix | null> {
  const runner = apiRunner(standard, report), checker = problemChecker(problem);
  let fresh: TestCase[] | undefined;
  const hasGenerator = problem.kind === 'exercise' ? !!EXERCISE_CHECKS[problem.id]?.gen : !!problem.reference.trim();
  return findFix(runner, code, results, checker, {
    onProgress: report, cancelled,
    verify: async fixed => {
      if (!hasGenerator) return true;
      report('Đang kiểm tra cách sửa trên các test mới…');
      fresh ??= await makeTests(runner, problem, seed + 500_009, 25);
      return (await grade(runner, fixed, fresh, checker)).every(r => r.verdict === 'accepted');
    },
  });
}
