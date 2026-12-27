import { useMemo } from 'react';
import { Flag, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { chapterTitle } from '../../data/exams';
import type { ChapterScore, ResultQuestion } from '../../engine/examApi';
import { formatPoints } from '../../engine/examStore';
import type { ThemeMode } from '../../engine/types';
import { SEB_QUIT_URL } from '../../engine/seb';

/** Xem lại phần lý thuyết: lựa chọn của thí sinh, đáp án đúng và giải thích, đúng thứ tự A–D như lúc làm bài. */
export function TheoryReview({ questions }: { questions: ResultQuestion[] }) {
  const got = questions.reduce((sum, q) => sum + q.score, 0);
  const correct = questions.filter(q => q.chosen === q.answer).length;
  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4 flex flex-col gap-3 text-sm" aria-label="Xem lại lý thuyết">
      <h4 className="font-semibold">Lý thuyết: đúng {correct}/{questions.length} câu · {formatPoints(got)}/{formatPoints(questions.reduce((s, q) => s + q.points, 0))} điểm</h4>
      <ol className="flex flex-col gap-3">
        {questions.map((q, i) => {
          const { chosen } = q;
          const ok = chosen === q.answer;
          return (
            <li key={q.id} className={`rounded-lg border p-3 flex flex-col gap-2 ${ok ? 'border-green-500/40' : 'border-red-500/40'}`} data-testid={`theory-review-${q.id}`}>
              <p><strong>Câu {i + 1}.</strong> <span className={ok ? 'text-green-600' : 'text-red-500'}>{ok ? 'Đúng' : chosen === undefined ? 'Chưa trả lời' : 'Sai'}</span> — {q.prompt}</p>
              {q.code && <pre className="rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] p-2 font-mono text-xs whitespace-pre overflow-x-auto">{q.code}</pre>}
              <ul className="flex flex-col gap-1">
                {q.options.map((option, k) => (
                  <li key={k} className={`px-2 py-1 rounded-lg ${k === q.answer ? 'bg-green-500/15' : k === chosen ? 'bg-red-500/15' : ''}`}>
                    <span aria-hidden="true">{k === q.answer ? '✓ ' : k === chosen ? '✗ ' : '\u2003'}</span>
                    <strong className="mr-1">{String.fromCharCode(65 + k)}.</strong>{option}
                    {k === q.answer && <span className="text-xs text-green-600"> (đáp án đúng)</span>}
                    {k === chosen && <span className="text-xs text-[var(--text-secondary)]"> (bạn chọn)</span>}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-[var(--text-secondary)]"><strong>Giải thích:</strong> {q.explanation}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Watermark mờ phủ màn hình thi (không chặn thao tác): tên, mã phiên và giờ, để truy ra ảnh chụp/quay màn hình. */
export function Watermark({ code, candidate, at, theme }: { code: string; candidate: string; at: number; theme: ThemeMode }) {
  const minute = Math.floor(at / 60_000);
  const url = useMemo(() => {
    const time = new Date(minute * 60_000).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const fill = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    const name = candidate.replace(/[<>&]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><text x="160" y="95" text-anchor="middle" transform="rotate(-24 160 90)" font-family="monospace" font-size="15" fill="${fill}">${name ? `${name} · ` : ''}${code} · ${time}</text></svg>`;
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }, [code, candidate, minute, theme]);
  return <div aria-hidden="true" data-testid="exam-watermark" data-code={code} className="absolute inset-0 top-12 z-[5] pointer-events-none select-none" style={{ backgroundImage: url }} />;
}

export function ProctorRules({ maxViolations }: { maxViolations: number }) {
  return (
    <div className="rounded-lg border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm flex flex-col gap-2">
      <strong className="flex items-center gap-2"><ShieldAlert size={18} className="text-yellow-500" /> Quy chế thi có giám sát</strong>
      <ul className="list-disc pl-5 flex flex-col gap-1 text-[var(--text-secondary)]">
        <li>Bài thi chạy <strong>toàn màn hình</strong>, chỉ <strong>một màn hình</strong> và chỉ trong <strong>một tab</strong>.</li>
        <li>Bị tính <strong>vi phạm</strong>: thoát toàn màn hình, chuyển tab/ứng dụng (thêm một lần cho mỗi 15 giây chưa quay lại), tải lại trang, mở DevTools hoặc thanh bên, cắm thêm màn hình hoặc rê chuột ra ngoài màn hình thi quá 3 giây, mở bài thi ở tab khác, chụp hoặc in màn hình.</li>
        <li><strong>Máy chủ</strong> bốc đề, giữ đồng hồ, đếm vi phạm và chấm điểm. Đáp án, test ẩn và lời giải chỉ được gửi về sau khi nộp; chỉnh giờ máy không có tác dụng.</li>
        <li>Phải <strong>giữ kết nối mạng</strong>: mất tín hiệu quá 45 giây tính một vi phạm, tổng cộng quá 3 phút thì kết quả ghi là chưa xác minh.</li>
        <li>Không được dán, sao chép, cắt, kéo thả, mở chuột phải. Code dài ra <strong>nhanh hơn tốc độ gõ tay</strong> bị tính vi phạm, dù đưa vào bằng cách nào.</li>
        <li>Sửa dữ liệu bài thi trên máy (localStorage, DevTools, tiện ích) thì bài bị nộp ngay và kết quả ghi là chưa xác minh. Màn hình thi có watermark tên, mã phiên và giờ.</li>
        <li>Đủ {maxViolations} lần vi phạm, bài thi bị <strong>nộp tự động</strong>. Hết giờ cũng tự động nộp.</li>
        <li>Nộp xong bạn nhận <strong>mã xác nhận</strong> do máy chủ ký để gửi giảng viên.</li>
      </ul>
    </div>
  );
}

export function ChapterBars({ rows }: { rows: ChapterScore[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-xs">
      {rows.map(r => {
        const pct = r.max > 0 ? Math.round((r.got / r.max) * 100) : 0;
        const color = pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-yellow-500' : 'bg-red-500';
        return (
          <li key={r.chapter} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-2">
            <span className="truncate" title={chapterTitle(r.chapter)}><strong>{r.chapter}</strong> {chapterTitle(r.chapter)}</span>
            <span className="h-2 rounded-lg bg-[var(--bg-secondary)] overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={r.chapter}>
              <span className={`block h-full ${color}`} style={{ width: `${pct}%` }} />
            </span>
            <span className="tabular-nums w-24 text-right">{formatPoints(r.got)}/{formatPoints(r.max)} ({pct}%)</span>
          </li>
        );
      })}
    </ul>
  );
}

export function SebQuitLink() {
  return (
    <a href={SEB_QUIT_URL} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-red-500/50 text-red-500 hover:bg-red-500/10">
      <LogOut size={16} /> Thoát Safe Exam Browser
    </a>
  );
}

export function SebNotice() {
  return (
    <div role="status" className="rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-sm flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-2">
        <ShieldCheck size={18} className="text-green-500 shrink-0" />
        Đang chạy trong Safe Exam Browser: máy đã được khóa ở chế độ thi nên không cần bật toàn màn hình. Các quy tắc giám sát khác vẫn áp dụng.
      </p>
      <SebQuitLink />
    </div>
  );
}

export function FlagButton({ flagged, onToggle }: { flagged: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle} aria-pressed={flagged}
      className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs ${flagged ? 'border-orange-500 text-orange-500 bg-orange-500/10' : 'border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'}`}>
      <Flag size={12} className={flagged ? 'fill-orange-500' : ''} /> {flagged ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}
    </button>
  );
}
