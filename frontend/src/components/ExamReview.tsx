import { useState } from 'react';
import { CircleCheck, CircleX, Code2, Lightbulb } from 'lucide-react';
import { DifficultyBadge } from './DifficultyBadge';
import { isStarterCode, languageInfo } from '../data/languages';
import { HighlightedCode } from './HighlightedCode';
import { chapterTitle } from '../data/exams';
import type { TestVerdict } from '../engine/examApi';
import { formatPoints } from '../engine/examStore';
import type { ReviewItem } from '../engine/examStore';

const VERDICT_LABEL: Record<TestVerdict, string> = {
  AC: 'Đúng', WA: 'Sai kết quả', TLE: 'Quá thời gian', CE: 'Lỗi biên dịch', RE: 'Lỗi khi chạy',
};

export function ExamReview({ items }: { items: ReviewItem[] }) {
  return (
    <div className="flex flex-col gap-4">
      {items.map((item, i) => <ReviewCard key={item.id} index={i} item={item} />)}
    </div>
  );
}

const testName = (item: ReviewItem, j: number) => (item.sampleCount === undefined ? 'Test' : j < item.sampleCount ? 'Test ví dụ' : 'Test ẩn');

function ReviewCard({ index, item }: { index: number; item: ReviewItem }) {
  const { code, verdicts, score, message, language, solution } = item;
  const untouched = code !== undefined && isStarterCode(code);
  const passed = verdicts?.filter(v => v === 'AC').length ?? 0;
  const allPassed = !!verdicts && verdicts.length > 0 && passed === verdicts.length;
  // Làm bằng Python thì mở sẵn lời giải Python; các ngôn ngữ khác xem bản C++.
  const [solutionLang, setSolutionLang] = useState<'cpp' | 'python'>(language === 'python' ? 'python' : 'cpp');
  const shownLang = solutionLang === 'python' && solution?.python ? 'python' : 'cpp';

  return (
    <article className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4 flex flex-col gap-3 text-sm" aria-label={`Xem lại bài ${index + 1}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-semibold flex items-center gap-2">
            {verdicts && (allPassed ? <CircleCheck size={18} className="text-green-500" /> : <CircleX size={18} className="text-red-500" />)}
            Bài {index + 1}. {item.title}
          </h4>
          <p className="text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5">
            <DifficultyBadge level={item.difficulty} /> {item.chapter} · {chapterTitle(item.chapter)}
          </p>
        </div>
        <div className="text-right text-xs text-[var(--text-secondary)]">
          {score !== undefined && <div className="text-base font-semibold text-[var(--text-primary)]">{formatPoints(score)}/{formatPoints(item.points)} điểm</div>}
          {verdicts && <div>{passed}/{verdicts.length} test đúng</div>}
        </div>
      </header>

      {verdicts && (
        <div className="flex flex-wrap gap-1.5">
          {verdicts.map((v, j) => (
            <span key={j} className={`px-2 py-0.5 rounded text-xs ${v === 'AC' ? 'bg-green-500/15 text-green-600 dark:text-green-400' : 'bg-red-500/15 text-red-600 dark:text-red-400'}`}>
              {testName(item, j)} {j + 1}: {VERDICT_LABEL[v]}
            </span>
          ))}
        </div>
      )}

      {message && <pre className="whitespace-pre-wrap break-words text-xs text-[var(--text-secondary)] max-h-40 overflow-auto rounded bg-[var(--bg-secondary)] p-2">{message}</pre>}

      <div className="grid lg:grid-cols-2 gap-3">
        <section className="flex flex-col gap-2 min-w-0" aria-label="Code của bạn">
          <h5 className="font-medium flex items-center gap-1.5"><Code2 size={15} /> Code của bạn <span className="text-xs font-normal text-[var(--text-secondary)]">({languageInfo(language).label})</span></h5>
          {code === undefined
            ? <p className="text-xs text-[var(--text-secondary)] rounded border border-dashed border-[var(--border)] p-3">Lần làm này được lưu trước khi có tính năng xem lại nên không có code.</p>
            : untouched
              ? <p className="text-xs text-[var(--text-secondary)] rounded border border-dashed border-[var(--border)] p-3">Bạn chưa viết bài này.</p>
              : <HighlightedCode code={code} language={language} label={`Code của bạn cho bài ${index + 1}`} />}
        </section>

        <section className="flex flex-col gap-2 min-w-0" aria-label="Lời giải tối ưu">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="font-medium flex items-center gap-1.5"><Lightbulb size={15} className="text-yellow-500" /> Lời giải tối ưu</h5>
            {solution?.python && (
              <div className="flex rounded border border-[var(--border)] overflow-hidden text-xs" role="group" aria-label="Ngôn ngữ của lời giải">
                {(['cpp', 'python'] as const).map(lang => (
                  <button key={lang} onClick={() => setSolutionLang(lang)} aria-pressed={shownLang === lang}
                    className={`px-2.5 py-1 ${shownLang === lang ? 'bg-[var(--solid)] text-[var(--on-solid)]' : 'hover:bg-[var(--bg-secondary)]'}`}>
                    {lang === 'cpp' ? 'C++' : 'Python'}
                  </button>
                ))}
              </div>
            )}
          </div>
          {!solution
            ? <p className="text-xs text-[var(--text-secondary)]">{solution === null ? 'Không có lời giải để xem.' : 'Lời giải nằm ở máy chủ và chỉ gửi về sau khi nộp. Làm lại đề này ở chế độ luyện tập để xem.'}</p>
            : <>
                <p className="text-xs leading-relaxed">{solution.idea}</p>
                <p className="text-xs flex flex-wrap gap-x-4 gap-y-1">
                  <span><strong>Thời gian:</strong> {solution.time}</span>
                  <span><strong>Bộ nhớ:</strong> {solution.space}</span>
                </p>
                <HighlightedCode code={shownLang === 'python' ? solution.python! : solution.code} language={shownLang}
                  label={`Lời giải tối ưu (${shownLang === 'python' ? 'Python' : 'C++'}) cho bài ${index + 1}`} />
              </>}
        </section>
      </div>
    </article>
  );
}
