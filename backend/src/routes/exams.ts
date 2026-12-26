import { randomBytes } from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import { ExamService, type Judge, type TestVerdict } from '../exam/service.js';
import { rateLimit } from '../guard.js';
import { ApiError, methodNotAllowed } from '../problem.js';
import { assertRunnerAllowed, judgeCases, type JudgeVerdict } from './judge.js';

const VERDICT: Record<JudgeVerdict, TestVerdict> = {
  accepted: 'AC', wrong_answer: 'WA', finished: 'WA', time_limit_exceeded: 'TLE', runtime_error: 'RE',
};

const gradeWithRunner: Judge = async ({ code, language, tests }) => {
  const result = await judgeCases({ code, language, standard: 'gnu++17', cases: tests.map(t => ({ stdin: t.input, expected: t.output })) });
  if (result.status === 'compile_error') return { verdicts: tests.map(() => 'CE'), message: result.error ?? 'Lỗi biên dịch.' };
  return {
    verdicts: result.tests.map(t => VERDICT[t.verdict]),
    message: result.tests.find(t => t.verdict === 'runtime_error' && t.stderr.trim())?.stderr.trim(),
  };
};

export function examSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.EXAM_SECRET?.trim();
  if (secret && secret.length < 32) throw new Error('EXAM_SECRET phải dài ít nhất 32 ký tự (tạo bằng: openssl rand -base64 32).');
  if (!secret && env.NODE_ENV === 'production')
    console.warn('EXAM_SECRET chưa đặt: mỗi lần khởi động lại, bài thi đang làm bị mất và mã xác nhận cũ hết hiệu lực.');
  return secret || randomBytes(32).toString('hex');
}

export function createExamsRouter(runLimiter: RequestHandler, origins: string[], env: NodeJS.ProcessEnv = process.env) {
  const exams = new ExamService({
    secret: examSecret(env), judge: gradeWithRunner, review: env.EXAM_REVIEW !== 'off',
    seb: { keys: (env.SEB_KEYS ?? '').split(',').map(k => k.trim()).filter(Boolean), required: env.SEB_REQUIRED === 'true', origins },
  });
  const router = Router();
  // A class behind one address starts together and then reports every 10 seconds.
  const startLimiter = rateLimit(60, 60_000), reportLimiter = rateLimit(1200, 60_000);
  const route = (path: string, limiter: RequestHandler, handle: (body: unknown, req: Request) => unknown, status = 200) =>
    router.route(path)
      .post(limiter, async (req, res) => {
        if (!req.is('application/json')) throw new ApiError(415, 'unsupported_media_type', 'Gửi body dạng application/json.');
        res.set('Cache-Control', 'no-store').status(status).json(await handle(req.body, req));
      })
      .all(methodNotAllowed('POST'));
  route('/', startLimiter, body => exams.start(body), 201);
  route('/beat', reportLimiter, body => exams.beat(body));
  route('/submit', reportLimiter, body => exams.submit(body));
  route('/grade', runLimiter, (body, req) => { assertRunnerAllowed(req); return exams.grade(body); });
  route('/result', reportLimiter, body => exams.result(body));
  route('/verify', startLimiter, body => exams.verify(body));
  return router;
}
