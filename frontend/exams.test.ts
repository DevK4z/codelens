import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM_CATALOG, THEORY_CATALOG } from './src/data/examCatalog.ts';
import {
  DIFFICULTIES, EXAM_CHAPTERS, EXTRA_CHAPTER_IDS, LECTURE_CHAPTER_IDS, PRESET_EXAMS, PRESET_SPECS, availableProblems, availableQuestions,
  generateExamSpec, outlineExam, practiceSpec, retakeSpec, roundPoints, splitPoints, startRequest, suggestDuration,
} from './src/data/exams.ts';
import type { ExamOutline } from './src/data/exams.ts';
import { EXERCISES } from './src/data/exercises.ts';
import { SAMPLES } from './src/data/samples.ts';
import { LANGUAGES, isStarterCode, starterFor } from './src/data/languages.ts';
import type { ExamResult, StartedExam } from './src/engine/examApi.ts';
import {
  EXAM_HISTORY_KEY, EXAM_HISTORY_LIMIT, EXAM_SESSION_KEY, HISTORY_CODE_LIMIT, createSession, formatClock, formatPoints, historyEntry, legacyReview,
  loadHistory, loadSession, recordHistory, saveSession, sentCodes,
} from './src/engine/examStore.ts';
import type { ExamSession } from './src/engine/examStore.ts';

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
}
const edit = (store: ReturnType<typeof memoryStore>, key: string, fn: (v: any) => void) => {
  const v = JSON.parse(store.getItem(key)!);
  fn(v);
  store.setItem(key, JSON.stringify(v));
};

const allChapters = EXAM_CHAPTERS.map(c => c.id);
const total = (exam: ExamOutline) => roundPoints([...exam.problems, ...exam.questions].reduce((sum, x) => sum + x.points, 0));

test('the catalog covers every chapter and is distinct from the existing exercises', () => {
  const existing = new Set([...EXERCISES.map(e => e.title.toLowerCase()), ...SAMPLES.map(s => s.name.toLowerCase())]);
  for (const [id, , , title] of PROBLEM_CATALOG) assert.ok(!existing.has(title.toLowerCase()), `${id} trùng bài đã có`);
  for (const ch of allChapters) assert.ok(availableProblems([ch]) >= 7 && availableQuestions([ch]) >= 9, ch);
  assert.deepEqual(EXTRA_CHAPTER_IDS, ['MR1', 'MR2', 'MR3']);
});

test('generator filters by difficulty and keeps the spread across chapters', () => {
  assert.equal(availableProblems(allChapters, []), PROBLEM_CATALOG.length, 'không lọc = mọi độ khó');
  assert.equal(availableProblems(allChapters, DIFFICULTIES.map(d => d.id)), PROBLEM_CATALOG.length);
  const hard = generateExamSpec({ chapters: allChapters, difficulties: ['hard'], problemCount: 5, proctored: true, seed: 11 });
  const exam = outlineExam(hard)!;
  assert.equal(exam.problems.length, 5);
  assert.ok(exam.problems.every(p => p.difficulty === 'hard'));
  assert.equal(new Set(exam.problems.map(p => p.chapter)).size, 5, '5 bài khó từ 5 chương khác nhau');
  assert.match(hard.title, /Khó$/);
  const all = generateExamSpec({ chapters: ['L1'], difficulties: ['easy', 'medium', 'hard'], problemCount: 2, proctored: false, seed: 1 });
  assert.doesNotMatch(all.title, /Dễ|Khó/, 'chọn cả ba độ khó thì tên đề không ghi độ khó');
  // L1 không có bài khó: lọc ra 0 bài.
  const none = generateExamSpec({ chapters: ['L1'], difficulties: ['hard'], problemCount: 3, proctored: true, seed: 2 });
  assert.equal(none.problemIds.length, availableProblems(['L1'], ['hard']));
  const easyMr = generateExamSpec({ chapters: EXTRA_CHAPTER_IDS, difficulties: ['easy'], problemCount: 99, proctored: true, seed: 4 });
  assert.equal(easyMr.problemIds.length, availableProblems(EXTRA_CHAPTER_IDS, ['easy']));
  assert.equal(generateExamSpec({ chapters: LECTURE_CHAPTER_IDS, problemCount: 3, proctored: true, seed: 5 }).title, 'Đề thi — tổng hợp L1–L9');
  assert.equal(generateExamSpec({ chapters: allChapters, problemCount: 3, proctored: true, seed: 5 }).title, 'Đề thi — tổng hợp');
});

test('preset exams are found in the catalog and are worth 10 points', () => {
  assert.equal(PRESET_EXAMS.length, PRESET_SPECS.length);
  for (const spec of PRESET_SPECS) {
    const exam = outlineExam(spec);
    assert.ok(exam, spec.id);
    assert.equal(exam.problems.length, spec.problemIds.length, spec.id);
    assert.equal(total(exam), 10, spec.id);
    assert.ok(exam.durationMinutes > 0 && exam.maxViolations > 0 && exam.proctored);
  }
});

test('generator picks only selected chapters, spreads across them and is reproducible', () => {
  const chapters = ['L2', 'L5', 'L6'];
  const opts = { chapters, problemCount: 6, proctored: true, seed: 42 };
  const spec = generateExamSpec(opts);
  assert.deepEqual(generateExamSpec(opts), spec, 'same seed → same exam');
  const exam = outlineExam(spec);
  assert.ok(exam);
  assert.equal(exam.problems.length, 6);
  assert.equal(new Set(spec.problemIds).size, 6, 'no duplicates');
  for (const ch of chapters) assert.equal(exam.problems.filter(p => p.chapter === ch).length, 2, `2 bài cho ${ch}`);
  assert.equal(total(exam), 10);
  assert.equal(spec.durationMinutes, suggestDuration(6));
  assert.deepEqual(exam.chapters, chapters);
  const seen = new Set<string>();
  for (let seed = 1; seed <= 30; seed++) generateExamSpec({ ...opts, problemCount: 3, seed }).problemIds.forEach(id => seen.add(id));
  assert.ok(seen.size > 6, 'different seeds give different exams');
});

test('generator clamps to what the chapters contain', () => {
  const spec = generateExamSpec({ chapters: ['L1'], problemCount: 999, proctored: false, seed: 7 });
  assert.equal(spec.problemIds.length, availableProblems(['L1']));
  assert.equal(spec.proctored, false);
  const all = generateExamSpec({ chapters: allChapters, problemCount: allChapters.length, proctored: true, seed: 3 });
  assert.equal(new Set(outlineExam(all)!.problems.map(p => p.chapter)).size, allChapters.length, 'mỗi chương một bài');
  assert.equal(outlineExam({ ...spec, problemIds: ['nope'] }), null);
});

test('generator mixes theory and code: 4 points theory + 6 points code, or 10 for a single part', () => {
  assert.deepEqual(splitPoints(3, 10), { problemPoints: 2, theoryPoints: 0.4 });
  assert.deepEqual(splitPoints(0, 8), { problemPoints: 0, theoryPoints: 1.25 });
  assert.deepEqual(splitPoints(2, 0), { problemPoints: 5, theoryPoints: 0 });
  const spec = generateExamSpec({ chapters: ['L8', 'L9'], problemCount: 2, questionCount: 10, proctored: true, seed: 7 });
  const exam = outlineExam(spec)!;
  assert.equal(new Set(spec.theoryIds).size, 10);
  assert.equal(exam.questions.filter(q => q.chapter === 'L8').length, 5, 'spread across chapters');
  assert.equal(total(exam), 10);
  assert.equal(spec.durationMinutes, suggestDuration(2, 10));
  const only = outlineExam(generateExamSpec({ chapters: ['L9'], difficulties: ['hard'], problemCount: 0, questionCount: THEORY_CATALOG.length, proctored: false, seed: 1 }))!;
  assert.equal(only.questions.length, availableQuestions(['L9'], ['hard']), 'clamped to the bank');
  assert.equal(total(only), 10);
});

test('a proctored exam asks the server to draw the questions; practice names them', () => {
  const opts = { chapters: ['L5'], difficulties: ['easy' as const], problemCount: 2, questionCount: 3, durationMinutes: 40, maxViolations: 2 };
  const proctored = startRequest(generateExamSpec({ ...opts, proctored: true, seed: 1 }));
  assert.deepEqual(proctored, { mode: 'proctored', chapters: ['L5'], difficulties: ['easy'], problemCount: 2, questionCount: 3, durationMinutes: 40, maxViolations: 2 });
  assert.deepEqual(startRequest(PRESET_SPECS[0]), { mode: 'proctored', preset: 'exam-a' });
  const spec = generateExamSpec({ ...opts, proctored: false, seed: 1 });
  assert.deepEqual(startRequest(spec), { mode: 'practice', title: spec.title, durationMinutes: 40, problemIds: spec.problemIds, questionIds: spec.theoryIds });
  assert.deepEqual((startRequest(practiceSpec(['P-L5-01', 'nope'])!) as any).problemIds, ['P-L5-01']);

  // The answers of a finished exam are known, so doing it again is practice.
  const again = retakeSpec({ ...generateExamSpec({ ...opts, proctored: true, seed: 1 }), problemIds: ['P-L5-01'] });
  assert.equal(again.proctored, false);
  assert.match(again.title, /^Luyện tập — làm lại: L5/);
  assert.equal(retakeSpec(again).title, again.title);
  assert.equal(retakeSpec(PRESET_SPECS[0]), PRESET_SPECS[0]);
});

// ---------------- Phiên thi và lịch sử lưu trong trình duyệt ----------------

const problem = { id: 'p1', chapter: 'L5', difficulty: 'easy' as const, title: 'Bài thử', statement: '', inputFormat: '', outputFormat: '', constraints: '', points: 10, samples: [{ input: '1', output: '1' }], testCount: 3 };
const started = (sid = 'abc123', startedAt = 1_000_000): StartedExam => ({
  sid, token: 'token', now: startedAt, startedAt, endsAt: startedAt + 60 * 60_000, violations: [], closed: false, lastEvent: 0, flags: [],
  exam: { title: 'Đề thi — L5', description: '', durationMinutes: 60, maxViolations: 3, proctored: true, problems: [problem], questions: [] },
});
const spec = generateExamSpec({ chapters: ['L5'], problemCount: 1, proctored: true, seed: 1 });
function finished(sid: string, submittedAt = 2_000_000, patch: Partial<ExamResult> = {}): ExamSession {
  const { exam: _exam, ...view } = started(sid);
  const result = {
    ...view, title: 'Đề thi — L5', candidate: '', score: 3.33, max: 10, submittedAt, submitReason: 'manual' as const, maxViolations: 3, seb: 'none' as const,
    theoryScore: 0, byChapter: [{ chapter: 'L5', got: 10 / 3, max: 10 }], questions: [], complete: true, review: true, certificate: 'CLX1.a.b',
    problems: [{ ...problem, bankId: 'P-L5-01', verdicts: ['AC' as const, 'WA' as const, 'WA' as const], score: 10 / 3, solution: null }], ...patch,
  };
  return { ...createSession(started(sid), spec), submittedAt, submitReason: 'manual', codes: { p1: '// bài của tôi' }, langs: { p1: 'python' }, result };
}

test('a session keeps the work, not the authority: it round-trips and any outside edit is noticed', () => {
  const store = memoryStore();
  const session = createSession(started(), spec, 'An', 999_000);
  assert.equal(session.clockOffset, 1000);
  assert.deepEqual(sentCodes(session), { p1: { code: starterFor('cpp'), language: 'cpp' } });
  saveSession(session, store);
  assert.deepEqual(loadSession(store), session);

  edit(store, EXAM_SESSION_KEY, v => { v.endsAt += 3_600_000; });
  const edited = loadSession(store)!;
  assert.equal(edited.tampered, true);
  // Re-saving keeps the mark: the seal cannot be used to launder the edit.
  saveSession(edited, store);
  assert.equal(loadSession(store)?.tampered, true);

  for (const broken of ['{', 'null', '[]', '{"version":3}', JSON.stringify({ ...session, exam: {} }), JSON.stringify({ ...session, answers: null })]) {
    store.setItem(EXAM_SESSION_KEY, broken);
    assert.equal(loadSession(store), null, broken.slice(0, 40));
  }
});

test('history keeps the review and the certificate, by attempt, newest first', () => {
  const store = memoryStore();
  assert.equal(historyEntry(createSession(started(), spec)), null, 'nothing to keep before grading');
  recordHistory(historyEntry(finished('a', 2_000_000))!, store);
  recordHistory(historyEntry(finished('b', 3_000_000))!, store);
  recordHistory(historyEntry(finished('a', 2_000_000, { score: 10 }))!, store); // graded again
  const list = loadHistory(store);
  assert.deepEqual(list.map(e => [e.id, e.score, e.unverified]), [['b', 3.33, undefined], ['a', 10, undefined]]);
  assert.deepEqual(list[0].spec.problemIds, ['P-L5-01'], 'the bank ids are known once the exam is over');
  const [item] = list[0].review!.problems;
  assert.deepEqual([item.code, item.language, item.sampleCount, item.verdicts?.length], ['// bài của tôi', 'python', 1, 3]);
  assert.equal(list[0].certificate, 'CLX1.a.b');
  assert.equal('seal' in list[0], false, 'the seal stays in storage');

  edit(store, EXAM_HISTORY_KEY, entries => { entries[0].score = 10; });
  assert.deepEqual(loadHistory(store).map(e => !!e.unverified), [true, false]);
  assert.equal(historyEntry({ ...finished('c'), tampered: true })!.unverified, true);
  assert.equal(historyEntry(finished('c', 1, { flags: ['silent'] }))!.unverified, true);
  assert.equal(historyEntry(finished('c', 1, { flags: ['restored'] }))!.unverified, undefined, 'a server restart is not the candidate\'s doing');
  assert.equal(historyEntry({ ...finished('c'), codes: { p1: 'x'.repeat(HISTORY_CODE_LIMIT + 5) } })!.review!.problems[0].code!.length, HISTORY_CODE_LIMIT);

  for (let i = 0; i < EXAM_HISTORY_LIMIT + 5; i++) recordHistory(historyEntry(finished(`n${i}`, 4_000_000 + i))!, store);
  assert.equal(loadHistory(store).length, EXAM_HISTORY_LIMIT);
});

test('attempts from before the server graded exams stay readable, without answers', () => {
  const store = memoryStore();
  const [id, , , title] = PROBLEM_CATALOG.find(([x]) => x === 'P-L5-01')!;
  const old = {
    id: 'custom-1@5', at: 10, title: 'Đề cũ', proctored: true, score: 5, max: 10, durationMs: 5, byChapter: [],
    spec: { id: 'custom-1', title: 'Đề cũ', description: '', durationMinutes: 30, maxViolations: 3, proctored: true, problemIds: [id, 'đã xóa'], problemPoints: 5, theoryIds: ['T5-01'], theoryPoints: 1, theoryVersion: 2 },
    codes: { [id]: '// code cũ', bad: 5 }, verdicts: { [id]: ['AC', 'WA'] }, langs: { [id]: 'java', x: 'brainfuck' }, answers: { 'T5-01': 1 },
  };
  store.setItem(EXAM_HISTORY_KEY, JSON.stringify([old, null, { id: 1 }, { ...old, spec: null }]));
  const list = loadHistory(store);
  assert.equal(list.length, 1);
  assert.equal(list[0].unverified, true);
  assert.equal(list[0].review, undefined);
  const [item] = legacyReview(list[0]);
  assert.deepEqual([item.title, item.code, item.language, item.score, item.solution], [title, '// code cũ', 'java', 2.5, undefined]);
});

test('a full storage drops old reviews before it drops scores', () => {
  const store = memoryStore();
  const limit = 6000;
  const full = { ...store, setItem: (k: string, v: string) => { if (v.length > limit) throw new Error('QuotaExceeded'); store.setItem(k, v); } };
  for (const sid of ['a', 'b', 'c', 'd']) recordHistory(historyEntry({ ...finished(sid, 1000 + sid.charCodeAt(0)), codes: { p1: 'x'.repeat(1500) } })!, full);
  const list = loadHistory(store);
  assert.deepEqual(list.map(e => e.id), ['d', 'c', 'b', 'a']);
  assert.ok(list[0].review && !list[3].review);
});

test('starter code of every language is recognised, and clocks and points read naturally', () => {
  for (const l of LANGUAGES) assert.ok(isStarterCode(starterFor(l.id)), l.id);
  assert.equal(isStarterCode('int main() { return 1; }'), false);
  assert.equal(formatClock(61_000), '01:01');
  assert.equal(formatClock(-5), '00:00');
  assert.equal(formatPoints(10 / 3), '3,33');
});
