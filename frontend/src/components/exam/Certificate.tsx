import { useState } from 'react';
import { BadgeCheck, Copy, ShieldAlert, ShieldCheck } from 'lucide-react';
import { callExam } from '../../engine/examApi';
import type { ExamFacts, ExamFlag, SebStatus } from '../../engine/examApi';
import { formatPoints, isDoubtful } from '../../engine/examStore';

export const FLAG_TEXT: Record<ExamFlag, string> = {
  late: 'nộp sau khi hết hạn',
  silent: 'mất tín hiệu giám sát hơn 3 phút',
  tampered: 'dữ liệu bài thi trên máy bị sửa',
  restored: 'máy chủ khởi động lại giữa giờ (không phải lỗi thí sinh)',
};
const SEB_TEXT: Record<SebStatus, string> = {
  none: 'trình duyệt thường',
  claimed: 'tự nhận là Safe Exam Browser, chưa kiểm chứng',
  verified: 'Safe Exam Browser đúng cấu hình của kỳ thi',
};

/** Mã do máy chủ ký để thí sinh nộp cho giảng viên thay cho ảnh chụp màn hình. */
export function CertificateCard({ certificate }: { certificate: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(certificate); setCopied(true); } catch { /* Người dùng vẫn chọn và chép tay được. */ }
  };
  return (
    <section className="rounded-lg border border-green-500/40 bg-green-500/10 p-4 flex flex-col gap-2 text-sm" aria-label="Mã xác nhận kết quả">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold flex items-center gap-2"><BadgeCheck size={18} className="text-green-500" /> Mã xác nhận kết quả</h3>
        <button onClick={copy} className="flex items-center gap-1 px-3 py-1 rounded-lg border border-[var(--border)] text-xs hover:bg-[var(--bg-secondary)]">
          <Copy size={12} /> {copied ? 'Đã chép' : 'Chép mã'}
        </button>
      </div>
      <p className="text-xs text-[var(--text-secondary)]">Gửi mã này cho giảng viên. Điểm, thời gian và số vi phạm nằm trong mã do máy chủ ký; sửa một ký tự là mã hết hiệu lực.</p>
      <textarea readOnly value={certificate} rows={3} aria-label="Mã xác nhận" onFocus={e => e.target.select()}
        className="w-full font-mono text-xs break-all rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] p-2" />
    </section>
  );
}

/** Dành cho giảng viên: dán mã thí sinh gửi để xem kết quả thật. */
export function CertificateCheck() {
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [facts, setFacts] = useState<ExamFacts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const check = async () => {
    setChecking(true); setFacts(null); setError(null);
    try { setFacts(await callExam('/verify', { certificate: code })); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    setChecking(false);
  };
  const time = (t: number) => new Date(t).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'medium' });
  const doubtful = !!facts && (isDoubtful(facts.flags) || facts.violations >= facts.maxViolations);

  return (
    <details className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-5 text-sm">
      <summary className="cursor-pointer font-semibold">Dành cho giảng viên: kiểm tra mã xác nhận kết quả</summary>
      <div className="mt-3 flex flex-col gap-3">
        <textarea value={code} onChange={e => setCode(e.target.value)} rows={3} aria-label="Mã xác nhận cần kiểm tra" placeholder="Dán mã thí sinh gửi, bắt đầu bằng CLX1."
          className="w-full font-mono text-xs rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] p-2" />
        <button onClick={check} disabled={!code.trim() || checking} className="self-start px-4 py-2 rounded-lg bg-[var(--solid)] text-[var(--on-solid)] disabled:opacity-40">
          {checking ? 'Đang kiểm tra…' : 'Kiểm tra mã'}
        </button>
        {error && <p role="alert" className="p-3 rounded-lg bg-red-500/15 text-red-500">{error}</p>}
        {facts && (
          <div role="status" className={`rounded-lg border p-3 flex flex-col gap-2 ${doubtful ? 'border-orange-500/50 bg-orange-500/10' : 'border-green-500/40 bg-green-500/10'}`}>
            <p className="font-semibold flex items-center gap-2">
              {doubtful ? <><ShieldAlert size={16} className="text-orange-500" /> Mã thật, nhưng bài thi có dấu hiệu bất thường</> : <><ShieldCheck size={16} className="text-green-500" /> Mã thật</>}
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt>Thí sinh</dt><dd>{facts.candidate || '(không ghi tên)'}</dd>
              <dt>Đề</dt><dd>{facts.title}</dd>
              <dt>Điểm</dt><dd><strong>{formatPoints(facts.score)}/{formatPoints(facts.max)}</strong></dd>
              <dt>Bắt đầu</dt><dd>{time(facts.startedAt)}</dd>
              <dt>Nộp</dt><dd>{time(facts.submittedAt)}</dd>
              <dt>Vi phạm</dt><dd>{facts.violations}/{facts.maxViolations}{facts.submitReason === 'violations' && ' — bị nộp tự động'}</dd>
              <dt>Trình duyệt</dt><dd>{SEB_TEXT[facts.seb]}</dd>
              {facts.flags.length > 0 && <><dt>Ghi chú</dt><dd>{facts.flags.map(f => FLAG_TEXT[f]).join('; ')}</dd></>}
              <dt>Mã phiên</dt><dd className="font-mono">{sessionTag(facts.sid)}</dd>
            </dl>
          </div>
        )}
      </div>
    </details>
  );
}

/** Mã ngắn in trên watermark, khớp với mã phiên trong mã xác nhận. */
export const sessionTag = (sid: string) => sid.slice(0, 6).toUpperCase();
