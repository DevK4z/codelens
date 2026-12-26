import { createHash } from 'node:crypto';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeServer, installDom, loadPage } from './examTestKit.tsx';

// Inside Safe Exam Browser: SEB's JavaScript API is present and there is no Fullscreen API at all.
const KEY = 'ab'.repeat(32);
const sebHash = (key: string) => createHash('sha256').update(`http://localhost:5173/${key}`).digest('hex');
let fullscreenRequests = 0;
const security = { configKey: sebHash(KEY) };
const dom = installDom({
  fullscreen: false,
  prepare: ({ window }) => {
    (window as any).SafeExamBrowser = { version: 'SEB_macOS_3.7.3', security };
    (window.HTMLElement.prototype as any).requestFullscreen = async () => { fullscreenRequests++; throw new Error('not allowed'); };
  },
});
const server = fakeServer({ seb: { keys: [KEY], required: true, origins: ['http://localhost:5173'] } });
const { screen, fireEvent, cleanup, waitFor, open, ready, reasons, text, handIn, loadSession } = await loadPage();
after(() => { cleanup(); dom.window.close(); });
const startPreset = () => fireEvent.click(screen.getAllByRole('button', { name: /^Bắt đầu$/ })[0]);

test('a proctored exam starts in SEB without fullscreen and the server confirms the configuration', async () => {
  localStorage.clear();
  open();
  await waitFor(() => assert.ok(screen.getByText(/Đang chạy trong Safe Exam Browser/)));
  assert.equal(screen.queryByText(/Bắt đầu \(toàn màn hình\)/), null);
  startPreset();
  await ready();
  assert.equal(fullscreenRequests, 0, 'never asks for fullscreen');
  dom.window.document.dispatchEvent(new dom.window.Event('fullscreenchange'));
  await new Promise(r => setTimeout(r, 50));
  assert.equal(screen.queryByRole('alertdialog', { name: 'Yêu cầu toàn màn hình' }), null);
  assert.deepEqual(reasons(), []);
  await handIn();
  assert.equal(loadSession()?.result?.seb, 'verified');
});

test('a browser that only pretends to be SEB is turned away when the exam requires it', async () => {
  cleanup();
  localStorage.clear();
  security.configKey = sebHash('cd'.repeat(32));
  open();
  await waitFor(() => screen.getByText(/Đang chạy trong Safe Exam Browser/));
  startPreset();
  await waitFor(() => assert.match(text(), /chỉ mở được trong Safe Exam Browser với đúng tệp cấu hình/), { timeout: 3000 });
  assert.equal(loadSession(), null);
});
