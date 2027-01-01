import { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, ChevronDown, ChevronUp, Eye, ListChecks, X, XCircle } from 'lucide-react';
import type { ExerciseItem } from '../data/exercises';
import type { TraceEvent } from '../engine/types';
import { analyzeCodeForHints, diagnoseCompileError } from '../check/codeAdvice';
import { describeFailure } from '../check/guide';
import { analyzeOptimization } from '../check/optimizeAdvice';
import type { TestResult } from '../check/repair';
import { AiDebugHintsBlock } from './AiDebugHintsBlock';
import { OptimizationCard } from './OptimizationCard';

export type SampleFeedback =
  | { status: 'error'; title: string; errorText: string; isCompile: boolean; codeSnapshot: string }
  | { status: 'failed'; test: TestResult; codeSnapshot: string; canVisualize: boolean }
  | { status: 'passed'; durationMs?: number; codeSnapshot: string };

interface SampleFeedbackPanelProps {
  feedback: SampleFeedback;
  currentCode: string;
  exercise: ExerciseItem;
  trace: TraceEvent[];
  onRunFullCheck: () => void;
  onForceVisualize?: () => void;
  onShowProblem?: () => void;
  onClose: () => void;
}

/** Inline feedback when running sample input via "Chạy" inside an exercise. */
export function SampleFeedbackPanel({
  feedback, currentCode, exercise, trace, onRunFullCheck, onForceVisualize, onShowProblem, onClose,
}: SampleFeedbackPanelProps) {
  const [open, setOpen] = useState(true);
  const stale = currentCode !== feedback.codeSnapshot;

  const compileHint = useMemo(() =>
    feedback.status === 'error' && feedback.isCompile ? diagnoseCompileError(feedback.errorText, feedback.codeSnapshot) : undefined,
    [feedback]);

  const codeAdvice = useMemo(() =>
    feedback.status === 'failed'
      ? analyzeCodeForHints({ code: feedback.codeSnapshot, results: [feedback.test], exercise, trace })
      : undefined,
    [feedback, exercise, trace]);

  const optimization = useMemo(() =>
    feedback.status === 'passed'
      ? analyzeOptimization({
          code: feedback.codeSnapshot,
          exercise,
          results: feedback.durationMs !== undefined ? [{ input: '', expected: '', actual: '', verdict: 'accepted', durationMs: feedback.durationMs }] : [],
          trace,
        })
      : undefined,
    [feedback, exercise, trace]);

  return (
    <section
      className={`check-panel ${feedback.status === 'passed' ? 'is-visualize is-passed' : 'is-solve is-failed'}`}
      aria-label={feedback.status === 'passed' ? 'Kết quả chạy test mẫu và gợi ý tối ưu' : 'Kết quả chạy test mẫu và gợi ý sửa'}
    >
      <header>
        <span role="status" aria-live="polite" className={`check-badge ${feedback.status === 'passed' && !stale ? 'is-right' : 'is-wrong'}`}>
          {feedback.status === 'passed'
            ? <><CheckCircle2 size={15} aria-hidden="true" />{stale ? 'Code đã đổi — chạy lại để cập nhật' : 'Đúng test mẫu'}</>
            : feedback.status === 'failed'
            ? <><XCircle size={15} aria-hidden="true" />{stale ? 'Code đã đổi — kiểm tra lại nhé' : 'Chưa đúng với test mẫu'}</>
            : <><XCircle size={15} aria-hidden="true" />{feedback.title}</>}
        </span>
        <span className="check-actions">
          {feedback.status === 'passed' && (
            <button className="viz-tool" onClick={onRunFullCheck}><ListChecks size={13} aria-hidden="true" />Kiểm tra đủ bộ test</button>
          )}
          {feedback.status === 'passed' && onShowProblem && (
            <button className="viz-tool" onClick={onShowProblem}><BookOpen size={13} aria-hidden="true" />Xem lại đề bài</button>
          )}
          <button className="icon-button" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label={open ? 'Thu gọn kết quả' : 'Mở kết quả'}>
            {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          <button className="icon-button" onClick={onClose} aria-label="Đóng thông báo"><X size={16} /></button>
        </span>
      </header>

      {open && feedback.status === 'error' && (
        <div className={`check-body ${stale ? 'is-stale' : ''}`}>
          <AiDebugHintsBlock
            code={feedback.codeSnapshot}
            exercise={exercise}
            compileError={feedback.errorText}
            heading="Gợi ý sửa lỗi trên code của bạn"
            localAdvice={compileHint ? {
              alreadyHave: compileHint.summary,
              steps: compileHint.hints.map(h => ({ title: 'Cách sửa', detail: h, line: compileHint.line })),
            } : undefined}
          />
          <pre className="check-error">{feedback.errorText}</pre>
        </div>
      )}

      {open && feedback.status === 'failed' && (
        <div className={`check-body ${stale ? 'is-stale' : ''}`}>
          <div className="check-detail">
            <div className="check-io">
              <div><b>Input mẫu</b><pre>{feedback.test.input || '(không có)'}</pre></div>
              <div><b>Đáp án mẫu</b><pre>{feedback.test.expected.trimEnd() || '(không in gì)'}</pre></div>
              <div><b>Code của bạn in</b><pre>{feedback.test.actual.trimEnd() || '(không in gì)'}</pre></div>
            </div>
            <p>{describeFailure(feedback.test)}</p>
          </div>
          <AiDebugHintsBlock
            code={feedback.codeSnapshot}
            exercise={exercise}
            failingTest={feedback.test}
            passedCount={0}
            totalCount={1}
            localAdvice={codeAdvice}
          />
          <div className="check-buttons">
            <button className="run-button" onClick={onRunFullCheck}><ListChecks size={14} aria-hidden="true" />Kiểm tra toàn bộ bộ test &amp; tìm lỗi</button>
            {feedback.canVisualize && onForceVisualize && (
              <button className="viz-tool" onClick={onForceVisualize}><Eye size={13} aria-hidden="true" />Vẫn xem trực quan</button>
            )}
          </div>
        </div>
      )}

      {open && feedback.status === 'passed' && optimization && (
        <div className={`check-body ${stale ? 'is-stale' : ''}`}>
          <OptimizationCard advice={optimization} code={feedback.codeSnapshot} exercise={exercise} />
        </div>
      )}
    </section>
  );
}
