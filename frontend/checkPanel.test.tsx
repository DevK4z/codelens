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
globalThis.fetch = async (_url, options) => {
  if (options?.body) runs.push(JSON.parse(String(options.body)));
  return new Response(JSON.stringify(options?.body
    ? { id: 'r', status: 'succeeded', mode: 'visualize', stdout: '', stderr: '', error: null, stepCount: 1, trace: [{ step: 0, line: 3, event: 'line', callStack: [{ func: 'main', line: 3 }], variables: {}, changed: [] }], warnings: {}, durationMs: 1 }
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
const ok = { input: '7', expected: '7', actual: '7', verdict: 'accepted' }, bad = { input: '3 4', expected: '7', actual: '8', verdict: 'wrong_answer' };
const at = WRONG.indexOf('1;');
const fix = { code: RIGHT, edits: [{ id: 1, kind: 'initial', line: 2, rank: 1, name: 's', patches: [{ start: at, end: at + 1, text: '0' }] }] };
const editor = () => screen.getByLabelText('Test code editor') as HTMLTextAreaElement;
const input = () => screen.getByPlaceholderText(/Nhập dữ liệu/) as HTMLTextAreaElement;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
async function open(exercise = 'L9-04', code = WRONG, stdin = 'my input') {
  cleanup(); localStorage.clear(); runs.length = problems.length = 0;
  window.location.hash = exercise ? `#bai=${exercise}` : '';
  if (!exercise) localStorage.setItem(SAVED_RUN_KEY, JSON.stringify({ version: 1, code, stdin, mode: 'run', standard: 'gnu++20', savedAt: 1 }));
  render(<App />);
  if (!exercise) return;
  fireEvent.click(await screen.findByRole('button', { name: 'Viết code' }));
  fireEvent.change(editor(), { target: { value: code } }); fireEvent.change(input(), { target: { value: stdin } });
}

test('a correct program is visualised on the input already typed', async () => {
  checking = async () => [ok, ok, ok];
  await open(); press('Kiểm tra');
  await screen.findByText(/Đúng 3\/3 test/);
  await waitFor(() => assert.equal(runs.length, 1));
  assert.deepEqual([runs[0].mode, runs[0].code, runs[0].stdin], ['visualize', WRONG, 'my input']);
  assert.equal(problems[0].id, 'L9-04');
});

test('a wrong program is guided step by step, fixed in place, checked again and can be restored', async () => {
  checking = async code => (code === RIGHT ? [ok, { ...bad, actual: '7', verdict: 'accepted' }] : [ok, bad]);
  repairing = async () => fix;
  await open(); press('Kiểm tra');
  await screen.findByText(/Đúng 1\/2 test/);
  assert.equal(input().value, '3 4', 'the failing test is what gets visualised');
  const hint = await screen.findByRole('button', { name: 'Chỉ cho tôi dòng cần xem' });
  assert.equal(document.querySelector('.check-diff'), null, 'the answer is not given away at once');
  fireEvent.click(hint);
  assert.match(document.querySelector('.check-steps')!.textContent!, /Dòng 2: int s = 1; — biến s/);
  assert.equal(document.querySelector('.check-diff'), null);
  press('Cho xem cách sửa');
  assert.match(document.querySelector('.check-diff')!.textContent!, /int s = 1;.*int s = 0;/);
  press('Sửa vào code và kiểm tra lại');
  await screen.findByText(/Đúng 2\/2 test/);
  assert.equal(editor().value, RIGHT);
  press('Input cũ của tôi'); assert.equal(input().value, 'my input');
  press('Hoàn tác sửa'); assert.equal(editor().value, WRONG);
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

test('no fix found is said plainly', async () => {
  checking = async () => [ok, bad]; repairing = async () => null;
  await open(); press('Kiểm tra');
  await screen.findByText(/chưa cách nào qua hết test/);
  assert.equal(screen.queryByRole('button', { name: 'Sửa vào code và kiểm tra lại' }), null);
});

test('a compile error names its line and visualises nothing', async () => {
  checking = async () => { throw new CompileError("code.cpp:3:5: error: expected ';' before 'cout'"); };
  await open(); press('Kiểm tra');
  await screen.findByText('Code chưa biên dịch được');
  assert.match(document.querySelector('.check-body')!.textContent!, /dòng 3/); assert.equal(runs.length, 0);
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
