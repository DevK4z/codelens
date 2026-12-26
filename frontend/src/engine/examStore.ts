import { PRESET_SPECS, chapterRank, outlineExam, roundPoints } from '../data/exams.ts';
import type { Difficulty, ExamSpec } from '../data/exams.ts';
import { DEFAULT_LANGUAGE, isExamLanguage, starterFor } from '../data/languages.ts';
import type { ExamLanguage } from '../data/languages.ts';
import type { ChapterScore, Exam, ExamFlag, ExamResult, ResultQuestion, SentCode, Solution, StartedExam, SubmitReason, TestVerdict, Violation } from './examApi.ts';
import { EXAM_SESSION_KEY } from './examSession.ts';
import { hasValidSeal, withSeal } from './proctoring.ts';

/** Bài làm lưu trong trình duyệt. Thời gian, vi phạm và điểm chỉ là bản sao của máy chủ. */
export interface ExamSession {
  version: 4;
  sid: string;
  token: string;
  spec: ExamSpec;
  exam: Exam;
  candidate: string;
  startedAt: number;
  endsAt: number;
  codes: Record<string, string>;
  /** Ngôn ngữ đang dùng cho từng bài; bài không có trong đây dùng C++. */
  langs: Record<string, ExamLanguage>;
  /** Câu lý thuyết đã chọn: id câu → vị trí lựa chọn trên màn hình. */
  answers: Record<string, number>;
  marked: string[]; // id câu/bài được đánh dấu "xem lại"
  violations: Violation[];
  /** Vi phạm máy chủ chưa xác nhận đã nhận. `n` tăng dần để gửi lại không bị tính hai lần. */
  events: { n: number; reason: string }[];
  eventSeq: number;
  /** Giờ máy chủ trừ giờ máy này ở lần liên lạc gần nhất, để hiện đồng hồ khi vừa mở lại trang. */
  clockOffset: number;
  notes: ExamFlag[];
  /** Đã bấm nộp hoặc hết giờ nhưng máy chủ chưa nhận: bài làm không sửa được nữa. */
  submitting?: boolean;
  submittedAt?: number;
  submitReason?: SubmitReason;
  /** Lỗi biên dịch hoặc lỗi chạy đầu tiên của từng bài. */
  messages?: Record<string, string>;
  result?: ExamResult;
  /** Dữ liệu đọc lại từ storage không khớp chữ ký (bị sửa ngoài ứng dụng). Giữ nguyên khi lưu lại. */
  tampered?: boolean;
}

export { EXAM_SESSION_KEY };
export const EXAM_HISTORY_KEY = 'codelens.exam-history.v1';
export const EXAM_HISTORY_LIMIT = 30;

export function createSession(started: StartedExam, spec: ExamSpec, candidate = '', now = Date.now()): ExamSession {
  const { sid, token, exam, startedAt, endsAt, violations, flags } = started;
  return {
    version: 4, sid, token, spec, exam, candidate, startedAt, endsAt, violations, notes: flags, clockOffset: started.now - now,
    codes: Object.fromEntries(exam.problems.map(p => [p.id, starterFor(DEFAULT_LANGUAGE)])),
    langs: {}, answers: {}, marked: [], events: [], eventSeq: 0,
  };
}

export const problemLanguage = (session: Pick<ExamSession, 'langs'>, id: string): ExamLanguage => session.langs[id] ?? DEFAULT_LANGUAGE;
export const problemCode = (session: Pick<ExamSession, 'codes'>, id: string): string => session.codes[id] ?? starterFor(DEFAULT_LANGUAGE);

/** Code của mọi bài theo dạng máy chủ nhận. */
export function sentCodes(session: ExamSession): Record<string, SentCode> {
  return Object.fromEntries(session.exam.problems.map(p => [p.id, { code: problemCode(session, p.id), language: problemLanguage(session, p.id) }]));
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storage(): KeyValueStore | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function loadSession(store = storage()): ExamSession | null {
  try {
    const raw: unknown = JSON.parse(store?.getItem(EXAM_SESSION_KEY) ?? 'null');
    if (!isRecord(raw) || raw.version !== 4 || !isRecord(raw.exam) || !Array.isArray(raw.exam.problems) || !Array.isArray(raw.exam.questions)) return null;
    if (![raw.token, raw.sid].every(x => typeof x === 'string') || ![raw.startedAt, raw.endsAt, raw.eventSeq, raw.clockOffset].every(x => typeof x === 'number')) return null;
    if (![raw.spec, raw.codes, raw.langs, raw.answers].every(isRecord) || ![raw.marked, raw.violations, raw.events, raw.notes].every(Array.isArray)) return null;
    const { seal: _seal, ...session } = raw;
    if (!hasValidSeal(raw)) session.tampered = true;
    return session as unknown as ExamSession;
  } catch { return null; }
}

export function saveSession(session: ExamSession, store = storage()): boolean {
  try { store?.setItem(EXAM_SESSION_KEY, JSON.stringify(withSeal(session))); return !!store; } catch { return false; }
}

export function clearSession(store = storage()): void {
  try { store?.removeItem(EXAM_SESSION_KEY); } catch { /* Storage may be blocked. */ }
}

// ---------------- Lịch sử làm bài ----------------

/** Một bài lập trình khi xem lại. Lần làm cũ thiếu một số phần. */
export interface ReviewItem {
  id: string;
  title: string;
  chapter: string;
  difficulty: Difficulty;
  points: number;
  sampleCount?: number;
  code?: string;
  language?: ExamLanguage; // không có = C++
  verdicts?: TestVerdict[];
  score?: number;
  message?: string;
  solution?: Solution | null; // undefined: lần làm được lưu trước khi lời giải chuyển về máy chủ
}

export interface ExamHistoryEntry {
  id: string; // sid của máy chủ; lần làm cũ: `${spec.id}@${startedAt}`
  at: number; // thời điểm nộp
  title: string;
  proctored: boolean;
  score: number;
  max: number;
  durationMs: number;
  byChapter: ChapterScore[];
  spec: ExamSpec; // để "làm lại đề này"
  certificate?: string;
  /** Đáp án, lời giải và bài làm máy chủ trả về sau khi nộp. */
  review?: { questions: ResultQuestion[]; problems: ReviewItem[] };
  /** Chỉ có ở các lần làm trước khi chấm ở máy chủ, theo id trong ngân hàng đề. */
  codes?: Record<string, string>;
  verdicts?: Record<string, TestVerdict[]>;
  langs?: Record<string, ExamLanguage>;
  /** Phiên thi bị sửa, mất giám sát hoặc nộp trễ; hoặc bản ghi thiếu/sai chữ ký. */
  unverified?: boolean;
}

/** Giới hạn mỗi bài để lịch sử 30 lần làm vẫn vừa localStorage. */
export const HISTORY_CODE_LIMIT = 20_000;

export const byChapterOrder = (rows: ChapterScore[]) => [...rows].sort((a, b) => chapterRank(a.chapter) - chapterRank(b.chapter));
/** Có dấu hiệu làm kết quả không đáng tin (máy chủ khởi động lại không phải lỗi của thí sinh). */
export const isDoubtful = (flags: ExamFlag[]) => flags.some(f => f !== 'restored');

export function reviewItems(session: ExamSession): ReviewItem[] {
  return (session.result?.problems ?? []).map(({ id, title, chapter, difficulty, points, samples, verdicts, score, solution }) => ({
    id, title, chapter, difficulty, points, sampleCount: samples.length, verdicts, score, solution,
    code: problemCode(session, id), language: problemLanguage(session, id), message: session.messages?.[id],
  }));
}

/** Đề đã làm, theo id trong ngân hàng đề (chỉ biết sau khi nộp). */
export function finishedSpec(session: ExamSession): ExamSpec {
  const { result, spec } = session;
  return result ? { ...spec, title: result.title, problemIds: result.problems.map(p => p.bankId), theoryIds: result.questions.map(q => q.bankId) } : spec;
}

export function historyEntry(session: ExamSession): ExamHistoryEntry | null {
  const { result } = session;
  if (!result) return null;
  return {
    id: result.sid, at: result.submittedAt, title: result.title, proctored: session.exam.proctored, score: result.score, max: result.max,
    durationMs: result.submittedAt - result.startedAt, byChapter: byChapterOrder(result.byChapter), spec: finishedSpec(session),
    ...(result.certificate ? { certificate: result.certificate } : {}),
    review: { questions: result.questions, problems: reviewItems(session).map(p => ({ ...p, code: p.code?.slice(0, HISTORY_CODE_LIMIT) })) },
    ...(session.tampered || isDoubtful(result.flags) ? { unverified: true } : {}),
  };
}

/** Kiểm tra và chuẩn hóa spec đọc từ lịch sử. */
export function normalizeSpec(raw: unknown): ExamSpec | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.title !== 'string' || typeof raw.durationMinutes !== 'number' || !Array.isArray(raw.problemIds)) return null;
  const preset = PRESET_SPECS.find(p => p.id === raw.id);
  if (preset) return preset;
  const ids = (list: unknown) => (Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  const problemIds = ids(raw.problemIds), theoryIds = ids(raw.theoryIds);
  if (!problemIds.length && !theoryIds.length) return null;
  return {
    id: raw.id, title: raw.title, durationMinutes: raw.durationMinutes, problemIds, theoryIds,
    description: typeof raw.description === 'string' ? raw.description : '',
    maxViolations: typeof raw.maxViolations === 'number' ? raw.maxViolations : 3,
    proctored: raw.proctored !== false,
    problemPoints: typeof raw.problemPoints === 'number' ? raw.problemPoints : problemIds.length ? 10 / problemIds.length : 0,
    theoryPoints: typeof raw.theoryPoints === 'number' ? raw.theoryPoints : 0,
  };
}

function recordOf<T>(value: unknown, ok: (v: unknown) => v is T): Record<string, T> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter((kv): kv is [string, T] => ok(kv[1]));
  return entries.length ? Object.fromEntries(entries) : undefined;
}
const isText = (v: unknown): v is string => typeof v === 'string';
const isVerdicts = (v: unknown): v is TestVerdict[] => Array.isArray(v) && v.every(isText);

export function loadHistory(store = storage()): ExamHistoryEntry[] {
  try {
    const list: unknown = JSON.parse(store?.getItem(EXAM_HISTORY_KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.flatMap((e: Partial<ExamHistoryEntry> | null) => {
      const spec = e && normalizeSpec(e.spec);
      if (!e || !spec || typeof e.id !== 'string' || typeof e.score !== 'number' || typeof e.at !== 'number' || !Array.isArray(e.byChapter)) return [];
      const review = isRecord(e.review) && Array.isArray(e.review.questions) && Array.isArray(e.review.problems) ? e.review : undefined;
      return [{
        id: e.id, at: e.at, title: String(e.title ?? spec.title), proctored: e.proctored !== false, score: e.score, max: Number(e.max) || 10,
        durationMs: Number(e.durationMs) || 0, byChapter: e.byChapter, spec, review, certificate: isText(e.certificate) ? e.certificate : undefined,
        codes: recordOf(e.codes, isText), verdicts: recordOf(e.verdicts, isVerdicts), langs: recordOf(e.langs, isExamLanguage),
        unverified: e.unverified === true || !hasValidSeal(e) || undefined,
      }];
    });
  } catch { return []; }
}

/** Phần xem lại được của một lần làm trước khi chấm ở máy chủ: tên bài, code và kết quả từng test. */
export function legacyReview(entry: ExamHistoryEntry): ReviewItem[] {
  return (outlineExam(entry.spec)?.problems ?? []).map(p => {
    const verdicts = entry.verdicts?.[p.id];
    return {
      ...p, code: entry.codes?.[p.id], language: entry.langs?.[p.id], verdicts,
      score: verdicts?.length ? p.points * verdicts.filter(v => v === 'AC').length / verdicts.length : undefined,
    };
  });
}

/** Thêm hoặc cập nhật (theo id) một lần làm bài; giữ tối đa EXAM_HISTORY_LIMIT lần gần nhất. */
export function recordHistory(entry: ExamHistoryEntry, store = storage()): ExamHistoryEntry[] {
  const list = [entry, ...loadHistory(store).filter(e => e.id !== entry.id)]
    .sort((a, b) => b.at - a.at)
    .slice(0, EXAM_HISTORY_LIMIT);
  // Bộ nhớ đầy: bỏ dần phần xem lại của các lần làm cũ nhất (vẫn giữ điểm) rồi thử lại.
  for (let keep = list.length; keep >= 0; keep--) {
    const trimmed = list.map((e, i) => (i < keep ? e : { ...e, codes: undefined, review: undefined }));
    try { store?.setItem(EXAM_HISTORY_KEY, JSON.stringify(trimmed.map(e => withSeal(JSON.parse(JSON.stringify(e)))))); return trimmed; }
    catch { /* Storage may be blocked or full. */ }
  }
  return list;
}

export function clearHistory(store = storage()): void {
  try { store?.removeItem(EXAM_HISTORY_KEY); } catch { /* Storage may be blocked. */ }
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60), s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatPoints(n: number): string {
  return String(roundPoints(n)).replace('.', ',');
}
