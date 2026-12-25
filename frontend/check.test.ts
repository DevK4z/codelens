import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXERCISE_SOLUTIONS } from './src/data/exerciseSolutions.ts';
import { checkerFor, EXERCISE_CHECKS, exerciseInputs } from './src/check/exerciseTests.ts';
import { firstDifference, TOKENS } from './src/check/checker.ts';
import { fillTemplate, guessTemplate, TemplateError } from './src/check/template.ts';
import { rng } from './src/check/random.ts';
import { applyPatches, buildEdits } from './src/check/mutants.ts';
import { CompileError, findFix, grade, rejectedEdits, repairTests, runAll, type Runner, type TestResult } from './src/check/repair.ts';
import { batchInput, parseBatch, wrapProgram } from './src/check/driver.ts';
import { applied, changedLines, describeFailure, failurePattern, firstDivergence, functionAt } from './src/check/guide.ts';
import type { TraceEvent } from './src/engine/types.ts';

// ---------- A runner on the local compiler, standing in for the backend ----------
const CXX = process.env.CXX ?? 'g++';
const dir = mkdtempSync(join(tmpdir(), 'codelens-check-'));
let built = 0;
function compile(code: string): { bin: string } | { error: string } {
  const folder = join(dir, String(built++)); execFileSync('mkdir', [folder]);
  writeFileSync(join(folder, 'code.cpp'), code);
  const done = spawnSync(CXX, ['-std=gnu++17', '-w', '-o', 'a', 'code.cpp'], { cwd: folder, encoding: 'utf8' });
  return done.status === 0 ? { bin: join(folder, 'a') } : { error: done.stderr || String(done.error) };
}
const execute = (bin: string, stdin: string) => new Promise<{ stdout: string; code: number | null }>(resolve => {
  const child = spawn(bin); let stdout = '';
  const timer = setTimeout(() => child.kill('SIGKILL'), 8000);
  child.stdout.on('data', d => { stdout += d; }); child.stdin.on('error', () => {});
  child.on('close', code => { clearTimeout(timer); resolve({ stdout, code }); });
  child.stdin.end(stdin);
});
const local: Runner = {
  async run(code, stdins) {
    const made = compile(code);
    if ('error' in made) return [{ stdout: '', compileError: made.error }];
    return Promise.all(stdins.map(async s => ({ stdout: (await execute(made.bin, s)).stdout })));
  },
  async plain(code, stdins) {
    const made = compile(code);
    if ('error' in made) return { results: [], compileError: made.error };
    return { results: await Promise.all(stdins.map(async s => { const r = await execute(made.bin, s); return { stdout: r.stdout, verdict: r.code === 0 ? 'ok' as const : 'runtime_error' as const }; })) };
  },
};
const compiler = !('error' in compile('#include <bits/stdc++.h>\nint main() { std::cout << 1; }'));
const native = { skip: compiler ? false : `needs GCC with bits/stdc++.h (set CXX)` };

const HEAD = '#include <iostream>\nusing namespace std;\n';
async function gradeExercise(id: string, code: string) {
  const sample = EXERCISE_SOLUTIONS[id], inputs = exerciseInputs(id, sample.stdin, 7);
  const expected = await runAll(local, sample.code, inputs);
  return grade(local, code, inputs.map((input, i) => ({ input, expected: expected[i].stdout })), checkerFor(id));
}
async function fixExercise(id: string, code: string) {
  const results = await gradeExercise(id, code);
  assert.ok(results.some(r => r.verdict !== 'accepted'), 'the test set must catch the mistake');
  return findFix(local, code, results, checkerFor(id));
}

// ---------- Test generation ----------
test('every exercise either has tests or says why it cannot be graded', () => {
  for (const [id, sample] of Object.entries(EXERCISE_SOLUTIONS)) {
    if (EXERCISE_CHECKS[id]?.skip) continue;
    const inputs = exerciseInputs(id, sample.stdin, 1);
    assert.ok(inputs.length >= 1, id);
    assert.equal(new Set(inputs).size, inputs.length, `${id} repeats a test`);
    assert.deepEqual(inputs, exerciseInputs(id, sample.stdin, 1), `${id} is not repeatable`);
  }
});

test('an input template generates inputs of the described shape', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const [n, list, sorted, text] = fillTemplate('{n:1..8}\n{-20..20 * n}\n{1..9 * n tăng khác nhau}\n{ab * n}', rng(seed)).split('\n');
    const values = list.split(' ').map(Number), ordered = sorted.split(' ').map(Number);
    assert.ok(Number(n) >= 1 && Number(n) <= 8);
    assert.equal(values.length, Number(n)); assert.ok(values.every(v => v >= -20 && v <= 20));
    assert.deepEqual(ordered, [...new Set(ordered)].sort((a, b) => a - b)); assert.equal(ordered.length, Number(n));
    assert.match(text, new RegExp(`^[ab]{${n}}$`));
  }
});

test('a broken template explains itself', () => {
  assert.throws(() => fillTemplate('{1..5 * n}', rng(1)), (e: Error) => e instanceof TemplateError && /khai báo/.test(e.message));
  assert.throws(() => fillTemplate('{1..3 * 9 khác nhau}', rng(1)), TemplateError);
  assert.throws(() => fillTemplate('{gì đó}', rng(1)), TemplateError);
  assert.throws(() => fillTemplate('{n:1..5', rng(1)), TemplateError);
});

test('the suggested template matches the input already typed', () => {
  const filled = fillTemplate(guessTemplate('5\n3 1 4 1 5\n'), rng(3)).trim().split('\n');
  assert.equal(filled.length, 2);
  assert.equal(filled[1].split(' ').length, Number(filled[0]));
  assert.equal(guessTemplate(''), '');
});

// ---------- Explaining a failure ----------
test('the first difference is described by what went wrong', () => {
  assert.equal(firstDifference('1 2 3', '').kind, 'empty');
  assert.equal(firstDifference('1 2 3', '1 2').kind, 'missing');
  assert.equal(firstDifference('1 2', '1 2 3').kind, 'extra');
  assert.equal(firstDifference('YES', 'Yes').kind, 'letter-case');
  assert.equal(firstDifference('7', 'Nhap n: 7').kind, 'prompt');
  assert.deepEqual(firstDifference('1 2 3', '1 5 3'), { kind: 'value', index: 1, expected: '2', actual: '5' });
  const result: TestResult = { input: '3', expected: '1 2 3', actual: '1 5 3', verdict: 'wrong_answer' };
  assert.match(describeFailure(result), /giá trị thứ 2: cần "2" nhưng bạn in "5"/);
});

test('a right answer below lines nobody asked for is called that', () => {
  const steps = firstDifference('1 2 3', '3 1 2 \n1 3 2 \n1 2 3 \n');
  assert.deepEqual([steps.kind, steps.lines, steps.actual], ['steps', 2, '3 1 2']);
  assert.equal(firstDifference('1 2 3', '1 2 3\n1 2 3').kind, 'steps', 'the same answer twice');
  assert.equal(firstDifference('1 2 3', '3 1 2\n1 3 2').kind, 'value', 'the last line is wrong too');
  assert.match(describeFailure({ input: '3', expected: '1 2 3', actual: '3 1 2\n1 2 3', verdict: 'wrong_answer' }), /in thêm 1 dòng trước đó, bắt đầu từ "3 1 2"/);
});

test('a property shared only by failing tests is named', () => {
  const make = (input: string, ok: boolean): TestResult => ({ input, expected: '1', actual: '0', verdict: ok ? 'accepted' : 'wrong_answer' });
  assert.equal(failurePattern([make('2\n-4 -5', false), make('3\n-1 -2 -3', false), make('2\n-4 5', true), make('2\n4 5', true)]), 'mọi số trong dãy đều âm');
  assert.equal(failurePattern([make('2\n4 5', false), make('2\n4 6', true), make('2\n4 7', true)]), undefined);
});

test('functionAt names the function around a line', () => {
  const code = `${HEAD}int gt(int n) {\n    if (n == 0) return 0;\n    return n * gt(n - 1);\n}\nint main() {\n    int n; cin >> n;\n    cout << gt(n);\n}`;
  assert.equal(functionAt(code, 4), 'gt'); assert.equal(functionAt(code, 5), 'gt'); assert.equal(functionAt(code, 8), 'main');
});

const at = (line: number, variables: Record<string, unknown>, unset?: string[]) => ({ step: 0, line, event: 'line', callStack: [{ func: 'main', line }], variables, changed: [], ...(unset ? { unset } : {}) }) as unknown as TraceEvent;
test('the first differing step ignores memory the program has not written', () => {
  const mine = [at(1, { a: [91, 92, 93] }), at(2, { a: [5, 92, 93] }), at(3, { a: [5, 92, 93], mx: 0 })];
  const fixed = [at(1, { a: [11, 12, 13] }), at(2, { a: [5, 12, 13] }), at(3, { a: [5, 12, 13], mx: 5 })];
  assert.deepEqual(firstDivergence(mine, fixed), { step: 2, line: 3, name: 'mx', mine: '0', fixed: '5' });
});
test('a different cell and a different path are both reported', () => {
  const start = at(1, { a: [1, 2] });
  assert.equal(firstDivergence([start, at(2, { a: [1, 9] })], [start, at(2, { a: [1, 3] })])?.name, 'a[1]');
  assert.deepEqual(firstDivergence([start, at(2, {}), at(5, {})], [start, at(2, {}), at(3, {})]), { step: 1, line: 2 });
  assert.deepEqual(firstDivergence([start, at(2, {}), at(5, {})], [start, at(2, {}), at(3, {})], true), { step: 2, line: 5 }, 'an extra step is named itself');
  assert.equal(firstDivergence([start], [start]), undefined);
  assert.equal(firstDivergence([at(1, { p: '0x7ff1' })], [at(1, { p: '0x7ff9' })]), undefined);
});

// ---------- Edits ----------
test('no edit adds or removes a line', () => {
  for (const [id, { code }] of Object.entries(EXERCISE_SOLUTIONS)) for (const edit of buildEdits(code).edits)
    assert.equal(applyPatches(code, edit.patches).split('\n').length, code.split('\n').length, `${id} ${edit.kind}`);
});

test('an applied fix leaves no empty line behind and gives a moved statement its own', () => {
  assert.equal(applied('a;\n\n  print();\nb;', 'a;\n\n\nb;'), 'a;\n\nb;');
  assert.equal(applied('{\n    print();\n  }\nb;', '{\n\n  } if (x)\v    print();\nb;'), '{\n  }\n  if (x)\n      print();\nb;');
});

test('removing a print statement keeps what the printed call does', () => {
  const code = `${HEAD}int st[9], top = -1;\nint pop() { return st[top--]; }\nint size() { return top + 1; }\nint main() {\n    st[++top] = 4;\n    cout << "pop " << pop() << endl; // bỏ\n    if (pop() > 0) cout << "A"; else cout << "B";\n    cout << size() << endl;\n    cout << "xong";\n}`;
  const texts = buildEdits(code).edits.filter(e => e.kind === 'extra-print').map(e => applyPatches(code, e.patches).split('\n'));
  const line = (n: number) => new Set(texts.map(x => x[n - 1].trim()));
  assert.ok(line(8).has('pop(); // bỏ') && !line(8).has(''), [...line(8)].join(' | '));
  assert.ok(line(9).has('pop();') && !line(9).has(''), [...line(9)].join(' | '));
  assert.ok(line(10).has(''), 'size() only looks, so the whole line can go');
});

test('strings, comments and preprocessor lines are left alone', () => {
  const code = `#define N 10\n${HEAD}// i < n\nint main() {\n    cout << "a < b"; /* x == y */\n}`;
  const touched = buildEdits(code).edits.filter(e => ['bound', 'compare', 'equality', 'literal'].includes(e.kind));
  assert.deepEqual(touched, []);
});

test('failing tests come first and the set stays small enough to send', () => {
  const big = '9 '.repeat(1500);
  const results: TestResult[] = [
    { input: big, expected: '1', actual: '1', verdict: 'accepted' }, { input: '1', expected: '1', actual: '1', verdict: 'accepted' },
    { input: '22 22', expected: '1', actual: '0', verdict: 'wrong_answer' }, { input: '2', expected: '1', actual: '0', verdict: 'wrong_answer' },
    { input: big, expected: '1', actual: '0', verdict: 'wrong_answer' }, { input: '3', expected: '1', actual: '', verdict: 'skipped' }];
  const chosen = repairTests(results);
  assert.equal(chosen[0].input, '2');
  assert.ok(!chosen.some(t => t.input === '3'));
  assert.ok(chosen.reduce((sum, t) => sum + t.input.length, 0) < 7000);
});

test('pointer code gets pointer edits, not arithmetic on addresses', () => {
  const code = `${HEAD}struct Node { int v; Node *left, *right, *next; };\nNode *find(Node *p, int x) {\n    while (p->next && p->v != x) p = p->next;\n    if (x < p->v) return find(p->right, x);\n    return p;\n}\nint main() { find(nullptr, 1); }`;
  const edits = buildEdits(code).edits, texts = edits.map(e => applyPatches(code, e.patches));
  assert.ok(texts.some(x => x.includes('find(p->left, x)')), 'left and right can be swapped');
  assert.ok(texts.some(x => x.includes('while (p && p->v != x)')), 'the loop can go one node further');
  assert.ok(texts.some(x => x.includes('while (p && (p->next && p->v != x))')), 'an empty list can be guarded');
  assert.deepEqual(edits.filter(e => e.line > 3 && ['accumulate', 'assigned-value'].includes(e.kind)), []);
  assert.ok(!texts.some(x => /return p [-+] 1|p = p->next [-+]/.test(x)));
});

// ---------- With a real compiler ----------
test('a crash and an endless loop only cost their own test', native, async () => {
  const code = `${HEAD}int main() {\n    int n; cin >> n;\n    if (n == 1) while (true) {}\n    if (n == 2) abort();\n    cout << "xin chào " << n;\n}`;
  const out = await runAll(local, code, ['0', '1', '2', '3']);
  assert.deepEqual(out.map(o => o.verdict), ['ok', 'time_limit_exceeded', 'runtime_error', 'ok']);
  assert.equal(out[3].stdout, 'xin chào 3');
});

test('a program that does not compile reports its own line', native, async () => {
  await assert.rejects(runAll(local, `${HEAD}int main() {\n    int n\n    cin >> n;\n}`, ['1']), (e: Error) => e instanceof CompileError && /code\.cpp:[45]/.test(e.message));
});

test('the switched program behaves like the original while no edit is on', native, async () => {
  for (const id of ['L1-02', 'L9-07', 'L3.1-05', 'L2-12']) {
    const { code, stdin } = EXERCISE_SOLUTIONS[id], inputs = exerciseInputs(id, stdin, 5, 8);
    const space = buildEdits(code), without = new Set<number>(), plain = await runAll(local, code, inputs);
    const off = async () => (await local.run(wrapProgram(space.render(without)), [batchInput(inputs)]))[0];
    let switched = await off();
    for (let round = 0; switched.compileError && round < 6; round++) {
      rejectedEdits(switched.compileError, space.render(without), space.edits.filter(e => !without.has(e.id))).forEach(e => without.add(e.id));
      switched = await off();
    }
    assert.ok(without.size <= space.edits.length / 5, `${id}: ${without.size} of ${space.edits.length} edits do not compile`);
    assert.equal(switched.compileError, undefined, id);
    assert.deepEqual(parseBatch(switched.stdout, inputs.length), plain, id);
  }
});

const READ = '    int n; cin >> n;\n    int a[100];\n    for (int i = 0; i < n; i++) cin >> a[i];\n';
const mistakes: { name: string; id: string; code: string; line: number; after: RegExp }[] = [
  { name: 'a maximum that starts at 0', id: 'L9-04', line: 7, after: /mx = a\[0\]/,
    code: `${HEAD}int main() {\n${READ}    int mx = 0, pos = 0;\n    for (int i = 0; i < n; i++) if (a[i] > mx) { mx = a[i]; pos = i; }\n    cout << pos << " " << mx;\n}` },
  { name: 'a loop that stops one element early', id: 'L9-04', line: 8, after: /i <= n - 1|i < n;/,
    code: `${HEAD}int main() {\n${READ}    int pos = 0;\n    for (int i = 1; i < n - 1; i++) if (a[i] > a[pos]) pos = i;\n    cout << pos << " " << a[pos];\n}` },
  { name: 'a wrong base case', id: 'L2-02', line: 4, after: /return 1/,
    code: `${HEAD}long long f(int n) {\n    if (n == 0) return 0;\n    return n * f(n - 1);\n}\nint main() { int n; cin >> n; cout << f(n); }` },
  { name: 'a result that overflows int', id: 'L2-02', line: 3, after: /long long f/,
    code: `${HEAD}int f(int n) {\n    if (n == 0) return 1;\n    return n * f(n - 1);\n}\nint main() { int n; cin >> n; cout << f(n); }` },
  { name: 'recursion that never gets smaller', id: 'L2-02', line: 5, after: /f\(n - 1\)/,
    code: `${HEAD}long long f(int n) {\n    if (n == 0) return 1;\n    return n * f(n);\n}\nint main() { int n; cin >> n; cout << f(n); }` },
];
for (const { name, id, code, line, after } of mistakes) test(`finds the fix in the learner's code: ${name}`, native, async () => {
  const fix = await fixExercise(id, code);
  assert.ok(fix, 'no fix found');
  assert.ok(changedLines(code, fix.code).some(c => c.line === line && after.test(c.after)), fix.code);
  assert.ok((await gradeExercise(id, fix.code)).every(r => r.verdict === 'accepted'));
});

// Written for the old statements, which asked for every step.
const SHOW = 'void show(int a[], int n) {\n    for (int i = 0; i < n; i++) cout << a[i] << " ";\n    cout << endl;\n}\n';
const chatty: { name: string; id: string; code: string; fixed: Record<number, string> }[] = [
  { name: 'the array after every pass', id: 'L7-01', fixed: { 12: '' },
    code: `${HEAD}${SHOW}int main() {\n${READ}    for (int i = 0; i < n - 1; i++) { for (int j = i + 1; j < n; j++) if (a[j] < a[i]) swap(a[i], a[j]);\n        show(a, n);\n    }\n    show(a, n);\n}` },
  { name: 'every pass and no final result', id: 'L7-01', fixed: { 9: '', 10: '} for (int k = 0; k < n; k++) cout << a[k] << " ";' },
    code: `${HEAD}int main() {\n${READ}    for (int i = 0; i < n - 1; i++) {\n        for (int j = i + 1; j < n; j++) if (a[j] < a[i]) swap(a[i], a[j]);\n        for (int k = 0; k < n; k++) cout << a[k] << " ";\n    }\n}` },
  { name: 'a queue shown through a copy after every operation', id: 'L5-10', fixed: { 7: 'if (s == "-") { q.pop(); }', 9: '', 10: '', 11: '} auto c = q; while (!c.empty()) { cout << c.front() << " "; c.pop(); }' },
    code: `#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n    queue<int> q; string s;\n    cout << "front -> rear: ";\n    while (cin >> s) {\n        if (s == "-") { cout << q.front(); q.pop(); }\n        else q.push(stoi(s));\n        auto c = q;\n        while (!c.empty()) { cout << c.front() << " "; c.pop(); }\n    }\n}` },
  { name: 'a message for every push', id: 'L5-02', fixed: { 6: 'for (int x : {5, 3, 2, 4}) push(x);' },
    code: `${HEAD}int st[3], top = -1;\nbool push(int x) { if (top == 2) return false; st[++top] = x; return true; }\nint main() {\n    for (int x : {5, 3, 2, 4}) if (push(x)) cout << "PUSH\\n"; else cout << "FULL\\n";\n    while (top >= 0) cout << st[top--] << " ";\n    cout << "EMPTY";\n}` },
  { name: 'the same result twice in one statement', id: 'L2-02', fixed: { 5: 'cout << f(n) << endl;' },
    code: `${HEAD}long long f(int n) { return n < 2 ? 1 : n * f(n - 1); }\nint main() { int n; cin >> n;\n    cout << f(n) << endl << f(n) << endl;\n}` },
];
for (const { name, id, code, fixed } of chatty) test(`shows what to stop printing: ${name}`, native, async () => {
  const fix = await fixExercise(id, code);
  assert.ok(fix, 'no fix found');
  assert.deepEqual(Object.fromEntries(changedLines(code, fix.code).map(c => [c.line, c.after.trim().replace(/\v/g, ' ')])), fixed);
  assert.ok(!applied(code, fix.code).includes('\v'));
  assert.ok((await gradeExercise(id, applied(code, fix.code))).every(r => r.verdict === 'accepted'));
});

test('two mistakes at once are both found', native, async () => {
  const code = `${HEAD}int main() {\n    int n;\n    cout << "Nhap n: ";\n    cin >> n;\n    long long r = 0;\n    for (int i = 1; i <= n; i++) r *= i;\n    cout << r;\n}`;
  const fix = await fixExercise('L2-02', code);
  assert.deepEqual(fix && changedLines(code, fix.code).map(c => c.line), [5, 7]);
});

test('code that solves something else gets no made-up fix', native, async () => {
  assert.equal(await fixExercise('L9-04', `${HEAD}int main() {\n    int n; cin >> n;\n    cout << n;\n}`), null);
});

test('a fix that fails the final check is not offered', native, async () => {
  const { code, id } = mistakes[2], results = await gradeExercise(id, code);
  assert.equal(await findFix(local, code, results, TOKENS, { verify: async () => false }), null);
});
