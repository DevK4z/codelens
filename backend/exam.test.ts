import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createApp } from './src/app.js';
import { question, solution, problem } from './src/exam/exams.js';
import { PaceGuard } from './src/exam/pace.js';
import { ExamService, type ExamDeps } from './src/exam/service.js';
import { STARTERS } from './src/exam/starters.js';
import { examSecret } from './src/routes/exams.js';
import { ApiError } from './src/problem.js';

const SECRET = 'a test secret that is long enough 123';
const MIN = 60_000;

/** A service with a clock the test moves. The judge accepts any program containing "OK". */
function setup(deps: Partial<ExamDeps> = {}) {
  const clock = { t: 1_800_000_000_000 };
  const judged: string[] = [];
  const make = () => new ExamService({
    secret: SECRET, now: () => clock.t,
    judge: async ({ code, tests }) => { judged.push(code); return { verdicts: tests.map(() => (code.includes('OK') ? 'AC' as const : 'WA' as const)) }; },
    ...deps,
  });
  return { clock, judged, make, exams: make() };
}
const builder = { mode: 'proctored', chapters: ['L5', 'L8'], difficulties: [], problemCount: 2, questionCount: 4, durationMinutes: 60, maxViolations: 3 };
const cpp = (code: string) => ({ code, language: 'cpp' });
const rejects = (code: string) => (e: unknown) => e instanceof ApiError && e.code === code;
/** Keeps reporting every 10 seconds for a while. */
function watch(s: ReturnType<typeof setup>, token: string, ms: number, exams = s.exams) {
  for (const end = s.clock.t + ms; s.clock.t < end;) { s.clock.t += Math.min(10_000, end - s.clock.t); token = exams.beat({ token }).token; }
  return token;
}

test('nothing sent before submission reveals an answer, a hidden test or which bank item it is', async () => {
  const { exams } = setup();
  const started = exams.start(builder);
  assert.equal(started.exam.problems.length, 2);
  assert.equal(started.exam.questions.length, 4);
  const wire = JSON.stringify([started, exams.beat({ token: started.token })]);
  assert.doesNotMatch(wire, /explanation|hidden|solution|"answer|P-L\d|"T\d|A-P\d|theoryIds|problemIds/);
  for (const p of started.exam.problems) assert.ok(p.testCount > p.samples.length && p.samples.length > 0);
  // The sealed state is opaque, not merely encoded.
  assert.doesNotMatch(Buffer.from(started.token, 'base64url').toString('latin1'), /P-L|sid|spec/);
  assert.throws(() => exams.result({ token: started.token }), rejects('not_submitted'));
  await assert.rejects(exams.grade({ token: started.token, problem: 'p1', code: 'OK' }), rejects('not_submitted'));
});

test('the candidate cannot choose the questions of a proctored exam', () => {
  const { exams } = setup();
  assert.throws(() => exams.start({ mode: 'proctored', problemIds: ['A-P1'] }), rejects('invalid_exam'));
  assert.throws(() => exams.start({ ...builder, durationMinutes: 9999 }), rejects('invalid_exam'));
  assert.throws(() => exams.start({ ...builder, maxViolations: 1000 }), rejects('invalid_exam'));
  assert.throws(() => exams.start({ ...builder, mode: 'free' }), rejects('invalid_exam'));
  assert.throws(() => exams.start({ ...builder, problemCount: 0, questionCount: 0 }), rejects('invalid_exam'));
  assert.throws(() => exams.start(null), rejects('invalid_exam'));
  const seen = new Set(Array.from({ length: 20 }, () => exams.start(builder).exam.problems.map(p => p.title).join()));
  assert.ok(seen.size > 3, 'the server draws a new exam each time');
  assert.equal(exams.start({ mode: 'practice', problemIds: ['A-P1', 'nope', 'A-P1'] }).exam.problems.length, 1);
});

test('answers and code are graded on the server and the result is signed', async () => {
  const s = setup(), { exams, clock } = s;
  const started = exams.start({ ...builder, candidate: '  Kiều   An ' });
  clock.t += 10_000;
  let token = exams.beat({ token: started.token, codes: { p1: cpp('int main() { /* OK */ }') } }).token;
  token = watch(s, token, 60_000);
  const view = exams.submit({ token, answers: { q1: 0, q2: 1, q3: 9, q4: 'x' }, codes: { p1: cpp('int main() { /* OK */ }'), p2: cpp(STARTERS.cpp) } });
  assert.equal(view.submitReason, 'manual');
  const incomplete = exams.result({ token: view.token });
  assert.equal(incomplete.complete, false);
  assert.equal(incomplete.certificate, undefined, 'no certificate before grading is done');
  await assert.rejects(exams.grade({ token: view.token, problem: 'p1', code: 'other OK' }), rejects('code_changed'));
  const graded = await exams.grade({ token: view.token, problem: 'p1', code: 'int main() { /* OK */ }' });
  assert.ok(graded.verdicts.every(v => v === 'AC'));
  await exams.grade({ token: graded.token, problem: 'p1', code: 'int main() { /* OK */ }' });
  assert.equal(s.judged.length, 1, 'a graded problem is not graded again; the untouched one never is');
  const result = exams.result({ token: graded.token });
  assert.equal(result.complete, true);
  for (const q of result.questions) {
    const bank = question(q.bankId);
    assert.equal(q.options[q.answer], bank.options[bank.answer], 'the shuffled answer is mapped back');
    assert.equal(q.score > 0, q.chosen === q.answer);
  }
  assert.deepEqual(result.questions.map(q => q.chosen), [0, 1, undefined, undefined]);
  assert.equal(result.score, Math.round((3 + result.theoryScore) * 100) / 100);
  assert.equal(result.problems[0].solution?.code, solution(result.problems[0].bankId)?.code);
  assert.equal(result.problems[1].score, 0);
  const facts = exams.verify({ certificate: ` ${result.certificate} \n` }) as Record<string, unknown>;
  assert.equal(facts.score, result.score);
  assert.equal(facts.candidate, 'Kiều An');
  // Raising the score inside the certificate breaks the signature.
  const [prefix, body, mac] = result.certificate!.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), score: 10 })).toString('base64url');
  assert.throws(() => exams.verify({ certificate: `${prefix}.${forged}.${mac}` }), rejects('invalid_exam'));
  assert.throws(() => setup({ secret: 'another secret, also long enough 12345' }).exams.verify({ certificate: result.certificate }), rejects('invalid_exam'));
});

test('a submission is final: later answers and older tokens change nothing', async () => {
  const { exams, clock } = setup();
  const { token } = exams.start(builder);
  clock.t += 5000;
  const first = exams.submit({ token, answers: {} });
  const key = Object.fromEntries(exams.result({ token }).questions.map(q => [q.id, q.answer]));
  clock.t += 5000;
  const again = exams.submit({ token, answers: key });
  assert.equal(again.submittedAt, first.submittedAt);
  assert.equal(exams.result({ token }).theoryScore, 0);
});

test('violations are counted by the server, close the exam at the limit and are not counted twice', () => {
  const { exams, clock } = setup();
  const { token } = exams.start(builder);
  clock.t += 1000;
  const events = [{ n: 1, reason: 'Chuyển tab' }, { n: 2, reason: 'Rời khỏi cửa sổ' }];
  assert.equal(exams.beat({ token, events }).violations.length, 2);
  assert.equal(exams.beat({ token, events }).violations.length, 2, 'a report resent after a lost reply');
  const closed = exams.beat({ token, events: [{ n: 3, reason: 'Thoát toàn màn hình' }] });
  assert.equal(closed.closed, true);
  clock.t += 5000;
  const submitted = exams.submit({ token });
  assert.equal(submitted.submitReason, 'violations');
  assert.deepEqual(submitted.flags, []);
});

test('going silent is a violation, and a long silence leaves the result unverified', () => {
  const s = setup(), { exams, clock } = s;
  let { token } = exams.start({ ...builder, maxViolations: 5 });
  token = watch(s, token, 5 * MIN);
  assert.equal(exams.beat({ token }).violations.length, 0, 'regular reports are fine');
  clock.t += 60_000;
  const gap = exams.beat({ token });
  assert.match(gap.violations[0].reason, /Mất tín hiệu giám sát trong 60 giây/);
  assert.deepEqual(gap.flags, []);
  clock.t += 4 * MIN;
  assert.deepEqual(exams.beat({ token }).flags, ['silent']);
  // Practice is not watched.
  const practice = exams.start({ ...builder, mode: 'practice' });
  clock.t += 10 * MIN;
  assert.deepEqual(exams.beat({ token: practice.token, events: [{ n: 1, reason: 'x' }] }).violations, []);
});

test('the server clock decides when time is up', () => {
  const s = setup(), { exams } = s;
  const { token, startedAt, endsAt } = exams.start({ ...builder, durationMinutes: 1 });
  assert.equal(endsAt - startedAt, MIN);
  watch(s, token, MIN + 20_000);
  const inGrace = exams.submit({ token });
  assert.equal(inGrace.submitReason, 'timeout');
  assert.equal(inGrace.submittedAt, endsAt);
  assert.deepEqual(inGrace.flags, []);
  const late = exams.start({ ...builder, durationMinutes: 1 });
  watch(s, late.token, 3 * MIN);
  assert.ok(exams.submit({ token: late.token }).flags.includes('late'));
});

test('code may not appear faster than it can be typed, also at submission', () => {
  const s = setup(), { exams, clock } = s;
  const pasted = Array.from({ length: 12 }, (_, i) => `    long long value${i} = compute(${i}) + ${i * 7};`).join('\n');
  const { token } = exams.start(builder);
  clock.t += 10_000;
  assert.equal(exams.beat({ token, codes: { p1: cpp(STARTERS.cpp.replace('return 0;', 'int n; cin >> n; return 0;')) } }).violations.length, 0);
  clock.t += 10_000;
  assert.equal(exams.beat({ token, codes: { p1: cpp(STARTERS.python), p2: cpp(STARTERS.java) } }).violations.length, 0, 'switching language');
  clock.t += 10_000;
  assert.match(exams.beat({ token, codes: { p1: cpp(pasted) } }).violations[0].reason, /Bài 1 thêm \d+ ký tự trong 10 giây/);
  clock.t += 10_000;
  exams.beat({ token, codes: { p1: cpp('') } });
  clock.t += 10_000;
  assert.equal(exams.beat({ token, codes: { p1: cpp(pasted) } }).violations.length, 1, 'undoing a deletion is free');
  // Skipping the reports and handing in foreign code at the end is caught too.
  clock.t += 10_000;
  assert.equal(exams.submit({ token, codes: { p2: cpp(pasted.replaceAll('value', 'other')) } }).violations.length, 2);
});

test('editing in several places, renaming and moving lines cost only what was typed', () => {
  const guard = new PaceGuard();
  const code = Array.from({ length: 30 }, (_, i) => `int value${i} = read(${i});`).join('\n');
  assert.ok(guard.update(code) > 400);
  assert.ok(guard.update(code.replace('value3 ', 'valueX3 ').replace('read(28)', 'read(28 + 1)')) <= 4, 'two distant edits');
  assert.ok(guard.update(code.replaceAll('value', 'item')) <= 30 * 5, 'rename everywhere');
  assert.equal(guard.update(code.split('\n').reverse().join('\n')), 0, 'reordered');
  assert.equal(guard.update(`${code}\n${code}`), 0, 'duplicated');
});

test('an exam survives a server restart, without blaming the candidate for the downtime', () => {
  const s = setup(), { clock, make, exams } = s;
  let { token } = exams.start(builder);
  clock.t += 10_000;
  token = exams.beat({ token, events: [{ n: 1, reason: 'Chuyển tab' }] }).token;
  clock.t += 90_000; // the service was down
  const second = make();
  clock.t += 5000;
  const view = second.beat({ token, codes: { p1: cpp('x'.repeat(900)) } });
  assert.equal(view.violations.length, 1, 'keeps the earlier violation and adds none');
  assert.deepEqual(view.flags, ['restored']);
  // An old token after a restart would hide what happened since; the unwatched time shows.
  const old = exams.start(builder).token;
  clock.t += 20 * MIN;
  assert.deepEqual(make().beat({ token: old }).flags, ['restored', 'silent']);
  assert.throws(() => setup({ secret: 'another secret, also long enough 12345' }).exams.beat({ token }), rejects('exam_unknown'));
  const flipped = token.slice(0, 40) + (token[40] === 'A' ? 'B' : 'A') + token.slice(41);
  for (const bad of [flipped, '', 'abc', undefined, 5]) assert.throws(() => exams.beat({ token: bad }), rejects('exam_unknown'));
});

test('Safe Exam Browser is recognised by its key, not by its name', () => {
  const key = 'ab'.repeat(32), page = 'https://devk4z.github.io/codelens/';
  const seb = { keys: [key], required: true, origins: ['https://devk4z.github.io'] };
  const hash = (url: string, k = key) => createHash('sha256').update(url + k).digest('hex');
  const { exams } = setup({ seb });
  const start = (s?: unknown) => exams.start({ ...builder, seb: s });
  assert.throws(() => start(), rejects('seb_required'));
  assert.throws(() => start({ url: page, hashes: [] }), rejects('seb_required'));
  assert.throws(() => start({ url: page, hashes: [hash(page, 'cd'.repeat(32))] }), rejects('seb_required'));
  assert.throws(() => start({ url: 'https://evil.example/', hashes: [hash('https://evil.example/')] }), rejects('seb_required'));
  const { token } = start({ url: `${page}#thi`, hashes: [hash(page).toUpperCase()] });
  assert.equal(exams.result({ token: exams.submit({ token }).token }).seb, 'verified');
  assert.ok(exams.start({ ...builder, mode: 'practice' }), 'practice stays open');
  const optional = setup().exams;
  assert.equal(optional.result({ token: optional.submit({ token: optional.start({ ...builder, seb: { url: page } }).token }).token }).seb, 'claimed');
});

test('during an official exam nothing but the score comes back, and practice is closed', async () => {
  const { exams, clock } = setup({ review: false });
  assert.throws(() => exams.start({ ...builder, mode: 'practice' }), rejects('practice_closed'));
  const { token } = exams.start({ ...builder, problemCount: 1 });
  clock.t += 5000;
  exams.submit({ token, codes: { p1: cpp('OK') }, answers: { q1: 0 } });
  await exams.grade({ token, problem: 'p1', code: 'OK' });
  const result = exams.result({ token });
  assert.doesNotMatch(JSON.stringify(result), /explanation|"answer"|"chosen"|"idea"/);
  assert.ok(result.score >= 6 && result.certificate);
});

test('code kept for the typing check stays within a fixed amount of memory', () => {
  const { exams, clock } = setup();
  const guard = new PaceGuard();
  for (let i = 0; i < 20; i++) guard.update(Array.from({ length: 500 }, (_, j) => `line ${i} ${j} ${'x'.repeat(80)}`).join('\n'));
  assert.ok(guard.size < 120_000, String(guard.size));
  // Exams pushed out by a flood come back from their token.
  const first = exams.start(builder);
  for (let i = 0; i < 700; i++) exams.beat({ token: exams.start(builder).token, codes: { p1: cpp(`${i}${'y'.repeat(49_000)}`), p2: cpp(`${i}${'z'.repeat(49_000)}`) } });
  assert.ok((exams as any).held <= 64_000_000 && (exams as any).live.size < 700);
  clock.t += 5000;
  const view = exams.beat({ token: first.token });
  assert.deepEqual([view.violations.length, view.flags], [0, ['restored']]);
});

test('a weak secret is refused and a missing one is replaced', () => {
  assert.throws(() => examSecret({ EXAM_SECRET: 'short' }), /32 ký tự/);
  assert.equal(examSecret({ EXAM_SECRET: SECRET }), SECRET);
  assert.notEqual(examSecret({}), examSecret({}));
});

test('over HTTP: start, report, submit, grade with the real runner, result, verify', async t => {
  const server = createApp().listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1/exams`;
  const post = async (path: string, body: unknown) => {
    const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, cache: res.headers.get('cache-control'), body: await res.json() as any };
  };
  const started = await post('', { mode: 'proctored', preset: 'exam-a' });
  assert.equal(started.status, 201);
  assert.equal(started.cache, 'no-store');
  const code = 'n = input()\nprint(sum(map(int, n)))';
  let { token } = (await post('/beat', { token: started.body.token, codes: { p1: { code, language: 'python' } } })).body;
  const early = await post('/result', { token });
  assert.equal(early.status, 409);
  assert.equal(early.body.code, 'not_submitted');
  token = (await post('/submit', { token, codes: { p1: { code, language: 'python' } } })).body.token;
  const graded = await post('/grade', { token, problem: 'p1', code });
  assert.equal(graded.status, 200, JSON.stringify(graded.body));
  assert.deepEqual(graded.body.verdicts, problem('A-P1').tests.map(() => 'AC'));
  const result = await post('/result', { token: graded.body.token });
  assert.equal(result.body.score, 3.33);
  assert.equal((await post('/verify', { certificate: result.body.certificate })).body.score, 3.33);
  assert.equal((await post('/verify', { certificate: 'CLX1.e30.AAAA' })).status, 422);
  assert.equal((await fetch(base)).status, 405);
});
