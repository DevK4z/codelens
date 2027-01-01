import { Play, Loader2, Terminal, Sparkles, Code2, FlaskConical, BookOpen, X, CheckCircle2, AlertTriangle, CircleDashed, ChevronDown, ChevronUp, ListChecks } from 'lucide-react';
import { lazy, useCallback, useMemo, useState, useEffect, useRef, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { Header, type ConnectionState } from './components/Header';
import { StartHere } from './components/StartHere';
import { RUN_KEY } from './utils/shortcuts';
import { ExerciseItem, EXERCISES } from './data/exercises';
import { ExerciseStatement } from './components/ExerciseStatement';
import { CodeEditor } from './components/CodeEditor';
import { StdinInput } from './components/StdinInput';
import { TraceSummary } from './components/TraceSummary';
import { Splitter, useStoredChoice, useStoredNumber } from './components/Splitter';
import { ControlBar } from './components/ControlBar';
import { VisualizationPanel } from './components/VisualizationPanel';
import { BottomTabs } from './components/BottomTabs';
import { SimpleStepExplanation } from './components/SimpleStepExplanation';
import { executeCode, executeCodePatiently, healthCheck, refreshServerAiStatus, API_BASE } from './engine/api';
import { useTracePlayer } from './engine/tracePlayer';
import { TraceEvent, VariableRoleMap, ThemeMode } from './engine/types';
import { SAMPLES } from './data/samples';
import { EXERCISE_SOLUTIONS } from './data/exerciseSolutions';
import { SamplePreview, PreviewSample } from './components/SamplePreview';
import { withHeap } from './engine/heap';
import { prepareTrace } from './engine/compact';
import { readOpenExercise, readSavedRun, saveOpenExercise, saveRun, type RunDraft } from './utils/savedRun';
import { analyzeTrace, frameLine, nextRunOf, runningCounts, stepOver } from './engine/traceFacts';
import { detectStructures, isContainer } from './engine/structures';
import { isSafeExamBrowser } from './engine/seb';
import { LazyBoundary } from './components/LazyBoundary';
import { hasOpenExam } from './engine/examSession';
import type { ExamSpec } from './data/exams';
import type { CheckOutcome } from './components/CheckPanel';
import type { SampleFeedback } from './components/SampleFeedbackPanel';

// Nạp khi cần: ngân hàng đề, gia sư và bản ghi bài mẫu chiếm phần lớn dung lượng trang.
const ExamMode = lazy(() => import('./components/ExamMode').then(m => ({ default: m.ExamMode })));
const ExerciseBankModal = lazy(() => import('./components/ExerciseBankModal').then(m => ({ default: m.ExerciseBankModal })));
const TutorPanel = lazy(() => import('./components/TutorPanel').then(m => ({ default: m.TutorPanel })));
const CheckPanel = lazy(() => import('./components/CheckPanel').then(m => ({ default: m.CheckPanel })));
const SampleFeedbackPanel = lazy(() => import('./components/SampleFeedbackPanel').then(m => ({ default: m.SampleFeedbackPanel })));
const loadDemoTraces = () => import('./data/demoTraces');

type WorkspaceStage = 'solve' | 'visualize';

const normInput = (s: string) => s.replace(/\r\n?/g, '\n').trim();

function App() {
  const [selectedExercise, setSelectedExercise] = useState<ExerciseItem | null>(() => {
    const id = readOpenExercise();
    return EXERCISES.find(e => e.id === id) ?? null;
  });
  // Bản lưu của bài đang mở (hoặc của code tự do khi không chọn bài nào).
  const [savedRun, setSavedRun] = useState(() => readSavedRun(undefined, selectedExercise?.id));
  // Code chưa ghi được vào trình duyệt, giữ tạm để đổi bài không làm mất.
  const unsavedDrafts = useRef(new Map<string, RunDraft>());
  const [saveFailed, setSaveFailed] = useState(false);
  const [previewSample, setPreviewSample] = useState<PreviewSample | null>(null);
  const [sampleWorkspace, setSampleWorkspace] = useState<string | null>(null);
  const mainDraft = useRef<{ code: string; stdin: string; mode: 'run' | 'visualize'; standard: 'gnu++17' | 'gnu++20'; roles: VariableRoleMap; exercise: ExerciseItem | null } | null>(null);
  const [executionMode, setExecutionMode] = useState<'run' | 'visualize'>(savedRun?.mode ?? 'visualize');
  const [standard, setStandard] = useState<'gnu++17' | 'gnu++20'>(savedRun?.standard ?? 'gnu++17');
  const [nativeResult, setNativeResult] = useState<{ stdout: string; stderr: string; success: boolean } | null>(null);

  const [code, setCode] = useState(savedRun?.code ?? SAMPLES[0].code);
  const [stdin, setStdin] = useState(savedRun?.stdin ?? SAMPLES[0].stdin);
  const [trace, setTrace] = useState<TraceEvent[]>([]);
  const [traceCode, setTraceCode] = useState(savedRun?.code ?? SAMPLES[0].code);
  const [traceStdin, setTraceStdin] = useState(savedRun?.stdin ?? SAMPLES[0].stdin);
  const runIdRef = useRef<number>(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const connectionCheckId = useRef(0);
  const [compilationError, setCompilationError] = useState<string | undefined>();
  const [runtimeError, setRuntimeError] = useState<string | undefined>();
  const [sandboxWarning, setSandboxWarning] = useState<string | undefined>();
  const [isDemo, setIsDemo] = useState(false);
  const [stdout, setStdout] = useState('');

  // Khi mở bài tập: mặc định 'solve' (Đề bài bên trái, Code bên phải).
  // Khi code chạy đúng test case: chuyển sang 'visualize' (Code bên trái, Trực quan hóa + Tối ưu bên phải).
  const [workspaceStage, setWorkspaceStage] = useState<WorkspaceStage>('solve');
  const effectiveStage: WorkspaceStage = selectedExercise ? workspaceStage : 'visualize';
  const [checkOutcome, setCheckOutcome] = useState<'none' | CheckOutcome>('none');
  const [sampleFeedback, setSampleFeedback] = useState<SampleFeedback | null>(null);
  const [stageAnnouncement, setStageAnnouncement] = useState('');

  // Portal hosts so CheckPanel stays mounted when transitioning from left (solve) to right (visualize).
  const [leftCheckSlot, setLeftCheckSlot] = useState<HTMLDivElement | null>(null);
  const [rightCheckSlot, setRightCheckSlot] = useState<HTMLDivElement | null>(null);
  const workspaceGridRef = useRef<HTMLDivElement>(null);
  const problemHeadingRef = useRef<HTMLHeadingElement>(null);
  const resultRegionRef = useRef<HTMLDivElement>(null);

  const [showHints, setShowHints] = useState(false);
  const [split, setSplit] = useStoredNumber('codelens.split', 45, 25, 75);
  const [explainChoice, setExplainChoice] = useStoredChoice('codelens.explain', 'open', ['open', 'closed']);
  const explainOpen = explainChoice === 'open';
  const [vizFocus, setVizFocus] = useState(false);
  // Phones show one pane at a time: 'left' (Đề bài in solve, Code in visualize) or 'right' (Code in solve, Trực quan in visualize).
  const [mobilePane, setMobilePane] = useState<'left' | 'right'>('left');
  const [tutorOpen, setTutorOpen] = useState(false);
  // Bảng chấm bằng test: 0 là đóng, mỗi lần nhấn Kiểm tra tăng một.
  const [checkRequest, setCheckRequest] = useState(0);
  const [isChecking, setIsChecking] = useState(false);
  // Chế độ Chạy C++ không có bảng chấm; quay lại Trực quan hóa không được tự chấm lần nữa.
  useEffect(() => { if (executionMode === 'run') { setCheckRequest(0); setCheckOutcome('none'); } }, [executionMode]);
  // Why a run stopped early, so the tutor can point at an endless loop.
  const [runLimits, setRunLimits] = useState({ time: false, steps: false });

  // Giữ lại sau lần mở đầu để bộ lọc không bị mất khi đóng.
  const [bankLoaded, setBankLoaded] = useState(false);
  const [isExerciseBankOpen, setIsExerciseBankOpen] = useState(false);
  // Mở lại phòng thi nếu còn phiên thi chưa nộp (ví dụ sau khi tải lại trang).
  // Safe Exam Browser chỉ dùng để thi nên mở thẳng phòng thi.
  const [isExamOpen, setIsExamOpen] = useState(() => hasOpenExam() || isSafeExamBrowser());
  const [examDraft, setExamDraft] = useState<ExamSpec | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch { /* Storage may be blocked. */ }
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  });

  const [variableRoles, setVariableRoles] = useState<VariableRoleMap>(SAMPLES[0].suggestedRoles);
  const [connection, setConnection] = useState<ConnectionState>('checking');

  const isStale = trace.length > 0 && (code !== traceCode || stdin !== traceStdin);

  const facts = useMemo(() => analyzeTrace(trace, traceCode), [trace, traceCode]);
  const readsInput = facts.some(f => f.input);
  const [skipInputChoice, setSkipInput] = useStoredChoice('codelens.skipInput', 'no', ['yes', 'no']);
  const skipInput = skipInputChoice === 'yes';
  const skipStep = useCallback((i: number) => skipInput && !!facts[i]?.input, [skipInput, facts]);
  // Variable under the mouse in the code or the canvas, and the call picked in the Call Stack tab.
  const [hoverName, setHoverName] = useState<string | undefined>();
  const [frame, setFrame] = useState<number | null>(null);
  const [runNotice, setRunNotice] = useState('');

  const {
    currentStep, currentEvent, isPlaying, speed, totalSteps,
    next, prev, reset, goToStep, togglePlay, setSpeed, setIsPlaying
  } = useTracePlayer(trace, skipStep);

  // Smoothly switches between 'solve' (Đề bài | Code) and 'visualize' (Code | Trực quan)
  // using the View Transitions API when supported and motion is allowed, with accessible focus routing.
  const transitionStage = useCallback((nextStage: WorkspaceStage, announcement?: string) => {
    if (announcement) setStageAnnouncement(announcement);
    const routeFocus = () => {
      if (nextStage === 'visualize') resultRegionRef.current?.focus({ preventScroll: true });
      else problemHeadingRef.current?.focus({ preventScroll: true });
    };
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
    const startVT = typeof document !== 'undefined' && !reduceMotion && typeof doc.startViewTransition === 'function'
      ? doc.startViewTransition.bind(document)
      : null;
    const grid = workspaceGridRef.current;

    if (!startVT || !grid) {
      setWorkspaceStage(nextStage);
      setMobilePane(nextStage === 'visualize' ? 'right' : 'left');
      queueMicrotask(routeFocus);
      return;
    }

    grid.setAttribute('data-transitioning', 'stage');
    try {
      const vt = startVT(() => {
        flushSync(() => {
          setWorkspaceStage(nextStage);
          setMobilePane(nextStage === 'visualize' ? 'right' : 'left');
        });
      });
      vt.finished.finally(() => {
        grid.removeAttribute('data-transitioning');
        routeFocus();
      });
    } catch {
      grid.removeAttribute('data-transitioning');
      setWorkspaceStage(nextStage);
      setMobilePane(nextStage === 'visualize' ? 'right' : 'left');
      queueMicrotask(routeFocus);
    }
  }, []);

  // Stop playing if code becomes stale
  useEffect(() => {
    if (isStale && isPlaying) {
      togglePlay();
    }
  }, [isStale, isPlaying, togglePlay]);

  useEffect(() => { document.documentElement.className = theme; }, [theme]);

  const checkConnection = async (): Promise<boolean> => {
    const checkId = ++connectionCheckId.current;
    setConnection('checking'); setConnectionError(null);
    try {
      await healthCheck();
      if (checkId !== connectionCheckId.current) return false;
      setConnection('online');
      void refreshServerAiStatus();
      return true;
    } catch (err: any) {
      if (checkId !== connectionCheckId.current) return false;
      setConnection('offline');
      setConnectionError(err.message);
      return false;
    }
  };

  useEffect(() => { void checkConnection(); }, []);
  useEffect(() => { if (isStale) setIsPlaying(false); }, [isStale, setIsPlaying]);

  const invalidateRun = () => {
    runIdRef.current += 1;
    setNativeResult(null);
    setIsLoading(false);
    setIsPlaying(false);
  };
  const editCode = (value: string) => { invalidateRun(); setCode(value); };
  const editInput = (value: string) => { invalidateRun(); setStdin(value); };

  // Update stdout up to current step
  useEffect(() => {
    if (trace.length > 0 && currentStep >= 0) {
      const currentEvt = trace[currentStep];
      if (currentEvt && currentEvt.stdout !== undefined) {
        setStdout(currentEvt.stdout);
      } else {
        // Fallback: find the last event with stdout
        let out = '';
        for (let i = 0; i <= currentStep; i++) {
          if (trace[i].event === 'stdout' && trace[i].detail) {
            out += trace[i].detail;
          }
        }
        setStdout(out);
      }
    }
  }, [currentStep, trace]);

  // Link sâu từ Lộ trình học: #bai=L7-02 (bài trong ngân hàng bài tập), #bai=P-L7-01[,P-L7-02] (đề luyện tập), #mau=binary-search (bài mẫu).
  // #thi mở phòng thi (trang bắt đầu trong tệp cấu hình Safe Exam Browser).
  // #lenh=bank: lệnh từ menu của app máy tính khi đang ở trang Lộ trình (src-tauri/src/main.rs).
  const menuAction = useRef<(id: string) => void>(() => {});
  const selectExercise = useRef<(ex: ExerciseItem) => void>(() => {});
  useEffect(() => { selectExercise.current = handleSelectExercise; }); // bộ nghe hash chỉ gắn một lần nên cần bản mới nhất
  useEffect(() => {
    const openFromHash = () => {
      const params = new URLSearchParams(window.location.hash.slice(1));
      if (params.has('thi')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setIsExamOpen(true);
        return;
      }
      const lenh = params.get('lenh');
      if (lenh) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        menuAction.current(lenh);
        return;
      }
      const bai = params.get('bai'), mau = params.get('mau');
      if (!bai && !mau) return;
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (mau) {
        const sample = SAMPLES.find(s => s.id === mau);
        if (sample) setPreviewSample(sample);
        return;
      }
      const ids = (bai ?? '').split(',').map(x => x.trim()).filter(Boolean);
      const exercise = EXERCISES.find(e => e.id === ids[0]);
      if (exercise) { selectExercise.current(exercise); return; }
      import('./data/exams').then(({ practiceSpec }) => {
        const spec = practiceSpec(ids);
        if (spec) { setExamDraft(spec); setIsExamOpen(true); }
      }, () => setError('Không tải được ngân hàng đề. Hãy kiểm tra mạng rồi mở lại đường dẫn.'));
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);

  // Xem trước bài mẫu thì tải sẵn bản ghi, để nhấn "Thử mẫu riêng" là có ngay.
  useEffect(() => { if (previewSample && SAMPLES.some(x => x.id === previewSample.id)) loadDemoTraces().catch(() => {}); }, [previewSample]);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    try { localStorage.setItem('theme', nextTheme); } catch { /* Storage may be blocked. */ } // trang Lộ trình đọc lựa chọn này
  };

  /** Cất code của bài đang mở rồi mở code riêng của bài kia (null: code tự do). */
  const openWorkspace = (ex: ExerciseItem | null) => {
    const blank = { code: SAMPLES[0].code, stdin: SAMPLES[0].stdin };
    let failed = false;
    // Trong vùng thử mẫu, code chính đã được lưu lúc vào; code mẫu thì bỏ.
    if (!sampleWorkspace) {
      const reference = savedRun ?? { ...blank, mode: executionMode, standard };
      const edited = code !== reference.code || stdin !== reference.stdin || executionMode !== reference.mode || standard !== reference.standard;
      if (edited) {
        const draft = { code, stdin, mode: executionMode, standard };
        failed = !saveRun(draft, undefined, selectedExercise?.id);
        if (failed) unsavedDrafts.current.set(selectedExercise?.id ?? '', draft);
      }
      if (!failed) unsavedDrafts.current.delete(selectedExercise?.id ?? '');
    }
    const saved = readSavedRun(undefined, ex?.id);
    const nextDraft = unsavedDrafts.current.get(ex?.id ?? '') ?? saved;
    invalidateRun();
    setSavedRun(saved); setSaveFailed(failed);
    setCode(nextDraft?.code ?? blank.code); setStdin(nextDraft?.stdin ?? blank.stdin);
    if (nextDraft) { setExecutionMode(nextDraft.mode); setStandard(nextDraft.standard); }
    setVariableRoles({});
    setTrace([]); setStdout(''); setIsDemo(false); setError(null);
    setCompilationError(undefined); setRuntimeError(undefined); setSandboxWarning(undefined);
    setRunLimits({ time: false, steps: false });
    setSampleFeedback(null); setCheckOutcome('none'); setCheckRequest(0); setIsChecking(false);
    setSampleWorkspace(null); mainDraft.current = null; reset();
    setSelectedExercise(ex); saveOpenExercise(ex?.id ?? null);
    setWorkspaceStage('solve');
    setMobilePane('left');
    return !!nextDraft;
  };

  const handleSelectExercise = (ex: ExerciseItem) => {
    const same = !sampleWorkspace && selectedExercise?.id === ex.id;
    if (!same) openWorkspace(ex);
    setShowHints(false);
    setWorkspaceStage('solve');
    setMobilePane('left');
  };

  const previewExercise = (ex: ExerciseItem) => {
    const solution = EXERCISE_SOLUTIONS[ex.id];
    if (!solution) return;
    setPreviewSample({ id: ex.id, name: `[${ex.id}] ${ex.title}`, description: ex.statement,
      code: solution.code, stdin: solution.stdin, suggestedRoles: ex.suggestedRoles as VariableRoleMap || {},
      note: solution.note, expectedOutput: solution.output });
  };

  const returnToMain = () => {
    const draft = mainDraft.current;
    if (!draft) return;
    invalidateRun();
    setCode(draft.code); setStdin(draft.stdin); setExecutionMode(draft.mode); setStandard(draft.standard);
    setVariableRoles(draft.roles); setSelectedExercise(draft.exercise);
    setWorkspaceStage('solve');
    setTrace([]); setStdout(''); setIsDemo(false); setError(null);
    setCompilationError(undefined); setRuntimeError(undefined); setSandboxWarning(undefined);
    setSampleFeedback(null); setCheckOutcome('none');
    setSampleWorkspace(null); mainDraft.current = null; reset();
  };

  const handleSelectSample = (sample: PreviewSample): string | null => {
    if (!mainDraft.current) {
      const draft = { code, stdin, mode: executionMode, standard, roles: variableRoles, exercise: selectedExercise };
      const saved = saveRun(draft, undefined, selectedExercise?.id);
      if (!saved) return 'Không lưu được code chính trong trình duyệt nên chưa mở mẫu. Hãy sao chép mẫu hoặc sao lưu code chính trước.';
      mainDraft.current = draft;
      setSavedRun(saved); setSaveFailed(false);
    }
    setSampleWorkspace(sample.name);
    setMobilePane('right');
    setSelectedExercise(null);
    setSampleFeedback(null); setCheckOutcome('none'); setCheckRequest(0); setIsChecking(false);
    invalidateRun();
    setExecutionMode('visualize');
    setSandboxWarning(undefined);
    setIsDemo(false);
    setCode(sample.code);
    setStdin(sample.stdin);
    setVariableRoles(sample.suggestedRoles);
    setError(null);
    setCompilationError(undefined);
    setRuntimeError(undefined);
    setStdout('');
    setTrace([]);
    setTraceCode(sample.code);
    setTraceStdin(sample.stdin);
    reset();
    const runId = runIdRef.current;
    loadDemoTraces().then(({ getFallbackDemoTrace }) => {
      const fallback = getFallbackDemoTrace(sample.code, sample.stdin);
      const gdb = !!fallback?.trace?.[0]?.detail?.startsWith('GCC/GDB:');
      // Người học có thể đã sửa code, chạy hoặc rời mẫu trong lúc tải.
      if (!fallback?.trace || runId !== runIdRef.current) return;
      setTrace(gdb ? prepareTrace(withHeap(fallback.trace), sample.code) : fallback.trace);
      setIsDemo(true);
      setSandboxWarning('Bản ghi bài mẫu: đúng với code và input gốc. Nhấn Chạy để thực thi trên backend.');
      reset();
    }, () => { if (runId === runIdRef.current) setError('Không tải được bản ghi của bài mẫu. Nhấn Chạy để thực thi trên backend.'); });
    return null;
  };

  const handleRoleChange = (varName: string, role: string) => {
    setVariableRoles(prev => ({ ...prev, [varName]: role as any }));
  };

  const runProgram = async (
    programCode: string,
    programStdin: string,
    mode: 'run' | 'visualize',
    execute: typeof executeCodePatiently = executeCode,
    opts: { silent?: boolean; fromCheck?: boolean } = {},
  ) => {
    const { silent = false, fromCheck = false } = opts;
    // Save synchronously before any backend request; failed runs are preserved too.
    if (!sampleWorkspace && !silent) {
      const saved = saveRun({ code: programCode, stdin: programStdin, mode, standard }, undefined, selectedExercise?.id);
      if (saved) { setSavedRun(saved); unsavedDrafts.current.delete(selectedExercise?.id ?? ''); }
      setSaveFailed(!saved);
    }
    if (!silent) {
      setNativeResult(null);
      if (!fromCheck) setSampleFeedback(null);
      if (!selectedExercise || effectiveStage === 'visualize' || fromCheck) setMobilePane('right');
      setIsLoading(true);
      setIsDemo(false);
      setError(null);
      setCompilationError(undefined);
      setRuntimeError(undefined);
      setSandboxWarning(undefined);
      setRunLimits({ time: false, steps: false });
      setStdout('');
      setTrace([]);
      reset();
    }

    // Tạo ID cho lần chạy này
    runIdRef.current += 1;
    const currentRunId = runIdRef.current;

    try {
      if (!API_BASE) {
        if (!silent) await checkConnection();
        return;
      }
      const response = await execute(programCode, programStdin, mode, standard);

      // Bỏ qua kết quả nếu người dùng đã nhấn Chạy lần khác
      if (currentRunId !== runIdRef.current) return;

      if (!response.success && response.compilationError) {
        if (!silent) {
          setCompilationError(response.compilationError);
          setTrace([]);
          if (selectedExercise && effectiveStage === 'solve' && !fromCheck) {
            setSampleFeedback({ status: 'error', title: 'Code chưa biên dịch được', errorText: response.compilationError, isCompile: true, codeSnapshot: programCode });
            setMobilePane('left');
          }
        }
        return;
      }
      if (!response.success && response.runtimeError && !silent) {
        setRuntimeError(response.runtimeError);
      }
      if (!silent) setRunLimits({ time: !!response.timeLimitExceeded, steps: !!response.stepLimitExceeded });

      setIsDemo(false);
      connectionCheckId.current += 1;
      setConnection('online');
      setConnectionError(null);
      const prepared = prepareTrace(response.trace, programCode);
      setTrace(prepared);
      setTraceCode(programCode);
      setTraceStdin(programStdin);
      setStdout(response.stdout || '');
      if (response.executionMode === 'run' && !silent) {
        setNativeResult({ stdout: response.stdout || '', stderr: response.stderr || '', success: response.success });
      }
      if (!silent) setSandboxWarning([response.sandboxWarning, response.visualizationWarning].filter(Boolean).join(' ') || undefined);

      // Auto-assign roles for custom code
      if (response.trace.length > 0) {
        const lastVars = [...response.trace].reverse().find(event => Object.keys(event.variables).length > 0)?.variables || {};
        const autoRoles: Record<string, string> = {};
        const kinds = detectStructures(programCode);
        let hasArray = false;

        for (const [key, val] of Object.entries(lastVars)) {
          if (Array.isArray(val)) {
            if (!hasArray && !isContainer(kinds[key]?.kind)) {
              autoRoles[key] = 'array'; // Only assign one main array
              hasArray = true;
            }
          } else if (typeof val === 'number') {
            const lower = key.toLowerCase();
            if (lower === 'left' || lower === 'l' || lower === 'start') autoRoles[key] = 'left-pointer';
            else if (lower === 'right' || lower === 'r' || lower === 'end') autoRoles[key] = 'right-pointer';
            else if (lower === 'mid' || (lower === 'm' && ('l' in lastVars || 'left' in lastVars))) autoRoles[key] = 'mid-pointer';
            else if (lower.includes('target') || lower === 'key' || lower === 'x') autoRoles[key] = 'target';
            else if (lower.includes('res') || lower === 'ans') autoRoles[key] = 'result';
          }
        }
        setVariableRoles(autoRoles as VariableRoleMap);
      }

      reset();

      // Khi người học bấm Chạy trong lúc làm bài tập ('solve'):
      // - Nếu có lỗi runtime hoặc kết quả sai test mẫu → giữ nguyên bố cục Đề bài | Code + đưa ra gợi ý sửa theo code.
      // - Nếu khớp test mẫu → chuyển Code sang trái, Trực quan hóa + gợi ý tối ưu Big-O sang phải!
      if (!silent && !fromCheck && selectedExercise && effectiveStage === 'solve') {
        if (!response.success && response.runtimeError) {
          setSampleFeedback({ status: 'error', title: 'Lỗi khi chạy chương trình', errorText: response.runtimeError, isCompile: false, codeSnapshot: programCode });
          setMobilePane('left');
          return;
        }
        const solution = EXERCISE_SOLUTIONS[selectedExercise.id];
        if (solution && normInput(programStdin) === normInput(solution.stdin)) {
          const { checkerFor } = await import('./check/exerciseTests');
          if (currentRunId !== runIdRef.current) return;
          const accepted = checkerFor(selectedExercise.id).accepts(programStdin, solution.output, response.stdout || '');
          if (!accepted) {
            setSampleFeedback({
              status: 'failed',
              test: {
                input: programStdin,
                expected: solution.output,
                actual: response.stdout || '',
                verdict: 'wrong_answer',
                durationMs: response.executionTimeMs,
              },
              codeSnapshot: programCode,
              canVisualize: mode === 'visualize' && prepared.length > 0,
            });
            setMobilePane('left');
            return;
          }
          setSampleFeedback({ status: 'passed', durationMs: response.executionTimeMs, codeSnapshot: programCode });
          transitionStage('visualize', 'Đầu ra khớp test mẫu. Đã chuyển code sang bên trái và mở trực quan hóa cùng gợi ý tối ưu ở bên phải.');
          return;
        }
        // Custom stdin in visualize mode: switch to visualize so the learner sees their run.
        if (mode === 'visualize' && prepared.length > 0) {
          transitionStage('visualize');
        }
      }
    } catch (err: any) {
      if (currentRunId !== runIdRef.current) return;
      if (!silent) {
        setError(err.message || 'Không thể kết nối backend. Chọn bài mẫu để xem bản ghi có sẵn.');
        setTrace([]);
      }
    } finally {
      if (currentRunId === runIdRef.current && !silent) {
        setIsLoading(false);
      }
    }
  };

  const runProgramRef = useRef(runProgram);
  runProgramRef.current = runProgram;

  const handleRun = () => runProgram(code, stdin, executionMode);

  /** Bảng chấm chọn sẵn code và input cần xem từng bước (chuyển sang bố cục Code | Trực quan). */
  const visualizeFromCheck = useCallback((program: string, input: string) => {
    setStdin(input);
    setExecutionMode('visualize');
    if (selectedExercise && workspaceStage !== 'visualize') {
      transitionStage('visualize');
    }
    return runProgramRef.current(program, input, 'visualize', executeCodePatiently, { fromCheck: true });
  }, [selectedExercise, workspaceStage, transitionStage]);

  /** Ghi bản ghi chạy ngầm cho test sai để tìm bước rẽ nhánh mà KHÔNG đổi bố cục Đề bài | Code. */
  const silentTraceFromCheck = useCallback((program: string, input: string) => {
    setStdin(input);
    return runProgramRef.current(program, input, 'visualize', executeCodePatiently, { silent: true });
  }, []);

  const handleCheckOutcome = useCallback((outcome: CheckOutcome) => {
    setCheckOutcome(outcome);
    if (outcome === 'checking') {
      setSampleFeedback(null);
    } else if (outcome === 'passed') {
      setSampleFeedback(null);
      if (selectedExercise) {
        transitionStage('visualize', 'Đã chuyển sang bố cục Code bên trái và Trực quan hóa cùng gợi ý tối ưu ở bên phải.');
      } else {
        setMobilePane('right');
      }
    } else if (outcome === 'failed') {
      if (selectedExercise) {
        if (workspaceStage !== 'solve') {
          transitionStage('solve', 'Đã chuyển về bố cục Đề bài bên trái và Code bên phải kèm gợi ý sửa.');
        } else {
          setMobilePane('left');
          setStageAnnouncement('Giữ nguyên bố cục Đề bài bên trái và Code bên phải kèm gợi ý sửa theo code hiện có.');
        }
      }
    }
  }, [selectedExercise, transitionStage, workspaceStage]);

  const startCheck = () => {
    if (executionMode !== 'visualize') changeMode('visualize');
    setSampleFeedback(null);
    if (selectedExercise) setMobilePane('left');
    else setMobilePane('right');
    setCheckRequest(n => n + 1);
  };

  const runAction = useRef(handleRun);
  runAction.current = handleRun;
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat && !isLoading && !isExamOpen) void runAction.current();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [isLoading, isExamOpen]);
  const openExerciseBank = () => { setBankLoaded(true); setIsExerciseBankOpen(true); };
  // Menu của app máy tính. Đang làm bài thi thì chỉ còn đổi nền sáng/tối, để không lỡ rời phòng thi.
  // Gán ngay khi vẽ (như runAction) vì #lenh= được đọc trong effect đầu tiên.
  menuAction.current = id => {
    if (id === 'theme') { toggleTheme(); return; }
    if (hasOpenExam() || isSafeExamBrowser()) return;
    if (id === 'exam') { setIsExerciseBankOpen(false); setIsExamOpen(true); return; }
    setIsExamOpen(false);
    if (id === 'run') { if (!isLoading) void runAction.current(); }
    else if (id === 'check') { if (!isLoading && !isChecking) startCheck(); }
    else if (id === 'bank') openExerciseBank();
    else if (id === 'tutor') { setIsExerciseBankOpen(false); setTutorOpen(open => !open); }
    else if (id === 'roadmap') window.location.href = './lo-trinh/index.html';
  };
  useEffect(() => {
    const onMenu = (e: Event) => { e.preventDefault(); menuAction.current((e as CustomEvent<string>).detail); };
    window.addEventListener('codelens:menu', onMenu);
    return () => window.removeEventListener('codelens:menu', onMenu);
  }, []);
  const changeMode = (mode: 'run' | 'visualize') => {
    invalidateRun(); setExecutionMode(mode); setTrace([]); setStdout(''); setIsDemo(false);
  };

  const playable = effectiveStage === 'visualize' && executionMode === 'visualize' && trace.length > 0 && !isStale;
  useEffect(() => { setFrame(null); setRunNotice(''); }, [currentStep, trace]);
  const doStepOver = () => { setIsPlaying(false); goToStep(stepOver(trace, currentStep, traceCode)); };
  const runToLine = (line: number) => {
    const target = nextRunOf(trace, currentStep, line);
    setIsPlaying(false);
    if (target !== undefined) goToStep(target);
    else setRunNotice(trace.some(e => e.line === line && e.callStack.length) ? `Dòng ${line} không chạy thêm lần nào sau bước này.` : `Dòng ${line} không được chạy trong bản ghi này.`);
  };
  const shortcutKey = useRef<(e: KeyboardEvent) => void>(() => {});
  shortcutKey.current = e => {
    const target = e.target as HTMLElement | null;
    if (!playable || isExamOpen || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const slider = target instanceof HTMLInputElement && target.type === 'range'; // moves by its own arrow keys
    if (slider ? e.key.startsWith('Arrow') : target?.closest?.('input, textarea, select, [contenteditable=true], .monaco-editor, [role=separator]')) return;
    if (document.querySelector('dialog[open]')) return;
    // Space presses the focused button; elsewhere it plays.
    if (e.key === ' ' && target?.closest?.('button, summary, a')) return;
    const key = e.key.toLowerCase();
    if (key === ' ') { if (currentStep < totalSteps - 1 || isPlaying) togglePlay(); }
    else if (key === 'arrowright') next();
    else if (key === 'arrowleft') prev();
    else if (key === 'r') reset();
    else if (key === 'o') doStepOver();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const listen = (e: KeyboardEvent) => shortcutKey.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const focusMode = vizFocus && effectiveStage === 'visualize' && executionMode === 'visualize';
  useEffect(() => {
    if (!focusMode) return;
    const leave = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setVizFocus(false); };
    window.addEventListener('keydown', leave);
    return () => window.removeEventListener('keydown', leave);
  }, [focusMode]);

  const saveStatus = sampleWorkspace
    ? 'Bạn đang thử mẫu riêng. Code chính được giữ và lưu trên trình duyệt; chạy mẫu không ghi đè bản lưu chính.'
    : saveFailed
    ? 'Không lưu được trong trình duyệt. Hãy sao chép code để giữ lại.'
    : savedRun && code === savedRun.code && stdin === savedRun.stdin && executionMode === savedRun.mode && standard === savedRun.standard
    ? `Đã lưu code và input ${selectedExercise ? `của bài ${selectedExercise.id} ` : ''}trên trình duyệt lúc ${new Date(savedRun.savedAt).toLocaleTimeString('vi-VN')}. Mở lại ${selectedExercise ? 'bài này' : 'web'} sẽ khôi phục bản này.`
    : savedRun
    ? 'Thay đổi chưa lưu — nhấn Chạy để lưu bản mới.'
    : 'Code và input sẽ tự động lưu trên trình duyệt khi bạn nhấn Chạy.';
  // Short form for the toolbar; the full sentence stays in the tooltip and for screen readers.
  const saveBadge = saveFailed && !sampleWorkspace
    ? { icon: <AlertTriangle size={14} />, text: 'Không lưu được', tone: 'warn' }
    : savedRun && !sampleWorkspace && code === savedRun.code && stdin === savedRun.stdin && executionMode === savedRun.mode && standard === savedRun.standard
    ? { icon: <CheckCircle2 size={14} />, text: `Đã lưu ${new Date(savedRun.savedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`, tone: 'ok' }
    : { icon: <CircleDashed size={14} />, text: sampleWorkspace ? 'Bản thử không lưu' : savedRun ? 'Chưa lưu' : 'Tự lưu khi Chạy', tone: 'muted' };

  const counts = useMemo(() => runningCounts(trace, facts), [trace, facts]);
  const prevEvent = currentStep > 0 ? trace[currentStep - 1] : null;
  const showTopErrorBanner = (compilationError || runtimeError) && !(effectiveStage === 'solve' && sampleFeedback?.status === 'error');

  const problemPane = selectedExercise ? (
    <div key="problem-pane" className="problem-column workspace-pane" role="tabpanel" aria-label="Đề bài và gợi ý">
      <div className="problem-pane">
        <div className="problem-head">
          <h2 ref={problemHeadingRef} tabIndex={-1}>{selectedExercise.title}</h2>
          <button onClick={() => openWorkspace(null)} className="icon-button" aria-label="Ẩn đề bài" title="Bỏ chọn bài tập, quay về code tự do"><X size={16} /></button>
        </div>
        <ExerciseStatement key={selectedExercise.id} exercise={selectedExercise} onUseInput={value => { editInput(value); setMobilePane('right'); }} />
        <div className="problem-actions">
          {selectedExercise.hints && selectedExercise.hints.length > 0 && (
            <button onClick={() => setShowHints(!showHints)} aria-expanded={showHints}>{showHints ? 'Ẩn gợi ý' : `Xem gợi ý (${selectedExercise.hints.length})`}</button>
          )}
          {EXERCISE_SOLUTIONS[selectedExercise.id] && <button onClick={() => previewExercise(selectedExercise)}>Xem code mẫu</button>}
          <button className="problem-go" onClick={startCheck} disabled={isLoading || isChecking}>
            {isChecking ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <ListChecks size={15} aria-hidden="true" />}
            Kiểm tra test
          </button>
        </div>
        {showHints && selectedExercise.hints && selectedExercise.hints.length > 0 && (
          <div className="p-3 rounded-lg bg-[var(--bg-panel)] text-[13px] leading-relaxed flex flex-col gap-2">
            {selectedExercise.hints.map((hint, i) => <p key={i}><strong>Gợi ý {i + 1}:</strong> {hint}</p>)}
          </div>
        )}
      </div>
      <div ref={setLeftCheckSlot} className="check-dock" />
      {checkRequest === 0 && sampleFeedback && sampleFeedback.status !== 'passed' && (
        <div className="check-dock">
          <LazyBoundary what="gợi ý kết quả chạy" onClose={() => setSampleFeedback(null)}>
            <SampleFeedbackPanel
              feedback={sampleFeedback}
              currentCode={code}
              exercise={selectedExercise}
              trace={isStale ? [] : trace}
              onRunFullCheck={startCheck}
              onForceVisualize={sampleFeedback.status === 'failed' && sampleFeedback.canVisualize ? () => transitionStage('visualize') : undefined}
              onClose={() => setSampleFeedback(null)}
            />
          </LazyBoundary>
        </div>
      )}
    </div>
  ) : null;

  const editorPane = (
    <div key="editor-pane" className="editor-pane workspace-pane">
      <div className="panel-heading editor-heading">
        <h2><Code2 size={15} aria-hidden="true" />{selectedExercise ? `Mã nguồn · ${selectedExercise.id}` : 'Mã nguồn C++'}</h2>
        <span className="editor-heading-meta">{effectiveStage === 'solve' ? 'Viết & kiểm tra code' : 'Đang đồng bộ theo bước chạy'}</span>
      </div>
      <div className="editor-content">
        <CodeEditor
          code={code}
          onChange={editCode}
          theme={theme}
          executionStep={currentStep}
          currentLine={effectiveStage !== 'visualize' || isStale || (currentEvent?.event === 'stdout' && currentEvent.callStack.length === 0) ? undefined : currentEvent?.line}
          error={compilationError}
          frameLine={playable && frame !== null ? frameLine(trace, currentStep, frame, traceCode) : undefined}
          highlightName={playable && hoverName && currentEvent && hoverName in currentEvent.variables ? hoverName : undefined}
          onHoverName={setHoverName}
          onLineNumber={playable ? runToLine : undefined}
        />
      </div>
      <div className="stdin-pane">
        <StdinInput value={stdin} onChange={editInput} />
      </div>
      {effectiveStage === 'solve' && executionMode === 'run' && nativeResult && (
        <section className="inline-native-output" aria-label="Kết quả chạy C++">
          <div className="inline-output-head">
            <strong>Kết quả chạy C++</strong>
            <span className={nativeResult.success ? 'is-done' : 'is-failed'}>{nativeResult.success ? 'Chạy xong' : 'Có lỗi'}</span>
          </div>
          <pre>{nativeResult.stdout || '(Không có đầu ra)'}</pre>
          {nativeResult.stderr && <pre className="console-error">{nativeResult.stderr}</pre>}
        </section>
      )}
    </div>
  );

  const resultPane = (
    <div
      key="result-pane"
      ref={resultRegionRef}
      tabIndex={-1}
      className="result-pane workspace-pane"
      role={selectedExercise ? 'tabpanel' : undefined}
      aria-label={selectedExercise ? 'Trực quan hóa và gợi ý tối ưu' : undefined}
    >
      {executionMode === 'run' ? (
        <section className="native-output" aria-label="Kết quả chạy C++">
          <div className="panel-heading">
            <h2>Kết quả chương trình</h2>
            {nativeResult && <span className={nativeResult.success ? 'is-done' : 'is-failed'}>{nativeResult.success ? 'Chạy xong' : 'Có lỗi'}</span>}
            {selectedExercise && (
              <div className="panel-tools">
                <button className="viz-tool" onClick={() => transitionStage('solve')}><BookOpen size={13} aria-hidden="true" />Xem lại đề bài</button>
              </div>
            )}
          </div>
          {selectedExercise && checkRequest === 0 && sampleFeedback?.status === 'passed' && (
            <LazyBoundary what="gợi ý tối ưu" onClose={() => setSampleFeedback(null)}>
              <SampleFeedbackPanel
                feedback={sampleFeedback}
                currentCode={code}
                exercise={selectedExercise}
                trace={[]}
                onRunFullCheck={startCheck}
                onShowProblem={() => transitionStage('solve')}
                onClose={() => setSampleFeedback(null)}
              />
            </LazyBoundary>
          )}
          {nativeResult ? (
            <div className="output-body">
              <pre>{nativeResult.stdout || '(Không có đầu ra)'}</pre>
              {nativeResult.stderr && <><h3>Lỗi và cảnh báo (stderr)</h3><pre>{nativeResult.stderr}</pre></>}
            </div>
          ) : (
            <StartHere title={isLoading ? 'Đang chạy chương trình…' : 'Kết quả sẽ hiện ở đây'} onSelectSample={isLoading ? undefined : setPreviewSample}>
              {isLoading ? 'Máy chủ đang biên dịch và chạy code của bạn.' : <>Nhấn Chạy hoặc <kbd>{RUN_KEY}</kbd> để biên dịch và xem đầu ra. Muốn xem code đi từng dòng thì chuyển sang Trực quan hóa, hoặc mở một bài mẫu.</>}
            </StartHere>
          )}
        </section>
      ) : (
        <>
          <div ref={setRightCheckSlot} className="result-check-slot" />
          {selectedExercise && checkRequest === 0 && sampleFeedback?.status === 'passed' && (
            <div className="result-check-slot">
              <LazyBoundary what="gợi ý tối ưu" onClose={() => setSampleFeedback(null)}>
                <SampleFeedbackPanel
                  feedback={sampleFeedback}
                  currentCode={code}
                  exercise={selectedExercise}
                  trace={isStale ? [] : trace}
                  onRunFullCheck={startCheck}
                  onShowProblem={() => transitionStage('solve')}
                  onClose={() => setSampleFeedback(null)}
                />
              </LazyBoundary>
            </div>
          )}
          <div className="viz-slot">
            <VisualizationPanel
              prevEvent={isStale ? null : prevEvent}
              nextEvent={isStale ? null : trace[currentStep + 1]}
              code={traceCode}
              event={isStale ? null : currentEvent}
              variableRoles={variableRoles}
              isDemo={isDemo}
              trace={trace}
              step={currentStep}
              facts={facts}
              hoverName={hoverName}
              onHoverName={setHoverName}
              onSelectSample={setPreviewSample}
              focusMode={focusMode}
              onToggleFocus={() => setVizFocus(on => !on)}
            />
          </div>
          {currentEvent && !isStale && <div className={`step-explanation ${explainOpen ? 'is-open' : ''}`} aria-live="polite">
            <div className="step-explanation-head">
              <span className="step-line">{currentEvent.event === 'stdout' && currentEvent.callStack.length === 0 ? <b>Đầu ra cuối bản ghi</b> : <><b>Dòng {currentEvent.line}</b><code>{traceCode.split('\n')[currentEvent.line - 1]?.trim()}</code></>}</span>
              {currentStep === totalSteps - 1 && <span className="text-xs text-[var(--accent)]">Đã đến cuối bản ghi{runtimeError ? ' — chương trình có lỗi, xem thông báo phía trên.' : '.'}</span>}
              <button className="viz-tool ml-auto" aria-expanded={explainOpen} onClick={() => setExplainChoice(explainOpen ? 'closed' : 'open')}>
                {explainOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}{explainOpen ? 'Thu gọn giải thích' : 'Mở giải thích'}
              </button>
            </div>
            {explainOpen && <SimpleStepExplanation event={currentEvent} previous={prevEvent} nextEvent={trace[currentStep + 1]} code={traceCode} trace={trace} counts={counts[currentStep]} />}
          </div>}
        </>
      )}
    </div>
  );

  const splitterEl = (
    <Splitter
      key="workspace-splitter"
      direction="columns"
      label={effectiveStage === 'solve' ? 'Độ rộng khung đề bài' : 'Độ rộng khung code'}
      value={split}
      min={25}
      max={75}
      step={2}
      initial={45}
      onChange={setSplit}
      fromPointer={(x, _y, bar) => {
        const grid = bar.parentElement!.getBoundingClientRect();
        return (x - grid.left) / grid.width * 100;
      }}
    />
  );

  return (
    <div className={`app-shell text-[var(--text-primary)] ${focusMode ? 'focus-viz' : ''}`}>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{stageAnnouncement}</div>
      {isExamOpen && <LazyBoundary what="phòng thi" onClose={() => setIsExamOpen(false)}>
        <ExamMode key={examDraft?.id ?? 'lobby'} theme={theme} initialDraft={examDraft} onExit={() => { setIsExamOpen(false); setExamDraft(null); }} />
      </LazyBoundary>}
      <SamplePreview sample={previewSample} onClose={() => setPreviewSample(null)} onTry={handleSelectSample} />
      {bankLoaded && <LazyBoundary what="ngân hàng bài tập" onClose={() => { setIsExerciseBankOpen(false); setBankLoaded(false); }}>
        <ExerciseBankModal
          isOpen={isExerciseBankOpen}
          onClose={() => setIsExerciseBankOpen(false)}
          onSelect={handleSelectExercise}
          onPreview={previewExercise}
          currentId={selectedExercise?.id}
        />
      </LazyBoundary>}
      <Header
        theme={theme}
        toggleTheme={toggleTheme}
        onSelectSample={setPreviewSample}
        onOpenExerciseBank={openExerciseBank}
        onOpenExam={() => setIsExamOpen(true)}
        onOpenTutor={() => setTutorOpen(open => !open)}
        tutorOpen={tutorOpen}
        connection={connection}
        onCheckConnection={checkConnection}
      />

      <div className="workbar">
        <div className="workbar-file">
          {selectedExercise ? <>
            <div className="pane-switch" role="tablist" aria-label="Bố cục làm việc">
              <button role="tab" aria-selected={effectiveStage === 'solve'} onClick={() => transitionStage('solve')}>
                <BookOpen size={15} aria-hidden="true" />Đề bài | Code
              </button>
              <button role="tab" aria-selected={effectiveStage === 'visualize'} onClick={() => transitionStage('visualize')}>
                {checkOutcome === 'passed' || sampleFeedback?.status === 'passed'
                  ? <CheckCircle2 size={15} className="text-[var(--go)]" aria-hidden="true" />
                  : <Sparkles size={15} aria-hidden="true" />}
                Code | Trực quan
              </button>
            </div>
            <span className="exercise-chip" title={`${selectedExercise.id} ${selectedExercise.title}`}>{selectedExercise.id} {selectedExercise.title}</span>
          </> : sampleWorkspace ? <span className="sample-pill" title={saveStatus}>
            <FlaskConical size={15} aria-hidden="true" /><span><span className="sample-pill-label">Đang thử mẫu </span><b>{sampleWorkspace}</b></span>
            <button onClick={returnToMain}>Quay về code chính</button>
          </span> : <span className="file-label">Code của tôi</span>}
          <span role="status" aria-live="polite" className={`save-status save-${saveBadge.tone}`} title={saveStatus}>
            {saveBadge.icon}<span aria-hidden="true">{saveBadge.text}</span><span className="sr-only">{saveStatus}</span>
          </span>
        </div>
        <div className="workbar-run">
          <select aria-label="Chuẩn C++" value={standard} disabled={isLoading} onChange={e => { invalidateRun(); setStandard(e.target.value as 'gnu++17' | 'gnu++20'); setTrace([]); setStdout(''); }}>
            <option value="gnu++17">C++17</option><option value="gnu++20">C++20</option>
          </select>
          <div className="mode-switch" role="group" aria-label="Chế độ chạy">
            <button aria-pressed={executionMode === 'visualize'} disabled={isLoading} onClick={() => changeMode('visualize')}><Sparkles size={15} aria-hidden="true" />Trực quan hóa</button>
            <button aria-pressed={executionMode === 'run'} disabled={isLoading} onClick={() => changeMode('run')}><Terminal size={15} aria-hidden="true" />Chạy C++</button>
          </div>
          <button
            className={`check-button ${effectiveStage === 'solve' ? 'is-featured' : ''}`}
            onClick={startCheck}
            disabled={isLoading || isChecking}
            title="Chấm bộ test: giữ đề bài & gợi ý sửa nếu sai, chuyển sang trực quan hóa & gợi ý tối ưu Big-O nếu đúng"
          >
            {isChecking ? <Loader2 size={16} className="animate-spin" /> : <ListChecks size={16} />}Kiểm tra
          </button>
          <button className="run-button" onClick={handleRun} disabled={isLoading} title={`Chạy (${RUN_KEY})`} aria-label="Chạy">
            {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Play size={15} fill="currentColor" />}
            {isLoading ? 'Đang chạy…' : 'Chạy'}
          </button>
        </div>
      </div>
      {(connectionError || error) && (
        <div role="alert" className="p-3 bg-red-500/15 border-l-4 border-red-500 text-[var(--text-primary)] flex items-center justify-between text-sm">
          <div><strong>{connectionError ? 'Chưa kết nối máy chủ chạy code' : 'Không thể hoàn tất lần chạy'}</strong>
            <details className="text-xs mt-1"><summary>Chi tiết kỹ thuật</summary><p className="mt-2 break-words">{connectionError || error}</p></details>
          </div>
          <button onClick={checkConnection} className="bg-red-500 hover:bg-red-600 text-white px-3 py-1 rounded text-xs transition-colors ml-4 whitespace-nowrap">
            Kiểm tra lại kết nối
          </button>
        </div>
      )}
      {showTopErrorBanner && <div role="alert" className="p-3 bg-red-500/15 text-red-500 whitespace-pre-wrap">{compilationError || runtimeError}</div>}
      {isStale && effectiveStage === 'visualize' && (
        <div className="notice-amber px-4 py-2 text-sm flex justify-center items-center gap-4">
          <span>Code hoặc input đã thay đổi. Kết quả đã cũ — cần chạy lại.</span>
          <button onClick={handleRun} className="notice-action px-3 py-1 rounded text-xs font-semibold">
            Chạy lại để cập nhật
          </button>
        </div>
      )}

      <div className="pane-tabs" role="group" aria-label="Khung đang xem">
        {effectiveStage === 'solve' ? <>
          <button aria-pressed={mobilePane === 'left'} onClick={() => setMobilePane('left')}><BookOpen size={16} />Đề bài</button>
          <button aria-pressed={mobilePane === 'right'} onClick={() => setMobilePane('right')}><Code2 size={16} />Code</button>
        </> : <>
          <button aria-pressed={mobilePane === 'left'} onClick={() => setMobilePane('left')}><Code2 size={16} />Code</button>
          <button aria-pressed={mobilePane === 'right'} onClick={() => setMobilePane('right')}>{executionMode === 'run' ? <><Terminal size={16} />Kết quả</> : <><Sparkles size={16} />Trực quan</>}</button>
        </>}
      </div>

      <div
        ref={workspaceGridRef}
        className={`workspace-grid stage-${effectiveStage}`}
        data-pane={mobilePane}
        style={{ '--split': `${split}%` } as CSSProperties}
      >
        {effectiveStage === 'solve'
          ? [problemPane, splitterEl, editorPane]
          : [editorPane, splitterEl, resultPane]}
      </div>

      {checkRequest > 0 && (
        <LazyBoundary what="bảng kiểm tra" onClose={() => { setCheckRequest(0); setIsChecking(false); }}>
          <CheckPanel
            request={checkRequest}
            code={code}
            stdin={stdin}
            standard={standard}
            exercise={selectedExercise}
            trace={isStale ? [] : trace}
            traceCode={traceCode}
            traceStdin={traceStdin}
            placement={effectiveStage}
            portalTarget={effectiveStage === 'solve' ? leftCheckSlot : rightCheckSlot}
            onVisualize={visualizeFromCheck}
            onSilentTrace={silentTraceFromCheck}
            onOutcome={handleCheckOutcome}
            onShowProblem={selectedExercise ? () => transitionStage('solve') : undefined}
            onJump={step => {
              setIsPlaying(false);
              if (effectiveStage !== 'visualize') transitionStage('visualize');
              goToStep(step);
              document.querySelector('.viz-slot')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }}
            onChangeInput={editInput}
            onChangeCode={editCode}
            onBusy={setIsChecking}
            onClose={() => { setCheckRequest(0); setIsChecking(false); }}
          />
        </LazyBoundary>
      )}

      {effectiveStage === 'visualize' && executionMode === 'visualize' && <>
      <BottomTabs
        leading={<ControlBar
        hideRun
        onRun={handleRun}
        isLoading={isLoading}
        isPlaying={isPlaying}
        togglePlay={togglePlay}
        onNext={next}
        onPrev={prev}
        onReset={reset}
        currentStep={currentStep}
        totalSteps={totalSteps}
        onSeek={goToStep}
        speed={speed}
        onSpeedChange={setSpeed}
        hasTrace={trace.length > 0 && !isStale}
        onStepOver={doStepOver}
        facts={facts}
        skipInput={readsInput ? skipInput : undefined}
        onSkipInput={on => setSkipInput(on ? 'yes' : 'no')}
        notice={runNotice}
        info={!isStale && trace.length > 0 ? <TraceSummary trace={trace} facts={facts} /> : undefined}
      />}
        event={isStale ? null : currentEvent}
        prevEvent={prevEvent}
        nextEvent={trace[currentStep + 1]}
        variableRoles={variableRoles}
        onRoleChange={handleRoleChange}
        stdout={isStale ? "" : stdout}
        compilationError={compilationError}
        runtimeError={runtimeError}
        sandboxWarning={sandboxWarning}
        code={code}
        trace={isStale ? [] : trace}
        step={currentStep}
        frame={frame}
        onSelectFrame={setFrame}
      />
      </>}

      {tutorOpen ? <LazyBoundary what="gia sư" onClose={() => setTutorOpen(false)}><TutorPanel onClose={() => setTutorOpen(false)} context={{
        code: trace.length && !isStale ? traceCode : code,
        trace: isStale ? [] : trace,
        step: currentStep,
        stdin: traceStdin,
        exercise: selectedExercise,
        runtimeError, compilationError,
        timeLimitExceeded: runLimits.time, stepLimitExceeded: runLimits.steps,
      }} /></LazyBoundary> : null}
    </div>
  );
}

export default App;
