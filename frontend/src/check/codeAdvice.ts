// Analyzes the learner's existing C++ code against failing test cases (or compile/runtime errors)
// to generate concrete, tailored hints for completing or fixing the solution without throwing away
// the code they already wrote.
import type { ExerciseItem } from '../data/exercises.ts';
import type { TraceEvent } from '../engine/types.ts';
import { stripComment } from '../engine/lineFocus.ts';
import { recursiveFunctions } from '../engine/insight.ts';
import { loopShape } from '../tutor/analysis.ts';
import { firstDifference, words } from './checker.ts';
import { easiestFailure, failurePattern } from './guide.ts';
import type { TestResult } from './repair.ts';

export interface CompileHint {
  line?: number;
  summary: string;
  hints: string[];
}

export interface CodeHintStep {
  title: string;
  detail: string;
  line?: number;
}

export interface CodeCompletionAdvice {
  /** Short acknowledgment of what is already present in the learner's code. */
  alreadyHave: string;
  /** Prioritized, concrete steps tailored to their current code. */
  steps: CodeHintStep[];
  /** Optional reminder when failure pattern applies across failing tests. */
  pattern?: string;
}

interface CodeStructure {
  cleanLines: string[];
  cleanText: string;
  hasInput: boolean;
  hasOutput: boolean;
  hasLongLong: boolean;
  hasSwap: boolean;
  hasStdSort: boolean;
  hasBinarySearch: boolean;
  hasDpTable: boolean;
  hasStack: boolean;
  hasQueue: boolean;
  hasPointer: boolean;
  arrayNames: string[];
  sizeVar: string;
  functions: string[];
  recursive: string[];
  loopDepth: number;
  halving: boolean;
  coutLines: number[];
  forLines: number[];
  whileLines: number[];
  compareLines: number[];
  looksLikeDefaultSample: boolean;
}

const stripStrings = (line: string) => line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');

function inspectCode(code: string): CodeStructure {
  const rawLines = code.split(/\r?\n/);
  const cleanLines = rawLines.map(l => stripComment(l));
  const cleanText = cleanLines.join('\n');
  const codeNoStr = cleanLines.map(stripStrings).join('\n');

  const arraySet = new Set<string>();
  for (const m of codeNoStr.matchAll(/\bvector\s*<[^;>]+>\s+([A-Za-z_]\w*)/g)) arraySet.add(m[1]);
  for (const m of codeNoStr.matchAll(/\b(?:int|long\s+long|double|float|char|bool|string)\s+([A-Za-z_]\w*)\s*\[/g)) arraySet.add(m[1]);
  const arrayNames = [...arraySet];

  const sizeMatch = /\bcin\s*>>\s*([A-Za-z_]\w*)/.exec(codeNoStr);
  const sizeVar = sizeMatch?.[1] ?? (/\bint\s+n\b/.test(codeNoStr) ? 'n' : 'n');

  const functions: string[] = [];
  for (const m of codeNoStr.matchAll(/\b(?:void|int|long\s+long|bool|double|float|string|char|auto|Node\s*\*)\s+([A-Za-z_]\w*)\s*\([^;{}]*\)\s*\{/g)) {
    if (m[1] !== 'main') functions.push(m[1]);
  }
  const recursive = [...recursiveFunctions(code)];
  const shape = loopShape(code);

  const coutLines: number[] = [];
  const forLines: number[] = [];
  const whileLines: number[] = [];
  const compareLines: number[] = [];
  cleanLines.forEach((line, idx) => {
    const noStr = stripStrings(line);
    const num = idx + 1;
    if (/\b(?:cout|printf|puts)\b/.test(noStr)) coutLines.push(num);
    if (/\bfor\s*\(/.test(noStr)) forLines.push(num);
    if (/\bwhile\s*\(/.test(noStr)) whileLines.push(num);
    if (/\[\s*[^\]]+\s*\]\s*(?:<=|>=|<|>)\s*\w+\s*\[/.test(noStr)) compareLines.push(num);
  });

  const looksLikeDefaultSample =
    /\bvector\s*<\s*int\s*>\s+arr\b/.test(codeNoStr) &&
    /\bsum\s*\+=\s*arr\[/.test(codeNoStr);

  return {
    cleanLines,
    cleanText,
    hasInput: /\b(?:cin|getline|scanf|getchar)\b/.test(codeNoStr),
    hasOutput: coutLines.length > 0,
    hasLongLong: /\blong\s+long\b|\bint64_t\b|\bll\b/.test(codeNoStr),
    hasSwap: /\bswap\s*\(|\b(?:tmp|temp)\s*=\s*\w+\s*\[/.test(codeNoStr),
    hasStdSort: /\b(?:std::)?(?:stable_)?sort\s*\(/.test(codeNoStr),
    hasBinarySearch: /\bmid\b|\b(?:lower_bound|upper_bound|binary_search)\s*\(/.test(codeNoStr),
    hasDpTable: /\b(?:dp|memo|f|L|F)\s*\[/.test(codeNoStr),
    hasStack: /\bstack\s*<|\btop\b.*\bpush\b/s.test(codeNoStr),
    hasQueue: /\bqueue\s*<|\bdeque\s*</.test(codeNoStr),
    hasPointer: /->|\bnullptr\b|\bNULL\b|\bnew\s+\w+/.test(codeNoStr),
    arrayNames,
    sizeVar,
    functions,
    recursive,
    loopDepth: shape.depth,
    halving: shape.halving,
    coutLines,
    forLines,
    whileLines,
    compareLines,
    looksLikeDefaultSample,
  };
}

/** Translates a GCC compilation error into actionable Vietnamese hints tied to the learner's line. */
export function diagnoseCompileError(errorText: string, code: string): CompileHint {
  const lines = code.split(/\r?\n/);
  const firstErr = errorText.split(/\r?\n/).find(l => /:\d+:\d+:\s*(?:fatal\s+)?error:/.test(l)) ?? errorText.split(/\r?\n/)[0] ?? '';
  const loc = /:(\d+):\d+:\s*(?:fatal\s+)?error:\s*(.+)$/.exec(firstErr);
  const line = loc ? Number(loc[1]) : undefined;
  const msg = (loc?.[2] ?? firstErr).trim();
  const srcLine = line ? (lines[line - 1] ?? '').trim() : '';
  const hints: string[] = [];

  if (/LocalRunner|Bộ trực quan hóa chưa xử lý được/.test(errorText)) {
    hints.push('Chế độ LocalRunner trên máy phát triển chỉ phân tích cú pháp C++ cơ bản (mảng tĩnh, vòng lặp có `{}`). Dùng `RUNNER=docker` hoặc backend production để chạy đầy đủ C++ chuẩn bằng GCC/GDB.');
  } else if (/expected\s+['`];['`]/.test(msg)) {
    hints.push(`Thiếu dấu chấm phẩy ';' ở dòng ${line}${line && line > 1 ? ` hoặc ngay cuối dòng ${line - 1}` : ''}.`);
  }
  const undeclared = /['`]([^'`]+)['`]\s+was not declared in this scope/.exec(msg);
  if (undeclared) {
    const sym = undeclared[1];
    if (['cin', 'cout', 'endl', 'string', 'vector', 'sort', 'swap', 'max', 'min', 'stack', 'queue', 'map', 'set', 'pair'].includes(sym)) {
      hints.push(`'${sym}' thuộc thư viện chuẩn C++: kiểm tra đã có 'using namespace std;' và đủ '#include' (hoặc '#include <bits/stdc++.h>') chưa.`);
    } else {
      hints.push(`Biến hoặc hàm '${sym}' chưa được khai báo trước dòng ${line ?? 'này'}. Kiểm tra lại chính tả hoa/thường hoặc phạm vi khối { ... }.`);
    }
  }
  if (/expected\s+['`][}\])]['`]/.test(msg) || /at end of input/.test(msg)) {
    hints.push('Số ngoặc mở và ngoặc đóng ({ }, ( ), [ ]) chưa khớp nhau. Hãy đếm lại cặp ngoặc quanh dòng báo lỗi.');
  }
  if (/no match for ['`]operator(?:<<|>>)['`]/.test(msg)) {
    if (/\bcin\s*<</.test(srcLine)) hints.push(`Ở dòng ${line}: cin phải dùng mũi tên '>>' (đọc vào), không phải '<<'.`);
    else if (/\bcout\s*>>/.test(srcLine)) hints.push(`Ở dòng ${line}: cout phải dùng mũi tên '<<' (in ra), không phải '>>'.`);
    else hints.push(`Kiểu dữ liệu truyền vào cin/cout ở dòng ${line ?? 'này'} chưa hợp lệ (không thể in/đọc trực tiếp cả mảng hoặc struct mà chưa duyệt phần tử).`);
  }
  if (/redeclaration of|conflicting declaration/.test(msg)) {
    hints.push(`Tên biến bị khai báo trùng trong cùng phạm vi ở dòng ${line ?? 'này'}. Đổi tên hoặc bỏ kiểu dữ liệu nếu bạn chỉ muốn gán lại giá trị.`);
  }
  if (/cannot convert|invalid conversion|invalid operands/.test(msg)) {
    hints.push(`Kiểu dữ liệu không khớp nhau ở dòng ${line ?? 'này'} (ví dụ so sánh chuỗi với số nguyên, hoặc truyền sai kiểu tham số vào hàm).`);
  }
  if (/return-statement with no value|control reaches end of non-void/.test(msg)) {
    hints.push('Hàm có kiểu trả về (như int, bool, long long) nhưng có nhánh chưa có lệnh return giá trị.');
  }
  if (!hints.length) {
    hints.push(line
      ? `Sửa lỗi đầu tiên ở dòng ${line}${srcLine ? ` (\`${srcLine}\`)` : ''} trước; các lỗi bên dưới thường chỉ là hệ quả kéo theo.`
      : 'Kiểm tra lại cú pháp dấu ;, ngoặc {} và tên biến/hàm trong code của bạn.');
  }

  return {
    line,
    summary: line ? `Lỗi biên dịch đầu tiên ở dòng ${line}: ${msg}` : `Lỗi biên dịch: ${msg}`,
    hints,
  };
}

function isReverseOrder(expected: string, actual: string): boolean {
  const e = words(expected), a = words(actual);
  if (e.length < 3 || e.length !== a.length) return false;
  return e.every((v, i) => v === a[a.length - 1 - i]) && e.some((v, i) => v !== a[i]);
}

function isSameMultisetDifferentOrder(expected: string, actual: string): boolean {
  const e = words(expected), a = words(actual);
  if (e.length < 2 || e.length !== a.length) return false;
  const se = [...e].sort(), sa = [...a].sort();
  return se.every((v, i) => v === sa[i]) && e.some((v, i) => v !== a[i]);
}

function exerciseRoadmap(exercise: ExerciseItem, s: CodeStructure): CodeHintStep[] {
  const id = exercise.id;
  const ch = exercise.chapter;
  const arr = s.arrayNames[0] ?? 'a';
  const n = s.sizeVar;
  const steps: CodeHintStep[] = [];

  // Sorting exercises (L7 & L8)
  if (ch === 'L7' || (ch === 'L8' && !['L8-01', 'L8-06'].includes(id))) {
    if (['L7-01', 'L7-02'].includes(id)) {
      if (s.loopDepth < 2) {
        steps.push({ title: 'Bổ sung 2 vòng lặp cho Interchange Sort', detail: `Từ mảng \`${arr}\` hiện có, dùng vòng ngoài \`i\` từ \`0\` đến \`${n} - 2\` và vòng trong \`j\` từ \`i + 1\` đến \`${n} - 1\`; nếu \`${arr}[j] < ${arr}[i]\` thì đổi chỗ.` });
      } else if (!s.hasSwap) {
        steps.push({ title: 'Thiếu thao tác đổi chỗ phần tử', detail: `Khi phát hiện cặp nghịch thế \`${arr}[j] < ${arr}[i]\`, hãy gọi \`swap(${arr}[i], ${arr}[j])\` (hoặc dùng biến tạm).` });
      } else {
        steps.push({ title: 'Kiểm tra cận vòng lặp và điều kiện so sánh', detail: `Đảm bảo \`i\` chạy \`0..${n}-2\`, \`j\` chạy \`i+1..${n}-1\`, và chỉ in dãy \`${arr}\` một lần sau khi cả hai vòng lặp kết thúc.` });
      }
    } else if (['L7-03', 'L7-04'].includes(id)) {
      if (s.loopDepth < 2) {
        steps.push({ title: 'Cài đặt Selection Sort trên mảng hiện có', detail: `Với mỗi \`i = 0..${n}-2\`, đặt \`minIdx = i\`, duyệt \`j = i+1..${n}-1\` để cập nhật \`minIdx\` khi \`${arr}[j] < ${arr}[minIdx]\`, rồi mới \`swap(${arr}[i], ${arr}[minIdx])\` sau vòng trong.` });
      } else {
        steps.push({ title: 'Kiểm tra cập nhật vị trí nhỏ nhất', detail: `Đặt lại \`minIdx = i\` ở đầu mỗi lượt \`i\` và chỉ đổi chỗ với \`${arr}[i]\` sau khi vòng trong kết thúc.` });
      }
    } else if (['L7-05', 'L7-06', 'L7-07'].includes(id)) {
      if (s.loopDepth < 2) {
        steps.push({ title: 'Bổ sung vòng lặp cặp kề nhau (Bubble Sort)', detail: `Dùng 2 vòng lặp trên \`${arr}\`: so sánh cặp phần tử kề nhau và đổi chỗ khi sai thứ tự để phần tử nhỏ nhất (hoặc lớn nhất) nổi dần về đúng đầu mảng.` });
      } else {
        steps.push({ title: 'Kiểm tra cận chỉ số cặp kề nhau', detail: `Tránh truy cập ngoài mảng ở \`${arr}[j-1]\` hoặc \`${arr}[j+1]\`: nếu so sánh \`${arr}[j]\` với \`${arr}[j-1]\` thì \`j\` phải \`>= 1\`; nếu \`${arr}[j]\` với \`${arr}[j+1]\` thì \`j < ${n} - 1 - i\`.` });
      }
    } else if (['L7-08', 'L7-09'].includes(id)) {
      steps.push({ title: 'Kiểm tra bước chèn Insertion Sort', detail: `Với \`i = 1..${n}-1\`, lưu \`x = ${arr}[i]\`, đặt \`j = i - 1\`, dịch phải trong \`while (j >= 0 && ${arr}[j] > x)\` (kiểm tra \`j >= 0\` trước!) rồi gán \`${arr}[j + 1] = x\`.` });
    } else if (['L7-10', 'L7-11', 'L8-07', 'L8-08', 'L8-09', 'L8-10'].includes(id)) {
      if (!s.recursive.length && !s.hasStack) {
        steps.push({ title: 'Viết hàm đệ quy phân hoạch Quick Sort', detail: `Tạo hàm \`quickSort(${arr}, l, r)\` (truyền \`${arr}\` bằng tham chiếu \`&\`!), dừng khi \`l >= r\`, phân hoạch theo \`pivot\` rồi gọi đệ quy hai đoạn con.` });
      } else {
        steps.push({ title: 'Kiểm tra phân hoạch và tham chiếu mảng', detail: `Đảm bảo hàm nhận \`vector<int>& ${arr}\` (có dấu \`&\` để thay đổi mảng gốc), điều kiện dừng \`l >= r\`, và hai lời gọi đệ quy đều thu hẹp đoạn để không lặp vô hạn.` });
      }
    } else if (['L8-02', 'L8-03', 'L8-04', 'L8-05'].includes(id)) {
      steps.push({ title: 'Kiểm tra bước chia đôi và trộn Merge Sort', detail: `Dừng khi đoạn có ≤ 1 phần tử (\`l >= r\`), chia tại \`mid = l + (r - l) / 2\`, trộn hai nửa đã sắp vào mảng tạm và đừng quên chép nốt phần dư của nửa còn lại về \`${arr}\`.` });
    } else if (id === 'L7-12') {
      steps.push({ title: 'Kiểm tra 2 pha của Heap Sort', detail: `Pha 1: xây max-heap từ \`i = ${n}/2 - 1\` về \`0\`. Pha 2: lặp \`end = ${n}-1\` về \`1\`, đổi \`${arr}[0]\` với \`${arr}[end]\` rồi vun lại nút \`0\` với kích thước \`end\`.` });
    }
    return steps;
  }

  // Binary search (L9-06..L9-10)
  if (['L9-06', 'L9-07', 'L9-08', 'L9-09', 'L9-10'].includes(id)) {
    if (!s.hasBinarySearch) {
      steps.push({ title: 'Áp dụng khung tìm kiếm nhị phân', detail: `Khởi tạo \`low\` và \`high\`, lặp \`while (low <= high)\`, tính \`mid = low + (high - low) / 2\`, so sánh rồi cập nhật \`low = mid + 1\` hoặc \`high = mid - 1\`.` });
    } else {
      steps.push({ title: 'Kiểm tra biên low/high và định dạng in', detail: 'Kiểm tra điều kiện `low <= high`, cập nhật `mid + 1`/`mid - 1` (tránh `low = mid` gây lặp vô hạn) và đối chiếu đúng định dạng output (`index=... steps=...` hoặc `safe=... steps=...`).' });
    }
    return steps;
  }

  // Linear search / max (L9-02, L9-04)
  if (id === 'L9-02') {
    steps.push({ title: 'Duyệt tuần tự và xử lý trường hợp không thấy', detail: `Duyệt \`i = 0..${n}-1\`, gặp \`${arr}[i] == x\` thì in \`i\` và dừng ngay; hết vòng lặp mà chưa thấy thì in \`-1\`.` });
    return steps;
  }
  if (id === 'L9-04') {
    steps.push({ title: 'Khởi tạo chỉ số lớn nhất bằng phần tử đầu', detail: `Khởi tạo \`best = 0\` (không khởi tạo giá trị max = 0 vì mảng có thể toàn số âm!). Chỉ cập nhật khi \`${arr}[i] > ${arr}[best]\` (dấu \`>\` để giữ chỉ số đầu tiên nếu trùng max), rồi in cả chỉ số và giá trị.` });
    return steps;
  }

  // Recursion & Backtracking (L2)
  if (ch === 'L2') {
    if (!s.recursive.length && !s.hasDpTable) {
      steps.push({ title: 'Xây dựng hàm đệ quy từ bài toán nhỏ hơn', detail: 'Tách thành hàm nhận trạng thái hiện tại, đặt trường hợp cơ sở (base case) ở ngay đầu hàm trước khi gọi đệ quy.' });
    } else if (['L2-06', 'L2-07', 'L2-08', 'L2-09', 'L2-10', 'L2-11', 'L2-13', 'L2-14'].includes(id)) {
      steps.push({ title: 'Kiểm tra quay lui (đánh dấu và gỡ đánh dấu)', detail: 'Đảm bảo khi đạt đủ độ dài/điều kiện dừng thì in ngay và `return`; sau mỗi lời gọi đệ quy nhớ khôi phục trạng thái (`used[v] = false` hoặc `pop_back()`) để nhánh sau không bị ảnh hưởng.' });
    } else {
      steps.push({ title: 'Kiểm tra trường hợp cơ sở và kiểu dữ liệu', detail: 'Đối chiếu quy ước cơ sở trong đề (ví dụ F(0)=F(1)=1 hay 0!=1), đảm bảo mỗi lần gọi đệ quy tham số đều nhỏ đi và dùng `long long` nếu kết quả lớn.' });
    }
    return steps;
  }

  // Dynamic Programming (L3.1)
  if (ch === 'L3.1') {
    if (!s.hasDpTable) {
      steps.push({ title: 'Lập bảng trạng thái Quy hoạch động', detail: 'Xác định rõ `dp[i]` (hoặc `dp[i][j]`) đại diện cho bài toán con nào, khởi tạo hàng/cột cơ sở, rồi điền bảng theo công thức truy hồi.' });
    } else {
      steps.push({ title: 'Kiểm tra khởi tạo cơ sở, thứ tự điền bảng và truy vết', detail: 'Kiểm tra chỉ số 0-based vs 1-based của bảng `dp`, trường hợp không chọn/chọn phần tử, và nếu đề yêu cầu in dãy nghiệm thì nhớ truy vết ngược lại.' });
    }
    return steps;
  }

  // Greedy (L3.2)
  if (ch === 'L3.2') {
    steps.push({ title: 'Kiểm tra tiêu chí sắp xếp tham lam', detail: s.hasStdSort ? 'Kiểm tra lại hàm so sánh khi sắp xếp (ví dụ chọn hoạt động phải sắp theo thời điểm kết thúc tăng dần) và điều kiện chọn không chồng lấn.' : 'Các bài tham lam thường cần sắp xếp dữ liệu theo tiêu chí tối ưu trước khi duyệt chọn một lượt.' });
    return steps;
  }

  // Linked list / Stack / Queue / Tree
  if (ch === 'L4') {
    steps.push({ title: 'Kiểm tra con trỏ rỗng và cập nhật head/tail', detail: 'Luôn kiểm tra `head == nullptr` (danh sách rỗng) và trường hợp chỉ có 1 nút; gán `next` của nút mới trước khi đổi liên kết cũ để không mất phần sau danh sách.' });
  } else if (ch === 'L5') {
    steps.push({ title: 'Kiểm tra điều kiện rỗng trước pop/top', detail: 'Kiểm tra `!st.empty()` (hoặc `!q.empty()`) trước khi lấy phần tử; với biểu thức hậu tố lưu ý thứ tự toán hạng phải/trái khi thực hiện phép `-` và `/`.' });
  } else if (ch === 'L6') {
    steps.push({ title: 'Kiểm tra điều kiện dừng NULL và thứ tự duyệt cây', detail: 'Hàm đệ quy trên cây cần `if (!root) return;` ở đầu; với BST nhớ nhánh trái `< key`, nhánh phải `> key` và kiểm tra truyền con trỏ bằng tham chiếu `Node*&` khi chèn/xóa.' });
  }

  return steps;
}

/**
 * Generates contextual hints based directly on the learner's existing C++ code and failing tests.
 * Used when automatic minimal-patch repair cannot find a 1–2 edit fix, or on a failing sample run.
 */
export function analyzeCodeForHints(params: {
  code: string;
  results: TestResult[];
  exercise?: ExerciseItem | null;
  trace?: TraceEvent[];
}): CodeCompletionAdvice {
  const { code, results, exercise } = params;
  const s = inspectCode(code);
  const failing = easiestFailure(results);
  const pattern = failurePattern(results);
  const steps: CodeHintStep[] = [];

  // 1. Acknowledge what the learner already built so guidance feels anchored to their code.
  const built: string[] = [];
  if (s.hasInput) built.push('đọc dữ liệu đầu vào');
  if (s.arrayNames.length) built.push(`khai báo mảng/vector ${s.arrayNames.slice(0, 2).map(n => `\`${n}\``).join(', ')}`);
  if (s.functions.length) built.push(`tách hàm ${s.functions.slice(0, 2).map(n => `\`${n}()\``).join(', ')}`);
  if (s.loopDepth >= 2) built.push(`${s.loopDepth} vòng lặp lồng nhau`);
  else if (s.loopDepth === 1) built.push('vòng lặp duyệt dữ liệu');
  if (s.hasOutput) built.push('in kết quả');
  const alreadyHave = s.looksLikeDefaultSample && exercise
    ? 'Code hiện tại đang là đoạn bài mẫu mặc định, chưa viết theo yêu cầu của bài tập này.'
    : built.length
    ? `Dựa trên code hiện có của bạn (đã có ${built.join(', ')}), đây là các gợi ý để hoàn thành bài:`
    : 'Code của bạn mới ở khung ban đầu. Hãy hoàn thiện từng bước bên dưới:';

  // 2. Check missing I/O relative to the failing test.
  if (failing) {
    if (failing.input.trim() && !s.hasInput) {
      steps.push({
        title: 'Chưa đọc dữ liệu đầu vào (stdin)',
        detail: 'Test có dữ liệu nhập nhưng code chưa có `cin` / `getline`. Hãy đọc đúng theo mục Input của đề bài bên trên.',
      });
    }
    if (failing.expected.trim() && !s.hasOutput) {
      steps.push({
        title: 'Chưa in kết quả ra đầu ra (stdout)',
        detail: 'Code chưa có lệnh `cout` (hoặc `printf`). Hãy thêm lệnh in đáp án đúng định dạng mục Output.',
      });
    }

    // 3. Verdict-specific diagnostics tied to their code lines.
    if (failing.verdict === 'time_limit_exceeded') {
      if (s.recursive.length && !s.hasDpTable) {
        steps.push({
          title: `Hàm đệ quy \`${s.recursive[0]}()\` chạy quá thời gian`,
          detail: 'Kiểm tra hai khả năng: (1) thiếu hoặc sai điều kiện dừng (base case) làm đệ quy không dừng, hoặc (2) tính lặp lại bài toán con quá nhiều (cần lưu mảng nhớ / quy hoạch động).',
        });
      } else if (s.whileLines.length) {
        steps.push({
          title: `Kiểm tra điều kiện dừng vòng \`while\` (dòng ${s.whileLines[0]})`,
          detail: 'Vòng `while` có thể không tiến tới điều kiện dừng trên input này. Kiểm tra biến điều khiển (`i`, `j`, `low`, `high`, con trỏ...) có luôn thay đổi ở mọi nhánh bên trong không.',
          line: s.whileLines[0],
        });
      } else {
        steps.push({
          title: 'Thuật toán chạy quá lâu hoặc vòng lặp không dừng',
          detail: s.loopDepth >= 2
            ? `Code hiện có ${s.loopDepth} vòng lặp lồng nhau — kiểm tra cận vòng lặp và biến bước nhảy xem có tăng/giảm đúng chiều không.`
            : 'Kiểm tra điều kiện dừng của vòng lặp và thử chạy với input sai nhỏ nhất để xem biến lặp thay đổi ra sao.',
        });
      }
    } else if (failing.verdict === 'runtime_error') {
      const oobLine = s.cleanLines.findIndex(l => /for\s*\([^;]*;\s*\w+\s*<=\s*\w+\s*;/.test(l)) + 1;
      if (oobLine > 0 && s.arrayNames.length) {
        steps.push({
          title: `Nghi ngờ truy cập ngoài mảng ở dòng ${oobLine}`,
          detail: `Vòng lặp dùng \`<=\` trên mảng \`${s.arrayNames[0]}\` (chỉ số hợp lệ là \`0..n-1\`). Đổi thành \`<\` hoặc cấp phát dư kích thước nếu dùng chỉ số từ 1.`,
          line: oobLine,
        });
      } else if (s.hasPointer) {
        steps.push({
          title: 'Kiểm tra truy cập con trỏ rỗng (`nullptr`)',
          detail: 'Trước khi dùng `p->...`, hãy đảm bảo `p != nullptr` (đặc biệt khi danh sách/cây rỗng hoặc đã đi tới nút cuối).',
        });
      } else if (s.recursive.length) {
        steps.push({
          title: `Kiểm tra tràn ngăn xếp đệ quy ở \`${s.recursive[0]}()\``,
          detail: 'Nếu trường hợp dừng không bao phủ hết input (ví dụ `n == 0` hoặc `l >= r`), hàm tự gọi vô hạn dẫn đến crash.',
        });
      } else {
        steps.push({
          title: 'Chương trình dừng bất thường (Runtime Error)',
          detail: 'Kiểm tra 3 lỗi phổ biến: truy cập chỉ số âm hoặc `>= size()` (nhất là `a[j+1]`/`a[j-1]`), dùng `vector` khi chưa cấp phát kích thước (`vector<int> a(n)`), hoặc chia cho 0.',
        });
      }
    } else if (failing.verdict === 'wrong_answer') {
      const diff = firstDifference(failing.expected, failing.actual);
      if (diff.kind === 'empty' && s.hasOutput) {
        steps.push({
          title: 'Lệnh in không được chạy tới',
          detail: `Bạn đã viết lệnh in ở dòng ${s.coutLines[0]}, nhưng trên test này chương trình không in gì. Kiểm tra điều kiện \`if\` bao quanh lệnh in hoặc có \`return\` sớm không.`,
          line: s.coutLines[0],
        });
      } else if (diff.kind === 'steps') {
        steps.push({
          title: 'Đang in thừa các bước trung gian',
          detail: `Kết quả cuối cùng đã đúng, nhưng lệnh in (quanh dòng ${s.coutLines[0] ?? '?'}) chạy nhiều lần bên trong vòng lặp. Hãy đưa lệnh in ra ngoài để chỉ in kết quả cuối cùng một lần.`,
          line: s.coutLines[0],
        });
      } else if (diff.kind === 'prompt') {
        steps.push({
          title: 'In thừa lời nhắc nhập liệu',
          detail: `Xóa các dòng \`cout << "Nhap..."\` quanh dòng ${s.coutLines[0] ?? '?'}: máy chấm so khớp chính xác đầu ra theo đề, không có câu nhắc nhập.`,
          line: s.coutLines[0],
        });
      } else if (diff.kind === 'spacing' || diff.kind === 'letter-case') {
        steps.push({
          title: diff.kind === 'spacing' ? 'Sai dấu cách hoặc xuống dòng' : 'Sai chữ hoa / chữ thường',
          detail: diff.kind === 'spacing'
            ? `Giá trị tính toán đã đúng! Kiểm tra lại dấu cách \`" "\` và ký tự xuống dòng \`"\\n"\` ở lệnh \`cout\` (dòng ${s.coutLines[0] ?? '?'}).`
            : `Đáp án cần khớp chính xác chữ hoa/thường: mong đợi \`${diff.expected}\` nhưng bạn in \`${diff.actual}\`.`,
          line: s.coutLines[0],
        });
      } else if (isReverseOrder(failing.expected, failing.actual)) {
        steps.push({
          title: 'Thứ tự kết quả đang bị ngược',
          detail: s.compareLines.length
            ? `Dãy in ra đúng các phần tử nhưng ngược chiều tăng/giảm. Kiểm tra lại dấu \`<\` / \`>\` trong phép so sánh ở dòng ${s.compareLines[0]}.`
            : 'Dãy kết quả đang ngược chiều với đề bài. Kiểm tra lại dấu so sánh (`<` vs `>`) hoặc chiều duyệt vòng lặp in.',
          line: s.compareLines[0],
        });
      } else if (isSameMultisetDifferentOrder(failing.expected, failing.actual)) {
        steps.push({
          title: 'Đủ phần tử nhưng thứ tự chưa đúng hẳn',
          detail: s.forLines.length
            ? `Code đã giữ đủ các phần tử nhưng một vài vị trí chưa đúng. Kiểm tra cận vòng lặp (quanh dòng ${s.forLines[0]}) xem phần tử đầu hoặc cuối có bị bỏ qua không.`
            : 'Kiểm tra lại cận vòng lặp và điều kiện đổi chỗ/chèn để đảm bảo mọi phần tử đều được xử lý.',
          line: s.forLines[0],
        });
      } else if (diff.kind === 'missing' || diff.kind === 'extra') {
        steps.push({
          title: diff.kind === 'missing' ? 'Đầu ra bị thiếu phần tử' : 'Đầu ra bị thừa phần tử',
          detail: `Kiểm tra số lần lặp của vòng in (quanh dòng ${s.coutLines[0] ?? s.forLines[0] ?? '?'}) — rất dễ lệch 1 do dùng \`< n - 1\` thay vì \`< n\`, hoặc \`<= n\` khi mảng đánh chỉ số từ 0.`,
          line: s.coutLines[0] ?? s.forLines[0],
        });
      }

      // Overflow detection across all failing tests
      const hasBigExpected = results.some(r =>
        r.verdict !== 'accepted' && words(r.expected).some(w => /^-?\d+$/.test(w) && Math.abs(Number(w)) > 2_147_483_647)
      );
      if (hasBigExpected && !s.hasLongLong) {
        steps.push({
          title: 'Nguy cơ tràn kiểu `int`',
          detail: 'Đáp án trên test có số vượt quá 2,1 tỉ (`2^31 - 1`) trong khi code chưa dùng `long long`. Hãy đổi kiểu biến lưu tổng/kết quả sang `long long`.',
        });
      }

      // Floating-point truncation detection
      const hasDecimalExpected = results.some(r => r.verdict !== 'accepted' && /\d+\.\d+/.test(r.expected));
      if (hasDecimalExpected && !/\b(?:double|float)\b/.test(s.cleanText)) {
        steps.push({
          title: 'Phép chia số nguyên mất phần thập phân',
          detail: 'Đáp án có số thập phân nhưng code chưa dùng `double`. Hãy ép kiểu `(double)` trước khi chia.',
        });
      }
    }
  }

  // 4. Add exercise-specific completion roadmap grounded in their existing code (avoid duplicates).
  if (exercise && steps.length < 3) {
    for (const road of exerciseRoadmap(exercise, s)) {
      if (steps.length >= 4) break;
      if (!steps.some(st => st.title === road.title)) steps.push(road);
    }
  }

  // 5. Fallback if still empty: concrete trace-comparison tip.
  if (!steps.length && failing) {
    steps.push({
      title: 'Đối chiếu từng bước với test sai nhỏ nhất',
      detail: `Thử tính tay với Input của test sai nhỏ nhất bên trên và so với giá trị biến trong code của bạn (bạn có thể bấm "Trực quan test này" nếu muốn theo dõi từng dòng).`,
    });
  }

  return { alreadyHave, steps, pattern };
}
