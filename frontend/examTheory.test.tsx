import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeServer, installDom, loadPage } from './examTestKit.tsx';
import { THEORY_BANK } from '../backend/src/exam/theoryBank.ts';

const dom = installDom();
const server = fakeServer();
const { screen, fireEvent, cleanup, waitFor, within, open, seed, text, handIn, loadSession } = await loadPage();
const { generateExamSpec } = await import('./src/data/exams.ts');
after(() => { cleanup(); dom.window.close(); });

test('a theory-only exam: answer on the theory page, submit, review answers with explanations', async () => {
  const { exam } = seed(server, generateExamSpec({ chapters: ['L9'], problemCount: 0, questionCount: 2, proctored: false, seed: 5 }));
  open();
  await waitFor(() => screen.getByRole('radiogroup', { name: 'Câu 2' }), { timeout: 3000 });
  const [q1, q2] = exam.questions;
  // The page never learns the right options, so the test looks them up in the bank.
  const right = (prompt: string) => { const q = THEORY_BANK.find(b => b.prompt === prompt)!; return q.options[q.answer]; };
  const options = (i: number) => within(screen.getByRole('radiogroup', { name: `Câu ${i}` })).getAllByRole('radio');
  fireEvent.click(options(1)[q1.options.indexOf(right(q1.prompt))]);
  const wrong = q2.options.findIndex(o => o !== right(q2.prompt));
  fireEvent.click(options(2)[wrong]);
  await waitFor(() => assert.match(text(), /2\/2 đã trả lời/));
  assert.doesNotMatch(text(), /Giải thích/);

  await handIn();
  assert.match(text(), /5\/10/);
  const review = screen.getByRole('region', { name: 'Xem lại lý thuyết' });
  assert.match(review.textContent ?? '', /đúng 1\/2 câu/);
  const second = within(review).getByTestId('theory-review-q2');
  assert.match(second.textContent ?? '', /Sai/);
  assert.match(second.textContent ?? '', new RegExp(`${'ABCD'[wrong]}\\..*\\(bạn chọn\\)`));
  assert.match(second.textContent ?? '', /\(đáp án đúng\).*Giải thích:/);
  assert.equal(loadSession()?.result?.score, 5);
});

test('a mixed exam starts on the theory page and switches to code problems from the sidebar', async () => {
  seed(server, generateExamSpec({ chapters: ['L8'], problemCount: 1, questionCount: 3, proctored: false, seed: 9 }));
  open();
  await waitFor(() => screen.getByRole('radiogroup', { name: 'Câu 3' }), { timeout: 3000 });
  fireEvent.click(screen.getByRole('button', { name: /^Bài 1\./ }));
  await waitFor(() => screen.getByLabelText('Test code editor'));
  fireEvent.click(screen.getByRole('button', { name: /Lý thuyết \(0\/3/ }));
  await waitFor(() => screen.getByRole('radiogroup', { name: 'Câu 1' }));
});

test('the builder sets the number of theory questions and previews the split', async () => {
  cleanup();
  localStorage.clear();
  open();
  const theory = await waitFor(() => screen.getByLabelText('Số câu lý thuyết')) as HTMLInputElement;
  fireEvent.change(theory, { target: { value: '6' } });
  fireEvent.change(screen.getByLabelText('Số bài lập trình'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: /Tạo đề/ }));
  const draft = await waitFor(() => screen.getByLabelText('Đề vừa tạo'));
  assert.match(draft.textContent ?? '', /6 câu lý thuyết · mỗi câu 1,67 điểm/);
  assert.doesNotMatch(draft.textContent ?? '', /bài · mỗi bài/);
});
