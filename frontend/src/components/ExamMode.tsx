import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, BookOpen, ClipboardList, Clock, Dices, Eye, Flag, History, LoaderCircle, LogOut, Maximize, Play, RotateCcw, Send, ShieldAlert,
  ShieldCheck, Sparkles, Trash2, TriangleAlert,
} from 'lucide-react';
import { CodeEditor } from './CodeEditor';
import { DifficultyBadge } from './DifficultyBadge';
import { ExamReview } from './ExamReview';
import {
  DIFFICULTIES, EXAM_CHAPTERS, EXTRA_CHAPTER_IDS, LECTURE_CHAPTER_IDS, PRESET_EXAMS, PRESET_SPECS, availableProblems, availableQuestions,
  chapterTitle, difficultyLabel, examTotalPoints, generateExamSpec, isDifficulty, optionOrder, resolveExam, suggestDuration,
} from '../data/exams';
import type { CodeProblem, Difficulty, Exam, ExamSpec, TheoryItem } from '../data/exams';
import { LANGUAGES, isStarterCode, languageInfo, starterFor } from '../data/languages';
import type { ExamLanguage } from '../data/languages';
import { JudgeUnsupported, executeCode, healthCheck, judgeCode } from '../engine/api';
import type { JudgeVerdict } from '../engine/api';
import {
  EXAM_SESSION_KEY, chapterBreakdown, clearHistory, clearSession, createSession, formatClock, formatPoints, historyEntry, loadHistory, loadSession,
  outputsMatch, problemLanguage, problemScore, questionScore, recordHistory, resultIsFresh, saveSession, scoreProblem, theoryScore, totalScore,
} from '../engine/examGrading';
import type { ChapterScore, ExamHistoryEntry, ExamSession, ProblemResult, TestVerdict } from '../engine/examGrading';
import type { ThemeMode } from '../engine/types';
import { ExamClock, InsertGuard, TabLock, devtoolsLikelyOpen, hasExtendedScreen, sessionCode } from '../engine/proctoring';
import { SEB_QUIT_URL, isSafeExamBrowser } from '../engine/seb';

interface ExamModeProps {
  theme: ThemeMode;
  onExit: () => void;
  /** Đề soạn sẵn hiện ở phòng chờ (vd. mở từ link Lộ trình học); người học vẫn bấm Bắt đầu. */
  initialDraft?: ExamSpec | null;
}

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };

const fullscreenElement = () => document.fullscreenElement ?? (document as FsDoc).webkitFullscreenElement ?? null;

// Trong Safe Exam Browser cửa sổ đã bị khóa toàn màn hình (kiosk) và Fullscreen API thường không có,
// nên coi như luôn đang toàn màn hình và không theo dõi việc thoát toàn màn hình.
const IN_SEB = isSafeExamBrowser();
const inFullscreen = () => IN_SEB || !!fullscreenElement();

async function enterFullscreen(): Promise<boolean> {
  const el = document.documentElement as FsEl;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    else return false;
    // Chromium: giữ phím Esc để thoát thay vì nhấn một lần (giảm thoát nhầm).
    try { await (navigator as Navigator & { keyboard?: { lock: (k: string[]) => Promise<void> } }).keyboard?.lock(['Escape']); } catch { /* optional */ }
    return !!fullscreenElement();
  } catch { return false; }
}

async function leaveFullscreen() {
  try {
    if (!fullscreenElement()) return;
    if (document.exitFullscreen) await document.exitFullscreen();
    else await (document as FsDoc).webkitExitFullscreen?.();
  } catch { /* already left */ }
}


const FROM_JUDGE: Record<JudgeVerdict, TestVerdict> = {
  accepted: 'AC', wrong_answer: 'WA', time_limit_exceeded: 'TLE', runtime_error: 'RE', finished: 'WA',
};

// Backend chưa có /v1/judge: chạy từng test bằng /v1/runs như trước.
async function gradeOneByOne(problem: CodeProblem, code: string, onProgress?: (text: string) => void): Promise<ProblemResult> {
  const verdicts: TestVerdict[] = [];
  let message: string | undefined;
  for (let i = 0; i < problem.tests.length; i++) {
    const test = problem.tests[i];
    try {
      const res = await executeCode(code, test.input, 'run', 'gnu++17');
      if (!res.success && res.compilationError) {
        message = res.compilationError;
        while (verdicts.length < problem.tests.length) verdicts.push('CE');
        break;
      }
      if (res.timeLimitExceeded) verdicts.push('TLE');
      else if (!res.success) verdicts.push('RE');
      else verdicts.push(outputsMatch(res.stdout || '', test.output) ? 'AC' : 'WA');
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
      while (verdicts.length < problem.tests.length) verdicts.push('ERR');
      break;
    }
    onProgress?.(`${i + 1}/${problem.tests.length} test`);
  }
  return { code, verdicts, score: scoreProblem(problem, verdicts), message };
}

/** Chấm cả bài trong một request; tự chờ và thử lại khi máy chủ giới hạn, bận hoặc đang ngủ. */
async function gradeProblem(problem: CodeProblem, code: string, language: ExamLanguage, onProgress?: (text: string) => void): Promise<ProblemResult> {
  const graded = await gradeWith(problem, code, language, onProgress);
  return { ...graded, language };
}

async function gradeWith(problem: CodeProblem, code: string, language: ExamLanguage, onProgress?: (text: string) => void): Promise<ProblemResult> {
  try {
    const res = await judgeCode(code, problem.tests.map(t => ({ stdin: t.input, expected: t.output })), {
      language,
      onWait: (seconds, reason) => onProgress?.(seconds > 0 ? `${reason}, tự thử lại sau ${seconds} giây…` : `${reason}…`),
    });
    if (res.status === 'compile_error') {
      const verdicts = problem.tests.map((): TestVerdict => 'CE');
      return { code, verdicts, score: 0, message: res.error ?? 'Lỗi biên dịch.' };
    }
    const verdicts = res.tests.map(t => FROM_JUDGE[t.verdict]);
    const firstError = res.tests.find(t => t.verdict === 'runtime_error' && t.stderr.trim());
    return { code, verdicts, score: scoreProblem(problem, verdicts), message: firstError?.stderr.trim() || undefined };
  } catch (err) {
    if (err instanceof JudgeUnsupported) {
      if (language === 'cpp') return gradeOneByOne(problem, code, onProgress);
      return { code, verdicts: problem.tests.map((): TestVerdict => 'ERR'), score: 0, message: `Backend chưa hỗ trợ chấm ${languageInfo(language).label}.` };
    }
    const verdicts = problem.tests.map((): TestVerdict => 'ERR');
    return { code, verdicts, score: 0, message: err instanceof Error ? err.message : String(err) };
  }
}

export function ExamMode({ theme, onExit, initialDraft = null }: ExamModeProps) {
  const [session, setSession] = useState<ExamSession | null>(() => loadSession());
  const spec = session?.spec;
  const exam = useMemo(() => (spec ? resolveExam(spec) : null), [spec]);
  const proctored = !!exam?.proctored;
  const [startError, setStartError] = useState<string | null>(null);
  const [needFullscreen, setNeedFullscreen] = useState(() => {
    const s = loadSession();
    return !IN_SEB && !!s && !s.submittedAt && s.spec.proctored;
  });
  // Chỉ số bài lập trình đang mở; -1: trang lý thuyết (đề không có lý thuyết thì về bài 1).
  const [current, setCurrent] = useState(-1);
  const [now, setNow] = useState(Date.now());
  const [grading, setGrading] = useState<string | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [history, setHistory] = useState<ExamHistoryEntry[]>(() => loadHistory());
  // Phiên thi chỉ chạy ở một tab: tab mở sau bị khóa và không được ghi đè bài làm.
  const [lock, setLock] = useState<'owner' | 'checking' | 'locked'>(() => {
    const s = loadSession();
    return s && !s.submittedAt ? 'checking' : 'owner';
  });
  const [editorRevision, setEditorRevision] = useState(0);
  const guardsRef = useRef(new Map<string, InsertGuard>());

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const submittingRef = useRef(false);
  const lastViolationRef = useRef(0);
  // Đồng hồ thi chống chỉnh giờ máy (tạo lại cho mỗi phiên đang chạy).
  const clockRef = useRef<ExamClock | null>(null);

  const running = !!session && !!exam && !session.submittedAt;
  const owner = lock === 'owner';
  const watching = running && proctored && owner;

  useEffect(() => { if (session && owner) saveSession(session); }, [session, owner]);

  // Ghi lịch sử khi đã nộp và chấm xong (cập nhật lại nếu chấm lại).
  useEffect(() => {
    if (!session?.submittedAt || !exam || grading) return;
    setHistory(recordHistory(historyEntry(exam, session, examTotalPoints(exam))));
  }, [session, exam, grading]);

  const update = useCallback((fn: (s: ExamSession) => ExamSession) => {
    setSession(prev => (prev ? fn(prev) : prev));
  }, []);

  const submit = useCallback(async (reason: NonNullable<ExamSession['submitReason']>) => {
    const s = sessionRef.current;
    const ex = s && resolveExam(s.spec);
    if (!s || !ex || s.submittedAt || submittingRef.current) return;
    submittingRef.current = true;
    setConfirmSubmit(false);
    const results: Record<string, ProblemResult> = { ...s.results };
    for (const p of ex.problems) {
      const code = s.codes[p.id] ?? p.starterCode;
      const language = problemLanguage(s, p.id);
      if (isStarterCode(code)) {
        results[p.id] = { code, verdicts: p.tests.map(() => 'WA'), score: 0, message: 'Chưa làm bài.', language };
        continue;
      }
      const prev = results[p.id];
      if (resultIsFresh(prev, code, language) && !prev.verdicts.includes('ERR')) continue;
      setGrading(`Đang chấm ${p.title}…`);
      results[p.id] = await gradeProblem(p, code, language, text => setGrading(`Đang chấm ${p.title}: ${text}`));
    }
    setGrading(null);
    setSession(prev => prev && { ...prev, results, submittedAt: clockRef.current?.now ?? Date.now(), submitReason: reason });
    setNeedFullscreen(false);
    submittingRef.current = false;
    await leaveFullscreen();
  }, []);

  /** `force`: vi phạm độc lập (chỉnh giờ, sửa dữ liệu), không gộp với vi phạm vừa xảy ra. `patch`: thay đổi kèm theo. */
  const addViolation = useCallback((reason: string, { force = false, patch = {} }: { force?: boolean; patch?: Partial<ExamSession> } = {}) => {
    const s = sessionRef.current;
    if (!s || s.submittedAt || !s.spec.proctored || submittingRef.current) return;
    const t = Date.now();
    if (!force && t - lastViolationRef.current < 1500) return; // blur + visibilitychange cùng lúc chỉ tính 1 lần
    lastViolationRef.current = t;
    const violations = [...s.violations, { at: clockRef.current?.now ?? t, reason }];
    const next = { ...s, ...patch, violations };
    sessionRef.current = next;
    setSession(next);
    const max = s.spec.maxViolations || 3;
    if (violations.length >= max) {
      setWarning(`Vi phạm ${violations.length}/${max}: ${reason}. Bài thi được nộp tự động.`);
      void submit('violations');
    } else {
      setWarning(`Cảnh báo vi phạm ${violations.length}/${max}: ${reason}. Đủ ${max} lần bài sẽ tự động nộp.`);
    }
  }, [submit]);

  // Tiếp tục phiên thi có giám sát sau khi tải lại trang: tính là rời trang thi.
  const resumedRef = useRef(false);
  useEffect(() => {
    if (resumedRef.current || !owner) return;
    resumedRef.current = true;
    if (!session || session.submittedAt) return;
    if (session.tampered) {
      // Phiên thi bị sửa ngoài ứng dụng: thi có giám sát thì nộp ngay, luyện tập thì chỉ đánh dấu kết quả.
      if (session.spec.proctored) {
        setWarning('Dữ liệu bài thi đã bị chỉnh sửa ngoài ứng dụng. Bài thi được nộp ngay và kết quả không được xác nhận.');
        void submit('tampered');
      }
      return;
    }
    if (session.spec.proctored && !inFullscreen()) addViolation('Tải lại hoặc rời trang thi');
  }, [owner]); // eslint-disable-line react-hooks/exhaustive-deps

  const addViolationRef = useRef(addViolation);
  addViolationRef.current = addViolation;
  useEffect(() => {
    if (!running) return;
    const tabLock = new TabLock();
    tabLock.acquire({
      onOwned: () => setLock('owner'),
      onLocked: () => setLock('locked'),
      onIntruder: () => addViolationRef.current('Mở bài thi ở một tab khác'),
    });
    return () => tabLock.release();
  }, [running]);

  // Đồng hồ + tự nộp khi hết giờ. Giờ máy bị chỉnh lùi (lúc đang thi hoặc lúc trang đóng) được bù lại
  // và tính vi phạm khi thi có giám sát, nên không thể kéo dài thời gian làm bài.
  useEffect(() => {
    if (!running || !owner) return;
    const first = sessionRef.current;
    const clock = new ExamClock(first?.clockOffset ?? 0);
    clockRef.current = clock;
    const onRewind = (ms: number) => {
      const patch = { clockOffset: clock.offset, lastSeenAt: clock.now };
      const reason = `Đồng hồ máy tính bị chỉnh lùi khoảng ${Math.round(ms / 1000)} giây`;
      if (sessionRef.current?.spec.proctored) addViolationRef.current(reason, { force: true, patch });
      else update(s => ({ ...s, ...patch }));
    };
    const behind = clock.catchUp(first?.lastSeenAt);
    if (behind) onRewind(behind);
    const id = window.setInterval(() => {
      const rewound = clock.tick();
      if (rewound) onRewind(rewound);
      const t = clock.now;
      setNow(t);
      const s = sessionRef.current;
      if (!s) return;
      if (t >= s.endsAt) { void submit('timeout'); return; }
      if (t - (s.lastSeenAt ?? 0) >= 5000) update(prev => ({ ...prev, lastSeenAt: Math.max(prev.lastSeenAt ?? 0, t) }));
    }, 500);
    return () => { window.clearInterval(id); if (clockRef.current === clock) clockRef.current = null; };
  }, [running, owner, submit, update]);

  // Giám sát (chỉ khi thi có giám sát): thoát toàn màn hình, chuyển tab, rời cửa sổ, phím tắt, dán, chuột phải.
  useEffect(() => {
    if (!watching) return;
    const onFs = () => {
      if (!inFullscreen() && !submittingRef.current) {
        setNeedFullscreen(true);
        addViolation('Thoát chế độ toàn màn hình');
      }
    };
    const onVisibility = () => { if (document.hidden) addViolation('Chuyển tab hoặc thu nhỏ cửa sổ'); };
    const onBlur = () => addViolation('Rời khỏi cửa sổ làm bài');
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const blocked = k === 'f12' || (mod && e.shiftKey && ['i', 'j', 'c'].includes(k)) || (mod && e.altKey && ['i', 'j', 'c'].includes(k)) ||
        (mod && ['u', 'p', 's', 'o'].includes(k));
      if (blocked) { e.preventDefault(); e.stopPropagation(); setWarning('Phím tắt này bị khóa trong khi thi.'); }
      // Phím chụp màn hình của macOS thường bị hệ điều hành giữ lại; bắt được thì vẫn tính.
      if (e.metaKey && e.shiftKey && ['3', '4', '5'].includes(k)) addViolation('Dùng phím tắt chụp màn hình');
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.key === 'PrintScreen') addViolation('Nhấn phím chụp màn hình (PrintScreen)'); };
    const block = (e: Event) => { e.preventDefault(); e.stopPropagation(); setWarning('Không được dán hoặc kéo thả nội dung trong khi thi.'); };
    const noCopy = (e: Event) => { e.preventDefault(); e.stopPropagation(); setWarning('Không được sao chép hoặc cắt nội dung trong khi thi.'); };
    // Con trỏ rời khỏi trang thi (sang màn hình khác) quá 3 giây.
    let leaveTimer: number | undefined;
    const onLeave = () => { window.clearTimeout(leaveTimer); leaveTimer = window.setTimeout(() => addViolation('Con trỏ chuột rời khỏi màn hình thi quá 3 giây'), 3000); };
    const onEnter = () => window.clearTimeout(leaveTimer);
    // DevTools gắn vào cửa sổ và màn hình phụ: kiểm tra định kỳ, mỗi lần xuất hiện tính một vi phạm.
    const baseRatio = window.devicePixelRatio || 1;
    let devtoolsHits = 0, devtoolsFlagged = false, screenFlagged = hasExtendedScreen(window.screen);
    const probe = window.setInterval(() => {
      const open = !IN_SEB && !!fullscreenElement() && devtoolsLikelyOpen(window, baseRatio);   // SEB không có DevTools
      devtoolsHits = open ? devtoolsHits + 1 : 0;
      if (!open) devtoolsFlagged = false;
      if (devtoolsHits >= 2 && !devtoolsFlagged) { devtoolsFlagged = true; addViolation('Mở công cụ nhà phát triển (DevTools)'); }
      const extended = hasExtendedScreen(window.screen);
      if (extended && !screenFlagged) addViolation('Kết nối thêm màn hình phụ');
      screenFlagged = extended;
    }, 1000);
    const noMenu = (e: Event) => e.preventDefault();
    // Kéo chữ (đề bài, code) ra ứng dụng khác.
    const noDrag = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    // localStorage của phiên thi bị sửa từ ngoài trang (DevTools, tiện ích, tab khác): ghi nhận và đánh dấu.
    // Bản trong bộ nhớ sẽ được lưu đè lại ngay sau đó.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== EXAM_SESSION_KEY && e.key !== null) return;
      addViolation('Dữ liệu bài thi bị sửa từ bên ngoài trang thi', { force: true, patch: { tampered: true } });
    };
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('paste', block, true);
    window.addEventListener('copy', noCopy, true);
    window.addEventListener('cut', noCopy, true);
    document.documentElement.addEventListener('mouseleave', onLeave);
    document.documentElement.addEventListener('mouseenter', onEnter);
    window.addEventListener('drop', block, true);
    window.addEventListener('contextmenu', noMenu, true);
    window.addEventListener('dragstart', noDrag, true);
    window.addEventListener('storage', onStorage);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('paste', block, true);
      window.removeEventListener('copy', noCopy, true);
      window.removeEventListener('cut', noCopy, true);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      document.documentElement.removeEventListener('mouseenter', onEnter);
      window.clearTimeout(leaveTimer);
      window.clearInterval(probe);
      window.removeEventListener('drop', block, true);
      window.removeEventListener('contextmenu', noMenu, true);
      window.removeEventListener('dragstart', noDrag, true);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [watching, addViolation]);

  // Ở ngoài toàn màn hình: cứ mỗi 15 giây chưa quay lại thì thêm một vi phạm.
  useEffect(() => {
    if (!watching || !needFullscreen) return;
    const id = window.setInterval(() => addViolation('Chưa quay lại toàn màn hình sau 15 giây'), 15_000);
    return () => window.clearInterval(id);
  }, [watching, needFullscreen, addViolation]);

  useEffect(() => {
    if (!warning) return;
    const id = window.setTimeout(() => setWarning(null), 6000);
    return () => window.clearTimeout(id);
  }, [warning]);

  const start = async (nextSpec: ExamSpec) => {
    setStartError(null);
    if (!resolveExam(nextSpec)) {
      setStartError('Đề này không còn bài nào trong ngân hàng.');
      return;
    }
    if (nextSpec.proctored && hasExtendedScreen(window.screen)) {
      setStartError('Máy đang dùng nhiều màn hình. Hãy ngắt màn hình phụ (hoặc chuyển sang chế độ chỉ một màn hình) rồi bắt đầu lại.');
      return;
    }
    if (nextSpec.proctored && !IN_SEB) {
      const ok = await enterFullscreen();
      if (!ok) {
        setStartError('Trình duyệt không cho phép bật toàn màn hình nên chưa thể bắt đầu bài thi có giám sát. Hãy dùng Chrome/Edge/Firefox trên máy tính và cho phép toàn màn hình, hoặc chọn chế độ Luyện tập.');
        return;
      }
      lastViolationRef.current = Date.now(); // bỏ qua blur do hộp thoại toàn màn hình
    }
    const otherTab = await new Promise<boolean>(resolve => {
      const probe = new TabLock();
      probe.acquire({ onOwned: () => { probe.release(); resolve(false); }, onLocked: () => { probe.release(); resolve(true); }, onIntruder: () => {} });
    });
    if (otherTab) {
      await leaveFullscreen();
      setStartError('Đang có một bài thi chạy ở tab khác. Hãy làm tiếp ở tab đó hoặc đóng nó trước.');
      return;
    }
    // Đánh thức backend (Render free ngủ sau 15 phút) trong lúc thí sinh đọc đề.
    void healthCheck().catch(() => {});
    guardsRef.current.clear();
    setLock('owner');
    clockRef.current = null;
    const s = createSession(nextSpec);
    sessionRef.current = s;
    setSession(s);
    setCurrent(-1);
    setNow(Date.now());
    setWarning(null);
    setNeedFullscreen(false);
  };

  const backToFullscreen = async () => {
    lastViolationRef.current = Date.now();
    if (IN_SEB) { setNeedFullscreen(false); return; }
    if (await enterFullscreen()) setNeedFullscreen(false);
  };

  const resetAll = () => { clearSession(); setSession(null); setCurrent(-1); setWarning(null); };

  const regrade = async () => {
    const s = sessionRef.current;
    if (!s || !exam) return;
    const results = { ...s.results };
    for (const p of exam.problems) {
      const code = s.codes[p.id] ?? p.starterCode;
      if (isStarterCode(code) || !results[p.id]?.verdicts.includes('ERR')) continue;
      setGrading(`Đang chấm lại ${p.title}…`);
      results[p.id] = await gradeProblem(p, code, problemLanguage(s, p.id), text => setGrading(`Đang chấm lại ${p.title}: ${text}`));
    }
    setGrading(null);
    setSession(prev => prev && { ...prev, results });
  };

  const shell = 'fixed inset-0 z-[100] flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]';

  if (running && lock !== 'owner') {
    return (
      <div className={`${shell} items-center justify-center p-4`} role="dialog" aria-label="Phiên thi">
        {lock === 'checking'
          ? <p className="flex items-center gap-2"><LoaderCircle className="animate-spin" /> Đang kiểm tra phiên thi…</p>
          : <div className="max-w-md rounded-lg border border-red-500/50 bg-[var(--bg-panel)] p-6 flex flex-col gap-4 text-center">
              <ShieldAlert size={40} className="mx-auto text-red-500" />
              <h3 className="text-lg font-bold">Bài thi đang mở ở tab khác</h3>
              <p className="text-sm text-[var(--text-secondary)]">Mỗi bài thi chỉ được làm trong một tab. Việc mở thêm tab đã được ghi nhận là vi phạm ở tab đang thi. Hãy đóng tab này.</p>
              <button onClick={onExit} className="px-4 py-2 rounded border border-[var(--border)]">Quay về CodeLens</button>
            </div>}
      </div>
    );
  }

  // ---------- Chọn / tạo đề ----------
  if (!session || !exam) {
    return (
      <div className={`${shell} overflow-auto`} role="dialog" aria-label="Chọn đề thi">
        <ExamLobby initialDraft={initialDraft} onStart={start} onExit={onExit} startError={startError} history={history}
          onClearHistory={() => { clearHistory(); setHistory([]); }} />
      </div>
    );
  }

  // ---------- Kết quả ----------
  if (session.submittedAt) {
    return (
      <div className={`${shell} overflow-auto`} role="dialog" aria-label="Kết quả bài thi">
        <ResultsView exam={exam} session={session} grading={grading} onRegrade={regrade} startError={startError}
          onRetake={() => { void start(session.spec); }} onNew={resetAll} onExit={() => { if (!grading) onExit(); }} />
      </div>
    );
  }

  // ---------- Đang làm bài ----------
  const hasTheory = exam.questions.length > 0;
  const onTheory = hasTheory && (current < 0 || exam.problems.length === 0);
  const index = Math.max(0, Math.min(current, exam.problems.length - 1));
  const problem = onTheory ? undefined : exam.problems[index];
  const remaining = session.endsAt - now;
  const touchedCount = exam.problems.filter(p => !isStarterCode(session.codes[p.id] ?? p.starterCode)).length;
  const answeredCount = exam.questions.filter(q => session.answers?.[q.id] !== undefined).length;
  const chooseAnswer = (q: TheoryItem, option: number) => update(s => ({ ...s, answers: { ...s.answers, [q.id]: option } }));
  const jumpToQuestion = (id: string) => {
    setCurrent(-1);
    window.setTimeout(() => document.getElementById(`theory-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
  };
  const flags = new Set(session.flags);
  const changeCode = (p: CodeProblem, i: number, code: string) => {
    if (proctored) {
      let guard = guardsRef.current.get(p.id);
      if (!guard) { guard = new InsertGuard(sessionRef.current?.codes[p.id] ?? p.starterCode); guardsRef.current.set(p.id, guard); }
      const inserted = guard.check(code);
      if (inserted > 0) {
        const kept = guard.accepted;
        update(s => ({ ...s, codes: { ...s.codes, [p.id]: kept } }));
        setEditorRevision(r => r + 1); // dựng lại editor với code trước lần chèn
        addViolation(`Chèn một khối ${inserted} ký tự vào bài ${i + 1} (nghi dán code từ nguồn ngoài) — đã hoàn tác`);
        return;
      }
    }
    update(s => ({ ...s, codes: { ...s.codes, [p.id]: code } }));
  };
  // Đổi ngôn ngữ thay code bằng khung mẫu của ngôn ngữ mới (ProblemView hỏi lại trước nếu đã viết code).
  // Không phải thao tác gõ phím nên đặt lại InsertGuard, tránh bị tính là dán code.
  const changeLanguage = (p: CodeProblem, language: ExamLanguage) => {
    const code = starterFor(language);
    guardsRef.current.set(p.id, new InsertGuard(code));
    update(s => ({ ...s, codes: { ...s.codes, [p.id]: code }, langs: { ...s.langs, [p.id]: language } }));
    setEditorRevision(r => r + 1);
  };
  const toggleFlag = (id: string) => update(s => ({ ...s, flags: s.flags.includes(id) ? s.flags.filter(x => x !== id) : [...s.flags, id] }));

  return (
    <div className={shell} role="dialog" aria-label={`Đang thi: ${exam.title}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-[var(--border)] bg-[var(--bg-panel)]">
        <strong className="truncate">{exam.title}</strong>
        <div className="flex items-center gap-4 text-sm">
          <span className={`flex items-center gap-1 font-mono text-lg ${remaining < 5 * 60_000 ? 'text-red-500 animate-pulse' : ''}`} aria-label="Thời gian còn lại">
            <Clock size={18} /> {formatClock(remaining)}
          </span>
          {proctored
            ? <span className={`flex items-center gap-1 ${session.violations.length ? 'text-red-500' : 'text-[var(--text-secondary)]'}`}>
                <ShieldAlert size={16} /> Vi phạm {session.violations.length}/{exam.maxViolations}
              </span>
            : <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/15 text-blue-500"><BookOpen size={14} /> Luyện tập</span>}
          <button onClick={() => setConfirmSubmit(true)} disabled={!!grading} className="flex items-center gap-1 px-3 py-1.5 rounded bg-green-600 text-white hover:bg-green-700 disabled:opacity-50">
            <Send size={16} /> Nộp bài
          </button>
        </div>
      </header>

      {warning && <div role="alert" className="px-4 py-2 bg-red-500/15 text-red-500 text-sm flex items-center gap-2"><TriangleAlert size={16} /> {warning}</div>}

      <div className={`flex-1 flex flex-col md:flex-row min-h-0 ${needFullscreen || grading ? 'blur-sm pointer-events-none select-none' : ''}`} aria-hidden={needFullscreen || !!grading}>
        <nav className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-[var(--border)] bg-[var(--bg-secondary)] p-3 flex flex-col gap-2 overflow-auto text-sm" aria-label="Danh sách bài">
          {hasTheory && (
            <>
              <button onClick={() => setCurrent(-1)} aria-current={onTheory}
                className={`text-left font-semibold px-2 py-1.5 rounded border ${onTheory ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]' : 'border-[var(--border)]'} bg-[var(--bg-panel)]`}>
                Lý thuyết ({answeredCount}/{exam.questions.length} đã trả lời)
              </button>
              <div className="grid grid-cols-6 gap-1" aria-label="Câu lý thuyết">
                {exam.questions.map((q, i) => {
                  const done = session.answers?.[q.id] !== undefined;
                  return (
                    <button key={q.id} onClick={() => jumpToQuestion(q.id)} aria-label={`Câu ${i + 1}${done ? ' (đã trả lời)' : ''}`}
                      className={`relative h-7 rounded border text-xs ${done ? 'bg-[var(--accent)] text-white border-[var(--accent)]' : 'bg-[var(--bg-panel)] border-[var(--border)]'}`}>
                      {i + 1}
                      {flags.has(q.id) && <Flag size={9} className="absolute -top-1 -right-1 text-orange-500 fill-orange-500" aria-label="đã đánh dấu" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {exam.problems.length > 0 && <p className="font-semibold">Bài lập trình ({touchedCount}/{exam.problems.length} đã viết)</p>}
          <div className="flex md:flex-col gap-1.5 overflow-x-auto">
            {exam.problems.map((p, i) => {
              const touched = !isStarterCode(session.codes[p.id] ?? p.starterCode);
              const active = !onTheory && index === i;
              return (
                <button key={p.id} onClick={() => setCurrent(i)} aria-current={active} title={`${p.chapter} · ${chapterTitle(p.chapter)} · ${difficultyLabel(p.difficulty)}`}
                  className={`relative px-2 py-1.5 rounded border text-left text-xs whitespace-nowrap md:whitespace-normal ${active ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]' : 'border-[var(--border)]'} ${touched ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-panel)]'}`}>
                  Bài {i + 1}. {p.title}
                  {flags.has(p.id) && <Flag size={10} className="absolute -top-1 -right-1 text-orange-500 fill-orange-500" aria-label="đã đánh dấu" />}
                </button>
              );
            })}
          </div>
          {flags.size > 0 && <p className="text-xs text-orange-500 flex items-center gap-1"><Flag size={12} /> {flags.size} mục đánh dấu xem lại</p>}
        </nav>

        <main className="flex-1 min-h-0 overflow-auto">
          {onTheory || !problem ? (
            <TheoryView questions={exam.questions} seed={session.startedAt} answers={session.answers ?? {}} onAnswer={chooseAnswer}
              flags={flags} onToggleFlag={toggleFlag} />
          ) : (
          <ProblemView key={problem.id} problem={problem} index={index} theme={theme}
            flagged={flags.has(problem.id)} onToggleFlag={() => toggleFlag(problem.id)}
            code={session.codes[problem.id] ?? problem.starterCode}
            language={problemLanguage(session, problem.id)} onLanguageChange={language => changeLanguage(problem, language)}
            editorRevision={editorRevision} onChange={code => changeCode(problem, index, code)} />
          )}
        </main>
      </div>

      {proctored && <Watermark code={sessionCode(session.spec.id, session.startedAt)} at={now} theme={theme} />}

      {needFullscreen && !grading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4" role="alertdialog" aria-label="Yêu cầu toàn màn hình">
          <div className="max-w-md w-full rounded-lg bg-[var(--bg-panel)] border border-red-500/50 p-6 flex flex-col gap-4 text-center">
            <ShieldAlert size={40} className="mx-auto text-red-500" />
            <h3 className="text-lg font-bold">Bạn đã rời chế độ toàn màn hình</h3>
            <p className="text-sm text-[var(--text-secondary)]">Đã ghi nhận vi phạm {session.violations.length}/{exam.maxViolations}. Đồng hồ vẫn đang chạy. Quay lại toàn màn hình để tiếp tục làm bài.</p>
            <button onClick={backToFullscreen} className="flex items-center justify-center gap-2 px-4 py-2 rounded bg-[var(--accent)] text-white font-medium">
              <Maximize size={16} /> Quay lại toàn màn hình
            </button>
          </div>
        </div>
      )}

      {grading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-4" role="status">
          <div className="rounded-lg bg-[var(--bg-panel)] p-6 flex items-center gap-3"><LoaderCircle className="animate-spin" /> {grading}</div>
        </div>
      )}

      {confirmSubmit && !grading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-4" role="alertdialog" aria-label="Xác nhận nộp bài">
          <div className="max-w-md w-full rounded-lg bg-[var(--bg-panel)] border border-[var(--border)] p-6 flex flex-col gap-4">
            <h3 className="text-lg font-bold">Nộp bài?</h3>
            <p className="text-sm text-[var(--text-secondary)]">
              {hasTheory && <>Đã trả lời {answeredCount}/{exam.questions.length} câu lý thuyết. </>}
              {exam.problems.length > 0 && <>Đã viết {touchedCount}/{exam.problems.length} bài. Bài lập trình sẽ được chấm bằng toàn bộ test (kể cả test ẩn). </>}
              Sau khi nộp không sửa được nữa.
            </p>
            {flags.size > 0 && (
              <p className="text-sm text-orange-500 flex items-center gap-2"><Flag size={14} /> Còn {flags.size} mục bạn đánh dấu xem lại.</p>
            )}
            <div className="flex justify-end gap-3">
              <button onClick={() => setConfirmSubmit(false)} className="px-4 py-2 rounded border border-[var(--border)]">Tiếp tục làm</button>
              <button onClick={() => submit('manual')} className="px-4 py-2 rounded bg-green-600 text-white">Nộp bài</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ======================= Sảnh chọn đề =======================

interface BuilderPrefs {
  chapters: string[];
  difficulties: Difficulty[];
  problemCount: number;
  questionCount: number;
  proctored: boolean;
  durationMinutes: number | null; // null: dùng thời gian gợi ý
  maxViolations: number;
}

const PREFS_KEY = 'codelens.exam-builder.v2';
const VIOLATION_CHOICES = [1, 2, 3, 5];
const ALL_DIFFICULTIES = DIFFICULTIES.map(d => d.id);
const DEFAULT_PREFS: BuilderPrefs = {
  chapters: EXAM_CHAPTERS.map(c => c.id), difficulties: ALL_DIFFICULTIES, problemCount: 3, questionCount: 10, proctored: true, durationMinutes: null, maxViolations: 3,
};

function loadPrefs(): BuilderPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<BuilderPrefs>;
    return {
      chapters: Array.isArray(p.chapters) ? p.chapters.filter(id => EXAM_CHAPTERS.some(c => c.id === id)) : DEFAULT_PREFS.chapters,
      difficulties: Array.isArray(p.difficulties) ? p.difficulties.filter(isDifficulty) : DEFAULT_PREFS.difficulties,
      problemCount: typeof p.problemCount === 'number' ? p.problemCount : DEFAULT_PREFS.problemCount,
      questionCount: typeof p.questionCount === 'number' ? p.questionCount : DEFAULT_PREFS.questionCount,
      proctored: typeof p.proctored === 'boolean' ? p.proctored : DEFAULT_PREFS.proctored,
      durationMinutes: typeof p.durationMinutes === 'number' ? p.durationMinutes : null,
      maxViolations: typeof p.maxViolations === 'number' && VIOLATION_CHOICES.includes(p.maxViolations) ? p.maxViolations : DEFAULT_PREFS.maxViolations,
    };
  } catch { return DEFAULT_PREFS; }
}

function savePrefs(p: BuilderPrefs) {
  try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* optional */ }
}

const CHAPTER_GROUPS: { label: string; ids: string[] }[] = [
  { label: 'Tất cả', ids: EXAM_CHAPTERS.map(c => c.id) },
  { label: 'Bài giảng (L1–L9)', ids: LECTURE_CHAPTER_IDS },
  { label: 'Giữa kỳ (L1–L5)', ids: ['L1', 'L2', 'L3.1', 'L3.2', 'L4', 'L5'] },
  { label: 'Cuối kỳ (L6–L9)', ids: ['L6', 'L7', 'L8', 'L9'] },
  { label: 'Mở rộng', ids: EXTRA_CHAPTER_IDS },
  { label: 'Bỏ chọn', ids: [] },
];

const CHAPTER_SECTIONS = [
  { label: 'Theo bài giảng', chapters: EXAM_CHAPTERS.filter(c => !c.extra) },
  { label: 'Mở rộng (ngoài bài giảng)', chapters: EXAM_CHAPTERS.filter(c => c.extra) },
];

const clampInt = (v: string, min: number, max: number) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

function ExamLobby({ initialDraft, onStart, onExit, startError, history, onClearHistory }: {
  initialDraft: ExamSpec | null; onStart: (spec: ExamSpec) => void; onExit: () => void; startError: string | null;
  history: ExamHistoryEntry[]; onClearHistory: () => void;
}) {
  const [prefs, setPrefs] = useState<BuilderPrefs>(() => loadPrefs());
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExamSpec | null>(initialDraft);
  const draftExam = useMemo(() => (draft ? resolveExam(draft) : null), [draft]);

  const change = (patch: Partial<BuilderPrefs>) => {
    setPrefs(prev => { const next = { ...prev, ...patch }; savePrefs(next); return next; });
    setDraft(null);
  };

  const levels = prefs.difficulties;
  const avail = levels.length ? availableProblems(prefs.chapters, levels) : 0;
  const count = Math.min(prefs.problemCount, avail);
  const availQ = levels.length ? availableQuestions(prefs.chapters, levels) : 0;
  const qCount = Math.min(prefs.questionCount, availQ);
  const suggested = suggestDuration(count, qCount);
  const duration = prefs.durationMinutes ?? suggested;
  const canGenerate = prefs.chapters.length > 0 && levels.length > 0 && count + qCount > 0;
  const theoryChapters = EXAM_CHAPTERS.filter(c => availableQuestions([c.id]) > 0).map(c => c.id);

  const generate = () => {
    if (!canGenerate) return;
    setDraft(generateExamSpec({
      chapters: prefs.chapters, difficulties: levels, problemCount: count, questionCount: qCount, durationMinutes: duration,
      proctored: prefs.proctored, maxViolations: prefs.maxViolations,
    }));
  };

  const toggleChapter = (id: string) => change({
    chapters: prefs.chapters.includes(id) ? prefs.chapters.filter(c => c !== id) : [...prefs.chapters, id],
  });

  const toggleDifficulty = (d: Difficulty) => change({
    difficulties: ALL_DIFFICULTIES.filter(x => (x === d ? !levels.includes(d) : levels.includes(x))),
  });

  // Thống kê theo chương gộp từ lịch sử.
  const chapterStats = useMemo(() => {
    const map = new Map<string, { got: number; max: number }>();
    for (const h of history) for (const c of h.byChapter) {
      const row = map.get(c.chapter) ?? { got: 0, max: 0 };
      row.got += c.got; row.max += c.max;
      map.set(c.chapter, row);
    }
    return EXAM_CHAPTERS.flatMap(c => {
      const row = map.get(c.id);
      return row && row.max > 0 ? [{ chapter: c.id, got: row.got, max: row.max }] : [];
    });
  }, [history]);

  const card = 'rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-5 flex flex-col gap-4';
  const input = 'w-24 px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--bg-primary)]';

  return (
    <div className="max-w-5xl w-full mx-auto p-4 md:p-8 flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="text-[var(--accent)]" /> Làm bài thi</h2>
        <button onClick={onExit} className="flex items-center gap-1 px-3 py-2 rounded border border-[var(--border)] hover:bg-[var(--bg-secondary)] text-sm">
          <ArrowLeft size={16} /> Quay về CodeLens
        </button>
      </div>

      {IN_SEB && <SebNotice />}

      {startError && <p role="alert" className="p-3 rounded bg-red-500/15 text-red-500 text-sm">{startError}</p>}

      {/* ---- Tạo đề theo chương ---- */}
      <section className={card} aria-label="Tạo đề theo chương">
        <h3 className="text-lg font-semibold flex items-center gap-2"><Sparkles size={18} className="text-[var(--accent)]" /> Tạo đề theo chương</h3>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium mr-1">Chọn chương:</span>
            {CHAPTER_GROUPS.map(g => (
              <button key={g.label} onClick={() => change({ chapters: g.ids })}
                className="px-2.5 py-1 rounded-full border border-[var(--border)] hover:bg-[var(--bg-secondary)] text-xs">{g.label}</button>
            ))}
          </div>
          {CHAPTER_SECTIONS.map(section => (
            <div key={section.label} className="flex flex-col gap-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-secondary)]">{section.label}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {section.chapters.map(c => {
                  const on = prefs.chapters.includes(c.id);
                  const total = availableProblems([c.id]);
                  const matched = levels.length ? availableProblems([c.id], levels) : 0;
                  const theory = availableQuestions([c.id]);
                  return (
                    <label key={c.id} className={`flex items-start gap-2 p-2.5 rounded border cursor-pointer text-sm ${on ? 'border-[var(--accent)] bg-[var(--accent)]/10' : 'border-[var(--border)] hover:bg-[var(--bg-secondary)]'}`}>
                      <input type="checkbox" checked={on} onChange={() => toggleChapter(c.id)} className="mt-0.5 accent-[var(--accent)]" />
                      <span className="flex flex-col">
                        <span><strong>{c.id}</strong> · {c.title}</span>
                        <span className="text-xs text-[var(--text-secondary)]">
                          {matched === total ? `${total} bài` : `${matched}/${total} bài đúng độ khó đã chọn`}
                          {theory > 0 && ` · ${theory} câu lý thuyết`}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Độ khó">
          <span className="font-medium mr-1">Độ khó:</span>
          {DIFFICULTIES.map(d => {
            const on = levels.includes(d.id);
            return (
              <button key={d.id} onClick={() => toggleDifficulty(d.id)} aria-pressed={on}
                className={`px-3 py-1 rounded-full border text-xs ${on ? 'border-[var(--accent)] bg-[var(--accent)]/10 font-medium' : 'border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'}`}>
                {d.label} <span className="text-[var(--text-secondary)]">({availableProblems(prefs.chapters, [d.id])})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
          <label className="flex flex-col gap-1">
            <span>Số bài lập trình <span className="text-[var(--text-secondary)]">(tối đa {avail})</span></span>
            <input type="number" min={0} max={avail} value={count} className={input} aria-label="Số bài lập trình"
              onChange={e => change({ problemCount: clampInt(e.target.value, 0, avail) })} />
          </label>
          <label className="flex flex-col gap-1">
            <span>Số câu lý thuyết <span className="text-[var(--text-secondary)]">(tối đa {availQ})</span></span>
            <input type="number" min={0} max={availQ} value={qCount} className={input} aria-label="Số câu lý thuyết" disabled={availQ === 0}
              onChange={e => change({ questionCount: clampInt(e.target.value, 0, availQ) })} />
            {availQ === 0 && <span className="text-xs text-[var(--text-secondary)]">Hiện có câu lý thuyết cho {theoryChapters.join(', ')}.</span>}
          </label>
          <label className="flex flex-col gap-1">
            <span>Thời gian (phút)</span>
            <span className="flex items-center gap-2">
              <input type="number" min={1} max={300} value={duration} className={input}
                onChange={e => change({ durationMinutes: clampInt(e.target.value, 1, 300) })} />
              {prefs.durationMinutes !== null && prefs.durationMinutes !== suggested && (
                <button onClick={() => change({ durationMinutes: null })} className="text-xs underline text-[var(--accent)]">Dùng gợi ý ({suggested})</button>
              )}
            </span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 text-sm" role="radiogroup" aria-label="Chế độ">
          {[
            { v: true, title: 'Thi có giám sát', desc: 'Toàn màn hình, tính vi phạm, cấm dán code.', icon: <ShieldAlert size={16} /> },
            { v: false, title: 'Luyện tập', desc: 'Không giám sát, không tính vi phạm — vẫn có giờ và chấm test ẩn khi nộp.', icon: <BookOpen size={16} /> },
          ].map(m => (
            <label key={m.title} className={`flex-1 flex items-start gap-2 p-3 rounded border cursor-pointer ${prefs.proctored === m.v ? 'border-[var(--accent)] bg-[var(--accent)]/10' : 'border-[var(--border)]'}`}>
              <input type="radio" name="exam-mode" checked={prefs.proctored === m.v} onChange={() => change({ proctored: m.v })} className="mt-0.5 accent-[var(--accent)]" />
              <span className="flex flex-col"><span className="font-medium flex items-center gap-1">{m.icon} {m.title}</span>
                <span className="text-xs text-[var(--text-secondary)]">{m.desc}</span></span>
            </label>
          ))}
        </div>

        {prefs.proctored && (
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <ShieldAlert size={16} className="text-yellow-500" /> Tự động nộp bài khi vi phạm
            <select value={prefs.maxViolations} onChange={e => change({ maxViolations: Number(e.target.value) })}
              className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--bg-primary)]">
              {VIOLATION_CHOICES.map(n => <option key={n} value={n}>{n === 1 ? '1 lần (nghiêm ngặt nhất)' : `${n} lần`}</option>)}
            </select>
          </label>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button onClick={generate} disabled={!canGenerate}
            className="flex items-center gap-2 px-4 py-2 rounded bg-[var(--accent)] text-white font-medium hover:opacity-90 disabled:opacity-40">
            <Dices size={16} /> {draft ? 'Đổi đề khác' : 'Tạo đề'}
          </button>
          {!canGenerate && (
            <span className="text-xs text-[var(--text-secondary)]">
              {prefs.chapters.length === 0 ? 'Chọn ít nhất một chương.'
                : levels.length === 0 ? 'Chọn ít nhất một độ khó.'
                  : 'Chọn ít nhất 1 bài lập trình hoặc 1 câu lý thuyết (các chương và độ khó đã chọn có thể chưa có).'}
            </span>
          )}
        </div>

        {draft && draftExam && (
          <div className="rounded-lg border border-[var(--accent)]/50 bg-[var(--accent)]/5 p-4 flex flex-col gap-3 text-sm" aria-label="Đề vừa tạo">
            <div className="flex flex-wrap justify-between gap-2">
              <strong>{draftExam.title}</strong>
              <span className="text-[var(--text-secondary)] flex items-center gap-3">
                <span className="flex items-center gap-1"><Clock size={14} /> {draftExam.durationMinutes} phút</span>
                {draftExam.questions.length > 0 && <span>{draftExam.questions.length} câu lý thuyết · mỗi câu {formatPoints(draftExam.questions[0].points)} điểm</span>}
                {draftExam.problems.length > 0 && <span>{draftExam.problems.length} bài · mỗi bài {formatPoints(draftExam.problems[0].points)} điểm</span>}
              </span>
            </div>
            {draftExam.questions.length > 0 && (
              <p>Lý thuyết: {[...new Set(draftExam.questions.map(q => q.chapter))].map(ch =>
                `${draftExam.questions.filter(q => q.chapter === ch).length} câu ${ch} (${chapterTitle(ch)})`).join(', ')} — trắc nghiệm 4 lựa chọn.</p>
            )}
            <ol className="list-decimal pl-5 flex flex-col gap-0.5">
              {draftExam.problems.map(p => (
                <li key={p.id}>{p.title} <DifficultyBadge level={p.difficulty} /> <span className="text-xs text-[var(--text-secondary)]">— {p.chapter} {chapterTitle(p.chapter)}</span></li>
              ))}
            </ol>
            {count < prefs.problemCount && (
              <p className="text-xs text-orange-500">Các chương và độ khó đã chọn chỉ có {avail} bài nên đề được rút gọn.</p>
            )}
            {qCount < prefs.questionCount && availQ > 0 && (
              <p className="text-xs text-orange-500">Các chương và độ khó đã chọn chỉ có {availQ} câu lý thuyết.</p>
            )}
            {draftExam.proctored && <ProctorRules maxViolations={draftExam.maxViolations} />}
            <button onClick={() => onStart(draft)} className="self-start flex items-center gap-2 px-4 py-2 rounded bg-green-600 text-white font-medium hover:bg-green-700">
              {draftExam.proctored ? <><Maximize size={16} /> Bắt đầu{IN_SEB ? '' : ' (toàn màn hình)'}</> : <><Play size={16} /> Bắt đầu luyện tập</>}
            </button>
          </div>
        )}
      </section>

      {/* ---- Đề có sẵn ---- */}
      <section className="flex flex-col gap-3" aria-label="Đề có sẵn">
        <h3 className="text-lg font-semibold">Đề có sẵn</h3>
        <div className="grid md:grid-cols-2 gap-4">
          {PRESET_EXAMS.map(ex => (
            <article key={ex.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-5 flex flex-col gap-3">
              <h4 className="font-semibold">{ex.title}</h4>
              <p className="text-sm text-[var(--text-secondary)] flex-1">{ex.description}</p>
              <div className="flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
                <span className="flex items-center gap-1"><Clock size={14} /> {ex.durationMinutes} phút</span>
                <span>{ex.problems.length} bài</span>
                <span>Chương {ex.chapters.join(', ')}</span>
              </div>
              <button onClick={() => { const preset = PRESET_SPECS.find(s => s.id === ex.id); if (preset) onStart(preset); }}
                className="mt-1 flex items-center justify-center gap-2 px-4 py-2 rounded bg-[var(--accent)] text-white font-medium hover:opacity-90">
                <Maximize size={16} /> Bắt đầu{IN_SEB ? '' : ' (toàn màn hình)'}
              </button>
            </article>
          ))}
        </div>
        <ProctorRules maxViolations={3} />
      </section>

      {/* ---- Lịch sử ---- */}
      {history.length > 0 && (
        <section className={card} aria-label="Lịch sử làm bài">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold flex items-center gap-2"><History size={18} /> Lịch sử làm bài</h3>
            <button onClick={() => { if (window.confirm('Xóa toàn bộ lịch sử làm bài?')) onClearHistory(); }}
              className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-[var(--border)] hover:bg-[var(--bg-secondary)]">
              <Trash2 size={14} /> Xóa lịch sử
            </button>
          </div>
          {chapterStats.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium">Tỉ lệ điểm theo chương (gộp mọi lần làm)</p>
              <ChapterBars rows={chapterStats} />
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-[var(--text-secondary)]">
                <tr><th className="py-1 pr-3">Thời điểm</th><th className="py-1 pr-3">Đề</th><th className="py-1 pr-3">Điểm</th><th className="py-1 pr-3">Thời gian</th><th /></tr>
              </thead>
              <tbody>
                {history.map(h => (
                  <Fragment key={h.id}>
                  <tr className="border-t border-[var(--border)]">
                    <td className="py-1.5 pr-3 whitespace-nowrap">{new Date(h.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td className="py-1.5 pr-3">{h.title}{!h.proctored && <span className="ml-1 text-xs text-blue-500">(luyện tập)</span>}
                      {h.unverified && <span className="ml-1 text-xs text-red-500" title="Bản ghi không có chữ ký hợp lệ: làm trên bản cũ trước khi có niêm phong, hoặc dữ liệu đã bị sửa.">(chưa xác minh)</span>}</td>
                    <td className="py-1.5 pr-3 font-semibold whitespace-nowrap">{formatPoints(h.score)}/{formatPoints(h.max)}</td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">{formatClock(h.durationMs)}</td>
                    <td className="py-1.5 text-right whitespace-nowrap">
                      <button onClick={() => setReviewId(reviewId === h.id ? null : h.id)} aria-expanded={reviewId === h.id}
                        className="inline-flex items-center gap-1 text-xs px-2 py-1 mr-1.5 rounded border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)]/10">
                        <Eye size={12} /> {reviewId === h.id ? 'Đóng' : 'Xem lại'}
                      </button>
                      <button onClick={() => onStart(h.spec)} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-[var(--border)] hover:bg-[var(--bg-secondary)]">
                        <RotateCcw size={12} /> Làm lại
                      </button>
                    </td>
                  </tr>
                  {reviewId === h.id && (
                    <tr>
                      <td colSpan={5} className="py-3">
                        <HistoryReview entry={h} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function HistoryReview({ entry }: { entry: ExamHistoryEntry }) {
  const exam = resolveExam(entry.spec);
  if (!exam) return <p className="text-sm text-[var(--text-secondary)]">Đề của lần làm này không còn trong ngân hàng.</p>;
  return (
    <div className="flex flex-col gap-3">
      {exam.questions.length > 0 && <TheoryReview questions={exam.questions} answers={entry.answers ?? {}} seed={historySeed(entry)} />}
      {exam.problems.length > 0 && (
        <ExamReview items={exam.problems.map(p => {
          const code = entry.codes?.[p.id];
          const verdicts = entry.verdicts?.[p.id];
          return { problem: p, code, verdicts, language: entry.langs?.[p.id], score: verdicts ? scoreProblem(p, verdicts) : undefined };
        })} />
      )}
    </div>
  );
}

/** Thời điểm bắt đầu của một lần làm trong lịch sử (id = `${spec.id}@${startedAt}`): seed xáo lựa chọn của lần làm đó. */
function historySeed(entry: ExamHistoryEntry): number | undefined {
  const seed = Number(entry.id.slice(entry.id.lastIndexOf('@') + 1));
  return Number.isFinite(seed) && seed > 0 ? seed : undefined;
}

/**
 * Xem lại phần lý thuyết: lựa chọn của thí sinh, đáp án đúng và giải thích. Có seed thì hiện lựa chọn đúng thứ tự
 * và chữ cái A–D như lúc làm bài.
 */
function TheoryReview({ questions, answers, seed }: { questions: TheoryItem[]; answers: Record<string, number>; seed?: number }) {
  const got = questions.reduce((sum, q) => sum + questionScore(q, { answers }), 0);
  const correct = questions.filter(q => answers[q.id] === q.answer).length;
  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4 flex flex-col gap-3 text-sm" aria-label="Xem lại lý thuyết">
      <h4 className="font-semibold">Lý thuyết: đúng {correct}/{questions.length} câu · {formatPoints(got)}/{formatPoints(questions.reduce((s, q) => s + q.points, 0))} điểm</h4>
      <ol className="flex flex-col gap-3">
        {questions.map((q, i) => {
          const chosen = answers[q.id];
          const ok = chosen === q.answer;
          return (
            <li key={q.id} className={`rounded border p-3 flex flex-col gap-2 ${ok ? 'border-green-500/40' : 'border-red-500/40'}`} data-testid={`theory-review-${q.id}`}>
              <p><strong>Câu {i + 1}.</strong> <span className={ok ? 'text-green-600' : 'text-red-500'}>{ok ? 'Đúng' : chosen === undefined ? 'Chưa trả lời' : 'Sai'}</span> — {q.prompt}</p>
              {q.code && <pre className="rounded bg-[var(--bg-secondary)] border border-[var(--border)] p-2 font-mono text-xs whitespace-pre overflow-x-auto">{q.code}</pre>}
              <ul className="flex flex-col gap-1">
                {(seed === undefined ? q.options.map((_, k) => k) : optionOrder(seed, q.id, q.options.length)).map((k, pos) => (
                  <li key={k} className={`px-2 py-1 rounded ${k === q.answer ? 'bg-green-500/15' : k === chosen ? 'bg-red-500/15' : ''}`}>
                    <span aria-hidden="true">{k === q.answer ? '✓ ' : k === chosen ? '✗ ' : '\u2003'}</span>
                    <strong className="mr-1">{String.fromCharCode(65 + pos)}.</strong>{q.options[k]}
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

/** Watermark mờ phủ màn hình thi (không chặn thao tác): mã phiên + giờ, để truy ra ảnh chụp/quay màn hình. */
function Watermark({ code, at, theme }: { code: string; at: number; theme: ThemeMode }) {
  const minute = Math.floor(at / 60_000);
  const url = useMemo(() => {
    const time = new Date(minute * 60_000).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const fill = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><text x="160" y="95" text-anchor="middle" transform="rotate(-24 160 90)" font-family="monospace" font-size="15" fill="${fill}">CodeLens · ${code} · ${time}</text></svg>`;
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }, [code, minute, theme]);
  return <div aria-hidden="true" data-testid="exam-watermark" data-code={code} className="absolute inset-0 top-12 z-[5] pointer-events-none select-none" style={{ backgroundImage: url }} />;
}

function ProctorRules({ maxViolations }: { maxViolations: number }) {
  return (
    <div className="rounded-lg border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm flex flex-col gap-2">
      <strong className="flex items-center gap-2"><ShieldAlert size={18} className="text-yellow-500" /> Quy chế thi có giám sát</strong>
      <ul className="list-disc pl-5 flex flex-col gap-1 text-[var(--text-secondary)]">
        <li>Bài thi chạy <strong>toàn màn hình</strong>, chỉ <strong>một màn hình</strong> và chỉ trong <strong>một tab</strong>.</li>
        <li>Bị tính <strong>vi phạm</strong>: thoát toàn màn hình (thêm một lần cho mỗi 15 giây chưa quay lại), chuyển tab/ứng dụng, tải lại trang, mở DevTools, cắm thêm màn hình hoặc rê chuột ra ngoài màn hình thi quá 3 giây, mở bài thi ở tab khác, chụp màn hình.</li>
        <li>Đồng hồ thi không phụ thuộc giờ máy: <strong>chỉnh lùi giờ</strong> hệ thống bị phát hiện, bị tính vi phạm và không kéo dài được thời gian.</li>
        <li>Bài làm được <strong>niêm phong</strong> trong trình duyệt: sửa dữ liệu bài thi (localStorage, DevTools, tiện ích) thì bài bị nộp ngay và kết quả ghi là chưa xác minh. Màn hình thi có watermark mã phiên và giờ để truy vết ảnh chụp.</li>
        <li>Không được dán, sao chép, cắt, kéo thả, mở chuột phải. Chèn một khối code lớn bất thường vào editor (ví dụ dán qua đường vòng) bị tính vi phạm và tự hoàn tác.</li>
        <li>Đủ {maxViolations} lần vi phạm, bài thi bị <strong>nộp tự động</strong>. Hết giờ cũng tự động nộp.</li>
        <li>Bài được chấm bằng test ẩn trên backend — cần kết nối backend khi nộp bài.</li>
      </ul>
    </div>
  );
}

function ChapterBars({ rows }: { rows: ChapterScore[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-xs">
      {rows.map(r => {
        const pct = r.max > 0 ? Math.round((r.got / r.max) * 100) : 0;
        const color = pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-yellow-500' : 'bg-red-500';
        return (
          <li key={r.chapter} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-2">
            <span className="truncate" title={chapterTitle(r.chapter)}><strong>{r.chapter}</strong> {chapterTitle(r.chapter)}</span>
            <span className="h-2 rounded bg-[var(--bg-secondary)] overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={r.chapter}>
              <span className={`block h-full ${color}`} style={{ width: `${pct}%` }} />
            </span>
            <span className="tabular-nums w-24 text-right">{formatPoints(r.got)}/{formatPoints(r.max)} ({pct}%)</span>
          </li>
        );
      })}
    </ul>
  );
}

// ======================= Kết quả =======================

function ResultsView({ exam, session, grading, onRegrade, onRetake, onNew, onExit, startError }: {
  exam: Exam; session: ExamSession; grading: string | null; startError: string | null;
  onRegrade: () => void; onRetake: () => void; onNew: () => void; onExit: () => void;
}) {
  const total = totalScore(exam, session);
  const max = examTotalPoints(exam);
  const breakdown = chapterBreakdown(exam, session);
  const weak = breakdown.filter(r => r.max > 0 && r.got / r.max < 0.5);
  const hasErr = exam.problems.some(p => session.results[p.id]?.verdicts.includes('ERR'));
  const reasonText = session.submitReason === 'tampered' ? 'Dữ liệu bài thi bị chỉnh sửa ngoài ứng dụng — hệ thống tự nộp.' :
    session.submitReason === 'timeout' ? 'Hết giờ — hệ thống tự nộp.' :
    session.submitReason === 'violations' ? `Vi phạm quy chế ${session.violations.length} lần — hệ thống tự nộp.` : 'Bạn đã nộp bài.';

  return (
    <div className="max-w-4xl w-full mx-auto p-4 md:p-8 flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">{exam.title}</h2>
          <p className="text-sm text-[var(--text-secondary)]">{reasonText} Thời gian làm: {formatClock((session.submittedAt ?? session.startedAt) - session.startedAt)}</p>
        </div>
        <div className="text-right">
          <div className="text-4xl font-bold text-[var(--accent)]">{formatPoints(total)}<span className="text-lg text-[var(--text-secondary)]">/{formatPoints(max)}</span></div>
          {exam.questions.length > 0 && exam.problems.length > 0 && (
            <p className="text-xs text-[var(--text-secondary)]">Lý thuyết {formatPoints(theoryScore(exam, session))} · Lập trình {formatPoints(total - theoryScore(exam, session))}</p>
          )}
        </div>
      </header>
      {session.tampered && (
        <p role="alert" className="p-3 rounded bg-red-500/15 text-red-500 text-sm flex items-center gap-2">
          <ShieldAlert size={16} className="shrink-0" /> Kết quả chưa được xác minh: dữ liệu phiên thi đã bị chỉnh sửa ngoài ứng dụng (localStorage, DevTools hoặc tiện ích).
        </p>
      )}
      {startError && <p role="alert" className="p-3 rounded bg-red-500/15 text-red-500 text-sm">{startError}</p>}
      {grading && <p className="flex items-center gap-2 text-sm"><LoaderCircle className="animate-spin" size={16} /> {grading}</p>}
      {hasErr && !grading && (
        <div role="alert" className="p-3 rounded bg-red-500/15 text-sm flex flex-wrap items-center justify-between gap-3">
          <span>Một số bài chưa chấm được vì backend không phản hồi (đã tự thử lại nhiều lần). Bài làm đã được lưu — bấm Chấm lại khi máy chủ sẵn sàng.</span>
          <button onClick={onRegrade} className="px-3 py-1 rounded bg-red-500 text-white">Chấm lại</button>
        </div>
      )}

      {breakdown.length > 1 && (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4 flex flex-col gap-3">
          <h3 className="font-semibold">Điểm theo chương</h3>
          <ChapterBars rows={breakdown} />
        </section>
      )}
      {weak.length > 0 && (
        <p className="text-sm text-orange-500">Nên ôn lại: {weak.map(r => `${r.chapter} (${chapterTitle(r.chapter)})`).join(', ')} — có thể mở Ngân hàng bài tập của chương đó để luyện thêm.</p>
      )}

      <section className="flex flex-col gap-3" aria-label="Xem lại bài làm">
        <h3 className="font-semibold">Xem lại bài làm</h3>
        {exam.questions.length > 0 && <TheoryReview questions={exam.questions} answers={session.answers ?? {}} seed={session.startedAt} />}
        {exam.problems.length > 0 && <ExamReview items={exam.problems.map(p => {
          const code = session.codes[p.id] ?? p.starterCode;
          const language = problemLanguage(session, p.id);
          const r = session.results[p.id];
          const fresh = resultIsFresh(r, code, language);
          return { problem: p, code, language, verdicts: fresh ? r.verdicts : undefined, score: problemScore(p, session), message: fresh ? r.message : undefined };
        })} />}
      </section>

      {session.violations.length > 0 && (
        <section className="text-sm">
          <h3 className="font-semibold mb-2">Nhật ký vi phạm</h3>
          <ul className="list-disc pl-5 text-[var(--text-secondary)]">
            {session.violations.map((v, i) => <li key={i}>{new Date(v.at).toLocaleTimeString('vi-VN')} — {v.reason}</li>)}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        <button onClick={onRetake} disabled={!!grading} className="flex items-center gap-2 px-4 py-2 rounded border border-[var(--accent)] text-[var(--accent)] disabled:opacity-50">
          <RotateCcw size={16} /> Làm lại đề này
        </button>
        <button onClick={onNew} disabled={!!grading} className="flex items-center gap-2 px-4 py-2 rounded bg-[var(--accent)] text-white disabled:opacity-50">
          <Dices size={16} /> Tạo đề mới / chọn đề khác
        </button>
        <button onClick={onExit} disabled={!!grading} className="px-4 py-2 rounded border border-[var(--border)] disabled:opacity-50">Quay về CodeLens</button>
        {IN_SEB && !grading && <SebQuitLink />}
      </div>
    </div>
  );
}

// ======================= Safe Exam Browser =======================

function SebQuitLink() {
  return (
    <a href={SEB_QUIT_URL} className="flex items-center gap-2 px-4 py-2 rounded border border-red-500/50 text-red-500 hover:bg-red-500/10">
      <LogOut size={16} /> Thoát Safe Exam Browser
    </a>
  );
}

function SebNotice() {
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

// ======================= Làm bài =======================

/** Trang lý thuyết: mọi câu trắc nghiệm trên một trang; thứ tự lựa chọn xáo theo phiên thi. */
function TheoryView({ questions, seed, answers, onAnswer, flags, onToggleFlag }: {
  questions: TheoryItem[]; seed: number; answers: Record<string, number>; onAnswer: (q: TheoryItem, option: number) => void;
  flags: Set<string>; onToggleFlag: (id: string) => void;
}) {
  return (
    <div className="max-w-3xl mx-auto p-4 md:p-6 flex flex-col gap-4 text-sm select-none" aria-label="Phần lý thuyết">
      <p className="text-[var(--text-secondary)]">Phần lý thuyết: {questions.length} câu trắc nghiệm, mỗi câu chọn 1 đáp án đúng, {formatPoints(questions[0]?.points ?? 0)} điểm/câu. Không trừ điểm câu sai.</p>
      {questions.map((q, i) => (
        <fieldset key={q.id} id={`theory-${q.id}`} className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] p-4 flex flex-col gap-3 scroll-mt-4">
          <legend className="sr-only">Câu {i + 1} · {q.chapter} {chapterTitle(q.chapter)} · {difficultyLabel(q.difficulty)}</legend>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex flex-wrap items-center gap-1.5 text-[var(--text-secondary)]" aria-hidden="true">
              <DifficultyBadge level={q.difficulty} /> Câu {i + 1} · {q.chapter} {chapterTitle(q.chapter)}
            </span>
            <FlagButton flagged={flags.has(q.id)} onToggle={() => onToggleFlag(q.id)} />
          </div>
          <p id={`theory-prompt-${q.id}`} className="font-medium whitespace-pre-wrap">{q.prompt}</p>
          {q.code && <pre className="rounded bg-[var(--bg-secondary)] border border-[var(--border)] p-3 font-mono text-xs whitespace-pre overflow-x-auto">{q.code}</pre>}
          <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={`Câu ${i + 1}`} aria-describedby={`theory-prompt-${q.id}`}>
            {optionOrder(seed, q.id, q.options.length).map((k, pos) => {
              const on = answers[q.id] === k;
              return (
                <label key={k} className={`flex items-start gap-2 px-3 py-2 rounded border cursor-pointer ${on ? 'border-[var(--accent)] bg-[var(--accent)]/10' : 'border-[var(--border)] hover:bg-[var(--bg-secondary)]'}`}>
                  <input type="radio" name={`theory-${q.id}`} checked={on} onChange={() => onAnswer(q, k)} className="mt-0.5 accent-[var(--accent)]" />
                  <span><strong className="mr-1">{String.fromCharCode(65 + pos)}.</strong>{q.options[k]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function FlagButton({ flagged, onToggle }: { flagged: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle} aria-pressed={flagged}
      className={`flex items-center gap-1 px-2 py-1 rounded border text-xs ${flagged ? 'border-orange-500 text-orange-500 bg-orange-500/10' : 'border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'}`}>
      <Flag size={12} className={flagged ? 'fill-orange-500' : ''} /> {flagged ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}
    </button>
  );
}

function ProblemView({ problem, index, code, onChange, theme, flagged, onToggleFlag, editorRevision, language, onLanguageChange }: {
  problem: CodeProblem; index: number; code: string; onChange: (code: string) => void; theme: ThemeMode;
  flagged: boolean; onToggleFlag: () => void; editorRevision: number;
  language: ExamLanguage; onLanguageChange: (language: ExamLanguage) => void;
}) {
  const info = languageInfo(language);
  // Ngôn ngữ đang chờ xác nhận (đã viết code nên đổi sẽ mất code). Không dùng window.confirm: hộp thoại
  // của trình duyệt làm mất focus và bị tính là vi phạm khi thi có giám sát.
  const [pendingLanguage, setPendingLanguage] = useState<ExamLanguage | null>(null);
  const pickLanguage = (next: ExamLanguage) => {
    if (next === language) return;
    if (isStarterCode(code)) { setPendingLanguage(null); setRunResults([]); onLanguageChange(next); }
    else setPendingLanguage(next);
  };
  const samples = problem.tests.filter(t => !t.hidden);
  const [running, setRunning] = useState(false);
  const [runResults, setRunResults] = useState<{ title: string; input: string; expected?: string; actual: string; ok?: boolean; error?: string }[]>([]);
  const [customInput, setCustomInput] = useState(samples[0]?.input ?? '');

  const runSamples = async () => {
    setRunning(true);
    try {
      const res = await judgeCode(code, samples.map(t => ({ stdin: t.input, expected: t.output })), {
        language,
        maxAttempts: 2,
        onWait: (seconds, reason) => setRunResults([{ title: 'Đang chờ máy chủ', input: '', actual: '', error: seconds > 0 ? `${reason}, tự thử lại sau ${seconds} giây…` : `${reason}…` }]),
      });
      setRunResults(res.status === 'compile_error'
        ? [{ title: 'Lỗi biên dịch', input: '', actual: '', ok: false, error: res.error ?? 'Lỗi biên dịch.' }]
        : res.tests.map((r, i) => ({
          title: `Ví dụ ${i + 1}`, input: samples[i].input, expected: samples[i].output, actual: r.stdout, ok: r.verdict === 'accepted',
          error: r.verdict === 'time_limit_exceeded' ? 'Chương trình chạy quá thời gian.' : r.verdict === 'runtime_error' ? r.stderr || 'Lỗi khi chạy' : undefined,
        })));
    } catch (err) {
      if (err instanceof JudgeUnsupported && language === 'cpp') await runSamplesOneByOne();
      else setRunResults([{ title: 'Không chạy được', input: '', actual: '', ok: false, error: err instanceof Error ? err.message : String(err) }]);
    }
    setRunning(false);
  };

  const runSamplesOneByOne = async () => {
    const out: typeof runResults = [];
    for (let i = 0; i < samples.length; i++) {
      const t = samples[i];
      try {
        const res = await executeCode(code, t.input, 'run', 'gnu++17');
        const error = res.compilationError || (!res.success ? res.runtimeError || res.stderr || 'Lỗi khi chạy' : undefined);
        out.push({ title: `Ví dụ ${i + 1}`, input: t.input, expected: t.output, actual: res.stdout || '', ok: !error && outputsMatch(res.stdout || '', t.output), error });
        if (res.compilationError) break;
      } catch (err) {
        out.push({ title: `Ví dụ ${i + 1}`, input: t.input, expected: t.output, actual: '', ok: false, error: err instanceof Error ? err.message : String(err) });
        break;
      }
    }
    setRunResults(out);
  };

  const runCustom = async () => {
    setRunning(true);
    const title = 'Input tự nhập';
    try {
      // /v1/judge không kèm expected chỉ chạy và trả output (verdict "finished"), cho mọi ngôn ngữ.
      const res = await judgeCode(code, [{ stdin: customInput }], { language, maxAttempts: 2 });
      const r = res.tests[0];
      setRunResults([res.status === 'compile_error' || !r
        ? { title, input: customInput, actual: '', error: res.error ?? 'Lỗi biên dịch.' }
        : { title, input: customInput, actual: r.stdout,
          error: r.verdict === 'time_limit_exceeded' ? 'Chương trình chạy quá thời gian.' : r.verdict === 'runtime_error' ? r.stderr || 'Lỗi khi chạy' : undefined }]);
    } catch (err) {
      if (err instanceof JudgeUnsupported && language === 'cpp') {
        try {
          const res = await executeCode(code, customInput, 'run', 'gnu++17');
          const error = res.compilationError || (!res.success ? res.runtimeError || res.stderr || 'Lỗi khi chạy' : undefined);
          setRunResults([{ title, input: customInput, actual: res.stdout || '', error }]);
        } catch (inner) {
          setRunResults([{ title, input: customInput, actual: '', error: inner instanceof Error ? inner.message : String(inner) }]);
        }
      } else {
        setRunResults([{ title, input: customInput, actual: '', error: err instanceof Error ? err.message : String(err) }]);
      }
    }
    setRunning(false);
  };

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      <section className="lg:w-[42%] shrink-0 overflow-auto p-4 md:p-6 flex flex-col gap-3 text-sm border-b lg:border-b-0 lg:border-r border-[var(--border)] select-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[var(--text-secondary)] flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <DifficultyBadge level={problem.difficulty} />
            <span>Bài {index + 1} · {formatPoints(problem.points)} điểm · {problem.tests.length} test (có test ẩn) · {problem.chapter} {chapterTitle(problem.chapter)}</span>
          </p>
          <FlagButton flagged={flagged} onToggle={onToggleFlag} />
        </div>
        <h3 className="text-lg font-semibold">{problem.title}</h3>
        <p className="whitespace-pre-wrap">{problem.statement}</p>
        <p><strong>Input:</strong> {problem.inputFormat}</p>
        <p><strong>Output:</strong> {problem.outputFormat}</p>
        <p><strong>Ràng buộc:</strong> {problem.constraints}</p>
        {samples.map((t, i) => (
          <div key={i} className="grid grid-cols-2 gap-2">
            <div><p className="text-xs font-semibold mb-1">Ví dụ {i + 1} — Input</p><pre className="rounded bg-[var(--bg-secondary)] border border-[var(--border)] p-2 font-mono text-xs whitespace-pre-wrap">{t.input}</pre></div>
            <div><p className="text-xs font-semibold mb-1">Output</p><pre className="rounded bg-[var(--bg-secondary)] border border-[var(--border)] p-2 font-mono text-xs whitespace-pre-wrap">{t.output}</pre></div>
          </div>
        ))}
      </section>
      <section className="flex-1 min-h-0 flex flex-col">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-[var(--border)] bg-[var(--bg-panel)] text-xs">
          <label className="flex items-center gap-2 font-semibold">
            Ngôn ngữ
            <select aria-label="Ngôn ngữ lập trình" value={pendingLanguage ?? language} onChange={e => pickLanguage(e.target.value as ExamLanguage)} disabled={running}
              className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] font-normal">
              {LANGUAGES.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
          {info.hint && !pendingLanguage && <span className="text-[var(--text-secondary)]">{info.hint}</span>}
          {pendingLanguage && (
            <span role="alert" className="flex flex-wrap items-center gap-2 text-orange-500">
              Đổi sang {languageInfo(pendingLanguage).label} sẽ thay code hiện tại bằng khung mẫu.
              <button onClick={() => { onLanguageChange(pendingLanguage); setPendingLanguage(null); setRunResults([]); }} className="px-2 py-0.5 rounded bg-orange-500 text-white">Đổi</button>
              <button onClick={() => setPendingLanguage(null)} className="px-2 py-0.5 rounded border border-[var(--border)] text-[var(--text-primary)]">Giữ code</button>
            </span>
          )}
        </div>
        <div className="flex-1 min-h-[300px]">
          <CodeEditor key={editorRevision} code={code} onChange={onChange} theme={theme} language={info.monaco} />
        </div>
        <div className="border-t border-[var(--border)] bg-[var(--bg-panel)] p-3 flex flex-col gap-2 max-h-[45%] overflow-auto text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={runSamples} disabled={running} className="flex items-center gap-1 px-3 py-1.5 rounded bg-[var(--accent)] text-white disabled:opacity-50">
              {running ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={14} />} Chạy test ví dụ
            </button>
            <button onClick={runCustom} disabled={running} className="px-3 py-1.5 rounded border border-[var(--border)] disabled:opacity-50">Chạy với input tự nhập</button>
            <span className="text-xs text-[var(--text-secondary)]">Test ẩn chỉ chấm khi nộp bài.</span>
          </div>
          <textarea aria-label="Input tự nhập" value={customInput} onChange={e => setCustomInput(e.target.value)} rows={3}
            className="w-full font-mono text-xs bg-[var(--bg-primary)] border border-[var(--border)] rounded p-2" />
          {runResults.map((r, i) => (
            <div key={i} className={`rounded border p-2 ${r.ok === true ? 'border-green-500/40' : r.ok === false ? 'border-red-500/40' : 'border-[var(--border)]'}`}>
              <p className="font-semibold text-xs">{r.title}{r.ok === true ? ' — Đúng' : r.ok === false ? ' — Chưa đúng' : ''}</p>
              {r.error && <pre className="text-xs text-red-500 whitespace-pre-wrap break-words">{r.error}</pre>}
              <p className="text-xs mt-1">Output của bạn:</p>
              <pre className="font-mono text-xs whitespace-pre-wrap">{r.actual || '(trống)'}</pre>
              {r.expected !== undefined && <><p className="text-xs mt-1">Output mong đợi:</p><pre className="font-mono text-xs whitespace-pre-wrap">{r.expected}</pre></>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
