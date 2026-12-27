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
const runs: any[] = [];
globalThis.fetch = async (_url, options) => {
  if (options?.body) runs.push(JSON.parse(String(options.body)));
  return new Response(JSON.stringify(options?.body
    ? { success: true, trace: [], stdout: 'ok', executionMode: 'run' }
    : { status: 'ok', runner: 'docker' }), { headers: { 'Content-Type': 'application/json' } });
};
const React = await import('react');
const { render, screen, cleanup, waitFor, act } = await import('@testing-library/react');
mock.module('./src/components/CodeEditor.tsx', { namedExports: { CodeEditor: () => React.createElement('div') } });
mock.module('./src/components/ExamMode.tsx', { namedExports: { ExamMode: () => React.createElement('h1', null, 'Phòng thi') } });
const { default: App } = await import('./src/App');
const { EXAM_SESSION_KEY } = await import('./src/engine/examSession');
const { SAVED_RUN_KEY } = await import('./src/utils/savedRun');

/** Gửi đúng sự kiện mà src-tauri/src/main.rs gửi; trả về true nếu trang nhận lệnh. */
const menu = (id: string) => {
  let handled = false;
  act(() => { handled = !dom.window.dispatchEvent(new dom.window.CustomEvent('codelens:menu', { detail: id, cancelable: true })); });
  return handled;
};
const seed = () => {
  cleanup(); localStorage.clear(); runs.length = 0;
  localStorage.setItem(SAVED_RUN_KEY, JSON.stringify({ version: 1, code: 'int main(){}', stdin: '', mode: 'run', standard: 'gnu++17', savedAt: 1 }));
};
const bank = () => screen.findByRole('dialog', { name: 'Ngân hàng bài tập DSA' }, { timeout: 5000 });

test('the desktop menu runs code, opens the bank and switches the theme', async () => {
  seed(); render(<App />);
  assert.ok(menu('run'));
  await waitFor(() => assert.equal(runs.length, 1));
  assert.ok(menu('bank'));
  await bank();
  const before = document.documentElement.className;
  assert.ok(menu('theme'));
  assert.notEqual(document.documentElement.className, before);
  assert.equal(localStorage.getItem('theme'), document.documentElement.className);
});

test('a command chosen on the roadmap page arrives in the address and runs once', async () => {
  seed(); dom.window.location.hash = '#lenh=bank'; render(<App />);
  await bank();
  assert.equal(dom.window.location.hash, '');
});

test('during an exam the menu and the run shortcut cannot leave the exam or run other code', async () => {
  seed();
  localStorage.setItem(EXAM_SESSION_KEY, JSON.stringify({ endsAt: Date.now() + 60_000 }));
  render(<App />);
  await screen.findByRole('heading', { name: 'Phòng thi' }, { timeout: 5000 });
  for (const id of ['run', 'check', 'bank', 'tutor', 'roadmap', 'exam']) assert.ok(menu(id), id); // nhận lệnh nhưng bỏ qua
  act(() => { dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, cancelable: true })); });
  await act(() => new Promise(resolve => setTimeout(resolve, 50)));
  assert.equal(runs.length, 0);
  assert.equal(screen.queryByRole('dialog', { name: 'Ngân hàng bài tập DSA' }), null);
  assert.ok(screen.getByRole('heading', { name: 'Phòng thi' }));
  localStorage.clear();
});
