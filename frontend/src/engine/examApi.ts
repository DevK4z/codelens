import type { Difficulty } from '../data/exams.ts';
import type { ExamLanguage } from '../data/languages.ts';
import { RunRejected, postPatiently } from './api.ts';
import type { PatientOptions } from './api.ts';

// Phòng thi nói chuyện với máy chủ. Máy chủ (backend/src/exam/service.ts) bốc đề, giữ đồng hồ, đếm vi phạm,
// chấm và ký kết quả; trang này chỉ hiển thị và báo cáo. `token` là trạng thái phiên thi đã mã hóa: trang giữ hộ
// để phiên sống qua lần máy chủ khởi động lại, không đọc hay sửa được.

export type TestVerdict = 'AC' | 'WA' | 'TLE' | 'CE' | 'RE';
/** late: nộp trễ. silent: mất giám sát quá lâu. tampered: dữ liệu bị sửa. restored: máy chủ khởi động lại giữa giờ. */
export type ExamFlag = 'late' | 'silent' | 'tampered' | 'restored';
export type SubmitReason = 'manual' | 'timeout' | 'violations' | 'tampered';
export type SebStatus = 'none' | 'claimed' | 'verified';

export interface ExamProblem {
  id: string; // p1, p2… theo thứ tự trong đề
  chapter: string;
  difficulty: Difficulty;
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  points: number;
  samples: { input: string; output: string }[];
  testCount: number;
}

export interface ExamQuestion {
  id: string; // q1, q2…
  chapter: string;
  difficulty: Difficulty;
  prompt: string;
  code?: string;
  options: string[]; // máy chủ đã xáo; câu trả lời là vị trí trong mảng này
  points: number;
}

export interface Exam {
  title: string;
  description: string;
  durationMinutes: number;
  maxViolations: number;
  proctored: boolean;
  problems: ExamProblem[];
  questions: ExamQuestion[];
}

export interface Violation { at: number; reason: string }

export interface ExamView {
  token: string;
  now: number;
  endsAt: number;
  violations: Violation[];
  closed: boolean;
  lastEvent: number;
  submittedAt?: number;
  submitReason?: SubmitReason;
  flags: ExamFlag[];
}

export interface StartedExam extends ExamView {
  sid: string;
  startedAt: number;
  exam: Exam;
}

export interface GradedProblem extends ExamView {
  verdicts: TestVerdict[];
  message?: string;
}

export interface Solution { idea: string; time: string; space: string; code: string; python?: string }

export interface ResultQuestion extends ExamQuestion {
  bankId: string;
  answer: number;
  chosen?: number;
  explanation: string;
  score: number;
}

export interface ResultProblem extends ExamProblem {
  bankId: string;
  verdicts?: TestVerdict[]; // không có: chưa chấm
  score: number;
  solution: Solution | null;
}

/** Nội dung được ký trong mã xác nhận. */
export interface ExamFacts {
  sid: string;
  title: string;
  candidate: string;
  score: number;
  max: number;
  startedAt: number;
  submittedAt: number;
  submitReason: SubmitReason;
  violations: number;
  maxViolations: number;
  flags: ExamFlag[];
  seb: SebStatus;
}

export interface ChapterScore { chapter: string; got: number; max: number }

export interface ExamResult extends Omit<ExamFacts, 'violations'>, ExamView {
  submittedAt: number;
  submitReason: SubmitReason;
  theoryScore: number;
  byChapter: ChapterScore[];
  questions: ResultQuestion[];
  problems: ResultProblem[];
  complete: boolean;
  /** false: kỳ thi chính thức, máy chủ giữ lại đáp án và lời giải. */
  review: boolean;
  certificate?: string;
}

export interface ExamCalls {
  '': StartedExam;
  '/beat': ExamView;
  '/submit': ExamView;
  '/grade': GradedProblem;
  '/result': ExamResult;
  '/verify': ExamFacts;
}

export type SentCode = { code: string; language: ExamLanguage };

export async function callExam<P extends keyof ExamCalls>(path: P, body: object, opts?: PatientOptions): Promise<ExamCalls[P]> {
  let reply: unknown;
  try { reply = await postPatiently(`/v1/exams${path}`, body, opts); }
  catch (error) {
    if (error instanceof RunRejected && error.status === 404) throw new Error('Máy chủ chưa có phần thi. Hãy cập nhật backend lên cùng phiên bản với trang này.');
    throw error;
  }
  if (!reply || typeof reply !== 'object') throw new Error('Máy chủ trả lời không đúng định dạng.');
  return reply as ExamCalls[P];
}

/** Máy chủ không nhận ra phiên thi nữa: thử lại cũng vô ích. */
export const isExamUnknown = (error: unknown) => error instanceof RunRejected && error.code === 'exam_unknown';
