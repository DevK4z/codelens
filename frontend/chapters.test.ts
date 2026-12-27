import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTER_LINES, plain } from './src/data/chapters.ts';
import { EXERCISES } from './src/data/exercises.ts';

test('search ignores Vietnamese accents and case', () => {
  assert.equal(plain('Sắp xếp Đệ quy ĐỒ THỊ'), 'sap xep de quy do thi');
});
test('every chapter in the bank has a name and a line', () => {
  for (const { chapter } of EXERCISES) assert.ok(CHAPTER_LINES[chapter], chapter);
});
