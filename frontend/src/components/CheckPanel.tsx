import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, CheckCircle2, ChevronDown, ChevronUp, Eye, Lightbulb, Loader2, RefreshCw, Undo2, Wand2, X, XCircle } from 'lucide-react';
import type { ExerciseItem } from '../data/exercises';
import { EXERCISE_SOLUTIONS } from '../data/exerciseSolutions';
import { executeCodePatiently } from '../engine/api';
import { prepareTrace } from '../engine/compact';
import type { TraceEvent } from '../engine/types';
import { findIssues } from '../tutor/analysis';
import { analyzeCodeForHints, diagnoseCompileError, type CodeCompletionAdvice } from '../check/codeAdvice';
import { adviceFor, applied, changedLines, describeFailure, easiestFailure, failurePattern, firstDivergence, functionAt, tidied, type Divergence } from '../check/guide';
import { analyzeOptimization } from '../check/optimizeAdvice';
import { CompileError, type Fix, type TestResult } from '../check/repair';
import { check, problemChecker, repair, SetupError, unavailableReason, type Problem, type Standard } from '../check/session';
import { guessTemplate, TEMPLATE_HELP } from '../check/template';
import { OptimizationCard } from './OptimizationCard';
import { AiDebugHintsBlock } from './AiDebugHintsBlock';

export type CheckOutcome = 'checking' | 'passed' | 'failed';

export interface CheckPanelProps {
  /** Goes up each time the learner asks for a check. */
  request: number;
  code: string;
  stdin: string;
  standard: Standard;
  exercise: ExerciseItem | null;
  /** The recording on screen and what produced it. */
  trace: TraceEvent[];
  traceCode: string;
  traceStdin: string;
  /** Whether CheckPanel sits in the left solve dock or the right visualization header. */
  placement?: 'solve' | 'visualize';
  /** Optional portal host so CheckPanel stays mounted while moving between panes. */
  portalTarget?: HTMLElement | null;
  /** Shows the program step by step on this input (switches to visualize layout). */
  onVisualize: (code: string, stdin: string) => Promise<void>;
  /** Quietly records a trace on failing input for divergence/issue hints without leaving Đề bài | Code. */
  onSilentTrace?: (code: string, stdin: string) => Promise<void>;
  /** Notifies App when grading starts, passes all tests, or fails. */
  onOutcome?: (outcome: CheckOutcome, meta?: { passed: number; total: number }) => void;
  /** Returns to Đề bài | Code when currently in visualize placement. */
  onShowProblem?: () => void;
  onJump: (step: number) => void;
  onChangeCode: (code: string) => void;
  onChangeInput: (stdin: string) => void;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}

const SETUP_KEY = 'codelens.check-setup.v1';
const MAX_CHANGES = 14;
interface Setup { template: string; reference: string; input: string; expected: string }
const readSetup = (): Setup | null => { try { const s = JSON.parse(localStorage.getItem(SETUP_KEY) ?? 'null'); return s && ['template', 'reference', 'input', 'expected'].every(k => typeof s[k] === 'string') ? s : null; } catch { return null; } };

type Status = { phase: 'idle' | 'setup' } | { phase: 'working'; text: string } | { phase: 'error'; title: string; text: string; line?: number; isCompile?: boolean } | { phase: 'done' };
type Search = { state: 'none' | 'missing' } | { state: 'running'; text: string } | { state: 'found'; fix: Fix };

const BADGE: Record<TestResult['verdict'], string> = { accepted: 'Đúng', wrong_answer: 'Sai kết quả', runtime_error: 'Lỗi khi chạy', time_limit_exceeded: 'Quá thời gian', skipped: 'Chưa chạy' };

export function CheckPanel({
  request, code, stdin, standard, exercise, trace, traceCode, traceStdin,
  placement = 'visualize', portalTarget, onVisualize, onSilentTrace, onOutcome, onShowProblem,
  onJump, onChangeCode, onChangeInput, onBusy, onClose,
}: CheckPanelProps) {
  const [status, setStatus] = useState<Status>({ phase: 'idle' });
  const [results, setResults] = useState<TestResult[]>([]);
  const [checked, setChecked] = useState('');
  const [picked, setPicked] = useState(0);
  const [search, setSearch] = useState<Search>({ state: 'none' });
  const [level, setLevel] = useState(0);
  const [open, setOpen] = useState(true);
  const [showAllTests, setShowAllTests] = useState(false);
  const [undo, setUndo] = useState<{ before: string; after: string } | null>(null);
  const [fixedTrace, setFixedTrace] = useState<{ code: string; stdin: string; trace: TraceEvent[] } | null>(null);
  const [setup, setSetup] = useState<Setup>(() => readSetup() ?? { template: guessTemplate(stdin), reference: '', input: '', expected: '' });
  const run = useRef(0);
  const seed = useRef(1);
  // The learner may keep typing during a check; their newer code must never be replaced.
  const latest = useRef({ code, stdin, onOutcome, onVisualize, onSilentTrace });
  latest.current = { code, stdin, onOutcome, onVisualize, onSilentTrace };
  /** What the learner had typed as input before a failing test took its place. */
  const [ownInput, setOwnInput] = useState<string | null>(null);

  const show = async (program: string, input: string, silent = false) => {
    if (latest.current.code !== program) return;
    const typed = latest.current.stdin;
    if (typed.trim() && typed !== input) setOwnInput(own => own ?? typed);
    if (silent && latest.current.onSilentTrace) await latest.current.onSilentTrace(program, input);
    else await latest.current.onVisualize(program, input);
  };

  const skipped = exercise ? unavailableReason(exercise.id) : undefined;
  const solution = exercise ? EXERCISE_SOLUTIONS[exercise.id] : undefined;
  const problem: Problem = exercise && solution
    ? { kind: 'exercise', id: exercise.id, sample: solution.stdin, reference: solution.code }
    : { kind: 'custom', template: setup.template, reference: setup.reference, cases: setup.expected.trim() ? [{ input: setup.input, expected: setup.expected }] : [], sample: stdin };
  const ready = problem.kind === 'exercise' || !!setup.reference.trim() || !!setup.expected.trim();

  const failing = useMemo(() => easiestFailure(results), [results]);
  const passed = results.filter(r => r.verdict === 'accepted').length;
  const stale = status.phase === 'done' && code !== checked;
  const busy = status.phase === 'working' || search.state === 'running';
  useEffect(() => { onBusy(status.phase === 'working'); }, [status.phase, onBusy]);
  useEffect(() => () => { run.current++; onBusy(false); }, [onBusy]);

  const askSetup = () => {
    setSetup(s => s.template.trim() ? s : { ...s, template: guessTemplate(stdin) });
    setOpen(true); setStatus({ phase: 'setup' });
  };
  const start = async (program: string) => {
    if (skipped) {
      setStatus({ phase: 'error', title: 'Bài này không chấm bằng test được', text: skipped });
      latest.current.onOutcome?.('failed');
      return;
    }
    if (!ready) { askSetup(); return; }
    if (problem.kind === 'custom') try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch { /* Only a convenience. */ }
    const id = ++run.current, live = () => id === run.current;
    seed.current = Math.floor(Math.random() * 1e9);
    setOpen(true); setShowAllTests(false); setResults([]); setSearch({ state: 'none' }); setLevel(0); setFixedTrace(null); setChecked(program);
    setStatus({ phase: 'working', text: 'Đang sinh test…' });
    latest.current.onOutcome?.('checking');
    try {
      const graded = await check(problem, program, standard, seed.current, text => { if (live()) setStatus({ phase: 'working', text }); });
      if (!live()) return;
      const easiest = easiestFailure(graded);
      const passedCount = graded.filter(r => r.verdict === 'accepted').length;
      setResults(graded);
      setPicked(Math.max(0, graded.findIndex(r => r === easiest)));
      setStatus({ phase: 'done' });
      if (!easiest) {
        if (latest.current.code === program) {
          latest.current.onOutcome?.('passed', { passed: passedCount, total: graded.length });
          void show(program, latest.current.stdin.trim() ? latest.current.stdin : problem.kind === 'exercise' ? problem.sample : graded[0].input, false);
        }
        return;
      }
      latest.current.onOutcome?.('failed', { passed: passedCount, total: graded.length });
      setSearch({ state: 'running', text: 'Đang phân tích code để tìm gợi ý sửa…' });
      // Stay in Đề bài | Code while recording a trace silently for divergence/issue hints.
      await show(program, easiest.input, true);
      if (!live()) return;
      const fix = await repair(problem, program, standard, graded, seed.current, text => { if (live()) setSearch({ state: 'running', text }); }, () => !live())
        // Losing the search must not lose the verdicts already shown.
        .catch(() => null);
      if (!live()) return;
      setSearch(fix ? { state: 'found', fix } : { state: 'missing' });
      if (!fix) return;
      const compare = await executeCodePatiently(fix.code, easiest.input, 'visualize', standard).catch(() => null);
      if (live() && compare?.trace.length) setFixedTrace({ code: fix.code, stdin: easiest.input, trace: prepareTrace(compare.trace, fix.code) });
    } catch (error) {
      if (!live()) return;
      const message = error instanceof Error ? error.message : String(error);
      latest.current.onOutcome?.('failed');
      setStatus(error instanceof SetupError ? { phase: 'error', title: 'Chưa sinh được test', text: message }
        : error instanceof CompileError ? { phase: 'error', title: 'Code chưa biên dịch được', text: message.replace(/^Compilation failed:\n/, ''), line: Number(/code\.cpp:(\d+):\d+: (?:fatal )?error/.exec(message)?.[1]) || undefined, isCompile: true }
        : { phase: 'error', title: 'Chưa chấm được', text: message });
    }
  };
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => { if (request) void startRef.current(code); }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  // Another exercise: its tests and hints have nothing to do with the ones on screen.
  const exerciseId = exercise?.id;
  const shownFor = useRef(exerciseId);
  useEffect(() => {
    if (shownFor.current === exerciseId) return;
    shownFor.current = exerciseId;
    run.current++; setStatus({ phase: 'idle' }); setResults([]); setSearch({ state: 'none' }); setUndo(null); setFixedTrace(null); setOwnInput(null);
  }, [exerciseId]);

  const onScreen = !!failing && traceCode === checked && traceStdin === failing.input;
  const onlyPrints = search.state === 'found' && search.fix.edits.every(e => e.kind === 'extra-print');
  const divergence: Divergence | undefined = useMemo(() =>
    fixedTrace && failing && onScreen && fixedTrace.stdin === failing.input ? firstDivergence(trace, fixedTrace.trace, onlyPrints) : undefined, [fixedTrace, trace, failing, onScreen, onlyPrints]);
  const issues = useMemo(() => onScreen && search.state === 'missing' ? findIssues(trace, checked, {}).slice(0, 3) : [], [onScreen, search.state, trace, checked]);
  const codeAdvice: CodeCompletionAdvice | undefined = useMemo(() =>
    failing && search.state === 'missing' ? analyzeCodeForHints({ code: checked, results, exercise, trace: onScreen ? trace : [] }) : undefined,
    [failing, search.state, checked, results, exercise, onScreen, trace]);

  const test = results[picked];
  const allPassed = status.phase === 'done' && results.length > 0 && passed === results.length;
  const optimization = useMemo(() =>
    allPassed ? analyzeOptimization({ code: checked, exercise, results, trace: traceCode === checked ? trace : [] }) : undefined,
    [allPassed, checked, exercise, results, trace, traceCode]);
  const compileHint = useMemo(() =>
    status.phase === 'error' && status.isCompile ? diagnoseCompileError(status.text, checked) : undefined,
    [status, checked]);

  const apply = (fix: Fix) => { const after = applied(checked, fix.code); setUndo({ before: checked, after }); onChangeCode(after); void start(after); };
  const revert = () => { if (!undo) return; run.current++; onChangeCode(undo.before); setUndo(null); setStatus({ phase: 'idle' }); setResults([]); setSearch({ state: 'none' }); latest.current.onOutcome?.('failed'); };

  const note = problemChecker(problem).note;

  if (portalTarget === null) return null;

  const panel = (
    <section className={`check-panel is-${placement} ${allPassed && !stale ? 'is-passed' : failing && !stale ? 'is-failed' : ''}`} aria-label="Kiểm tra bằng test">
      <header>
        <span role="status" aria-live="polite" className={`check-badge ${allPassed && !stale ? 'is-right' : status.phase === 'done' && !stale ? 'is-wrong' : status.phase === 'error' ? 'is-wrong' : ''}`}>
          {status.phase === 'working' ? <><Loader2 size={15} className="animate-spin" aria-hidden="true" />{status.text}</>
            : stale ? 'Code đã đổi — hãy kiểm tra lại'
            : allPassed ? <><CheckCircle2 size={15} aria-hidden="true" />Đúng {passed}/{results.length} test</>
            : status.phase === 'done' ? <><XCircle size={15} aria-hidden="true" />Đúng {passed}/{results.length} test</>
            : status.phase === 'error' ? <><XCircle size={15} aria-hidden="true" />{status.title}</>
            : 'Kiểm tra bằng test'}
        </span>
        {stale && !busy && <button className="viz-tool" onClick={() => void start(code)}><RefreshCw size={13} aria-hidden="true" />Kiểm tra lại</button>}
        {undo && code === undo.after && <button className="viz-tool" onClick={revert}><Undo2 size={13} aria-hidden="true" />Hoàn tác sửa</button>}
        {ownInput !== null && ownInput !== stdin && !busy && <button className="viz-tool" onClick={() => { const own = ownInput; setOwnInput(null); if (allPassed && !stale) void onVisualize(code, own); else onChangeInput(own); }}><Undo2 size={13} aria-hidden="true" />Input cũ của tôi</button>}
        <span className="check-actions">
          {exercise && placement === 'visualize' && onShowProblem && (
            <button className="viz-tool" onClick={onShowProblem}><BookOpen size={13} aria-hidden="true" />Xem lại đề bài</button>
          )}
          {!exercise && <button className="viz-tool" onClick={askSetup} disabled={busy}>Cách sinh test</button>}
          {status.phase === 'done' && !stale && <button className="viz-tool" onClick={() => void start(code)}><RefreshCw size={13} aria-hidden="true" />Test khác</button>}
          <button className="icon-button" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label={open ? 'Thu gọn kết quả kiểm tra' : 'Mở kết quả kiểm tra'}>{open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
          <button className="icon-button" onClick={onClose} aria-label="Đóng kiểm tra"><X size={16} /></button>
        </span>
      </header>

      {open && status.phase === 'setup' && <form className="check-body check-setup" onSubmit={e => { e.preventDefault(); void start(code); }}>
        <p>Code tự do chưa có đề, nên cần một nguồn đáp án để so. Điền một trong hai cách.</p>
        <label>Code chắc chắn đúng (có thể chậm, ví dụ vét cạn)
          <textarea rows={5} spellCheck={false} value={setup.reference} onChange={e => setSetup({ ...setup, reference: e.target.value })} placeholder="#include <iostream> …" /></label>
        <label>Mẫu input để sinh test ngẫu nhiên
          <textarea rows={2} spellCheck={false} value={setup.template} onChange={e => setSetup({ ...setup, template: e.target.value })} placeholder={'{n:1..8}\n{-20..20 * n}'} />
          <small>{TEMPLATE_HELP}</small></label>
        <div className="check-pair">
          <label>Hoặc một input<textarea rows={2} spellCheck={false} value={setup.input} onChange={e => setSetup({ ...setup, input: e.target.value })} /></label>
          <label>và đáp án đúng của nó<textarea rows={2} spellCheck={false} value={setup.expected} onChange={e => setSetup({ ...setup, expected: e.target.value })} /></label>
        </div>
        <button type="submit" className="run-button" disabled={!setup.reference.trim() && !setup.expected.trim()}>Sinh test và kiểm tra</button>
      </form>}

      {open && status.phase === 'error' && <div className="check-body">
        {status.line !== undefined && <p>Lỗi đầu tiên ở <b>dòng {status.line}</b>{status.line > 1 ? ', có khi do cuối dòng ngay trước đó' : ''}. Hãy sửa lỗi này trước; các lỗi phía sau thường do nó kéo theo.</p>}
        {compileHint && (
          <AiDebugHintsBlock
            code={checked}
            exercise={exercise}
            compileError={status.text}
            heading="Gợi ý sửa lỗi biên dịch trên code của bạn"
            localAdvice={{
              alreadyHave: compileHint.summary,
              steps: compileHint.hints.map(h => ({ title: 'Cách sửa', detail: h, line: compileHint.line })),
            }}
          />
        )}
        <pre className="check-error">{status.text}</pre>
      </div>}

      {open && status.phase === 'done' && <div className={`check-body ${stale ? 'is-stale' : ''}`}>
        {allPassed ? (
          <>
            {optimization && <OptimizationCard advice={optimization} code={checked} exercise={exercise} />}
            <div className="check-tests-row">
              <button className="viz-tool" aria-expanded={showAllTests} onClick={() => setShowAllTests(v => !v)}>
                {showAllTests ? 'Ẩn danh sách test' : `Xem chi tiết ${results.length} test đã qua`}
              </button>
              {results.length === 1 && problem.kind === 'exercise' && <span className="check-note">Bài có dữ liệu viết sẵn nên chỉ có 1 test.</span>}
              {note && <span className="check-note">{note}</span>}
            </div>
            {showAllTests && (
              <>
                <div className="check-tests" role="group" aria-label="Các test">
                  {results.map((r, i) => <button key={i} className={`check-test is-${r.verdict}`} aria-pressed={i === picked} onClick={() => setPicked(i)} title={`Test ${i + 1}: ${BADGE[r.verdict]}`} aria-label={`Test ${i + 1}: ${BADGE[r.verdict]}`}>{i + 1}</button>)}
                </div>
                {test && <div className="check-detail">
                  <div className="check-io">
                    <div><b>Input</b><pre>{test.input || '(không có)'}</pre></div>
                    <div><b>Đáp án đúng</b><pre>{test.expected.trimEnd() || '(không in gì)'}</pre></div>
                    <div><b>Code của bạn in</b><pre>{test.actual.trimEnd() || '(không in gì)'}</pre></div>
                  </div>
                  {(traceStdin !== test.input || traceCode !== code) && <button className="viz-tool" onClick={() => void show(code, test.input, false)}><Eye size={13} aria-hidden="true" />Trực quan test này</button>}
                </div>}
              </>
            )}
          </>
        ) : (
          <>
            <div className="check-tests" role="group" aria-label="Các test">
              {results.map((r, i) => <button key={i} className={`check-test is-${r.verdict}`} aria-pressed={i === picked} onClick={() => setPicked(i)} title={`Test ${i + 1}: ${BADGE[r.verdict]}`} aria-label={`Test ${i + 1}: ${BADGE[r.verdict]}`}>{i + 1}</button>)}
            </div>
            {note && <p className="check-note">{note}</p>}

            {test && <div className="check-detail">
              <div className="check-io">
                <div><b>Input</b><pre>{test.input || '(không có)'}</pre></div>
                <div><b>Đáp án đúng</b><pre>{test.expected.trimEnd() || '(không in gì)'}</pre></div>
                <div><b>Code của bạn in</b><pre>{test.actual.trimEnd() || '(không in gì)'}</pre></div>
              </div>
              {test.verdict !== 'accepted' && <p>{describeFailure(test)}</p>}
              {(placement === 'solve' || traceStdin !== test.input || traceCode !== code) && !stale && (
                <button className="viz-tool" onClick={() => void show(code, test.input, false)}><Eye size={13} aria-hidden="true" />Trực quan test này</button>
              )}
            </div>}

            {failing && (
              <Guide
                search={search}
                level={level}
                setLevel={setLevel}
                code={checked}
                results={results}
                failing={failing}
                passed={passed}
                divergence={divergence}
                onJump={onJump}
                apply={apply}
                stale={stale}
                issues={issues}
                codeAdvice={codeAdvice}
                hints={exercise?.hints ?? []}
                exercise={exercise}
              />
            )}
          </>
        )}
      </div>}
    </section>
  );

  return portalTarget ? createPortal(panel, portalTarget) : panel;
}

interface GuideProps {
  search: Search; level: number; setLevel: (n: number) => void; code: string; results: TestResult[];
  failing: TestResult; passed: number;
  divergence?: Divergence; onJump: (step: number) => void; apply: (fix: Fix) => void; stale: boolean;
  issues: ReturnType<typeof findIssues>; codeAdvice?: CodeCompletionAdvice; hints: string[]; exercise: ExerciseItem | null;
}

/** Help that opens one step at a time, always about the learner's own program. */
function Guide({ search, level, setLevel, code, results, failing, passed, divergence, onJump, apply, stale, issues, codeAdvice, hints, exercise }: GuideProps) {
  const pattern = failurePattern(results);
  const jump = (step: number, text: string) => <button className="viz-tool" onClick={() => onJump(step)}><Eye size={13} aria-hidden="true" />{text}</button>;
  const cause = pattern && <p>Các test sai đều có chung một điểm: <b>{pattern}</b>.</p>;

  if (search.state === 'running') return <div className="check-guide">{cause}<p className="check-wait"><Loader2 size={14} className="animate-spin" aria-hidden="true" />{search.text}</p></div>;

  if (search.state === 'found') {
    const { fix } = search, edits = [...fix.edits].sort((a, b) => a.line - b.line);
    const changes = changedLines(code, fix.code), many = edits.length > 1;
    const places = [...new Set(edits.map(e => functionAt(code, e.line)).filter(Boolean))];
    const lines = code.split('\n');
    return <div className="check-guide">
      <h3><Lightbulb size={15} aria-hidden="true" />Hướng dẫn sửa trên chính code của bạn</h3>
      {cause}
      <p>Cách làm của bạn dùng được, không cần viết lại. {many ? `Có ${edits.length} lỗi cần sửa` : 'Chỉ có một lỗi cần sửa'}{places.length ? <>, trong hàm {places.map((p, i) => <span key={p}>{i > 0 && ' và '}<code>{p}</code></span>)}</> : null}: <b>{[...new Set(edits.map(e => adviceFor(e).topic))].join('; ')}</b>.</p>
      {level >= 1 && <ol className="check-steps">{edits.map(e => <li key={e.id + e.kind}>
        <span>Dòng {e.line}: <code>{lines[e.line - 1]?.trim()}</code>{e.name && ['reset', 'initial', 'uninitialized'].includes(e.kind) && <> — biến <code>{e.name}</code></>}</span>
        <p>{adviceFor(e).ask}</p>
      </li>)}</ol>}
      {level >= 1 && divergence && <p>
        Với input này, từ bước {divergence.step + 1} (dòng {divergence.line}) code của bạn bắt đầu đi khác bản đúng{divergence.name ? <>: <code>{divergence.name}</code> đang là <b>{divergence.mine}</b>, đúng ra là <b>{divergence.fixed}</b></> : null}. {jump(divergence.step, 'Xem bước này')}
      </p>}
      {level >= 2 && <>
        <div className="check-diff" aria-label="Thay đổi cần làm">{changes.slice(0, MAX_CHANGES).map(c => <div key={c.line}>
          <pre className="is-old"><span>{c.line} −</span>{c.before.trim()}</pre>
          {tidied(c.before, c.after).map((text, k) => <pre key={k} className="is-new"><span>{k ? '' : c.line} +</span>{text.trim()}</pre>)}
        </div>)}{changes.length > MAX_CHANGES && <p>… và {changes.length - MAX_CHANGES} dòng khác tương tự.</p>}</div>
        {changes.some(c => !c.after.trim()) && <p>Dòng chỉ có dấu − là dòng cần xóa.</p>}
        {[...new Set(edits.map(e => adviceFor(e).why))].map(why => <p key={why}>{why}</p>)}
        {results.length < 5 && <p>Chỉ có {results.length} test để thử, nên cách sửa này mới khớp với {results.length === 1 ? 'test đó' : 'các test đó'}. Hãy đối chiếu lại với đề trước khi dùng.</p>}
      </>}
      <div className="check-buttons">
        {level < 2 && <button className="viz-tool" onClick={() => setLevel(level + 1)}><Lightbulb size={13} aria-hidden="true" />{level === 0 ? 'Chỉ cho tôi dòng cần xem' : 'Cho xem cách sửa'}</button>}
        {level >= 2 && !stale && <button className="run-button" onClick={() => apply(fix)}><Wand2 size={14} aria-hidden="true" />Sửa vào code và kiểm tra lại</button>}
      </div>
    </div>;
  }

  if (search.state === 'missing') return <div className="check-guide-wrap">
    {cause}
    <AiDebugHintsBlock
      code={code}
      exercise={exercise}
      failingTest={failing}
      passedCount={passed}
      totalCount={results.length}
      localAdvice={codeAdvice}
    />
    <p className="check-note">Đã thử các sửa đổi nhỏ trên code nhưng chưa cách nào qua hết test, nên có thể còn thiếu bước xử lý hoặc logic chưa khớp đề.</p>
    {issues.length > 0 && <ul className="check-steps">{issues.map((issue, i) => <li key={i}>{issue.text.replace(/`/g, '')} {issue.step >= 0 && jump(issue.step, `Xem bước ${issue.step + 1}`)}</li>)}</ul>}
    {exercise && hints.length === 0 && <p className="check-note">Nếu vẫn bí, bạn có thể bấm <b>Xem code mẫu</b> ngay phía trên phần đề bài để đối chiếu hướng giải, rồi tiếp tục hoàn thiện code của mình.</p>}
    {hints.length > 0 && <>
      {hints.slice(0, level).map((h, i) => <p key={i}><b>Gợi ý {i + 1}:</b> {h}</p>)}
      {level < hints.length && <div className="check-buttons"><button className="viz-tool" onClick={() => setLevel(level + 1)}><Lightbulb size={13} aria-hidden="true" />Gợi ý của bài ({level + 1}/{hints.length})</button></div>}
    </>}
  </div>;
  return null;
}
