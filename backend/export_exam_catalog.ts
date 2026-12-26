// Writes the list of exam items the browser may know: ids, chapters, difficulties and problem titles.
// Run `npm run catalog` after changing a bank; frontend/examCatalog.test.tsx fails when it is stale.
import { writeFileSync } from 'node:fs';
import { PROBLEM_BANK } from './src/exam/problemBank.js';
import { THEORY_BANK } from './src/exam/theoryBank.js';

const rows = (items: unknown[]) => items.map(x => `  ${JSON.stringify(x)},`).join('\n');
writeFileSync(new URL('../frontend/src/data/examCatalog.ts', import.meta.url), `// Sinh tự động bằng \`npm run catalog\` trong backend. Không sửa tay.
// Chỉ có thông tin để chọn đề; đề bài, đáp án và test ẩn nằm ở máy chủ (backend/src/exam).
type Level = 'easy' | 'medium' | 'hard';

/** [id, chương, độ khó, tên bài] */
export const PROBLEM_CATALOG: [string, string, Level, string][] = [
${rows(PROBLEM_BANK.map(p => [p.id, p.chapter, p.difficulty, p.title]))}
];

/** [id, chương, độ khó] */
export const THEORY_CATALOG: [string, string, Level][] = [
${rows(THEORY_BANK.map(q => [q.id, q.chapter, q.difficulty]))}
];
`);
