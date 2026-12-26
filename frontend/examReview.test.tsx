import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeServer, installDom, loadPage } from './examTestKit.tsx';

const dom = installDom();
const server = fakeServer();
const { screen, fireEvent, cleanup, waitFor, within, open, seed, editor, ready, text, handIn, loadSession, saveSession, loadHistory, EXAM_HISTORY_KEY } = await loadPage();
const { PRESET_SPECS, generateExamSpec } = await import('./src/data/exams.ts');
after(() => { cleanup(); dom.window.close(); });

test('after submitting, each problem shows my code next to the optimal solution, and the result is signed', async () => {
  const session = seed(server, PRESET_SPECS[0], 'Kiều An');
  saveSession({ ...session, codes: { ...session.codes, p1: '// CODE CUA TOI\nint main() { return 0; }' } });
  open();
  await ready();
  assert.doesNotMatch(text(), /Lời giải tối ưu|Ý tưởng/);
  await handIn();
  const first = screen.getByRole('article', { name: 'Xem lại bài 1' });
  assert.match(within(first).getByLabelText('Code của bạn cho bài 1').textContent ?? '', /CODE CUA TOI/);
  assert.match(within(first).getByLabelText('Lời giải tối ưu (C++) cho bài 1').textContent ?? '', /int main/);
  assert.match(first.textContent ?? '', /1\/\d+ test đúng/);
  assert.match(first.textContent ?? '', /Test ví dụ 1: Đúng.*Test ẩn \d+: Sai kết quả/);
  assert.match(screen.getByRole('article', { name: 'Xem lại bài 2' }).textContent ?? '', /Bạn chưa viết bài này/);
  assert.equal(server.bodies('/grade').length, 1, 'problems left empty are not run');

  // The certificate can be checked by someone else, on another page.
  const certificate = (screen.getByLabelText('Mã xác nhận') as HTMLTextAreaElement).value;
  assert.equal(loadHistory()[0].certificate, certificate);
  cleanup(); localStorage.clear();
  open();
  fireEvent.change(await waitFor(() => screen.getByLabelText('Mã xác nhận cần kiểm tra')), { target: { value: certificate } });
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra mã' }));
  const facts = await waitFor(() => screen.getByRole('status'));
  assert.match(facts.textContent ?? '', /Mã thật.*Kiều An.*Đề A.*Vi phạm0\/3/);
  fireEvent.change(screen.getByLabelText('Mã xác nhận cần kiểm tra'), { target: { value: certificate.replace('CLX1.e', 'CLX1.f') } });
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra mã' }));
  await waitFor(() => assert.match(screen.getByRole('alert').textContent ?? '', /không hợp lệ/));
});

test('a grading failure keeps the submission and can be retried', async () => {
  let fail = true;
  const { ApiError } = await import('../backend/src/problem.ts');
  const flaky = fakeServer({ judge: async ({ tests }) => { if (fail) throw new ApiError(500, 'internal', 'Lỗi máy chấm.'); return { verdicts: tests.map(() => 'AC' as const) }; } });
  const session = seed(flaky, generateExamSpec({ chapters: ['L5'], problemCount: 1, proctored: false, seed: 1 }));
  saveSession({ ...session, codes: { p1: '// lời giải' } });
  open();
  await ready();
  fireEvent.click(screen.getByRole('button', { name: /Nộp bài/ }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Nộp bài' }));
  await waitFor(() => assert.match(text(), /chưa chấm xong: Lỗi máy chấm/), { timeout: 5000 });
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Chấm lại' }));
  await waitFor(() => assert.equal(loadSession()?.result?.score, 10), { timeout: 5000 });
  assert.equal(loadSession()?.result?.certificate, undefined, 'practice gets no certificate');
  fakeServer();
});

test('history entries open a review; attempts from the old version still show score and code', async () => {
  cleanup();
  const s = fakeServer();
  seed(s, generateExamSpec({ chapters: ['L5'], problemCount: 1, questionCount: 1, proctored: false, seed: 1 }));
  open();
  await waitFor(() => screen.getByRole('radiogroup', { name: 'Câu 1' }), { timeout: 3000 });
  await handIn();
  const [entry] = loadHistory();
  const legacy = { ...entry, id: 'custom-1@5', at: 1, review: undefined, codes: { [entry.spec.problemIds[0]]: '// CODE CU' } };
  cleanup(); localStorage.clear();
  localStorage.setItem(EXAM_HISTORY_KEY, JSON.stringify([entry, legacy]));
  open();
  const buttons = await waitFor(() => screen.getAllByRole('button', { name: /Xem lại/ }));
  fireEvent.click(buttons[0]);
  const card = await waitFor(() => screen.getByRole('article', { name: 'Xem lại bài 1' }));
  assert.match(card.textContent ?? '', /Lời giải tối ưu/);
  assert.ok(screen.getByRole('region', { name: 'Xem lại lý thuyết' }));
  fireEvent.click(buttons[0]);
  fireEvent.click(buttons[1]);
  const old = await waitFor(() => screen.getByRole('article', { name: 'Xem lại bài 1' }));
  assert.match(old.textContent ?? '', /CODE CU/);
  assert.match(old.textContent ?? '', /Lời giải nằm ở máy chủ/);
});

test('the lobby lists the extended chapters and generates practice for the chosen difficulty', async () => {
  cleanup(); localStorage.clear();
  open();
  const builder = await waitFor(() => screen.getByRole('region', { name: 'Tạo đề theo chương' }));
  for (const id of ['MR1', 'MR2', 'MR3']) assert.ok(within(builder).getByText(id), `${id} có trong danh sách chương`);
  assert.ok(within(builder).getByText('Mở rộng (ngoài bài giảng)'));
  fireEvent.click(within(builder).getByRole('radio', { name: /Luyện tập/ }));

  const chip = (label: string) => within(builder).getByRole('button', { name: new RegExp(`^${label} \\(`) });
  fireEvent.click(chip('Dễ'));
  fireEvent.click(chip('Trung bình'));
  assert.equal(chip('Khó').getAttribute('aria-pressed'), 'true');
  assert.equal(chip('Dễ').getAttribute('aria-pressed'), 'false');
  fireEvent.click(within(builder).getByRole('button', { name: /Tạo đề/ }));
  const draft = within(builder).getByLabelText('Đề vừa tạo');
  const items = [...draft.querySelectorAll('ol > li')];
  assert.equal(items.length, 3);
  for (const li of items) assert.ok(li.textContent?.includes('Khó'), li.textContent ?? '');
  assert.ok(draft.textContent?.includes('· Khó'), 'tên đề ghi độ khó');

  fireEvent.click(chip('Khó'));
  assert.ok(within(builder).getByText('Chọn ít nhất một độ khó.'));
  assert.equal((within(builder).getByRole('button', { name: /Tạo đề/ }) as HTMLButtonElement).disabled, true);
});

test('a Python submission opens the Python solution, and doing a finished exam again is practice', async () => {
  const s = fakeServer();
  const session = seed(s, generateExamSpec({ chapters: ['L5'], problemCount: 1, proctored: true, seed: 1 }));
  saveSession({ ...session, codes: { p1: 'print(1)' }, langs: { p1: 'python' } });
  open();
  await ready();
  await handIn();
  const first = screen.getByRole('article', { name: 'Xem lại bài 1' });
  assert.ok(within(first).getByLabelText('Lời giải tối ưu (Python) cho bài 1'));
  fireEvent.click(within(first).getByRole('button', { name: 'C++' }));
  assert.ok(within(first).getByLabelText('Lời giải tối ưu (C++) cho bài 1'));

  const { bankId, title } = loadSession()!.result!.problems[0];
  fireEvent.click(screen.getByRole('button', { name: /Làm lại đề này/ }));
  await waitFor(() => assert.ok(screen.getByRole('dialog', { name: /Đang thi: Luyện tập — làm lại/ })), { timeout: 5000 });
  assert.deepEqual(s.bodies('').at(-1).problemIds, [bankId]);
  assert.match(text(), new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(editor());
});
