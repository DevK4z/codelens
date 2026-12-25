// Turns a failing check into step-by-step help about the learner's own code: what went wrong on
// which input, where to look, a question to think about, and only then the exact change.
import type { TraceEvent } from '../engine/types.ts';
import { formatObserved } from '../engine/stepState.ts';
import type { Edit, EditKind } from './mutants.ts';
import { firstDifference, words } from './checker.ts';
import type { TestCase, TestResult } from './repair.ts';

interface Advice { topic: string; ask: string; why: string }
const ADVICE: Record<EditKind, Advice> = {
  bound: { topic: 'biên của phép so sánh', ask: 'Ở giá trị cuối cùng (hoặc đầu tiên) mà vòng lặp hay điều kiện này cần xét, phép so sánh cho kết quả đúng hay sai? Có phần tử nào bị bỏ sót hoặc bị xét thừa không?', why: 'Điều kiện đang lệch một đơn vị ở biên, nên bỏ sót hoặc xét thừa đúng một trường hợp.' },
  compare: { topic: 'chiều của phép so sánh', ask: 'Khi điều kiện này đúng, bạn muốn chương trình làm gì? Thử thay hai giá trị cụ thể vào xem nó có đúng lúc cần đúng không.', why: 'Phép so sánh đang ngược chiều nên nhánh được chọn trái với ý định.' },
  equality: { topic: 'điều kiện bằng / khác', ask: 'Khối lệnh này cần chạy khi hai giá trị bằng nhau hay khi khác nhau?', why: 'Điều kiện bằng và khác đang bị đảo.' },
  'assign-in-condition': { topic: 'dấu = trong điều kiện', ask: 'Trong điều kiện này bạn muốn gán giá trị hay muốn so sánh?', why: 'Một dấu = là phép gán: nó làm đổi biến và điều kiện nhận luôn giá trị vừa gán. So sánh phải dùng ==.' },
  logic: { topic: 'phép nối điều kiện && / ||', ask: 'Cả hai điều kiện đều phải đúng, hay chỉ cần một trong hai?', why: '&& cần cả hai vế đúng, còn || chỉ cần một vế.' },
  arithmetic: { topic: 'phép tính', ask: 'Tính tay biểu thức này với input bên trên. Kết quả có giống công thức bạn định viết không?', why: 'Phép toán ở đây chưa đúng với công thức cần tính.' },
  accumulate: { topic: 'cách cập nhật biến', ask: 'Ở lần cập nhật này, giá trị cũ của biến cần được cộng thêm, trừ đi hay thay hẳn?', why: 'Phép gán đang dùng sai cách kết hợp giá trị cũ với giá trị mới.' },
  step: { topic: 'chiều tăng / giảm của biến', ask: 'Sau mỗi lần chạy, biến này có tiến về phía điều kiện dừng không?', why: 'Biến đang chạy ngược chiều cần thiết.' },
  initial: { topic: 'giá trị khởi tạo', ask: 'Trước khi xử lý phần tử đầu tiên, biến này nên mang giá trị nào? Thử với dãy toàn số âm, hoặc dãy chỉ có một phần tử.', why: 'Giá trị ban đầu không phù hợp với mọi input, nên lẫn vào kết quả.' },
  uninitialized: { topic: 'biến chưa khởi tạo', ask: 'Lần đầu tiên biến này được dùng, giá trị của nó đến từ đâu?', why: 'Biến cục bộ trong C++ không tự bằng 0; nếu không gán trước, nó mang giá trị rác.' },
  reset: { topic: 'đặt lại biến cho mỗi lượt', ask: 'Khi vòng lặp ngoài sang lượt mới, biến này còn giữ kết quả của lượt trước. Như vậy có đúng không?', why: 'Biến cần bắt đầu lại từ đầu ở mỗi lượt của vòng lặp ngoài.' },
  index: { topic: 'chỉ số mảng', ask: 'Với giá trị hiện tại của các biến, chỉ số này trỏ tới ô nào? Đó có phải ô bạn cần không?', why: 'Chỉ số đang lệch một ô.' },
  'index-variable': { topic: 'biến dùng làm chỉ số', ask: 'Trong các vòng lặp lồng nhau, biến nào đại diện cho vị trí bạn đang cần ở đây?', why: 'Chỉ số đang dùng nhầm biến của vòng lặp khác.' },
  'index-swap': { topic: 'thứ tự hàng và cột', ask: 'Chỉ số thứ nhất là hàng hay cột? Hai chỉ số ở đây có bị đổi chỗ không?', why: 'Chỉ số hàng và cột đang bị đổi chỗ.' },
  'assigned-value': { topic: 'giá trị được gán', ask: 'Giá trị vừa gán có loại đúng phần đã xét xong không, hay còn thừa hoặc thiếu một vị trí?', why: 'Giá trị gán đang lệch một đơn vị.' },
  'return-value': { topic: 'giá trị trả về', ask: 'Với trường hợp nhỏ nhất đi vào dòng này, đáp án đúng của bài là bao nhiêu?', why: 'Hàm trả về sai giá trị ở trường hợp này, và các lời gọi phía trên cộng dồn cái sai đó.' },
  literal: { topic: 'hằng số trong công thức', ask: 'Con số cố định ở dòng này có đúng với mọi input không? Thử thay vào input nhỏ nhất bị sai.', why: 'Con số cố định trong biểu thức không đúng cho mọi input.' },
  minmax: { topic: 'min hay max', ask: 'Ở bước này bạn cần giữ giá trị nhỏ hơn hay lớn hơn?', why: 'min và max đang bị dùng ngược.' },
  negate: { topic: 'điều kiện bị đảo', ask: 'Khối lệnh này cần chạy khi điều kiện đúng hay khi sai?', why: 'Điều kiện đang ngược với ý định.' },
  'real-division': { topic: 'phép chia số nguyên', ask: 'Khi chia hai số nguyên, C++ giữ lại phần thập phân hay bỏ đi?', why: 'Chia hai số nguyên trong C++ sẽ bỏ phần thập phân. Cần đổi ít nhất một vế sang số thực.' },
  prompt: { topic: 'chữ in thừa', ask: 'Đề bài yêu cầu in những gì? Máy chấm so toàn bộ những gì chương trình in ra, kể cả lời nhắc nhập.', why: 'Phần chữ này không có trong output của đề nên bị tính là sai, dù phép tính có thể đã đúng.' },
  'extra-print': { topic: 'in nhiều hơn đề yêu cầu', ask: 'Lệnh in này chạy bao nhiêu lần, và lúc nó chạy thì kết quả đã xong chưa? Đề chỉ cần kết quả cuối cùng, in một lần.', why: 'Các dòng in thêm làm output khác đáp án, dù kết quả cuối cùng đúng. Muốn xem từng bước, hãy xem ở phần trực quan thay vì in ra.' },
  spelling: { topic: 'chữ hoa / chữ thường trong đáp án', ask: 'So từng ký tự: đề yêu cầu in chính xác chữ gì?', why: 'Máy chấm phân biệt chữ hoa và chữ thường.' },
  separator: { topic: 'dấu cách giữa các kết quả', ask: 'Các giá trị in ra có bị dính liền nhau không?', why: 'Thiếu dấu cách nên nhiều giá trị dính thành một.' },
  overflow: { topic: 'tràn số', ask: 'Đáp án lớn nhất có thể là bao nhiêu? Kiểu int chỉ chứa được tới khoảng 2,1 tỉ.', why: 'Kết quả vượt giới hạn của int nên bị tràn. long long chứa được tới khoảng 9,2 × 10¹⁸.' },
  argument: { topic: 'giá trị truyền vào lời gọi', ask: 'Ở lời gọi này, phần việc giao cho hàm được gọi là bao nhiêu? Với đệ quy, bài toán có nhỏ đi sau mỗi lần gọi không?', why: 'Đối số đang lệch một đơn vị, nên lời gọi làm trên phạm vi sai hoặc không bao giờ dừng.' },
  'base-case': { topic: 'trường hợp dừng của đệ quy', ask: 'Với giá trị nhỏ nhất, hàm có trả kết quả ngay mà không gọi lại chính nó không? Kết quả đó phải là bao nhiêu?', why: 'Hàm đệ quy cần một trường hợp dừng ở đầu hàm; thiếu nó, hàm tự gọi mãi cho tới khi tràn bộ nhớ.' },
  child: { topic: 'nhầm nhánh của con trỏ', ask: 'Với giá trị đang xét, bạn cần đi sang trái hay sang phải (về trước hay về sau)? Thử với một cây hoặc danh sách ba nút.', why: 'Con trỏ đang đi sang nhánh ngược lại.' },
  link: { topic: 'điều kiện dừng khi duyệt con trỏ', ask: 'Khi vòng lặp dừng, con trỏ đang đứng ở nút cuối cùng hay đã đi qua nút cuối cùng? Bạn cần trường hợp nào?', why: 'Kiểm tra con trỏ hiện tại và kiểm tra con trỏ kế tiếp dừng lệch nhau một nút.' },
  'null-check': { topic: 'con trỏ có thể rỗng', ask: 'Có trường hợp nào con trỏ này là nullptr khi chạy tới đây không, ví dụ danh sách rỗng hoặc không tìm thấy?', why: 'Truy cập thành viên qua con trỏ rỗng sẽ làm chương trình dừng đột ngột. Cần kiểm tra con trỏ trước.' },
  'array-size': { topic: 'kích thước mảng', ask: 'Mảng có đủ chỗ cho input lớn nhất không?', why: 'Mảng được khai báo quá nhỏ nên chương trình ghi ra ngoài vùng nhớ của nó.' },
};
export const adviceFor = (edit: Edit): Advice => ADVICE[edit.kind];

export interface ChangedLine { line: number; before: string; after: string }

/** The lines an edit touches, before and after. Edits never add or remove lines. */
export function changedLines(code: string, fixed: string): ChangedLine[] {
  const a = code.split('\n'), b = fixed.split('\n');
  return a.flatMap((before, i) => before === b[i] ? [] : [{ line: i + 1, before, after: b[i] ?? '' }]);
}

/**
 * The lines a changed line becomes in the editor: none when the fix emptied it, more when it moved
 * print statements there (see `layout` in prints.ts), which then start on a line of their own after a `}`.
 */
export function tidied(before: string, after: string): string[] {
  if (!after.trim()) return before.trim() ? [] : [after];
  const [first, ...rest] = after.split('\v'), brace = before.trimEnd(), indent = /^\s*/.exec(before)![0];
  const moved = brace.trim() === '}' && first.startsWith(brace) ? first.slice(brace.length).trim() : '';
  return [...(moved ? [brace, indent + moved] : [first]), ...rest.map(line => indent + line)];
}
/** The corrected program as the learner gets it. Only here may lines come and go. */
export function applied(code: string, fixed: string): string {
  const before = code.split('\n');
  return fixed.split('\n').flatMap((line, i) => tidied(before[i] ?? '', line)).join('\n');
}

/** Name of the function a line belongs to, to say where to look without naming the line. */
export function functionAt(code: string, line: number): string {
  let name = '', depth = 0;
  for (const [i, text] of code.split('\n').entries()) {
    const head = depth === 0 ? /([A-Za-z_]\w*)\s*\([^;]*$/.exec(text.replace(/\/\/.*/, '').replace(/\{.*/, '')) : null;
    if (head) name = head[1];
    if (i + 1 === line) return name;
    for (const c of text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])'|\/\/.*/g, '')) depth += c === '{' ? 1 : c === '}' ? -1 : 0;
  }
  return name;
}

export interface Divergence { step: number; line: number; name?: string; mine?: string; fixed?: string }

const isAddress = (v: unknown) => typeof v === 'string' && /0x[0-9a-f]+/i.test(v);

/** First cell that differs, as a C++ expression. Memory addresses are never the same twice. */
function difference(mine: unknown, fixed: unknown, path: string, written: (path: string) => boolean): { path: string; mine: unknown; fixed: unknown } | undefined {
  if (Array.isArray(mine) && Array.isArray(fixed)) {
    for (let i = 0; i < Math.min(mine.length, fixed.length); i++) {
      const found = difference(mine[i], fixed[i], `${path}[${i}]`, written);
      if (found) return found;
    }
    return mine.length === fixed.length ? undefined : { path: `${path}.size()`, mine: mine.length, fixed: fixed.length };
  }
  if (mine && fixed && typeof mine === 'object' && typeof fixed === 'object') {
    for (const key of Object.keys(mine)) {
      if (!(key in fixed)) continue;
      const found = difference((mine as Record<string, unknown>)[key], (fixed as Record<string, unknown>)[key], `${path}.${key}`, written);
      if (found) return found;
    }
    return undefined;
  }
  if (mine === fixed || isAddress(mine) || isAddress(fixed) || JSON.stringify(mine) === JSON.stringify(fixed)) return undefined;
  return path.includes('[') && !written(path) ? undefined : { path, mine, fixed };
}

/** Remembers which array cells have changed since they first appeared in a function call. */
class WrittenCells {
  private first = new Map<string, unknown>();
  private changed = new Set<string>();
  private key = (event: TraceEvent, path: string) => `${event.callStack.length}:${path}`;
  see(event: TraceEvent) {
    const walk = (value: unknown, path: string) => {
      if (Array.isArray(value)) { value.forEach((v, i) => walk(v, `${path}[${i}]`)); return; }
      if (value === null || typeof value === 'object') return;
      const key = this.key(event, path);
      if (!this.first.has(key)) this.first.set(key, value);
      else if (this.first.get(key) !== value) this.changed.add(key);
    };
    for (const [name, value] of Object.entries(event.variables)) if (Array.isArray(value)) walk(value, name);
  }
  has(event: TraceEvent, path: string) { return this.changed.has(this.key(event, path)); }
}

/**
 * First step where the learner's run stops matching the run of the corrected program. When the paths
 * split, the choice was made one step earlier; with `extra`, the learner's run does something the other
 * leaves out, so that very step is the one to look at.
 */
export function firstDivergence(mine: TraceEvent[], fixed: TraceEvent[], extra = false): Divergence | undefined {
  const show = (v: unknown) => { const text = v === null ? 'chưa có giá trị' : formatObserved(v); return text.length > 60 ? `${text.slice(0, 57)}…` : text; };
  // Array cells the program has not written yet hold leftovers that differ from run to run.
  const mineWrote = new WrittenCells(), fixedWrote = new WrittenCells();
  for (let i = 0; i < mine.length; i++) {
    const a = mine[i], b = fixed[i];
    if (!b) return { step: i, line: a.line };
    if (a.line !== b.line || a.callStack.length !== b.callStack.length) { const step = extra ? i : Math.max(0, i - 1); return { step, line: mine[step].line }; }
    mineWrote.see(a); fixedWrote.see(b);
    for (const name of Object.keys(a.variables)) {
      if (!(name in b.variables) || a.unset?.includes(name) && b.unset?.includes(name)) continue;
      const found = difference(a.variables[name], b.variables[name], name, path => mineWrote.has(a, path) || fixedWrote.has(b, path));
      if (found) return { step: i, line: a.line, name: found.path, mine: show(found.mine), fixed: show(found.fixed) };
    }
  }
  return fixed.length > mine.length && mine.length ? { step: mine.length - 1, line: mine[mine.length - 1].line } : undefined;
}

const cut = (text = '') => text.length > 40 ? `${text.slice(0, 37)}…` : text;

/** What is wrong with one failing test, in a sentence. */
export function describeFailure(result: TestResult): string {
  if (result.verdict === 'runtime_error') return 'Chương trình bị dừng đột ngột (crash) khi chạy input này. Nguyên nhân hay gặp là truy cập ngoài mảng, chia cho 0, dùng con trỏ rỗng hoặc đệ quy không dừng.';
  if (result.verdict === 'time_limit_exceeded') return 'Chương trình chạy mãi không xong với input này: có vòng lặp hoặc đệ quy chưa bao giờ dừng, hoặc thuật toán quá chậm.';
  if (result.verdict === 'skipped') return 'Chưa chạy tới test này vì các test trước đã dùng hết thời gian.';
  const d = firstDifference(result.expected, result.actual), at = `giá trị thứ ${d.index + 1}`;
  switch (d.kind) {
    case 'empty': return 'Chương trình chạy xong nhưng không in gì.';
    case 'spacing': return 'Các ký tự in ra đã đúng, chỉ sai chỗ dấu cách hoặc xuống dòng.';
    case 'letter-case': return `Giá trị đã đúng, chỉ khác chữ hoa/thường: cần in "${cut(d.expected)}" nhưng bạn in "${cut(d.actual)}".`;
    case 'steps': return `Kết quả cuối cùng đã đúng, nhưng chương trình còn in thêm ${d.lines} dòng trước đó, bắt đầu từ "${cut(d.actual)}". Chỉ cần in kết quả cuối cùng, một lần.`;
    case 'prompt': return 'Đáp án đúng có nằm trong những gì bạn in, nhưng chương trình còn in thêm chữ mà đề không yêu cầu.';
    case 'missing': return `Bạn in đúng ${d.index} giá trị đầu rồi thiếu phần còn lại; ${at} phải là "${cut(d.expected)}".`;
    case 'extra': return `Bạn đã in đủ đáp án nhưng còn in thừa, bắt đầu từ "${cut(d.actual)}".`;
    default: return `Khác nhau từ ${at}: cần "${cut(d.expected)}" nhưng bạn in "${cut(d.actual)}".`;
  }
}

const numbers = (t: TestCase) => words(t.input).map(Number);
const body = (t: TestCase) => { const lines = t.input.trim().split('\n'); return (lines[1] ?? '').trim().split(/\s+/).map(Number).filter(Number.isFinite); };
const FEATURES: { text: string; test: (t: TestCase) => boolean }[] = [
  { text: 'đáp án vượt quá giới hạn của kiểu int (khoảng 2,1 tỉ)', test: t => words(t.expected).some(w => /^-?\d+$/.test(w) && Math.abs(Number(w)) > 2147483647) },
  { text: 'input có số âm', test: t => numbers(t).some(n => n < 0) },
  { text: 'mọi số trong dãy đều âm', test: t => body(t).length > 0 && body(t).every(n => n < 0) },
  { text: 'dãy có phần tử trùng nhau', test: t => new Set(body(t)).size < body(t).length },
  { text: 'dãy có nhiều hơn một phần tử', test: t => body(t).length > 1 },
  { text: 'số đầu tiên của input bằng 0', test: t => numbers(t)[0] === 0 },
  { text: 'số đầu tiên của input bằng 1', test: t => numbers(t)[0] === 1 },
  { text: 'số đầu tiên của input lớn hơn 1', test: t => numbers(t)[0] > 1 },
  { text: 'đáp án là NO hoặc -1', test: t => /^(NO|-1|NONE)$/.test(words(t.expected)[0] ?? '') },
  { text: 'phần tử lớn nhất nằm ở cuối dãy', test: t => { const b = body(t); return b.length > 1 && b.indexOf(Math.max(...b)) === b.length - 1; } },
];
/** A property shared by every failing test and by no passing one. */
export function failurePattern(results: TestResult[]): string | undefined {
  const bad = results.filter(r => r.verdict !== 'accepted' && r.verdict !== 'skipped'), good = results.filter(r => r.verdict === 'accepted');
  if (!bad.length || good.length < 2) return undefined;
  return FEATURES.find(f => bad.every(f.test) && !good.some(f.test))?.text;
}

/** The smallest failing test is the easiest one to follow step by step. */
export function easiestFailure(results: TestResult[]): TestResult | undefined {
  const size = (r: TestResult) => r.input.length + r.expected.length / 4 + (r.verdict === 'wrong_answer' ? 0 : 20);
  return results.filter(r => r.verdict !== 'accepted' && r.verdict !== 'skipped').sort((a, b) => size(a) - size(b))[0];
}
