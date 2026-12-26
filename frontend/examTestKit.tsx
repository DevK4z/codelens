// Chung cho các test giao diện phòng thi: trang chạy trong jsdom, còn "máy chủ" là ExamService thật của backend
// sau một fetch giả, nên hai bên không thể lệch nhau mà test vẫn qua.
import { JSDOM } from 'jsdom';
import { mock } from 'node:test';
import assert from 'node:assert/strict';
import { ExamService } from '../backend/src/exam/service.ts';
import type { ExamDeps } from '../backend/src/exam/service.ts';
import { ApiError } from '../backend/src/problem.ts';

export function installDom({ fullscreen = true, prepare }: { fullscreen?: boolean; prepare?: (dom: JSDOM) => void } = {}) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:5173' });
  prepare?.(dom);
  for (const key of ['window', 'document', 'HTMLElement', 'localStorage', 'MutationObserver'])
    Object.defineProperty(globalThis, key, { value: (dom.window as any)[key], configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  if (fullscreen) {
    // jsdom has no Fullscreen API: the window counts as fullscreen all the time.
    Object.defineProperty(dom.window.document, 'fullscreenElement', { get: () => dom.window.document.body, configurable: true });
    (dom.window.HTMLElement.prototype as any).requestFullscreen = async () => {};
    (dom.window.document as any).exitFullscreen = async () => {};
  }
  return dom;
}

/** The exam server. `skew` moves its clock, `down` cuts the connection, `calls` records what the page sent. */
export function fakeServer(deps: Partial<ExamDeps> = {}) {
  const make = () => new ExamService({
    secret: 'a test secret that is long enough 123', now: () => Date.now() + server.skew,
    judge: async ({ code, tests }) => ({ verdicts: tests.map((_, i) => (code.includes('OK') || i === 0 ? 'AC' as const : 'WA' as const)) }), ...deps,
  });
  const server = {
    skew: 0, down: false, calls: [] as { path: string; body: any; reply: any }[], exams: undefined as unknown as ExamService,
    restart() { server.exams = make(); },
    bodies: (path: string) => server.calls.filter(c => c.path === path).map(c => c.body),
    replies: (path: string) => server.calls.filter(c => c.path === path).map(c => c.reply),
  };
  server.restart();
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    if (server.down) throw new TypeError('Failed to fetch');
    const path = pathname.split('/v1/exams')[1];
    if (path === undefined) return json({ status: 'ok', runner: 'sandbox' });
    const body = JSON.parse(String(init?.body));
    const handler = { '': 'start', '/beat': 'beat', '/submit': 'submit', '/grade': 'grade', '/result': 'result', '/verify': 'verify' }[path] as 'start';
    try {
      const reply = JSON.parse(JSON.stringify(await server.exams[handler](body)));
      server.calls.push({ path, body, reply });
      return json(reply);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      return json({ status: error.status, code: error.code, detail: error.message }, error.status);
    }
  }) as typeof fetch;
  return server;
}

/** Loads the page after the DOM is in place, with a plain textarea instead of Monaco. */
export async function loadPage() {
  const React = await import('react');
  const lib = await import('@testing-library/react');
  mock.module('./src/components/CodeEditor.tsx', {
    namedExports: { CodeEditor: (props: any) => React.createElement('textarea', { 'aria-label': 'Test code editor', value: props.code, onChange: (e: any) => props.onChange(e.target.value) }) },
  });
  const { ExamMode } = await import('./src/components/ExamMode.tsx');
  const { startRequest } = await import('./src/data/exams.ts');
  const store = await import('./src/engine/examStore.ts');
  const { screen, waitFor, fireEvent, cleanup, render } = lib;
  const text = () => document.body.textContent ?? '';
  return {
    ...lib, ...store, text, startRequest,
    open: (props: object = {}, options?: object) => render(React.createElement(ExamMode, { theme: 'dark', onExit: () => {}, ...props }), options),
    /** An exam already running when the page opens, as after a reload. */
    seed(server: ReturnType<typeof fakeServer>, spec: Parameters<typeof startRequest>[0], candidate = '') {
      cleanup();
      localStorage.clear();
      server.calls.length = 0;
      const session = store.createSession(server.exams.start({ ...startRequest(spec), candidate }) as any, spec, candidate);
      store.saveSession(session);
      return session;
    },
    editor: () => screen.getByLabelText('Test code editor') as HTMLTextAreaElement,
    ready: () => waitFor(() => screen.getByLabelText('Test code editor') as HTMLTextAreaElement, { timeout: 3000 }),
    reasons: () => { const s = store.loadSession(); return s ? [...s.violations, ...s.events].map(v => v.reason) : []; },
    async handIn() {
      fireEvent.click(screen.getByRole('button', { name: /Nộp bài/ }));
      const dialog = await waitFor(() => screen.getByRole('alertdialog', { name: 'Xác nhận nộp bài' }));
      fireEvent.click(lib.within(dialog).getByRole('button', { name: 'Nộp bài' }));
      await waitFor(() => { assert.ok(screen.getByRole('dialog', { name: 'Kết quả bài thi' })); assert.ok(store.loadSession()?.result?.complete); }, { timeout: 5000 });
    },
  };
}
