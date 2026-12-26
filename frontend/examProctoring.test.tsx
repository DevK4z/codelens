import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeServer, installDom, loadPage } from './examTestKit.tsx';

const dom = installDom();
const server = fakeServer();
const { screen, fireEvent, cleanup, waitFor, open, seed, editor, ready, reasons, text, handIn, loadSession, EXAM_SESSION_KEY } = await loadPage();
const { generateExamSpec } = await import('./src/data/exams.ts');

const spec = (patch: object = {}) => generateExamSpec({ chapters: ['L5'], problemCount: 1, proctored: true, maxViolations: 5, seed: 1, ...patch });
const serverReasons = () => server.replies('/beat').at(-1)?.violations.map((v: any) => v.reason) ?? [];
const settle = (ms: number) => new Promise(r => setTimeout(r, ms));
after(() => { cleanup(); dom.window.close(); });

test('pasting a large block by any route is reverted, recorded and reported to the server', async () => {
  seed(server, spec());
  open();
  await ready();
  const before = editor().value;
  const block = '    long long n; cin >> n; vector<long long> a(n); for (auto& x : a) cin >> x; sort(a.begin(), a.end());\n';
  fireEvent.change(editor(), { target: { value: before.replace('    // Viết lời giải ở đây\n', block) } });
  await waitFor(() => assert.equal(editor().value, before, 'editor shows the code from before the paste'));
  assert.match(reasons().join('|'), /Chèn một khối \d+ ký tự vào bài 1.*đã hoàn tác/);
  assert.match(text(), /Cảnh báo vi phạm 1\/5/);
  await waitFor(() => assert.match(serverReasons().join('|'), /Chèn một khối/));
  await waitFor(() => assert.equal(loadSession()?.events.length, 0, 'acknowledged'));

  // Normal typing right after is accepted.
  fireEvent.change(editor(), { target: { value: before.replace('return 0;', 'int x; return 0;') } });
  await waitFor(() => assert.match(editor().value, /int x; return 0;/));
  assert.equal(reasons().length, 1);
});

test('copy and cut are blocked everywhere, including the editor', async () => {
  seed(server, spec());
  open();
  await ready();
  for (const type of ['copy', 'cut']) {
    const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
    editor().dispatchEvent(event);
    assert.equal(event.defaultPrevented, true, `${type} is prevented`);
  }
});

test('leaving the window hides the exam until the candidate is back', async () => {
  seed(server, spec());
  open();
  await ready();
  const content = () => screen.getByLabelText('Danh sách bài').parentElement!;
  assert.match(content().className, /blur-sm/, 'after a reload the exam stays hidden until fullscreen is back');
  fireEvent.click(screen.getByRole('button', { name: /Quay lại toàn màn hình/ }));
  await waitFor(() => assert.doesNotMatch(content().className, /blur-sm/));
  await settle(1600); // away from the 1.5 s in which two signals of one departure count once
  dom.window.dispatchEvent(new dom.window.Event('blur'));
  await waitFor(() => assert.deepEqual(reasons(), ['Rời khỏi cửa sổ làm bài']));
  await waitFor(() => assert.match(content().className, /blur-sm/));
  dom.window.dispatchEvent(new dom.window.Event('focus'));
  await waitFor(() => assert.doesNotMatch(content().className, /blur-sm/));
});

test('reaching the limit submits, and the server names the reason', async () => {
  seed(server, spec({ maxViolations: 1 }));
  open();
  await ready();
  dom.window.dispatchEvent(new dom.window.Event('blur'));
  await waitFor(() => assert.ok(loadSession()?.result?.complete), { timeout: 5000 });
  assert.equal(loadSession()?.submitReason, 'violations');
  assert.match(text(), /Vi phạm quy chế đủ số lần/);
  assert.match(text(), /Rời khỏi cửa sổ làm bài/);
});

test('a second tab is locked and the tab taking the exam records a violation', async () => {
  seed(server, spec());
  open();
  await ready();
  await settle(600); // first tab finished claiming the exam
  const second = document.createElement('div');
  document.body.appendChild(second);
  open({}, { container: second });
  await waitFor(() => assert.ok(screen.getByText('Bài thi đang mở ở tab khác')), { timeout: 3000 });
  await waitFor(() => assert.ok(reasons().includes('Mở bài thi ở một tab khác')), { timeout: 3000 });
  assert.equal(screen.getAllByLabelText('Test code editor').length, 1, 'the locked tab does not show the exam');
});

test('a proctored draft names the scope but not the questions, and the server draws them', async () => {
  cleanup();
  localStorage.clear();
  server.calls.length = 0;
  open();
  fireEvent.change(await waitFor(() => screen.getByRole('combobox')), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText(/Họ tên hoặc mã số/), { target: { value: 'Kiều An <1>' } });
  fireEvent.click(screen.getByRole('button', { name: /Tạo đề/ }));
  const draft = await waitFor(() => screen.getByLabelText('Đề vừa tạo'));
  assert.match(draft.textContent ?? '', /Đủ 1 lần vi phạm/);
  assert.match(draft.textContent ?? '', /không biết trước đề/);
  assert.equal(draft.querySelectorAll('ol > li').length, 0);
  fireEvent.click(draft.querySelector('button')!);
  await waitFor(() => assert.ok(screen.getByRole('dialog', { name: /Đang thi/ })), { timeout: 5000 });
  const [request] = server.bodies('');
  assert.equal(request.mode, 'proctored');
  assert.equal(request.candidate, 'Kiều An <1>');
  assert.equal('problemIds' in request, false);

  const mark = screen.getByTestId('exam-watermark');
  assert.equal(mark.getAttribute('data-code'), loadSession()!.sid.slice(0, 6).toUpperCase());
  assert.match(decodeURIComponent(mark.style.backgroundImage), /Kiều An 1 · [0-9A-F]{6} · \d\d:\d\d/);
});

test('changing the session in storage from outside counts as a violation and marks the result', async () => {
  seed(server, spec());
  open();
  await ready();
  await settle(600);
  dom.window.dispatchEvent(new dom.window.StorageEvent('storage', { key: EXAM_SESSION_KEY }));
  await waitFor(() => assert.ok(reasons().includes('Dữ liệu bài thi bị sửa từ bên ngoài trang thi')));
  assert.equal(loadSession()?.tampered, true);
  await handIn();
  assert.match(text(), /Kết quả chưa được xác minh: dữ liệu bài thi trên máy bị sửa/);
});

test('editing the stored exam wins nothing: it is submitted and the server keeps its own deadline', async () => {
  const session = seed(server, spec());
  const raw = JSON.parse(localStorage.getItem(EXAM_SESSION_KEY)!);
  raw.endsAt += 3_600_000;
  raw.violations = [];
  localStorage.setItem(EXAM_SESSION_KEY, JSON.stringify(raw));
  open();
  await waitFor(() => assert.ok(loadSession()?.result), { timeout: 5000 });
  assert.equal(loadSession()?.submitReason, 'tampered');
  assert.equal(loadSession()?.endsAt, session.endsAt);
  assert.match(text(), /Kết quả chưa được xác minh/);
});

test('setting the computer clock back buys no time: the server clock ends the exam', async () => {
  seed(server, spec({ durationMinutes: 1 }));
  const realNow = Date.now;
  server.skew = 61_000 + 3_600_000;        // for the server the minute has passed...
  Date.now = () => realNow() - 3_600_000;  // ...while this computer claims it is an hour ago
  try {
    open();
    await waitFor(() => assert.ok(loadSession()?.result), { timeout: 5000 });
    assert.equal(loadSession()?.submitReason, 'timeout');
    assert.match(text(), /Hết giờ/);
  } finally { Date.now = realNow; server.skew = 0; }
});

test('losing the connection keeps the work; the submission waits and arrives unchanged', async () => {
  seed(server, spec());
  open();
  await ready();
  const answer = editor().value.replace('return 0;', '/* OK */ return 0;');
  fireEvent.change(editor(), { target: { value: answer } });
  await settle(100);
  server.down = true;
  dom.window.dispatchEvent(new dom.window.Event('blur'));
  await waitFor(() => assert.match(text(), /Mất kết nối với máy chủ giám sát/));
  assert.equal(loadSession()?.events.length, 1, 'the violation is kept until the server has it');
  dom.window.dispatchEvent(new dom.window.Event('focus'));
  server.down = false;
  await handIn();
  assert.equal(server.bodies('/submit')[0].codes.p1.code, answer);
  assert.equal(server.replies('/submit')[0].violations.length, 1);
  assert.match(text(), /10\/10/);
});

test('a reload in the middle of submitting goes on submitting instead of reopening the exam', async () => {
  const session = seed(server, spec());
  const { saveSession } = await import('./src/engine/examStore.ts');
  saveSession({ ...session, submitting: true });
  open();
  await waitFor(() => assert.ok(loadSession()?.result?.complete), { timeout: 5000 });
  assert.equal(server.bodies('/submit').length, 1);
});

test('when the server no longer knows the exam, the code can still be recovered', async () => {
  const session = seed(server, spec());
  const { saveSession } = await import('./src/engine/examStore.ts');
  saveSession({ ...session, token: 'không đúng', codes: { p1: '// CODE CUA TOI' } });
  open();
  await waitFor(() => assert.ok(screen.getByRole('alertdialog', { name: 'Phiên thi bị mất' })), { timeout: 5000 });
  assert.match(text(), /CODE CUA TOI/);
  fireEvent.click(screen.getByRole('button', { name: 'Đóng phiên thi' }));
  await waitFor(() => assert.ok(screen.getByRole('dialog', { name: 'Chọn đề thi' })));
});
