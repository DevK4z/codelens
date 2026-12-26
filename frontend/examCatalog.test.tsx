// The browser and the server each keep a copy of a few things. These tests fail when the copies drift apart, or when
// anything that belongs to the server only finds its way back into the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as server from '../backend/src/exam/exams.ts';
import { PROBLEM_BANK } from '../backend/src/exam/problemBank.ts';
import { SOLUTION_NOTES } from '../backend/src/exam/solutionNotes.ts';
import { STARTERS } from '../backend/src/exam/starters.ts';
import { THEORY_BANK } from '../backend/src/exam/theoryBank.ts';
import { PROBLEM_CATALOG, THEORY_CATALOG } from './src/data/examCatalog.ts';
import * as page from './src/data/exams.ts';
import { LANGUAGES } from './src/data/languages.ts';

test('the catalog lists exactly the items of the banks (npm run catalog in backend)', () => {
  assert.deepEqual(PROBLEM_CATALOG, PROBLEM_BANK.map(p => [p.id, p.chapter, p.difficulty, p.title]));
  assert.deepEqual(THEORY_CATALOG, THEORY_BANK.map(q => [q.id, q.chapter, q.difficulty]));
});

test('chapters, points, presets, starters and the generator agree on both sides', () => {
  assert.deepEqual(Object.entries(server.CHAPTERS), page.EXAM_CHAPTERS.map(c => [c.id, c.title]));
  assert.deepEqual(Object.entries(server.DIFFICULTIES), page.DIFFICULTIES.map(d => [d.id, d.label]));
  assert.deepEqual(STARTERS, Object.fromEntries(LANGUAGES.map(l => [l.id, l.starter])));
  assert.deepEqual(server.PRESETS.map(p => p.id), page.PRESET_SPECS.map(p => p.id));
  for (const [i, preset] of page.PRESET_SPECS.entries()) for (const key of ['title', 'durationMinutes', 'maxViolations', 'problemIds', 'problemPoints'] as const)
    assert.deepEqual(server.PRESETS[i][key], preset[key], `${preset.id} ${key}`);
  for (const [n, q] of [[3, 10], [0, 4], [2, 0]]) {
    assert.deepEqual(server.splitPoints(n, q), page.splitPoints(n, q));
    assert.equal(server.suggestDuration(n, q), page.suggestDuration(n, q));
  }
  const opts = { chapters: ['L5', 'L8', 'MR1'], difficulties: ['easy' as const, 'medium' as const], problemCount: 4, questionCount: 7, durationMinutes: 50, maxViolations: 2, proctored: false, seed: 99 };
  const { source: _source, id: _id, ...mine } = page.generateExamSpec(opts);
  const { id: _id2, ...theirs } = server.generateExamSpec(opts);
  assert.deepEqual(mine, theirs);
});

test('nothing shipped with the page contains a question, an answer, a hidden test or a solution', () => {
  const read = (dir: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(f => f.isFile() && /\.(tsx?|js|json|html|css|md|cpp|py|txt)$/.test(f.name)).map(f => readFileSync(join(f.parentPath, f.name), 'utf8'));
  const shipped = [...read(join(import.meta.dirname, 'src')), ...read(join(import.meta.dirname, 'public'))].join('\n');
  const leaks: string[] = [];
  const check = (id: string, text: string) => { if (shipped.includes(text) || shipped.includes(JSON.stringify(text).slice(1, -1))) leaks.push(id); };
  for (const q of THEORY_BANK) { check(`${q.id} prompt`, q.prompt); check(`${q.id} explanation`, q.explanation); }
  for (const p of PROBLEM_BANK) {
    check(`${p.id} statement`, p.statement);
    check(`${p.id} idea`, SOLUTION_NOTES[p.id].idea);
    for (const [i, t] of p.tests.entries()) if (t.hidden && t.input.length > 40) check(`${p.id} test ${i + 1}`, t.input);
  }
  assert.deepEqual(leaks, []);
  assert.doesNotMatch(shipped, /from '[^']*backend\/src/, 'the page never imports from the backend');
});
