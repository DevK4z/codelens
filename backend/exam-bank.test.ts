import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHAPTERS, DIFFICULTIES, PRESETS, generateExamSpec, solution } from './src/exam/exams.js';
import { PROBLEM_BANK } from './src/exam/problemBank.js';
import { THEORY_BANK, THEORY_MAP } from './src/exam/theoryBank.js';
import { normalizeOutput } from './src/routes/judge.js';

const chapters = Object.keys(CHAPTERS), lectures = chapters.filter(c => c.startsWith('L'));
const count = (bank: { chapter: string; difficulty: string }[], chapter: string, level?: string) =>
  bank.filter(x => x.chapter === chapter && (!level || x.difficulty === level)).length;

test('problem bank is well-formed and covers every chapter', () => {
  assert.equal(PROBLEM_BANK.length, 159);
  assert.equal(new Set(PROBLEM_BANK.map(p => p.id)).size, PROBLEM_BANK.length, 'ids are unique');
  for (const p of PROBLEM_BANK) {
    assert.ok(p.chapter in CHAPTERS && p.difficulty in DIFFICULTIES, p.id);
    const firstHidden = p.tests.findIndex(t => t.hidden);
    // Verdicts are labelled "example" or "hidden" by position.
    assert.ok(firstHidden > 0 && p.tests.slice(firstHidden).every(t => t.hidden), `${p.id}: examples first, then hidden tests`);
    const s = solution(p.id);
    assert.ok(s?.python && s.idea.length > 20 && s.time.startsWith('O(') && s.space.startsWith('O('), `${p.id}: solutions and notes`);
    assert.doesNotMatch(s!.code, /bits\/stdc\+\+/, `${p.id} should use standard headers`);
  }
  for (const ch of chapters) {
    assert.ok(count(PROBLEM_BANK, ch) >= (lectures.includes(ch) ? 10 : 7), ch);
    for (const d of ['easy', 'medium']) assert.ok(count(PROBLEM_BANK, ch, d) >= 1, `${ch} ${d}`);
  }
  assert.ok(PROBLEM_BANK.filter(p => p.difficulty === 'hard').length >= 15);
});

test('theory bank is well-formed and gives no answer-key cues', () => {
  assert.equal(THEORY_MAP.size, THEORY_BANK.length, 'ids are unique');
  for (const q of THEORY_BANK) {
    assert.ok(q.chapter in CHAPTERS, `${q.id}: known chapter`);
    assert.equal(new Set(q.options.map(o => o.trim())).size, 4, `${q.id}: 4 distinct options`);
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `${q.id}: answer in range`);
    assert.ok(q.prompt.trim() && q.explanation.trim(), `${q.id}: prompt and explanation`);
  }
  for (const ch of chapters) {
    for (const d of Object.keys(DIFFICULTIES)) assert.ok(count(THEORY_BANK, ch, d) >= 3, `${ch} has ${d} questions`);
    assert.ok(count(THEORY_BANK, ch) >= (ch === 'L8' || ch === 'L9' ? 20 : 10), ch);
    for (let k = 0; k < 4; k++) assert.ok(THEORY_BANK.filter(q => q.chapter === ch && q.answer === k).length >= 2, `${ch}: answer ${'ABCD'[k]}`);
  }
  const counts = [0, 1, 2, 3].map(k => THEORY_BANK.filter(q => q.answer === k).length);
  for (const c of counts) assert.ok(c >= THEORY_BANK.length * 0.2 && c <= THEORY_BANK.length * 0.3, `answer positions ${counts.join('/')}`);
  const longestOther = (q: (typeof THEORY_BANK)[number]) => Math.max(...q.options.filter((_, k) => k !== q.answer).map(o => o.length));
  const longer = THEORY_BANK.filter(q => q.options[q.answer].length > longestOther(q));
  assert.ok(longer.length <= THEORY_BANK.length * 0.15, `correct option is the longest in ${longer.length} questions`);
  for (const q of longer) assert.ok(q.options[q.answer].length <= 1.25 * longestOther(q), `${q.id}: correct option is much longer`);
});

test('the generator spreads over the chosen chapters, respects the difficulty and is worth 10 points', () => {
  const base = { chapters: ['L2', 'L5', 'L6'], difficulties: [], problemCount: 6, questionCount: 9, durationMinutes: 60, maxViolations: 3, proctored: true, seed: 42 };
  const spec = generateExamSpec(base);
  assert.deepEqual(generateExamSpec(base), spec, 'same seed, same exam');
  const chapterOf = (id: string) => PROBLEM_BANK.find(p => p.id === id)!.chapter;
  for (const ch of base.chapters) {
    assert.equal(spec.problemIds.filter(id => chapterOf(id) === ch).length, 2);
    assert.equal(spec.theoryIds.filter(id => THEORY_MAP.get(id)!.chapter === ch).length, 3);
  }
  assert.equal(spec.problemPoints * 6 + spec.theoryPoints * 9, 10);
  const hard = generateExamSpec({ ...base, chapters: ['L9'], difficulties: ['hard'], problemCount: 0, questionCount: 200 });
  assert.equal(hard.theoryIds.length, count(THEORY_BANK, 'L9', 'hard'), 'clamped to the bank');
  assert.equal(Math.round(hard.theoryPoints * hard.theoryIds.length), 10);
  assert.match(hard.title, /· Khó$/);
  for (const p of PRESETS) assert.ok(p.problemIds.every(id => PROBLEM_BANK.some(b => b.id === id)), p.id);
});

const cxx = process.env.CXX || 'g++';
const has = (tool: string) => spawnSync(tool, ['--version']).status === 0;
function run(file: string, args: string[], input = ''): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { timeout: 60_000, maxBuffer: 1 << 24 }, (error, stdout, stderr) => (error ? reject(new Error(`${file}: ${stderr || error.message}`)) : resolve(stdout)));
    child.stdin!.on('error', () => {}).end(input);
  });
}
async function forEveryProblem(check: (p: (typeof PROBLEM_BANK)[number]) => Promise<void>) {
  const queue = [...PROBLEM_BANK];
  await Promise.all(Array.from({ length: Math.max(2, availableParallelism() - 1) }, async () => {
    for (let p = queue.shift(); p; p = queue.shift()) await check(p);
  }));
}
async function passes(p: (typeof PROBLEM_BANK)[number], file: string, args: string[]) {
  for (const [i, t] of p.tests.entries())
    assert.equal(normalizeOutput(await run(file, args, t.input)), normalizeOutput(t.output), `${p.id} test ${i + 1}`);
}

test('the C++ solutions compile without warnings and pass every test', { skip: !has(cxx) && `${cxx} not available` }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'codelens-exam-'));
  try {
    await forEveryProblem(async p => {
      const bin = join(dir, p.id);
      await run(cxx, ['-std=gnu++17', '-O2', '-Wall', '-Wextra', '-Werror', '-o', bin, join(import.meta.dirname, `src/exam/solutions/${p.id}.cpp`)]);
      await passes(p, bin, []);
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the Python solutions pass every test', { skip: !has('python3') && 'python3 not available' }, () =>
  // -I: ignores the environment and current directory of whoever runs the tests.
  forEveryProblem(p => passes(p, 'python3', ['-I', join(import.meta.dirname, `src/exam/solutions/${p.id}.py`)])));

test('the build ships the solutions next to the compiled service', () => {
  assert.match(JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8')).scripts.build, /exam\/solutions/);
});
