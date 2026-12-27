import { Dices, LoaderCircle, RotateCcw, ShieldAlert } from 'lucide-react';
import { ExamReview } from '../ExamReview';
import { chapterTitle } from '../../data/exams';
import { byChapterOrder, formatClock, formatPoints, isDoubtful, reviewItems } from '../../engine/examStore';
import type { ExamSession } from '../../engine/examStore';
import type { SubmitReason } from '../../engine/examApi';
import { IN_SEB } from '../../engine/fullscreen';
import { CertificateCard, FLAG_TEXT, sessionTag } from './Certificate';
import { ChapterBars, SebQuitLink, TheoryReview } from './ExamParts';

const REASON: Record<SubmitReason, string> = {
  manual: 'Bạn đã nộp bài.',
  timeout: 'Hết giờ — hệ thống tự nộp.',
  violations: 'Vi phạm quy chế đủ số lần — hệ thống tự nộp.',
  tampered: 'Dữ liệu bài thi bị chỉnh sửa ngoài ứng dụng — hệ thống tự nộp.',
};

export function ResultsView({ session, busy, error, onRegrade, onRetake, onNew, onExit, startError }: {
  session: ExamSession; busy: string | null; error: string | null; startError: string | null;
  onRegrade: () => void; onRetake: () => void; onNew: () => void; onExit: () => void;
}) {
  const { exam, result } = session;
  const breakdown = byChapterOrder(result?.byChapter ?? []);
  const weak = result?.complete ? breakdown.filter(r => r.max > 0 && r.got / r.max < 0.5) : [];
  const submittedAt = session.submittedAt ?? session.startedAt;

  return (
    <div className="max-w-4xl w-full mx-auto p-4 md:p-8 flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">{exam.title}</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {REASON[session.submitReason ?? 'manual']} Thời gian làm: {formatClock(submittedAt - session.startedAt)} · Mã phiên {sessionTag(session.sid)}
          </p>
        </div>
        {result && (
          <div className="text-right">
            <div className="text-4xl font-bold text-[var(--accent)]">{formatPoints(result.score)}<span className="text-lg text-[var(--text-secondary)]">/{formatPoints(result.max)}</span></div>
            {result.questions.length > 0 && result.problems.length > 0 && (
              <p className="text-xs text-[var(--text-secondary)]">Lý thuyết {formatPoints(result.theoryScore)} · Lập trình {formatPoints(result.score - result.theoryScore)}</p>
            )}
          </div>
        )}
      </header>
      {isDoubtful(session.notes) && (
        <p role="alert" className="p-3 rounded-lg bg-red-500/15 text-red-500 text-sm flex items-center gap-2">
          <ShieldAlert size={16} className="shrink-0" /> Kết quả chưa được xác minh: {session.notes.map(f => FLAG_TEXT[f]).join('; ')}.
        </p>
      )}
      {startError && <p role="alert" className="p-3 rounded-lg bg-red-500/15 text-red-500 text-sm">{startError}</p>}
      {busy && <p className="flex items-center gap-2 text-sm"><LoaderCircle className="animate-spin" size={16} /> {busy}</p>}
      {error && !busy && (
        <div role="alert" className="p-3 rounded-lg bg-red-500/15 text-sm flex flex-wrap items-center justify-between gap-3">
          <span>Bài đã nộp và được giữ ở máy chủ, nhưng chưa chấm xong: {error}</span>
          <button onClick={onRegrade} className="px-3 py-1 rounded-lg bg-red-500 text-white">Chấm lại</button>
        </div>
      )}
      {result?.certificate && <CertificateCard certificate={result.certificate} />}

      {breakdown.length > 1 && (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4 flex flex-col gap-3">
          <h3 className="font-semibold">Điểm theo chương</h3>
          <ChapterBars rows={breakdown} />
        </section>
      )}
      {weak.length > 0 && (
        <p className="text-sm text-orange-500">Nên ôn lại: {weak.map(r => `${r.chapter} (${chapterTitle(r.chapter)})`).join(', ')} — có thể mở Ngân hàng bài tập của chương đó để luyện thêm.</p>
      )}

      {result && (
        <section className="flex flex-col gap-3" aria-label="Xem lại bài làm">
          <h3 className="font-semibold">Xem lại bài làm</h3>
          {!result.review && <p className="text-sm text-[var(--text-secondary)]">Đây là kỳ thi chính thức: máy chủ chỉ trả điểm và kết quả từng test, chưa công bố đáp án và lời giải.</p>}
          {result.questions.length > 0 && <TheoryReview questions={result.questions} />}
          {result.problems.length > 0 && <ExamReview items={reviewItems(session)} />}
        </section>
      )}

      {session.violations.length > 0 && (
        <section className="text-sm">
          <h3 className="font-semibold mb-2">Nhật ký vi phạm</h3>
          <ul className="list-disc pl-5 text-[var(--text-secondary)]">
            {session.violations.map((v, i) => <li key={i}>{new Date(v.at).toLocaleTimeString('vi-VN')} — {v.reason}</li>)}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        <button onClick={onRetake} disabled={!!busy} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--accent)] text-[var(--accent)] disabled:opacity-50">
          <RotateCcw size={16} /> Làm lại đề này
        </button>
        <button onClick={onNew} disabled={!!busy} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--solid)] text-[var(--on-solid)] disabled:opacity-50">
          <Dices size={16} /> Tạo đề mới / chọn đề khác
        </button>
        <button onClick={onExit} disabled={!!busy} className="px-4 py-2 rounded-lg border border-[var(--border)] disabled:opacity-50">Quay về CodeLens</button>
        {IN_SEB && !busy && <SebQuitLink />}
      </div>
    </div>
  );
}
