// Question bank lookups and the exam generator. The banks live only here: the browser gets the
// public view of one exam at a time, and answers or hidden tests only after that exam is submitted.
// Keep chapters, points and generateExamSpec in step with frontend/src/data/exams.ts, which previews
// practice exams from a catalog without answers (frontend/examCatalog.test.tsx compares the two).
import { existsSync, readFileSync } from 'node:fs';
import { PROBLEM_BANK } from './problemBank.js';
import { SOLUTION_NOTES, type SolutionNote } from './solutionNotes.js';
import { THEORY_BANK, THEORY_MAP, type TheoryQuestion } from './theoryBank.js';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface ExamTestCase {
  input: string;
  output: string;
  hidden: boolean;
}

export interface BankProblem {
  id: string;
  chapter: string;
  difficulty: Difficulty;
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  tests: ExamTestCase[];
}

/** Which bank items an exam consists of and its rules. */
export interface ExamSpec {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  maxViolations: number;
  proctored: boolean;
  problemIds: string[];
  problemPoints: number;
  theoryIds: string[];
  theoryPoints: number;
}

export const CHAPTERS: Record<string, string> = {
  L1: 'Giới thiệu & độ phức tạp', L2: 'Đệ quy & quay lui', 'L3.1': 'Quy hoạch động', 'L3.2': 'Tham lam',
  L4: 'Danh sách liên kết', L5: 'Stack & Queue', L6: 'Cây', L7: 'Sắp xếp cơ bản', L8: 'Merge Sort & Quick Sort',
  L9: 'Tìm kiếm & bảng băm', MR1: 'Xâu ký tự', MR2: 'Heap & hàng đợi ưu tiên', MR3: 'Đồ thị',
};
const CHAPTER_IDS = Object.keys(CHAPTERS);
const LECTURE_IDS = CHAPTER_IDS.filter(id => id.startsWith('L'));
export const DIFFICULTIES: Record<Difficulty, string> = { easy: 'Dễ', medium: 'Trung bình', hard: 'Khó' };
const rank = (chapter: string) => CHAPTER_IDS.indexOf(chapter);
const byChapter = (a: { chapter: string }, b: { chapter: string }) => rank(a.chapter) - rank(b.chapter);

const PROBLEM_MAP = new Map(PROBLEM_BANK.map(p => [p.id, p]));
export const problem = (id: string) => PROBLEM_MAP.get(id)!;
export const question = (id: string) => THEORY_MAP.get(id)!;
export const knownProblems = (ids: string[]) => [...new Set(ids)].filter(id => PROBLEM_MAP.has(id));
export const knownQuestions = (ids: string[]) => [...new Set(ids)].filter(id => THEORY_MAP.has(id));

const preset = (id: string, title: string, description: string, durationMinutes: number, problemIds: string[]): ExamSpec =>
  ({ id, title, description, durationMinutes, maxViolations: 3, proctored: true, problemIds, problemPoints: 10 / problemIds.length, theoryIds: [], theoryPoints: 0 });
export const PRESETS: ExamSpec[] = [
  preset('exam-a', 'Đề A — Kiểm tra giữa kỳ CTDL & GT', '3 bài lập trình: đệ quy, ngăn xếp, danh sách liên kết.', 60, ['A-P1', 'A-P2', 'A-P3']),
  preset('exam-b', 'Đề B — Kiểm tra cuối kỳ (nâng cao)', '3 bài lập trình: quy hoạch động, tìm kiếm nhị phân, duyệt đồ thị trên lưới.', 75, ['B-P1', 'B-P2', 'B-P3']),
];

/** Out of 10: theory 4 and code 6 when an exam has both, otherwise 10 for the only part. */
export function splitPoints(problems: number, questions: number) {
  const theory = questions ? (problems ? 4 : 10) : 0;
  return { problemPoints: problems ? (10 - theory) / problems : 0, theoryPoints: questions ? theory / questions : 0 };
}

export const suggestDuration = (problems: number, questions = 0) => Math.max(15, problems * 20 + Math.ceil(questions * 1.5));
export const roundPoints = (n: number) => Math.round(n * 100) / 100;

export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], rnd: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Order in which a session shows a question's options: `order[position]` is the index in the bank. */
export function optionOrder(seed: number, questionId: string): number[] {
  let h = seed >>> 0;
  for (let i = 0; i < questionId.length; i++) h = Math.imul(h ^ questionId.charCodeAt(i), 0x01000193) >>> 0;
  return shuffled([0, 1, 2, 3], seededRandom(h));
}

/** Takes `count` items, one chapter after another; a chapter that runs out leaves its turn to the others. */
function pickSpread<T extends { chapter: string }>(pool: T[], chapters: string[], count: number, rnd: () => number): T[] {
  const groups = shuffled(chapters, rnd).map(ch => shuffled(pool.filter(p => p.chapter === ch), rnd)).filter(g => g.length > 0);
  const out: T[] = [];
  while (out.length < count && groups.some(g => g.length > 0)) {
    for (const g of groups) {
      if (out.length >= count) break;
      const x = g.shift();
      if (x) out.push(x);
    }
  }
  return out.sort(byChapter);
}

export interface GenerateOptions {
  chapters: string[];
  difficulties: Difficulty[];
  problemCount: number;
  questionCount: number;
  durationMinutes: number;
  maxViolations: number;
  proctored: boolean;
  seed: number;
}

export function generateExamSpec(opts: GenerateOptions): ExamSpec {
  const rnd = seededRandom(opts.seed);
  const chapters = CHAPTER_IDS.filter(id => opts.chapters.includes(id));
  const levels = (Object.keys(DIFFICULTIES) as Difficulty[]).filter(d => opts.difficulties.includes(d));
  const fits = (x: { chapter: string; difficulty: Difficulty }) => chapters.includes(x.chapter) && (!levels.length || levels.includes(x.difficulty));
  const problems = pickSpread(PROBLEM_BANK.filter(fits), chapters, opts.problemCount, rnd);
  const questions = pickSpread(THEORY_BANK.filter(fits), chapters, opts.questionCount, rnd);
  const scope = chapters.length === CHAPTER_IDS.length ? 'tổng hợp'
    : chapters.join() === LECTURE_IDS.join() ? 'tổng hợp L1–L9' : chapters.join(', ');
  const level = levels.length > 0 && levels.length < 3 ? ` · ${levels.map(d => DIFFICULTIES[d]).join(', ')}` : '';
  const parts = [...(questions.length ? [`${questions.length} câu lý thuyết`] : []), ...(problems.length ? [`${problems.length} bài lập trình`] : [])];
  return {
    id: 'custom',
    title: `${opts.proctored ? 'Đề thi' : 'Luyện tập'} — ${scope}${level}`,
    description: `${parts.join(' + ') || '0 bài'} · ${chapters.map(id => CHAPTERS[id]).join(', ')}`,
    durationMinutes: opts.durationMinutes, maxViolations: opts.maxViolations, proctored: opts.proctored,
    problemIds: problems.map(p => p.id), theoryIds: questions.map(q => q.id),
    ...splitPoints(problems.length, questions.length),
  };
}

export interface Solution extends SolutionNote { code: string; python?: string }

export function solution(id: string): Solution | null {
  const read = (ext: string) => {
    const file = new URL(`./solutions/${id}.${ext}`, import.meta.url);
    return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
  };
  const code = read('cpp'), note = SOLUTION_NOTES[id];
  return code && note ? { ...note, code, python: read('py') } : null;
}

export type { TheoryQuestion };
