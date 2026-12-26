import { useCallback, useEffect, useRef, useState } from 'react';
import { startRequest } from '../data/exams';
import type { ExamSpec } from '../data/exams';
import { isStarterCode } from '../data/languages';
import { healthCheck } from '../engine/api';
import type { PatientOptions } from '../engine/api';
import { callExam, isExamUnknown } from '../engine/examApi';
import type { ExamCalls, SentCode } from '../engine/examApi';
import {
  clearHistory, clearSession, createSession, historyEntry, loadHistory, loadSession, problemCode, recordHistory, saveSession, sentCodes,
} from '../engine/examStore';
import type { ExamHistoryEntry, ExamSession } from '../engine/examStore';
import { leaveFullscreen } from '../engine/fullscreen';
import { sebProof } from '../engine/seb';

/** Nhịp báo cáo khi thi có giám sát; máy chủ coi im lặng quá 45 giây là vi phạm (BEAT_GAP_MS ở backend). */
const BEAT_MS = 10_000;
/** Luyện tập không giám sát: chỉ để giữ đồng hồ khớp và máy chủ không ngủ. */
const PRACTICE_BEAT_MS = 60_000;
const RESUBMIT_MS = 5000;

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const waiting = (doing: string, setBusy: (text: string) => void): PatientOptions => ({
  onWait: (seconds, reason) => setBusy(seconds > 0 ? `${doing}: ${reason}, tự thử lại sau ${seconds} giây…` : `${doing}: ${reason}…`),
});

/** Một phiên thi: bắt đầu, báo cáo định kỳ, đồng hồ, nộp và chấm, lịch sử. Giám sát nằm ở useProctoring. */
export function useExamSession() {
  const [session, setSession] = useState<ExamSession | null>(() => loadSession());
  const sessionRef = useRef(session);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null); // chấm lỗi, bấm "Chấm lại" được
  const [lost, setLost] = useState<string | null>(null);   // máy chủ không nhận ra phiên thi
  const [offline, setOffline] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [history, setHistory] = useState<ExamHistoryEntry[]>(() => loadHistory());
  // Phiên thi chỉ chạy ở một tab: tab mở sau bị khóa và không được ghi đè bài làm.
  const [lock, setLock] = useState<'owner' | 'checking' | 'locked'>(() => (session && !session.submittedAt ? 'checking' : 'owner'));

  const aliveRef = useRef(true);
  const submittingRef = useRef(false);
  const beatingRef = useRef(false);
  const beatAgainRef = useRef(false);
  const sentRef = useRef(new Map<string, string>()); // code máy chủ đã nhận, để chỉ gửi phần thay đổi
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  // Giờ máy chủ ở lần liên lạc gần nhất, đo tiếp bằng đồng hồ đơn điệu: chỉnh giờ máy không có tác dụng.
  const clockRef = useRef<{ server: number; mono: number } | null>(null);

  const exam = session?.exam ?? null;
  const running = !!session && !session.submittedAt;
  const owner = lock === 'owner';
  const proctored = !!exam?.proctored;

  const replace = useCallback((next: ExamSession | null) => { sessionRef.current = next; setSession(next); }, []);
  const update = useCallback((fn: (s: ExamSession) => ExamSession) => {
    if (sessionRef.current) replace(fn(sessionRef.current));
  }, [replace]);

  const serverNow = useCallback(() => {
    const clock = clockRef.current;
    return clock ? clock.server + performance.now() - clock.mono : Date.now() + (sessionRef.current?.clockOffset ?? 0);
  }, []);

  useEffect(() => { if (session && owner) saveSession(session); }, [session, owner]);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  /** Gọi máy chủ, lần lượt từng việc, và chép trạng thái mới nhất về phiên. */
  const call = useCallback(<P extends keyof ExamCalls>(path: P, body: (s: ExamSession) => object, opts?: PatientOptions): Promise<ExamCalls[P]> => {
    const job = queueRef.current.then(async () => {
      const s = sessionRef.current;
      if (!s) throw new Error('Phiên thi đã đóng.');
      const reply = await callExam(path, { token: s.token, ...body(s) }, opts);
      if ('token' in reply && sessionRef.current?.sid === s.sid) {
        const { token, now, endsAt, violations, lastEvent, submittedAt, submitReason, flags } = reply;
        clockRef.current = { server: now, mono: performance.now() };
        const mine = new Set(s.events.map(e => e.reason));
        const found = violations.slice(s.violations.length).filter(v => !mine.has(v.reason));
        if (found.length) setWarning(`Máy chủ ghi nhận vi phạm ${violations.length}/${s.exam.maxViolations}: ${found[found.length - 1].reason}.`);
        update(prev => ({
          ...prev, token, endsAt, violations, submittedAt, submitReason, notes: flags, clockOffset: now - Date.now(),
          events: prev.events.filter(e => e.n > lastEvent),
        }));
      }
      return reply;
    });
    queueRef.current = job.catch(() => {});
    return job;
  }, [update]);

  // ---------- Nộp và chấm ----------

  const grade = useCallback(async () => {
    setError(null);
    try {
      setBusy('Đang lấy kết quả…');
      let result = await call('/result', () => ({}), waiting('Lấy kết quả', setBusy));
      for (const p of result.problems.filter(x => !x.verdicts)) {
        const doing = `Đang chấm ${p.title}`;
        setBusy(`${doing}…`);
        const { message } = await call('/grade', s => ({ problem: p.id, code: problemCode(s, p.id) }), waiting(doing, setBusy));
        if (message) update(s => ({ ...s, messages: { ...s.messages, [p.id]: message } }));
      }
      result = await call('/result', () => ({}), waiting('Lấy kết quả', setBusy));
      update(s => ({ ...s, result }));
      const entry = sessionRef.current && historyEntry(sessionRef.current);
      if (entry) setHistory(recordHistory(entry));
    } catch (err) { setError(messageOf(err)); }
    setBusy(null);
  }, [call, update]);

  /** Nộp bài. Mất mạng thì giữ nguyên bài làm và tự nộp lại tới khi máy chủ nhận. */
  const submit = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || s.submittedAt || submittingRef.current) return;
    submittingRef.current = true;
    setConfirmSubmit(false);
    setBusy('Đang nộp bài…');
    update(prev => ({ ...prev, submitting: true }));
    while (aliveRef.current && !sessionRef.current?.submittedAt) {
      try {
        await call('/submit', x => ({ answers: x.answers, codes: sentCodes(x), events: x.events, tampered: !!x.tampered }), waiting('Đang nộp bài', setBusy));
      } catch (err) {
        if (isExamUnknown(err)) { setLost(messageOf(err)); setBusy(null); submittingRef.current = false; return; }
        setBusy('Chưa nộp được vì mất kết nối với máy chủ. Bài làm đã được giữ nguyên và sẽ tự nộp lại. Đừng đóng trang này…');
        await pause(RESUBMIT_MS);
      }
    }
    submittingRef.current = false;
    if (!aliveRef.current) return;
    await leaveFullscreen();
    await grade();
  }, [call, grade, update]);

  // ---------- Báo cáo định kỳ ----------

  const beat = useCallback(async () => {
    if (beatingRef.current) { beatAgainRef.current = true; return; }
    beatingRef.current = true;
    try {
      do {
        beatAgainRef.current = false;
        const s = sessionRef.current;
        if (!s || s.submittedAt || submittingRef.current) break;
        const codes: Record<string, SentCode> = {};
        if (s.exam.proctored) for (const [id, work] of Object.entries(sentCodes(s))) if (sentRef.current.get(id) !== work.code) codes[id] = work;
        const view = await call('/beat', x => ({ events: x.events, codes }), { maxAttempts: 1, timeoutMs: 15_000 });
        for (const [id, work] of Object.entries(codes)) sentRef.current.set(id, work.code);
        setOffline(false);
        if (view.submittedAt) void grade(); // lần nộp trước tới nơi nhưng mất phần trả lời
        else if (view.closed) void submit();
      } while (beatAgainRef.current);
    } catch (err) {
      if (isExamUnknown(err)) setLost(messageOf(err));
      else setOffline(true);
    } finally { beatingRef.current = false; }
  }, [call, grade, submit]);

  /** Ghi một vi phạm và báo ngay cho máy chủ. Trả về tổng số vi phạm tới lúc này. */
  const report = useCallback((reason: string, patch: Partial<ExamSession> = {}): number => {
    update(s => ({ ...s, ...patch, eventSeq: s.eventSeq + 1, events: [...s.events, { n: s.eventSeq + 1, reason }] }));
    const s = sessionRef.current;
    void beat();
    return s ? s.violations.length + s.events.length : 0;
  }, [beat, update]);

  useEffect(() => {
    if (!running || !owner || lost) return;
    // Đã bấm nộp rồi tải lại trang: nộp tiếp, không cho sửa thêm.
    if (sessionRef.current?.submitting) { void submit(); return; }
    void beat();
    const id = window.setInterval(() => { void beat(); }, proctored ? BEAT_MS : PRACTICE_BEAT_MS);
    return () => window.clearInterval(id);
  }, [running, owner, proctored, lost, beat, submit]);

  // Đã nộp nhưng chưa có kết quả (tải lại trang trong lúc chấm).
  useEffect(() => { if (sessionRef.current?.submittedAt && !sessionRef.current.result) void grade(); }, [grade]);

  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!running || !owner) return;
    const tick = () => {
      const t = serverNow();
      setNow(t);
      // Chưa hỏi được giờ máy chủ thì chưa tự nộp: giờ máy có thể sai.
      if (clockRef.current && t >= (sessionRef.current?.endsAt ?? Infinity)) void submit();
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [running, owner, serverNow, submit]);

  // ---------- Bắt đầu, đóng ----------

  /** Xin máy chủ một đề. Trả về lý do nếu không bắt đầu được. */
  const begin = async (spec: ExamSpec, candidate: string): Promise<string | null> => {
    setBusy('Đang lấy đề từ máy chủ…');
    setError(null); setLost(null); setOffline(false);
    try {
      const started = await callExam('', { ...startRequest(spec), candidate, seb: await sebProof() }, waiting('Đang lấy đề', setBusy));
      sentRef.current.clear();
      clockRef.current = { server: started.now, mono: performance.now() };
      setNow(started.now);
      setLock('owner');
      replace(createSession(started, spec, candidate));
      return null;
    } catch (err) { return messageOf(err); }
    finally { setBusy(null); }
  };
  const discard = () => { clearSession(); replace(null); setLost(null); setError(null); setWarning(null); };
  const forgetHistory = () => { clearHistory(); setHistory([]); };
  // Render free ngủ sau 15 phút không có người dùng: đánh thức ngay khi mở phòng thi.
  useEffect(() => { void healthCheck().catch(() => {}); }, []);

  /** Bài đã viết khác khung mẫu. */
  const written = (id: string) => !!session && !isStarterCode(problemCode(session, id));

  return {
    session, exam, running, lock, setLock, owner, busy, setBusy, error, lost, offline, warning, setWarning, history, confirmSubmit, setConfirmSubmit, now,
    update, submit, grade, report, begin, discard, forgetHistory, written, sessionRef, submittingRef,
  };
}

export type ExamSessionApi = ReturnType<typeof useExamSession>;
