import { useState } from 'react';
import { BookOpen, Clock, Flag, LoaderCircle, Maximize, Send, ShieldAlert, TriangleAlert, WifiOff } from 'lucide-react';
import { chapterTitle, difficultyLabel, retakeSpec } from '../data/exams';
import type { ExamSpec } from '../data/exams';
import { languageInfo, starterFor } from '../data/languages';
import type { ExamLanguage } from '../data/languages';
import type { ExamProblem, ExamQuestion } from '../engine/examApi';
import { finishedSpec, formatClock, problemCode, problemLanguage } from '../engine/examStore';
import type { ThemeMode } from '../engine/types';
import { useExamSession } from '../hooks/useExamSession';
import { examOpenElsewhere, useProctoring } from '../hooks/useProctoring';
import { leaveFullscreen } from '../engine/fullscreen';
import { HighlightedCode } from './HighlightedCode';
import { sessionTag } from './exam/Certificate';
import { ExamLobby } from './exam/ExamLobby';
import { Watermark } from './exam/ExamParts';
import { ProblemView, TheoryView } from './exam/ExamQuestions';
import { ResultsView } from './exam/ExamResults';

interface ExamModeProps {
  theme: ThemeMode;
  onExit: () => void;
  /** Đề soạn sẵn hiện ở phòng chờ (vd. mở từ link Lộ trình học); người học vẫn bấm Bắt đầu. */
  initialDraft?: ExamSpec | null;
}

export function ExamMode({ theme, onExit, initialDraft = null }: ExamModeProps) {
  const api = useExamSession();
  const { session, exam, running, lock, busy, error, lost, offline, warning, now, history, confirmSubmit, setConfirmSubmit, update, submit, grade, written, sessionRef, submittingRef } = api;
  const proctoring = useProctoring(api);
  const { proctored, needFullscreen, hidden, addViolation } = proctoring;
  const [startError, setStartError] = useState<string | null>(null);
  // Chỉ số bài lập trình đang mở; -1: trang lý thuyết (đề không có lý thuyết thì về bài 1).
  const [current, setCurrent] = useState(-1);
  const [editorRevision, setEditorRevision] = useState(0);

  const start = async (nextSpec: ExamSpec, candidate: string) => {
    setStartError(null);
    // Toàn màn hình phải bật ngay trong cú bấm, trước khi chờ máy chủ.
    let obstacle = await proctoring.prepare(nextSpec);
    if (!obstacle && await examOpenElsewhere()) obstacle = 'Đang có một bài thi chạy ở tab khác. Hãy làm tiếp ở tab đó hoặc đóng nó trước.';
    if (!obstacle) {
      proctoring.reset();
      obstacle = await api.begin(nextSpec, candidate);
    }
    if (obstacle) { await leaveFullscreen(); setStartError(obstacle); return; }
    setCurrent(-1);
  };

  const resetAll = () => { api.discard(); setCurrent(-1); };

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
              <button onClick={onExit} className="px-4 py-2 rounded-lg border border-[var(--border)]">Quay về CodeLens</button>
            </div>}
      </div>
    );
  }

  const overlay = busy && (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/60 p-4" role="status">
      <div className="max-w-md rounded-lg bg-[var(--bg-panel)] p-6 flex items-center gap-3"><LoaderCircle className="animate-spin shrink-0" /> {busy}</div>
    </div>
  );

  // ---------- Chọn / tạo đề ----------
  if (!session || !exam) {
    return (
      <div className={`${shell} overflow-auto`} role="dialog" aria-label="Chọn đề thi">
        <ExamLobby initialDraft={initialDraft} onStart={start} onExit={onExit} startError={startError} history={history}
          onClearHistory={api.forgetHistory} />
        {overlay}
      </div>
    );
  }

  // ---------- Máy chủ không nhận ra phiên thi ----------
  if (lost && !session.submittedAt) {
    return (
      <div className={`${shell} overflow-auto`} role="alertdialog" aria-label="Phiên thi bị mất">
        <div className="max-w-3xl w-full mx-auto p-4 md:p-8 flex flex-col gap-4 text-sm">
          <h2 className="text-xl font-bold flex items-center gap-2"><ShieldAlert className="text-red-500" /> Phiên thi không tiếp tục được</h2>
          <p role="alert" className="p-3 rounded-lg bg-red-500/15 text-red-500">{lost}</p>
          <p>Bài này không chấm được nữa. Code bạn đã viết ở bên dưới để chép lại nếu cần; hãy báo giảng viên mã phiên <strong className="font-mono">{sessionTag(session.sid)}</strong>.</p>
          {exam.problems.filter(p => written(p.id)).map(p => (
            <section key={p.id} className="flex flex-col gap-2">
              <h3 className="font-semibold">{p.title} <span className="font-normal text-[var(--text-secondary)]">({languageInfo(problemLanguage(session, p.id)).label})</span></h3>
              <HighlightedCode code={problemCode(session, p.id)} language={problemLanguage(session, p.id)} label={`Code của ${p.title}`} />
            </section>
          ))}
          <button onClick={() => { void leaveFullscreen(); resetAll(); }} className="self-start px-4 py-2 rounded-lg bg-[var(--solid)] text-[var(--on-solid)]">Đóng phiên thi</button>
        </div>
      </div>
    );
  }

  // ---------- Kết quả ----------
  if (session.submittedAt) {
    return (
      <div className={`${shell} overflow-auto`} role="dialog" aria-label="Kết quả bài thi">
        <ResultsView session={session} busy={busy} error={error} onRegrade={() => { void grade(); }} startError={startError}
          onRetake={() => { void start(retakeSpec(finishedSpec(session)), session.candidate); }} onNew={resetAll} onExit={() => { if (!busy) onExit(); }} />
      </div>
    );
  }

  // ---------- Đang làm bài ----------
  const hasTheory = exam.questions.length > 0;
  const onTheory = hasTheory && (current < 0 || exam.problems.length === 0);
  const index = Math.max(0, Math.min(current, exam.problems.length - 1));
  const problem = onTheory ? undefined : exam.problems[index];
  const remaining = session.endsAt - now;
  const touchedCount = exam.problems.filter(p => written(p.id)).length;
  const answeredCount = exam.questions.filter(q => session.answers[q.id] !== undefined).length;
  // Đã bấm nộp thì bài làm đứng yên, kể cả khi đang chờ mạng để nộp lại.
  const edit = (fn: Parameters<typeof update>[0]) => { if (!submittingRef.current) update(fn); };
  const chooseAnswer = (q: ExamQuestion, option: number) => edit(s => ({ ...s, answers: { ...s.answers, [q.id]: option } }));
  const jumpToQuestion = (id: string) => {
    setCurrent(-1);
    window.setTimeout(() => document.getElementById(`theory-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
  };
  const flags = new Set(session.marked);
  const changeCode = (p: ExamProblem, i: number, code: string) => {
    const pasted = proctoring.checkInsert(p.id, problemCode(sessionRef.current ?? session, p.id), code);
    if (pasted) {
      edit(s => ({ ...s, codes: { ...s.codes, [p.id]: pasted.kept } }));
      setEditorRevision(v => v + 1); // dựng lại editor với code trước lần chèn
      addViolation(`Chèn một khối ${pasted.inserted} ký tự vào bài ${i + 1} (nghi dán code từ nguồn ngoài) — đã hoàn tác`);
      return;
    }
    edit(s => ({ ...s, codes: { ...s.codes, [p.id]: code } }));
  };
  // Đổi ngôn ngữ thay code bằng khung mẫu của ngôn ngữ mới (ProblemView hỏi lại trước nếu đã viết code).
  // Không phải thao tác gõ phím nên đặt lại InsertGuard, tránh bị tính là dán code.
  const changeLanguage = (p: ExamProblem, language: ExamLanguage) => {
    const code = starterFor(language);
    proctoring.acceptCode(p.id, code);
    edit(s => ({ ...s, codes: { ...s.codes, [p.id]: code }, langs: { ...s.langs, [p.id]: language } }));
    setEditorRevision(r => r + 1);
  };
  const toggleFlag = (id: string) => edit(s => ({ ...s, marked: s.marked.includes(id) ? s.marked.filter(x => x !== id) : [...s.marked, id] }));
  const violationCount = session.violations.length + session.events.length;

  return (
    <div className={shell} role="dialog" aria-label={`Đang thi: ${exam.title}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-[var(--border)] bg-[var(--bg-panel)]">
        <strong className="truncate">{exam.title}</strong>
        <div className="flex items-center gap-4 text-sm">
          <span className={`flex items-center gap-1 font-mono text-lg ${remaining < 5 * 60_000 ? 'text-red-500 animate-pulse' : ''}`} aria-label="Thời gian còn lại">
            <Clock size={18} /> {formatClock(remaining)}
          </span>
          {proctored
            ? <span className={`flex items-center gap-1 ${violationCount ? 'text-red-500' : 'text-[var(--text-secondary)]'}`}>
                <ShieldAlert size={16} /> Vi phạm {violationCount}/{exam.maxViolations}
              </span>
            : <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-500"><BookOpen size={14} /> Luyện tập</span>}
          <button onClick={() => setConfirmSubmit(true)} disabled={!!busy} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--go-solid)] text-[var(--on-go)] font-semibold hover:opacity-90 disabled:opacity-50">
            <Send size={16} /> Nộp bài
          </button>
        </div>
      </header>

      {offline && (
        <div role="alert" className="px-4 py-2 bg-orange-500/15 text-orange-500 text-sm flex items-center gap-2">
          <WifiOff size={16} className="shrink-0" /> {proctored
            ? 'Mất kết nối với máy chủ giám sát. Quá 45 giây sẽ bị tính một vi phạm; bài làm vẫn được lưu trên máy này.'
            : 'Mất kết nối với máy chủ. Bài làm vẫn được lưu trên máy này; cần có mạng lại để nộp.'}
        </div>
      )}
      {warning && <div role="alert" className="px-4 py-2 bg-red-500/15 text-red-500 text-sm flex items-center gap-2"><TriangleAlert size={16} /> {warning}</div>}

      <div className={`flex-1 flex flex-col md:flex-row min-h-0 ${hidden || busy ? 'blur-sm pointer-events-none select-none' : ''}`} aria-hidden={hidden || !!busy}>
        <nav className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-[var(--border)] bg-[var(--bg-secondary)] p-3 flex flex-col gap-2 overflow-auto text-sm" aria-label="Danh sách bài">
          {hasTheory && (
            <>
              <button onClick={() => setCurrent(-1)} aria-current={onTheory}
                className={`text-left font-semibold px-2 py-1.5 rounded-lg border ${onTheory ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]' : 'border-[var(--border)]'} bg-[var(--bg-panel)]`}>
                Lý thuyết ({answeredCount}/{exam.questions.length} đã trả lời)
              </button>
              <div className="grid grid-cols-6 gap-1" aria-label="Câu lý thuyết">
                {exam.questions.map((q, i) => {
                  const done = session.answers[q.id] !== undefined;
                  return (
                    <button key={q.id} onClick={() => jumpToQuestion(q.id)} aria-label={`Câu ${i + 1}${done ? ' (đã trả lời)' : ''}`}
                      className={`relative h-7 rounded-lg border text-xs ${done ? 'bg-[var(--solid)] text-[var(--on-solid)] border-[var(--accent)]' : 'bg-[var(--bg-panel)] border-[var(--border)]'}`}>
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
              const touched = written(p.id);
              const active = !onTheory && index === i;
              return (
                <button key={p.id} onClick={() => setCurrent(i)} aria-current={active} title={`${p.chapter} · ${chapterTitle(p.chapter)} · ${difficultyLabel(p.difficulty)}`}
                  className={`relative px-2 py-1.5 rounded-lg border text-left text-xs whitespace-nowrap md:whitespace-normal ${active ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]' : 'border-[var(--border)]'} ${touched ? 'bg-[var(--solid)] text-[var(--on-solid)]' : 'bg-[var(--bg-panel)]'}`}>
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
            <TheoryView questions={exam.questions} answers={session.answers} onAnswer={chooseAnswer}
              flags={flags} onToggleFlag={toggleFlag} />
          ) : (
          <ProblemView key={problem.id} problem={problem} index={index} theme={theme}
            flagged={flags.has(problem.id)} onToggleFlag={() => toggleFlag(problem.id)}
            code={problemCode(session, problem.id)}
            language={problemLanguage(session, problem.id)} onLanguageChange={language => changeLanguage(problem, language)}
            editorRevision={editorRevision} onChange={code => changeCode(problem, index, code)} />
          )}
        </main>
      </div>

      {proctored && <Watermark code={sessionTag(session.sid)} candidate={session.candidate} at={now} theme={theme} />}

      {needFullscreen && !busy && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4" role="alertdialog" aria-label="Yêu cầu toàn màn hình">
          <div className="max-w-md w-full rounded-lg bg-[var(--bg-panel)] border border-red-500/50 p-6 flex flex-col gap-4 text-center">
            <ShieldAlert size={40} className="mx-auto text-red-500" />
            <h3 className="text-lg font-bold">Bạn đã rời chế độ toàn màn hình</h3>
            <p className="text-sm text-[var(--text-secondary)]">Đã ghi nhận vi phạm {violationCount}/{exam.maxViolations}. Đồng hồ vẫn đang chạy. Quay lại toàn màn hình để tiếp tục làm bài.</p>
            <button onClick={proctoring.backToFullscreen} className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[var(--solid)] text-[var(--on-solid)] font-medium">
              <Maximize size={16} /> Quay lại toàn màn hình
            </button>
          </div>
        </div>
      )}

      {overlay}

      {confirmSubmit && !busy && (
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
              <button onClick={() => setConfirmSubmit(false)} className="px-4 py-2 rounded-lg border border-[var(--border)]">Tiếp tục làm</button>
              <button onClick={() => submit()} className="px-4 py-2 rounded-lg bg-[var(--go-solid)] text-[var(--on-go)] font-semibold">Nộp bài</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
