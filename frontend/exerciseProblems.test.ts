import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES } from './src/data/exercises.ts';
import { EXERCISE_PROBLEMS } from './src/data/exerciseProblems.ts';

test('every exercise has a full statement, and nothing else does', () => {
  assert.deepEqual(Object.keys(EXERCISE_PROBLEMS).sort(), EXERCISES.map(e => e.id).sort());
});

test('no statement sends the student to a slide for its data', () => {
  for (const [id, p] of Object.entries(EXERCISE_PROBLEMS)) {
    assert.doesNotMatch(p.problem, /slide|(^|\s)trang \d|hình nguồn|trong ảnh/i, id);
    assert.ok(p.problem.length > 60, id);
  }
});

test('no statement asks the program to print every step or the result again', () => {
  for (const [id, p] of Object.entries(EXERCISE_PROBLEMS)) assert.doesNotMatch(p.output ?? '', /(mỗi|từng) (lượt|lần|vòng|thao tác|bước)|in thêm|in lại/i, id);
});
