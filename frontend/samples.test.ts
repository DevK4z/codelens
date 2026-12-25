import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES } from './src/data/exercises.ts';
import { EXERCISE_SOLUTIONS } from './src/data/exerciseSolutions.ts';

test('every exercise has a complete, documented, runnable reference with sample output', () => {
  assert.equal(EXERCISES.length, 104);
  assert.deepEqual(Object.keys(EXERCISE_SOLUTIONS).sort(), EXERCISES.map(e => e.id).sort());
  for (const e of EXERCISES) {
    const s = EXERCISE_SOLUTIONS[e.id];
    assert.match(s.code, /int main\(/, e.id);
    assert.ok(s.note.length > 20, e.id);
    assert.equal(typeof s.stdin, 'string');
    assert.equal(typeof s.output, 'string');
  }
});

test('a sample prints its result once, without the steps on the way', () => {
  const lines = (id: string) => EXERCISE_SOLUTIONS[id].output.trim().split('\n').map(l => l.trim());
  // Hanoi lists its moves, and the same move can come back.
  for (const id of Object.keys(EXERCISE_SOLUTIONS)) if (id !== 'L2-04') assert.equal(new Set(lines(id)).size, lines(id).length, `${id} prints a line twice`);
  const sorting = [...Object.keys(EXERCISE_SOLUTIONS).filter(id => id.startsWith('L7-')), 'L5-04', 'L8-02', 'L8-03', 'L8-04', 'L8-05', 'L8-07', 'L8-08', 'L8-09', 'L8-10'];
  for (const id of sorting) {
    const values = EXERCISE_SOLUTIONS[id].stdin.trim().split('\n')[1].split(/\s+/).map(Number);
    assert.deepEqual(lines(id), [values.sort((a, b) => a - b).join(' ')], id);
  }
});
