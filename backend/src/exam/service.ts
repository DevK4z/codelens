import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../problem.js';
import { isLanguage, type Language } from '../runner/languages.js';
import {
  CHAPTERS, DIFFICULTIES, PRESETS, type Difficulty, type ExamSpec, generateExamSpec, knownProblems, knownQuestions, optionOrder, problem,
  question, roundPoints, solution, splitPoints, suggestDuration,
} from './exams.js';
import { PaceGuard, maxTyped } from './pace.js';
import { STARTERS } from './starters.js';
import { Vault } from './vault.js';

// The browser belongs to the person taking the exam, so nothing it says about time, violations or
// scores is final. This service draws the questions, runs the clock, counts violations, grades and
// signs the result. What it cannot see is a client modified to report honest behaviour while its user
// cheats; only a locked-down browser narrows that (see SEB below).

export type TestVerdict = 'AC' | 'WA' | 'TLE' | 'CE' | 'RE';
export type Judge = (submission: { code: string; language: Language; tests: { input: string; output: string }[] }) => Promise<{ verdicts: TestVerdict[]; message?: string }>;
/** late: handed in after the grace period. silent: unwatched for too long. tampered: local data was edited. restored: the server restarted mid-exam. */
export type Flag = 'late' | 'silent' | 'tampered' | 'restored';
export type SubmitReason = 'manual' | 'timeout' | 'violations' | 'tampered';
export type SebStatus = 'none' | 'claimed' | 'verified';

export interface SebPolicy {
  /** Config Keys or Browser Exam Keys (hex) of the accepted Safe Exam Browser setups. */
  keys: string[];
  required: boolean;
  /** Origins the exam page may be served from. */
  origins: string[];
}

export interface ExamDeps {
  secret: string;
  judge: Judge;
  seb?: SebPolicy;
  /** false during an official exam: no answers or solutions, and no practice to look them up with. */
  review?: boolean;
  now?: () => number;
}

interface ExamState {
  v: 1;
  sid: string;
  spec: ExamSpec;
  candidate: string;
  seed: number; // option order; never sent
  startedAt: number;
  endsAt: number;
  lastBeat: number;
  silentMs: number;
  violations: { at: number; reason: string }[];
  flags: Flag[];
  seb: SebStatus;
  closedAt?: number; // too many violations
  submittedAt?: number;
  submitReason?: SubmitReason;
  answers: Record<string, number>; // question id in the bank -> option index in the bank
  work: Record<string, { hash: string; language: Language }>; // attempted problems, fixed at submission
  verdicts: Record<string, TestVerdict[]>;
  lastEvent: number; // number of the newest event counted, so a resent report does not count twice
}

interface Live {
  state: ExamState;
  pace: Map<string, PaceGuard>;
  /** Restored from a token: the code typed so far is unknown, so the first report is the baseline. */
  baseline: Set<string> | null;
  held: number; // characters in `pace`
}

export const BEAT_GAP_MS = 45_000;      // the browser reports every 10 s
const SILENT_LIMIT_MS = 180_000;
export const SUBMIT_GRACE_MS = 60_000;
const MAX_LIVE = 5000;
const MAX_HELD = 64_000_000; // characters of code kept for the typing check, over all exams
const MAX_CODE = 50_000;
const VIOLATION_LIMITS = [1, 2, 3, 5];

const invalid = (detail: string) => new ApiError(422, 'invalid_exam', detail);
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const isBlank = (code: string) => !code.trim() || Object.values(STARTERS).some(s => s.trim() === code.trim());
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max).filter((x): x is string => typeof x === 'string') : []);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
function int(v: unknown, min: number, max: number, name: string): number {
  if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw invalid(`${name} phải là số nguyên từ ${min} đến ${max}.`);
  return v as number;
}

export class ExamService {
  private readonly vault: Vault;
  private readonly live = new Map<string, Live>();
  private held = 0;
  private readonly now: () => number;
  private readonly bootedAt: number;

  constructor(private readonly deps: ExamDeps) {
    this.vault = new Vault(deps.secret);
    this.now = deps.now ?? Date.now;
    this.bootedAt = this.now();
  }

  // ---------- Starting ----------

  start(input: unknown) {
    const body = record(input);
    const proctored = body.mode === 'proctored';
    if (!proctored && body.mode !== 'practice') throw invalid('mode phải là "proctored" hoặc "practice".');
    if (!proctored && this.deps.review === false)
      throw new ApiError(403, 'practice_closed', 'Máy chủ đang trong kỳ thi chính thức nên tạm khóa chế độ luyện tập.');
    const spec = this.specFrom(body, proctored);
    if (!spec.problemIds.length && !spec.theoryIds.length) throw invalid('Đề không có câu nào trong ngân hàng.');
    const seb = this.sebStatus(body.seb);
    if (proctored && this.deps.seb?.required && seb !== 'verified')
      throw new ApiError(403, 'seb_required', 'Bài thi có giám sát chỉ mở được trong Safe Exam Browser với đúng tệp cấu hình của kỳ thi.');
    const now = this.now();
    const state: ExamState = {
      v: 1, sid: randomBytes(12).toString('hex'), spec, candidate: text(body.candidate, 60), seed: randomInt(2 ** 32),
      startedAt: now, endsAt: now + spec.durationMinutes * 60_000, lastBeat: now, silentMs: 0,
      violations: [], flags: [], seb, answers: {}, work: {}, verdicts: {}, lastEvent: 0,
    };
    this.remember({ state, pace: new Map(), baseline: null, held: 0 });
    return { ...this.view(state), sid: state.sid, startedAt: state.startedAt, exam: publicExam(state) };
  }

  private specFrom(body: Record<string, unknown>, proctored: boolean): ExamSpec {
    if (body.preset !== undefined) {
      const preset = PRESETS.find(p => p.id === body.preset);
      if (!preset) throw invalid('Không có đề này.');
      return { ...preset, proctored };
    }
    if (body.problemIds !== undefined || body.questionIds !== undefined) {
      // Chosen questions, for example to redo an exam whose answers were already shown.
      if (proctored) throw invalid('Bài thi có giám sát do máy chủ chọn câu.');
      const problemIds = knownProblems(strings(body.problemIds, 200)), theoryIds = knownQuestions(strings(body.questionIds, 200));
      return {
        id: 'practice', title: text(body.title, 120) || 'Luyện tập', description: '', proctored, maxViolations: 3, problemIds, theoryIds,
        durationMinutes: body.durationMinutes === undefined ? suggestDuration(problemIds.length, theoryIds.length) : int(body.durationMinutes, 1, 300, 'durationMinutes'),
        ...splitPoints(problemIds.length, theoryIds.length),
      };
    }
    const chapters = strings(body.chapters, 50).filter(c => c in CHAPTERS);
    if (!chapters.length) throw invalid('Chọn ít nhất một chương.');
    const maxViolations = body.maxViolations ?? 3;
    if (!VIOLATION_LIMITS.includes(maxViolations as number)) throw invalid(`maxViolations phải là một trong: ${VIOLATION_LIMITS.join(', ')}.`);
    return generateExamSpec({
      chapters, difficulties: strings(body.difficulties, 3).filter((d): d is Difficulty => d in DIFFICULTIES), proctored,
      problemCount: int(body.problemCount, 0, 200, 'problemCount'), questionCount: int(body.questionCount, 0, 200, 'questionCount'),
      durationMinutes: int(body.durationMinutes, 1, 300, 'durationMinutes'), maxViolations: maxViolations as number, seed: randomInt(2 ** 32),
    });
  }

  /**
   * Safe Exam Browser gives the page SHA-256(page URL without fragment + key). The key itself never
   * reaches the page, so a normal browser pretending to be SEB cannot produce the hash.
   */
  private sebStatus(input: unknown): SebStatus {
    const { url, hashes } = record(input);
    if (typeof url !== 'string') return 'none';
    const page = url.split('#')[0], { keys = [], origins = [] } = this.deps.seb ?? {};
    const trusted = origins.some(o => page === o || page.startsWith(`${o}/`));
    const given = strings(hashes, 2).map(h => Buffer.from(h.toLowerCase()));
    const ok = trusted && keys.some(key => {
      const want = Buffer.from(sha256(page + key.toLowerCase()));
      return given.some(h => h.length === want.length && timingSafeEqual(h, want));
    });
    return ok ? 'verified' : 'claimed';
  }

  // ---------- While the exam runs ----------

  /** Regular report from the exam page: what the monitoring saw and the code that changed. */
  beat(input: unknown) {
    const body = record(input), live = this.find(body.token), { state } = live;
    if (!state.submittedAt) {
      const elapsed = this.settle(live);
      this.recordEvents(state, body.events);
      this.checkPace(live, this.codes(state, body.codes), elapsed);
    }
    return this.view(state);
  }

  /** Accounts for the time since the last contact and returns it. */
  private settle(live: Live): number {
    const { state } = live, now = this.now(), last = state.lastBeat;
    state.lastBeat = Math.max(last, now);
    if (!state.spec.proctored) return now - last;
    // Time before this process started is not the candidate's doing: it only counts as unwatched.
    const before = live.baseline && last < this.bootedAt ? this.bootedAt - last : 0;
    const gap = Math.min(now, state.endsAt) - Math.max(last, before ? this.bootedAt : 0);
    if (gap > BEAT_GAP_MS) this.violate(state, `Mất tín hiệu giám sát trong ${Math.round(gap / 1000)} giây`);
    state.silentMs += before + (gap > BEAT_GAP_MS ? gap : 0);
    if (state.silentMs > SILENT_LIMIT_MS) flag(state, 'silent');
    return now - last;
  }

  private recordEvents(state: ExamState, events: unknown) {
    for (const event of Array.isArray(events) ? events.slice(0, 50) : []) {
      const { n, reason } = record(event);
      if (!Number.isInteger(n) || (n as number) <= state.lastEvent) continue;
      state.lastEvent = n as number;
      this.violate(state, text(reason, 200) || 'Vi phạm');
    }
  }

  private violate(state: ExamState, reason: string) {
    if (!state.spec.proctored || state.closedAt) return;
    state.violations.push({ at: this.now(), reason });
    if (state.violations.length >= state.spec.maxViolations) state.closedAt = this.now();
  }

  private checkPace(live: Live, codes: Map<string, { code: string }>, elapsedMs: number) {
    const { state, pace, baseline } = live;
    if (!state.spec.proctored) return;
    let typed = 0;
    const where: number[] = [];
    for (const [id, { code }] of codes) {
      let guard = pace.get(id);
      if (!guard) pace.set(id, guard = new PaceGuard());
      const n = guard.update(code);
      if (baseline && !baseline.has(id)) { baseline.add(id); continue; }
      typed += n;
      if (n) where.push(state.spec.problemIds.indexOf(id) + 1);
    }
    this.hold(live, [...pace.values()].reduce((sum, guard) => sum + guard.size, 0));
    if (typed > maxTyped(elapsedMs))
      this.violate(state, `Bài ${where.join(', ')} thêm ${typed} ký tự trong ${Math.max(1, Math.round(elapsedMs / 1000))} giây, nhanh hơn tốc độ gõ tay`);
  }

  private codes(state: ExamState, input: unknown) {
    const out = new Map<string, { code: string; language: Language }>();
    state.spec.problemIds.forEach((id, i) => {
      const { code, language } = record(record(input)[`p${i + 1}`]);
      if (code === undefined) return;
      if (typeof code !== 'string' || code.length > MAX_CODE) throw invalid(`Code bài ${i + 1} vượt giới hạn 50KB.`);
      if (!isLanguage(language)) throw invalid(`Ngôn ngữ bài ${i + 1} không hợp lệ.`);
      out.set(id, { code, language });
    });
    return out;
  }

  // ---------- Submitting and grading ----------

  /** Freezes the answers and the hash of every program; later calls cannot change them. */
  submit(input: unknown) {
    const body = record(input), live = this.find(body.token), { state } = live;
    if (state.submittedAt) return this.view(state);
    const codes = this.codes(state, body.codes);
    const elapsed = this.settle(live), now = this.now();
    this.recordEvents(state, body.events);
    this.checkPace(live, codes, elapsed);
    const deadline = Math.min(state.endsAt, state.closedAt ?? Infinity);
    if (state.spec.proctored && now > deadline + SUBMIT_GRACE_MS) flag(state, 'late');
    if (body.tampered === true) flag(state, 'tampered');
    state.spec.theoryIds.forEach((id, i) => {
      const shown = record(body.answers)[`q${i + 1}`];
      if (Number.isInteger(shown) && (shown as number) >= 0 && (shown as number) < 4) state.answers[id] = optionOrder(state.seed, id)[shown as number];
    });
    for (const id of state.spec.problemIds) {
      const work = codes.get(id);
      if (work && !isBlank(work.code)) state.work[id] = { hash: sha256(work.code), language: work.language };
      else state.verdicts[id] = problem(id).tests.map(() => 'WA');
    }
    state.submitReason = state.closedAt ? 'violations' : body.tampered === true ? 'tampered' : now >= state.endsAt - 2000 ? 'timeout' : 'manual';
    state.submittedAt = Math.max(state.startedAt, Math.min(now, state.endsAt));
    live.pace.clear();
    this.hold(live, 0);
    return this.view(state);
  }

  async grade(input: unknown) {
    const body = record(input), { state } = this.find(body.token);
    if (!state.submittedAt) throw new ApiError(409, 'not_submitted', 'Bài thi chưa nộp nên chưa chấm được.');
    const id = state.spec.problemIds[Number(String(body.problem).slice(1)) - 1];
    if (!id) throw invalid('Không có bài này trong đề.');
    let message: string | undefined;
    if (!state.verdicts[id]) {
      const { code } = body, work = state.work[id];
      if (typeof code !== 'string' || sha256(code) !== work.hash) throw new ApiError(409, 'code_changed', 'Code gửi chấm khác với code đã nộp.');
      const graded = await this.deps.judge({ code, language: work.language, tests: problem(id).tests });
      state.verdicts[id] ??= graded.verdicts;
      message = graded.message;
    }
    return { ...this.view(state), verdicts: state.verdicts[id], message };
  }

  /** Score, answers and model solutions. The only place where any of them leaves the server. */
  result(input: unknown) {
    const { state } = this.find(record(input).token), { spec } = state;
    if (!state.submittedAt) throw new ApiError(409, 'not_submitted', 'Bài thi chưa nộp nên chưa xem được đáp án.');
    const chapters = new Map<string, { chapter: string; got: number; max: number }>();
    const add = (chapter: string, got: number, max: number) => {
      const row = chapters.get(chapter) ?? { chapter, got: 0, max: 0 };
      row.got += got; row.max += max;
      chapters.set(chapter, row);
      return got;
    };
    const exam = publicExam(state);
    const questions = spec.theoryIds.map((id, i) => {
      const q = question(id), order = optionOrder(state.seed, id);
      const score = add(q.chapter, state.answers[id] === q.answer ? spec.theoryPoints : 0, spec.theoryPoints);
      return { ...exam.questions[i], bankId: id, answer: order.indexOf(q.answer), chosen: id in state.answers ? order.indexOf(state.answers[id]) : undefined, explanation: q.explanation, score };
    });
    const problems = spec.problemIds.map((id, i) => {
      const p = problem(id), verdicts = state.verdicts[id];
      const score = add(p.chapter, verdicts ? spec.problemPoints * verdicts.filter(v => v === 'AC').length / p.tests.length : 0, spec.problemPoints);
      return { ...exam.problems[i], bankId: id, verdicts, score, solution: solution(id) };
    });
    const sum = (items: { score: number }[]) => items.reduce((total, x) => total + x.score, 0);
    const complete = problems.every(p => p.verdicts);
    const review = this.deps.review !== false;
    const score = roundPoints(sum(questions) + sum(problems));
    const max = roundPoints(spec.theoryPoints * questions.length + spec.problemPoints * problems.length);
    const facts = {
      sid: state.sid, title: spec.title, candidate: state.candidate, score, max, startedAt: state.startedAt, submittedAt: state.submittedAt,
      submitReason: state.submitReason!, violations: state.violations.length, maxViolations: spec.maxViolations, flags: state.flags, seb: state.seb,
    };
    return {
      ...this.view(state), ...facts, violations: state.violations, theoryScore: roundPoints(sum(questions)), byChapter: [...chapters.values()], review,
      questions: review ? questions : [], problems: review ? problems : problems.map(p => ({ ...p, solution: null })), complete, certificate: complete && spec.proctored ? this.vault.sign(facts) : undefined,
    };
  }

  /** What a certificate says, for whoever receives it instead of a screenshot. */
  verify(input: unknown) {
    const facts = this.vault.verify(text(record(input).certificate, 8000).replace(/\s/g, ''));
    if (!facts) throw invalid('Mã xác nhận không hợp lệ: đã bị sửa, chép thiếu, hoặc không do máy chủ này cấp.');
    return facts;
  }

  // ---------- State ----------

  private find(token: unknown): Live {
    const state = typeof token === 'string' && token.length < 200_000 ? this.vault.open(token) as ExamState | null : null;
    if (state?.v !== 1) throw new ApiError(409, 'exam_unknown', 'Máy chủ không nhận ra phiên thi này. Phiên có thể đã bị sửa, hoặc máy chủ vừa khởi động lại mà chưa đặt EXAM_SECRET.');
    // The copy in memory always wins, so an older token cannot undo violations or a submission.
    const known = this.live.get(state.sid);
    if (known) { this.remember(known); return known; }
    if (!state.submittedAt) flag(state, 'restored');
    const live: Live = { state, pace: new Map(), baseline: new Set(), held: 0 };
    this.remember(live);
    return live;
  }

  private remember(live: Live) {
    this.live.delete(live.state.sid);
    this.live.set(live.state.sid, live); // most recently used last
    if (this.live.size > MAX_LIVE) this.evict();
  }

  private hold(live: Live, size: number) {
    this.held += size - live.held;
    live.held = size;
    while (this.held > MAX_HELD && this.live.size > 1) this.evict();
  }

  /** Forgets the exam that was silent longest; its token brings it back. */
  private evict() {
    const [sid, live] = this.live.entries().next().value!;
    this.live.delete(sid);
    this.held -= live.held;
    live.held = 0;
  }

  private view(state: ExamState) {
    return {
      token: this.vault.seal(state), now: this.now(), endsAt: state.endsAt, violations: state.violations, closed: !!state.closedAt, lastEvent: state.lastEvent,
      submittedAt: state.submittedAt, submitReason: state.submitReason, flags: state.flags,
    };
  }
}

function flag(state: ExamState, name: Flag) { if (!state.flags.includes(name)) state.flags.push(name); }

/** The exam as the candidate may see it: no answers, no hidden tests, no ids that point into the bank. */
function publicExam({ spec, seed }: ExamState) {
  const problems = spec.problemIds.map((id, i) => {
    const { chapter, difficulty, title, statement, inputFormat, outputFormat, constraints, tests } = problem(id);
    return {
      id: `p${i + 1}`, chapter, difficulty, title, statement, inputFormat, outputFormat, constraints, points: spec.problemPoints,
      samples: tests.filter(t => !t.hidden).map(({ input, output }) => ({ input, output })), testCount: tests.length,
    };
  });
  const questions = spec.theoryIds.map((id, i) => {
    const { chapter, difficulty, prompt, code, options } = question(id);
    return { id: `q${i + 1}`, chapter, difficulty, prompt, code, options: optionOrder(seed, id).map(k => options[k]), points: spec.theoryPoints };
  });
  const { title, description, durationMinutes, maxViolations, proctored } = spec;
  return { title, description, durationMinutes, maxViolations, proctored, problems, questions };
}

export type StartedExam = ReturnType<ExamService['start']>;
export type ExamView = ReturnType<ExamService['beat']>;
export type ExamResult = ReturnType<ExamService['result']>;
