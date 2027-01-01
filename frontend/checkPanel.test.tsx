import { JSDOM } from 'jsdom';
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:5173' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLDialogElement', 'localStorage', 'MutationObserver'])
  Object.defineProperty(globalThis, key, { value: (dom.window as any)[key], configurable: true });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
const runs: any[] = [];
let nextRunStdout = '';
globalThis.fetch = async (_url, options) => {
  if (options?.body) runs.push(JSON.parse(String(options.body)));
  return new Response(JSON.stringify(options?.body
    ? { id: 'r', status: 'succeeded', mode: 'visualize', stdout: nextRunStdout, stderr: '', error: null, stepCount: 1, trace: [{ step: 0, line: 3, event: 'line', callStack: [{ func: 'main', line: 3 }], variables: {}, changed: [] }], warnings: {}, durationMs: 2 }
    : { status: 'ok', runner: 'docker' }), { status: options?.body ? 201 : 200, headers: { 'Content-Type': 'application/json' } });
};
const React = await import('react');
const { render, screen, fireEvent, cleanup, waitFor, act } = await import('@testing-library/react');
mock.module('./src/components/CodeEditor.tsx', {
  namedExports: { CodeEditor: (props: any) => React.createElement('textarea', { 'aria-label': 'Test code editor', value: props.code, onChange: (e: any) => props.onChange(e.target.value) }) },
});
class SetupError extends Error { name = 'SetupError'; }
const { TOKENS } = await import('./src/check/checker.ts');
const { CompileError } = await import('./src/check/repair.ts');
/** What the backend would answer; each test sets its own. */
let checking: (code: string) => Promise<any[]> = async () => [];
let repairing: () => Promise<any> = async () => null;
const problems: any[] = [];
mock.module('./src/check/session.ts', { namedExports: {
  SetupError, problemChecker: () => TOKENS, unavailableReason: (id: string) => (id === 'L3.1-09' ? 'Đây là câu hỏi lý thuyết.' : undefined),
  check: (problem: any, code: string) => { problems.push(problem); return checking(code); }, repair: () => repairing(),
} });
const { default: App } = await import('./src/App');
const { SAVED_RUN_KEY } = await import('./src/utils/savedRun');

const WRONG = 'int main() {\n    int s = 1;\n    cout << s;\n}', RIGHT = WRONG.replace('s = 1', 's = 0');
const INTERCHANGE_SORT = `#include <iostream>
#include <vector>
using namespace std;
int main() {
  int n; cin >> n;
  vector<int> a(n);
  for (int i = 0; i < n; i++) cin >> a[i];
  for (int i = 0; i < n - 1; i++)
    for (int j = i + 1; j < n; j++)
      if (a[j] < a[i]) swap(a[i], a[j]);
  for (int x : a) cout << x << " ";
}`;
const ok = { input: '7', expected: '7', actual: '7', verdict: 'accepted', durationMs: 3 }, bad = { input: '3 4', expected: '7', actual: '8', verdict: 'wrong_answer' };
const at = WRONG.indexOf('1;');
const fix = { code: RIGHT, edits: [{ id: 1, kind: 'initial', line: 2, rank: 1, name: 's', patches: [{ start: at, end: at + 1, text: '0' }] }] };
const editor = () => screen.getByLabelText('Test code editor') as HTMLTextAreaElement;
const input = () => screen.getByPlaceholderText(/Nhập dữ liệu/) as HTMLTextAreaElement;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const gridPanes = () => {
  const grid = document.querySelector('.workspace-grid')!;
  const panes = [...grid.children].filter(el => el.classList.contains('workspace-pane'));
  return { grid, left: panes[0], right: panes[1] };
};
async function open(exercise = 'L9-04', code = WRONG, stdin = 'my input') {
  cleanup(); localStorage.clear(); runs.length = problems.length = 0; nextRunStdout = '';
  window.location.hash = exercise ? `#bai=${exercise}` : '';
  if (!exercise) localStorage.setItem(SAVED_RUN_KEY, JSON.stringify({ version: 1, code, stdin, mode: 'run', standard: 'gnu++20', savedAt: 1 }));
  render(<App />);
  if (!exercise) return;
  await screen.findByLabelText('Test code editor');
  fireEvent.change(editor(), { target: { value: code } }); fireEvent.change(input(), { target: { value: stdin } });
}

test('exercise opens with problem on the left and code on the right', async () => {
  await open('L7-01', INTERCHANGE_SORT, '8\n12 2 8 5 1 6 4 15');
  const { grid, left, right } = gridPanes();
  assert.ok(grid.classList.contains('stage-solve'));
  assert.ok(left.classList.contains('problem-column'), 'problem statement is on the left');
  assert.ok(right.classList.contains('editor-pane'), 'code editor is on the right');
});

test('a correct program shifts code to the left, brings visualization and Big-O optimization advice to the right', async () => {
  checking = async () => [ok, ok, ok];
  await open('L7-01', INTERCHANGE_SORT, 'my input');
  press('Kiểm tra');
  await screen.findByText(/Đúng 3\/3 test/);
  await waitFor(() => assert.equal(runs.length, 1));
  assert.deepEqual([runs[0].mode, runs[0].code, runs[0].stdin], ['visualize', INTERCHANGE_SORT, 'my input']);
  assert.equal(problems[0].id, 'L7-01');
  const { grid, left, right } = gridPanes();
  assert.ok(grid.classList.contains('stage-visualize'));
  assert.ok(left.classList.contains('editor-pane'), 'code moves to the left when tests pass');
  assert.ok(right.classList.contains('result-pane'), 'visualization moves to the right when tests pass');
  assert.ok(screen.getByText('Gợi ý tối ưu Runtime & Big-O'));
  assert.match(document.querySelector('.opt-card')!.textContent!, /O\(n²\).*O\(n log n\)/);
  assert.match(document.querySelector('.opt-card')!.textContent!, /std::sort|Merge Sort/);
  // Learner can still return to Đề bài | Code anytime.
  press('Xem lại đề bài');
  assert.ok(gridPanes().left.classList.contains('problem-column'));
});

test('a wrong program keeps problem-left code-right layout, guides step by step, fixes in place, then shifts to visualization', async () => {
  checking = async code => (code === RIGHT ? [ok, { ...bad, actual: '7', verdict: 'accepted' }] : [ok, bad]);
  repairing = async () => fix;
  await open(); press('Kiểm tra');
  await screen.findByText(/Đúng 1\/2 test/);
  // Failing test keeps Đề bài left and Code right!
  const beforeFix = gridPanes();
  assert.ok(beforeFix.grid.classList.contains('stage-solve'));
  assert.ok(beforeFix.left.classList.contains('problem-column'));
  assert.ok(beforeFix.right.classList.contains('editor-pane'));
  assert.equal(input().value, '3 4', 'the failing test input is prepared for trace hints');
  const hint = await screen.findByRole('button', { name: 'Chỉ cho tôi dòng cần xem' });
  assert.equal(document.querySelector('.check-diff'), null, 'the answer is not given away at once');
  fireEvent.click(hint);
  assert.match(document.querySelector('.check-steps')!.textContent!, /Dòng 2: int s = 1; — biến s/);
  assert.equal(document.querySelector('.check-diff'), null);
  press('Cho xem cách sửa');
  assert.match(document.querySelector('.check-diff')!.textContent!, /int s = 1;.*int s = 0;/);
  press('Sửa vào code và kiểm tra lại');
  await screen.findByText(/Đúng 2\/2 test/);
  // Passing shifts Code to left and Visualization + Optimization to right!
  const afterFix = gridPanes();
  assert.ok(afterFix.grid.classList.contains('stage-visualize'));
  assert.ok(afterFix.left.classList.contains('editor-pane'));
  assert.ok(afterFix.right.classList.contains('result-pane'));
  assert.equal(editor().value, RIGHT);
  press('Input cũ của tôi'); assert.equal(input().value, 'my input');
  press('Hoàn tác sửa'); assert.equal(editor().value, WRONG);
  assert.ok(gridPanes().left.classList.contains('problem-column'), 'undoing back to wrong code returns to Đề bài | Code');
});

test('code typed during a check is never replaced', async () => {
  let finish: (r: any[]) => void = () => {};
  checking = () => new Promise(resolve => { finish = resolve; });
  repairing = async () => null;
  await open(); press('Kiểm tra');
  await screen.findByText('Đang sinh test…');
  fireEvent.change(editor(), { target: { value: '// newer code' } });
  await act(async () => finish([ok, bad]));
  await screen.findByText(/Code đã đổi/);
  assert.equal(editor().value, '// newer code'); assert.equal(input().value, 'my input'); assert.equal(runs.length, 0);
});

test('leaving for the C++ mode and coming back does not start another check', async () => {
  checking = async () => [ok, ok];
  await open(); press('Kiểm tra');
  await screen.findByText(/Đúng 2\/2 test/);
  press('Chạy C++'); press('Trực quan hóa');
  await act(async () => {});
  assert.equal(problems.length, 1); assert.equal(document.querySelector('.check-panel'), null);
  press('Kiểm tra'); await screen.findByText(/Đúng 2\/2 test/); assert.equal(problems.length, 2);
});

test('no small repair found still stays on Đề bài | Code and gives code-based completion hints', async () => {
  checking = async () => [ok, { input: '4\n4 1 3 2', expected: '1 2 3 4', actual: '4 1 3 2', verdict: 'wrong_answer' }];
  repairing = async () => null;
  const partialCode = `int main() {\n  int n; cin >> n;\n  vector<int> a(n);\n  for (int i = 0; i < n; i++) cin >> a[i];\n  for (int x : a) cout << x << " ";\n}`;
  await open('L7-01', partialCode, '4\n4 1 3 2');
  press('Kiểm tra');
  await screen.findByText(/Gợi ý hoàn thành theo code hiện tại của bạn/);
  assert.ok(gridPanes().left.classList.contains('problem-column'));
  assert.match(document.querySelector('.check-guide')!.textContent!, /Interchange Sort/);
  assert.equal(screen.queryByRole('button', { name: 'Sửa vào code và kiểm tra lại' }), null);
});

test('a compile error stays on Đề bài | Code, names its line, gives Vietnamese hints, and visualises nothing', async () => {
  checking = async () => { throw new CompileError("code.cpp:3:5: error: expected ';' before 'cout'"); };
  await open(); press('Kiểm tra');
  await screen.findByText('Code chưa biên dịch được');
  assert.ok(gridPanes().left.classList.contains('problem-column'));
  assert.match(document.querySelector('.check-body')!.textContent!, /dòng 3/);
  assert.match(document.querySelector('.check-body')!.textContent!, /chấm phẩy/);
  assert.equal(runs.length, 0);
});

test('running Chạy on sample input keeps Đề bài | Code on wrong output and transitions with optimization on right output', async () => {
  await open('L7-01', INTERCHANGE_SORT, '8\n12 2 8 5 1 6 4 15');
  nextRunStdout = '15 12 8 6 5 4 2 1';
  press('Chạy');
  await screen.findByText('Chưa đúng với test mẫu');
  assert.ok(gridPanes().left.classList.contains('problem-column'), 'wrong sample run keeps Đề bài on left');
  assert.match(document.querySelector('.check-guide')!.textContent!, /ngược/);

  nextRunStdout = '1 2 4 5 6 8 12 15';
  press('Chạy');
  await screen.findByText('Đúng test mẫu');
  assert.ok(gridPanes().left.classList.contains('editor-pane'), 'passing sample run moves Code to left');
  assert.ok(gridPanes().right.classList.contains('result-pane'), 'passing sample run moves Visualization to right');
  assert.ok(screen.getByText('Gợi ý tối ưu Runtime & Big-O'));
});

test('an exercise without a gradable answer says why', async () => {
  await open('L3.1-09'); press('Kiểm tra');
  await screen.findByText('Đây là câu hỏi lý thuyết.');
  assert.equal(problems.length, 0);
});

test('free code asks where the right answers come from', async () => {
  checking = async () => [ok];
  await open('', WRONG, '5\n3 1 4 1 5'); press('Kiểm tra');
  const submit = await screen.findByRole('button', { name: 'Sinh test và kiểm tra' }) as HTMLButtonElement;
  assert.equal(submit.disabled, true);
  assert.match((screen.getByLabelText(/Mẫu input/) as HTMLTextAreaElement).value, /\{n:.*\}\n\{.* \* n\}/);
  fireEvent.change(screen.getByLabelText(/Code chắc chắn đúng/), { target: { value: 'int main(){}' } });
  fireEvent.click(submit);
  await screen.findByText(/Đúng 1\/1 test/);
  assert.equal(problems[0].kind, 'custom'); assert.equal(problems[0].reference, 'int main(){}');
  cleanup();
});
