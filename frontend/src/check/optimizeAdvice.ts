// Analyzes a passing C++ solution to report its current algorithm & Big-O complexity,
// recommend the best algorithm to optimize runtime and Big-O for this problem, and
// suggest concrete C++ runtime/memory improvements directly from the learner's code.
import type { ExerciseItem } from '../data/exercises.ts';
import type { TraceEvent } from '../engine/types.ts';
import { stripComment } from '../engine/lineFocus.ts';
import { recursiveFunctions } from '../engine/insight.ts';
import { loopShape } from '../tutor/analysis.ts';
import type { TestResult } from './repair.ts';

export interface AlgorithmProfile {
  name: string;
  time: string;
  space: string;
  /** Rough asymptotic tier for comparison: 0=O(1), 1=O(log n), 2=O(sqrt n), 3=O(n), 4=O(n log n), 5=O(n^2), 6=O(n^3), 7=exp */
  tier: number;
}

export interface OptimizationTarget {
  algorithm: string;
  time: string;
  space: string;
  why: string;
  extraOption?: string;
  exerciseNote?: string;
}

export interface RuntimeTip {
  title: string;
  detail: string;
}

export interface OptimizationAdvice {
  current: AlgorithmProfile;
  isOptimalBigO: boolean;
  optimal: OptimizationTarget;
  runtimeTips: RuntimeTip[];
  stats: {
    avgMs?: number;
    maxMs?: number;
    steps?: number;
  };
}

const stripStrings = (line: string) => line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');

function cleanCode(code: string): string {
  return code.split(/\r?\n/).map(l => stripStrings(stripComment(l))).join('\n');
}

function countSelfCalls(code: string, fn: string): number {
  const m = new RegExp(`\\b${fn}\\s*\\([^;{}()]*\\)\\s*\\{`).exec(code);
  if (!m) return 0;
  let depth = 0, i = m.index + m[0].length - 1;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}' && --depth === 0) break;
  }
  const body = code.slice(m.index + m[0].length, i);
  return (body.match(new RegExp(`\\b${fn}\\s*\\(`, 'g')) ?? []).length;
}

/** Detects the learner's current algorithm and estimates Time & Space Big-O from their C++ code. */
export function detectCurrentProfile(code: string, exercise?: ExerciseItem | null): AlgorithmProfile {
  const text = cleanCode(code);
  const flat = text.replace(/\s+/g, ' ');
  const shape = loopShape(code);
  const recFns = [...recursiveFunctions(code)];
  const hasRec = recFns.length > 0;
  const maxSelfCalls = recFns.reduce((m, fn) => Math.max(m, countSelfCalls(text, fn)), 0);
  const hasMemo = /\b(?:memo|dp|cache|vis|f)\s*\[/.test(text);
  const has2DTable = /\b(?:vector\s*<\s*vector|\w+\s*\[[^\]]+\]\s*\[[^\]]+\])/.test(text);
  const has1DArray = /\bvector\s*<|\b(?:int|long\s+long|double|bool|string)\s+\w+\s*\[/.test(text);
  const hasStdSort = /\b(?:std::)?(?:stable_)?sort\s*\(/.test(flat);
  const hasLowerUpper = /\b(?:lower_bound|upper_bound|binary_search)\s*\(/.test(flat);
  const hasManualBinSearch = /\bmid\s*=\s*(?:\(\s*\w+\s*\+\s*\w+\s*\)\s*(?:\/\s*2|>>\s*1)|\w+\s*\+\s*\(\s*\w+\s*-\s*\w+\s*\)\s*(?:\/\s*2|>>\s*1))/.test(flat);
  const hasBitset = /\bbitset\s*</.test(flat);
  const hasUnordered = /\bunordered_(?:map|set)\s*</.test(flat);
  const hasOrderedMapSet = /\b(?:std::)?(?:map|set|multiset)\s*</.test(flat);
  const hasPriorityQueue = /\bpriority_queue\s*</.test(flat);
  const hasStack = /\bstack\s*</.test(flat);
  const hasQueue = /\bqueue\s*</.test(flat);
  const hasBacktrack = hasRec && (/\bpop_back\s*\(/.test(flat) || /\b(?:used|visited|seen|col)\s*\[[^\]]+\]\s*=\s*(?:false|0)\b/.test(flat));
  const id = exercise?.id ?? '';

  // 1. GCD specific detection (L2-01)
  if (id === 'L2-01' || /\bgcd\w*\s*\(/i.test(flat)) {
    if (/\b(?:std::)?gcd\s*\(|%/.test(flat)) {
      return { name: 'Euclid (phép chia dư)', time: 'O(log min(a, b))', space: hasRec ? 'O(log min(a, b)) stack' : 'O(1)', tier: 1 };
    }
    if (hasRec && /-\s*\w+/.test(flat)) {
      return { name: 'Đệ quy Euclid bằng phép trừ', time: 'O(max(a, b))', space: 'O(max(a, b)) stack', tier: 3 };
    }
  }

  // 2. Fibonacci specific detection (L2-03, L3.1-03)
  if (id === 'L2-03' || id === 'L3.1-03') {
    if (hasRec && maxSelfCalls >= 2 && !hasMemo) {
      return { name: 'Đệ quy thuần (lặp bài toán con)', time: 'O(2ⁿ)', space: 'O(n) stack', tier: 7 };
    }
    if (/\b(?:pow|mat|matrix|doubl)/i.test(flat) && shape.halving) {
      return { name: 'Lũy thừa ma trận / Fast Doubling', time: 'O(log n)', space: 'O(1)', tier: 1 };
    }
    if (hasMemo) {
      return { name: hasRec ? 'Đệ quy có nhớ (Top-Down DP)' : 'Quy hoạch động lưu bảng', time: 'O(n)', space: 'O(n)', tier: 3 };
    }
    if (shape.depth === 1) {
      return { name: 'Quy hoạch động luân phiên (2 biến)', time: 'O(n)', space: 'O(1)', tier: 3 };
    }
  }

  // 3. LIS specific detection (L3.1-04, L3.1-07, L3.1-08)
  if (['L3.1-04', 'L3.1-07', 'L3.1-08'].includes(id)) {
    if (hasLowerUpper || (shape.depth >= 1 && hasManualBinSearch)) {
      return { name: 'Patience Sorting + Tìm kiếm nhị phân', time: 'O(n log n)', space: 'O(n)', tier: 4 };
    }
    if (shape.depth >= 2) {
      return { name: 'Quy hoạch động cơ bản (2 vòng lặp)', time: 'O(n²)', space: has2DTable ? 'O(n²)' : 'O(n)', tier: 5 };
    }
  }

  // 4. Sorting algorithms
  if (/\bpivot\b/i.test(flat) && (hasRec || hasStack)) {
    const fixedFirstOrLast = /pivot\s*=\s*\w+\s*\[\s*(?:l|low|left|r|high|right)\s*\]/.test(flat) && !/\b(?:rand|mt19937|uniform_int_distribution)\b/.test(flat);
    return {
      name: fixedFirstOrLast ? 'Quick Sort (pivot cố định đầu/cuối)' : 'Quick Sort',
      time: fixedFirstOrLast ? 'O(n log n) TB / O(n²) xấu nhất' : 'O(n log n) trung bình',
      space: 'O(log n) trung bình',
      tier: fixedFirstOrLast ? 4.5 : 4,
    };
  }
  if ((hasRec && /\bmerge/i.test(flat)) || (hasRec && maxSelfCalls >= 2 && /\/\s*2|>>\s*1/.test(flat) && /while\s*\([^)]*&&/.test(flat))) {
    return { name: 'Merge Sort (Sắp xếp trộn)', time: 'O(n log n)', space: 'O(n) phụ', tier: 4 };
  }
  if (/\b(?:heapify|sift)\b/i.test(flat) || (/\b2\s*\*\s*\w+\s*\+\s*1\b/.test(flat) && shape.depth >= 2)) {
    return { name: 'Heap Sort (Sắp xếp vun đống)', time: 'O(n log n)', space: 'O(1) phụ', tier: 4 };
  }
  if (hasStdSort) {
    return {
      name: shape.depth >= 2 ? 'Sắp xếp + vòng lặp lồng nhau' : 'std::sort (Introsort)',
      time: shape.depth >= 2 ? `O(n${shape.depth === 2 ? '²' : `^${shape.depth}`})` : 'O(n log n)',
      space: has1DArray ? 'O(n)' : 'O(log n)',
      tier: shape.depth >= 2 ? 5 : 4,
    };
  }
  if (shape.depth >= 2 && /(\w+)\s*\[\s*(\w+)\s*\]\s*[<>]\s*\1\s*\[\s*\2\s*[+-]\s*1\s*\]/.test(flat)) {
    const earlyExit = /\b(?:swapped|changed|ok|flag)\b/.test(flat) && /\bbreak\b/.test(flat);
    return {
      name: earlyExit ? 'Bubble Sort (có dừng sớm)' : 'Bubble Sort (Sắp xếp nổi bọt)',
      time: earlyExit ? 'O(n²) xấu nhất / O(n) tốt nhất' : 'O(n²)',
      space: 'O(1) phụ',
      tier: 5,
    };
  }
  if (shape.depth >= 2 && /while\s*\([^)]*>=\s*0[^)]*\)/.test(flat) && /\[\s*\w+\s*\+\s*1\s*\]\s*=\s*\w+\s*\[\s*\w+\s*\]/.test(flat)) {
    return { name: 'Insertion Sort (Chèn trực tiếp)', time: 'O(n²) xấu nhất / O(n) gần sắp', space: 'O(1) phụ', tier: 5 };
  }
  if (shape.depth >= 2 && /\bmin\w*\s*=\s*\w+\s*;/.test(flat) && /\bswap\s*\(/.test(flat)) {
    return { name: 'Selection Sort (Chọn trực tiếp)', time: 'O(n²)', space: 'O(1) phụ', tier: 5 };
  }
  if (shape.depth >= 2 && /(\w+)\s*\[\s*(\w+)\s*\]\s*[<>]\s*\1\s*\[\s*(\w+)\s*\]/.test(flat) && /\bswap\s*\(|\b(?:tmp|temp)\s*=/.test(flat)) {
    return { name: 'Interchange Sort (Đổi chỗ trực tiếp)', time: 'O(n²)', space: 'O(1) phụ', tier: 5 };
  }

  // 5. Binary Search / Search / Hash / Tree / DP / Backtracking / Generic loops
  if ((hasManualBinSearch || hasLowerUpper) && shape.depth <= 1 && !hasRec) {
    return { name: 'Tìm kiếm nhị phân (Binary Search)', time: 'O(log n)', space: 'O(1) phụ', tier: 1 };
  }
  if (hasLowerUpper && shape.depth >= 1) {
    return { name: 'Duyệt kết hợp tìm kiếm nhị phân', time: 'O(n log n)', space: has1DArray ? 'O(n)' : 'O(1)', tier: 4 };
  }
  if (hasBitset) {
    return { name: 'Quy hoạch động tối ưu bằng Bitset', time: 'O(n·S / 64)', space: 'O(S / 8) byte', tier: 3.5 };
  }
  if (hasBacktrack) {
    return { name: 'Quay lui (Backtracking)', time: 'O(2ⁿ) hoặc O(n!)', space: 'O(n) stack', tier: 7 };
  }
  if (hasRec && hasMemo) {
    return { name: 'Quy hoạch động Top-Down (có nhớ)', time: has2DTable ? 'O(n·m)' : 'O(n)', space: has2DTable ? 'O(n·m)' : 'O(n)', tier: has2DTable ? 5 : 3 };
  }
  if (hasRec && maxSelfCalls >= 2) {
    return { name: 'Đệ quy phân nhánh (không nhớ)', time: 'O(2ⁿ)', space: 'O(n) stack', tier: 7 };
  }
  if (hasMemo && shape.depth >= 2) {
    return {
      name: has2DTable ? 'Quy hoạch động bảng 2 chiều' : 'Quy hoạch động mảng 1 chiều',
      time: 'O(n·m) / O(n²)',
      space: has2DTable ? 'O(n·m)' : 'O(m) / O(n)',
      tier: 5,
    };
  }
  if (hasPriorityQueue) {
    return { name: 'Hàng đợi ưu tiên (Heap / priority_queue)', time: 'O(n log n)', space: 'O(n)', tier: 4 };
  }
  if (hasUnordered) {
    return { name: 'Bảng băm (unordered_map / unordered_set)', time: 'O(n) trung bình (tra cứu O(1))', space: 'O(n)', tier: 3 };
  }
  if (hasOrderedMapSet) {
    return { name: 'Cây tìm kiếm cân bằng (std::map / std::set)', time: 'O(n log n)', space: 'O(n)', tier: 4 };
  }
  if (hasQueue && shape.depth >= 1) {
    return { name: 'Duyệt theo hàng đợi (Queue / BFS)', time: 'O(V + E) / O(n)', space: 'O(n)', tier: 3 };
  }
  if (hasStack && shape.depth >= 1) {
    return { name: 'Ngăn xếp (Stack)', time: 'O(n)', space: 'O(n)', tier: 3 };
  }
  if (hasRec) {
    return { name: 'Đệ quy tuyến tính', time: shape.halving ? 'O(log n)' : 'O(n)', space: shape.halving ? 'O(log n) stack' : 'O(n) stack', tier: shape.halving ? 1 : 3 };
  }
  if (shape.depth >= 3) {
    return { name: `${shape.depth} vòng lặp lồng nhau`, time: `O(n^${shape.depth})`, space: has2DTable ? 'O(n²)' : has1DArray ? 'O(n)' : 'O(1)', tier: 6 };
  }
  if (shape.depth === 2) {
    return { name: 'Hai vòng lặp lồng nhau', time: 'O(n²)', space: has2DTable ? 'O(n²)' : has1DArray ? 'O(n)' : 'O(1)', tier: 5 };
  }
  if (shape.depth === 1) {
    return { name: 'Duyệt tuyến tính (1 vòng lặp)', time: 'O(n)', space: has1DArray ? 'O(n)' : 'O(1)', tier: 3 };
  }
  return { name: 'Tính toán trực tiếp (không vòng lặp)', time: 'O(1)', space: 'O(1)', tier: 0 };
}

interface OptimalSpec {
  target: OptimizationTarget;
  /** Minimum tier considered already Big-O optimal for this problem. */
  optimalTier: number;
}

function optimalSpecFor(exercise: ExerciseItem | null | undefined, current: AlgorithmProfile): OptimalSpec {
  const id = exercise?.id ?? '';
  const ch = exercise?.chapter ?? '';

  // Sorting exercises (L1-01, L5-04, L7, L8 sorting)
  if (id === 'L1-01' || id === 'L5-04' || ch === 'L7' || ['L8-02', 'L8-03', 'L8-04', 'L8-05', 'L8-07', 'L8-08', 'L8-09', 'L8-10'].includes(id)) {
    const isBasicSort = ['L1-01', 'L7-01', 'L7-02', 'L7-03', 'L7-04', 'L7-05', 'L7-06', 'L7-07', 'L7-08', 'L7-09'].includes(id);
    return {
      optimalTier: 4,
      target: {
        algorithm: 'Introsort (std::sort) / Merge Sort / Heap Sort',
        time: 'O(n log n)',
        space: 'O(log n) tại chỗ (Introsort) hoặc O(1) (Heap Sort)',
        why: 'Mọi thuật toán sắp xếp dựa trên so sánh có cận dưới lý thuyết là Ω(n log n). So với O(n²), với n = 100.000, O(n log n) giảm từ ~5×10⁹ xuống ~1,7×10⁶ phép so sánh (nhanh hơn hàng nghìn lần). `std::sort` kết hợp Quick Sort + Heap Sort (tránh xấu nhất O(n²)) + Insertion Sort cho đoạn nhỏ (tối ưu CPU cache).',
        extraOption: 'Nếu dữ liệu là số nguyên có miền giá trị nhỏ K (hoặc cố định số chữ số), Counting Sort / Radix Sort đạt tuyến tính O(n + K) hoặc O(d·n).',
        exerciseNote: isBasicSort
          ? 'Bài tập này giúp bạn hiểu cơ chế sắp xếp cơ bản; khi gặp n lớn (> 10⁴) trong bài thi hoặc thực tế, hãy dùng `std::sort`, Merge Sort hoặc Quick Sort cải tiến.'
          : undefined,
      },
    };
  }

  // Matrix multiplication (L1-02)
  if (id === 'L1-02') {
    return {
      optimalTier: 6,
      target: {
        algorithm: 'Nhân ma trận thứ tự i-k-j (tối ưu Cache) / Strassen',
        time: 'O(n³) thực tế nhanh hơn 3–5× (hoặc O(n^2.807) với Strassen)',
        space: 'O(n²)',
        why: 'Đổi thứ tự vòng lặp từ `i-j-k` sang `i-k-j` giúp truy cập `B[k][j]` và `R[i][j]` liên tiếp trong bộ nhớ (cache-friendly), giảm cache miss rất mạnh. Với ma trận cực lớn (n > 512), thuật toán Strassen chia để trị giảm xuống O(n^2.807).',
      },
    };
  }

  // GCD (L2-01)
  if (id === 'L2-01') {
    return {
      optimalTier: 1,
      target: {
        algorithm: 'Thuật toán Euclid dùng phép chia dư (vòng lặp) / std::gcd',
        time: 'O(log min(a, b))',
        space: 'O(1)',
        why: 'Đệ quy trừ `gcd(a - b, b)` tốn O(max(a, b)) bước (ví dụ `a = 10⁹, b = 1` sẽ lặp 1 tỉ lần và tràn stack). Đổi sang phép chia dư `while (b) { a %= b; swap(a, b); }` giảm xuống tối đa ~45 bước ngay cả với số 10⁹.',
        exerciseNote: 'Đề yêu cầu đệ quy trừ để minh họa ý tưởng; thực tế luôn dùng Euclid chia dư hoặc `std::gcd(a, b)`.',
      },
    };
  }

  // Factorial (L2-02)
  if (id === 'L2-02') {
    return {
      optimalTier: 3,
      target: {
        algorithm: 'Vòng lặp tích lũy (Iterative) — hoặc bảng tra sẵn nếu n ≤ 20',
        time: 'O(n) (O(1) nếu tiền tính bảng 0!..20!)',
        space: 'O(1)',
        why: 'Khử đệ quy bằng một vòng `for` tránh chi phí gọi hàm và đưa bộ nhớ stack từ O(n) xuống O(1).',
      },
    };
  }

  // Fibonacci (L2-03, L3.1-03)
  if (id === 'L2-03' || id === 'L3.1-03') {
    return {
      optimalTier: 1,
      target: {
        algorithm: 'Quy hoạch động 2 biến (O(n)) hoặc Nhân ma trận / Fast Doubling (O(log n))',
        time: 'O(log n) tối ưu nhất (hoặc O(n) với 2 biến luân phiên)',
        space: 'O(1)',
        why: 'Đệ quy thuần O(2ⁿ) tính lặp cùng một giá trị F(k) hàng triệu lần. Lưu 2 biến `a, b` giảm ngay xuống O(n) thời gian và O(1) bộ nhớ; nếu cần tính F(n) với n rất lớn (modulo), kỹ thuật Fast Doubling / lũy thừa ma trận 2×2 đạt O(log n).',
      },
    };
  }

  // N-Queens (L2-09)
  if (id === 'L2-09') {
    return {
      optimalTier: 7,
      target: {
        algorithm: 'Quay lui dùng Bitmask (cột + 2 đường chéo)',
        time: 'O(n!) nhưng giảm hệ số hằng gấp 10–20×',
        space: 'O(n)',
        why: 'Thay vì duyệt vòng lặp O(r) để kiểm tra các quân hậu trước đó, đánh dấu `col`, `diag1[r+c]`, `diag2[r-c+n]` (hoặc 3 biến bitmask nguyên) cho phép kiểm tra xung đột trong O(1) và nhảy thẳng tới các bit hợp lệ bằng `lowbit = avail & -avail`.',
      },
    };
  }

  // Subset sum (L2-10) & Equal partition (L2-12)
  if (id === 'L2-12') {
    return {
      optimalTier: 3.5,
      target: {
        algorithm: 'Quy hoạch động 1 chiều tối ưu bằng std::bitset',
        time: 'O(n · S / 64)',
        space: 'O(S / 8) byte',
        why: 'Thay vì sinh tập con bằng quay lui hay `std::set` (O(2ⁿ)), dùng `bitset<MAXS> dp; dp[0] = 1; dp |= (dp << x);` xử lý 64 tổng song song trong 1 lệnh CPU, giảm runtime hàng trăm lần!',
      },
    };
  }
  if (id === 'L2-10') {
    return {
      optimalTier: 4,
      target: {
        algorithm: 'Quay lui cắt nhánh (Sort + Suffix Sum) hoặc Meet-in-the-Middle',
        time: 'O(2^(n/2) · n) nếu đếm/tìm một nghiệm (thay vì O(2ⁿ))',
        space: 'O(2^(n/2))',
        why: 'Khi chỉ cần liệt kê, sắp xếp dãy và cắt nhánh sớm khi `sum > M` (với số dương) hoặc `sum + suffix[i] < M` loại bỏ phần lớn nhánh vô ích. Nếu chỉ cần đếm/kiểm tra tồn tại với n ≤ 40, Meet-in-the-Middle chia đôi dãy giảm độ phức tạp từ 2⁴⁰ xuống 2²⁰.',
      },
    };
  }

  // Maze (L2-13)
  if (id === 'L2-13') {
    return {
      optimalTier: 3,
      target: {
        algorithm: 'BFS (Hàng đợi) nếu cần đường ngắn nhất / DFS O(n²) cho một đường bất kỳ',
        time: 'O(n²) — tối ưu (mỗi ô thăm tối đa 1 lần)',
        space: 'O(n²)',
        why: 'Đánh dấu ô đã thăm giúp mỗi ô chỉ được xét tối đa một lần nên đạt O(n²). Dùng BFS với `queue` sẽ đảm bảo tìm ra đường đi ngắn nhất và tránh nguy cơ tràn stack đệ quy khi n lớn.',
      },
    };
  }

  // LIS family (L3.1-04, L3.1-07, L3.1-08)
  if (['L3.1-04', 'L3.1-07', 'L3.1-08'].includes(id)) {
    return {
      optimalTier: 4,
      target: {
        algorithm: 'Patience Sorting + Tìm kiếm nhị phân (std::lower_bound / upper_bound)',
        time: 'O(n log n)',
        space: 'O(n)',
        why: 'Giữ mảng `tails[k]` là phần tử kết thúc nhỏ nhất có thể của dãy con tăng độ dài `k+1`. Vì `tails` luôn tăng dần, mỗi phần tử mới chỉ cần tìm vị trí bằng `lower_bound` trong O(log n) thay vì duyệt lại toàn bộ `j < i` tốn O(n²). Vẫn truy vết được dãy con bằng mảng `parent` + `tailIdx` trong O(n).',
      },
    };
  }

  // Knapsack 0/1 (L3.1-05, L3.2-05)
  if (id === 'L3.1-05' || id === 'L3.2-05') {
    return {
      optimalTier: 5,
      target: {
        algorithm: 'Quy hoạch động (mảng 1 chiều duyệt ngược nếu không cần truy vết)',
        time: 'O(n · M)',
        space: 'O(M) (khi chỉ tính tổng lớn nhất) hoặc O(n · M) khi truy vết',
        why: 'Bài toán Ba lô 0/1 là NP-hard nên O(n·M) là tối ưu theo giả đa thức. Khi chỉ cần giá trị tối ưu, duyệt ngược `c = M` về `w[i]` trên mảng 1 chiều `dp[c]` giảm bộ nhớ từ O(n·M) xuống O(M) và cải thiện cache locality đáng kể.',
      },
    };
  }

  // LCS (L3.1-06, L3.1-10)
  if (id === 'L3.1-06' || id === 'L3.1-10') {
    return {
      optimalTier: 5,
      target: {
        algorithm: 'Quy hoạch động O(m·n) (tối ưu bộ nhớ O(min(m, n)) với 2 hàng lăn / Hirschberg)',
        time: 'O(m · n)',
        space: 'O(min(m, n)) nếu chỉ cần độ dài (hoặc O(m·n) để truy vết trực tiếp)',
        why: 'Mỗi hàng `dp[i]` chỉ phụ thuộc hàng `dp[i-1]`, nên khi chỉ cần độ dài có thể giảm bộ nhớ từ O(m·n) xuống O(min(m, n)). Với trường hợp đặc biệt hai hoán vị, quy về LIS giúp đạt O(n log n).',
      },
    };
  }

  // Integer partition counting (L3.1-01, L3.1-02)
  if (id === 'L3.1-01' || id === 'L3.1-02') {
    return {
      optimalTier: 5,
      target: {
        algorithm: 'Quy hoạch động 1 chiều Bottom-Up (hoặc Định lý Ngũ giác Euler)',
        time: 'O(n²) (hoặc O(n√n) với Định lý Ngũ giác Euler)',
        space: 'O(n)',
        why: 'Chuyển từ bảng 2D `f[m][v]` (O(n²) bộ nhớ) sang mảng 1 chiều `dp[sum] += dp[sum - part]` giữ nguyên O(n²) thời gian nhưng giảm bộ nhớ xuống O(n) và nhanh hơn hẳn do bỏ đệ quy. Với n cực lớn, Định lý Ngũ giác Euler giảm xuống O(n√n).',
      },
    };
  }

  // Greedy (L3.2)
  if (ch === 'L3.2') {
    return {
      optimalTier: 4,
      target: {
        algorithm: id === 'L3.2-01' || id === 'L3.2-04'
          ? 'Tham lam sắp xếp theo thời điểm kết thúc (`std::sort`)'
          : 'Tham lam O(n log n) hoặc Quy hoạch động O(n·S) với hệ mệnh giá tổng quát',
        time: id === 'L3.2-01' || id === 'L3.2-04' ? 'O(n log n)' : 'O(n log n) / O(n·S)',
        space: 'O(n)',
        why: 'Sắp xếp một lần theo tiêu chí tham lam rồi duyệt tuyến tính một lượt là tối ưu. Lưu ý với bài đổi tiền hệ xu bất thường (có xu 400 hoặc số lượng hữu hạn), Quy hoạch động O(n·S) mới đảm bảo nghiệm tối ưu toàn cục.',
      },
    };
  }

  // Linear search (L9-02, L9-03)
  if (id === 'L9-02' || id === 'L9-03') {
    return {
      optimalTier: 1,
      target: {
        algorithm: 'Tìm kiếm nhị phân (nếu dãy đã sắp) hoặc Bảng băm `unordered_map` (nhiều truy vấn)',
        time: 'O(log n) với Binary Search · O(1) trung bình với Hash Table',
        space: 'O(1) (Binary Search) · O(n) (Hash Table)',
        why: 'Trên mảng chưa sắp và chỉ tìm 1 lần, O(n) là tối ưu bắt buộc (phải xem hết dữ liệu). Nhưng nếu mảng đã sắp xếp, dùng Binary Search giảm từ O(n) xuống O(log n); nếu có Q truy vấn tìm kiếm liên tiếp, xây `unordered_map` một lần trong O(n) rồi mỗi truy vấn chỉ tốn O(1) trung bình.',
      },
    };
  }

  // Find max (L9-04)
  if (id === 'L9-04') {
    return {
      optimalTier: 3,
      target: {
        algorithm: 'Duyệt một lượt trực tiếp (Streaming One-Pass)',
        time: 'O(n) — tối ưu lý thuyết',
        space: 'O(1) nếu vừa đọc `cin` vừa cập nhật max',
        why: 'Bắt buộc phải đọc mọi phần tử ít nhất một lần nên O(n) là cận dưới tuyệt đối. Bạn có thể tối ưu bộ nhớ từ O(n) xuống O(1) bằng cách vừa đọc từng phần tử vừa cập nhật `bestVal` và `bestIdx` mà không cần lưu cả mảng.',
      },
    };
  }

  // Binary search & egg drop (L9-06..L9-10)
  if (['L9-06', 'L9-07', 'L9-08', 'L9-09', 'L9-10'].includes(id)) {
    return {
      optimalTier: 1,
      target: {
        algorithm: 'Tìm kiếm nhị phân bằng vòng lặp (Iterative Binary Search)',
        time: 'O(log n) — tối ưu',
        space: 'O(1) phụ',
        why: 'Mỗi bước loại bỏ một nửa không gian tìm kiếm nên O(log n) là tối ưu cho dữ liệu có thứ tự (với 1 triệu phần tử chỉ tốn tối đa ~20 bước). Viết bằng vòng `while` đạt O(1) bộ nhớ phụ và tránh chi phí gọi hàm đệ quy.',
      },
    };
  }

  // Egg drop 1 egg / 2 eggs (L9-01, L9-05)
  if (id === 'L9-05') {
    return {
      optimalTier: 2,
      target: {
        algorithm: 'Công thức tam giác đóng `ceil((-1 + sqrt(1 + 8N)) / 2)`',
        time: 'O(1) tìm số lần thử · O(√N) in các tầng',
        space: 'O(1)',
        why: 'Số lần thử tối ưu với 2 quả trứng là nghiệm nhỏ nhất t của `t(t+1)/2 ≥ N`, tính trực tiếp trong O(1) thay vì quy hoạch động O(N²).',
      },
    };
  }

  // Roman to int (L9-11)
  if (id === 'L9-11') {
    return {
      optimalTier: 3,
      target: {
        algorithm: 'Duyệt một lượt dùng bảng tra ASCII / `switch`',
        time: 'O(|s|) — tối ưu',
        space: 'O(1)',
        why: 'Dùng hàm `switch (c)` hoặc mảng cố định `val[128]` thay cho `std::map<char, int>` loại bỏ hoàn toàn chi phí tra cây O(log K) và cấp phát động trên heap.',
      },
    };
  }

  // Hash table (L9-12, L9-13)
  if (id === 'L9-12' || id === 'L9-13') {
    return {
      optimalTier: 3,
      target: {
        algorithm: 'Bảng băm (Hash Table) với hàm băm phân bố đều & kích thước nguyên tố',
        time: 'O(1) trung bình mỗi thao tác put/get',
        space: 'O(n + B)',
        why: 'Trong thực tế, dùng hàm băm đa thức (như `h = h * 31 + c`) và số ngăn là số nguyên tố (tự động rehash khi hệ số tải > 0.75) giúp giảm va chạm mạnh hơn nhiều so với cộng mã ASCII thuần túy.',
      },
    };
  }

  // BST (L6)
  if (ch === 'L6') {
    return {
      optimalTier: 4,
      target: {
        algorithm: 'Cây cân bằng tự động (AVL / Red-Black Tree / `std::set`)',
        time: 'O(log n) đảm bảo cho tìm/chèn/xóa (O(n) duyệt toàn cây)',
        space: 'O(n)',
        why: 'BST thường có thể bị lệch thành danh sách liên kết (O(n) mỗi thao tác) nếu chèn dữ liệu tăng/giảm dần. Cây cân bằng AVL hoặc Red-Black Tree (`std::set`/`std::map`) giữ chiều cao luôn O(log n) trong mọi trường hợp.',
      },
    };
  }

  // Linked List / Stack / Queue (L4, L5)
  if (ch === 'L4' || ch === 'L5') {
    return {
      optimalTier: 3,
      target: {
        algorithm: ch === 'L4'
          ? 'DSLK giữ cả `pHead` & `pTail` (hoặc `std::vector` / `std::deque` nếu cần cache tốt)'
          : 'Stack / Queue trên mảng động liên tiếp (`std::vector` / mảng vòng)',
        time: 'O(1) cho push/pop/chèn đầu-cuối',
        space: 'O(n)',
        why: ch === 'L4'
          ? 'Giữ con trỏ `pTail` giúp chèn cuối chỉ mất O(1) thay vì duyệt O(n). Nếu bài toán chủ yếu truy cập theo chỉ số hoặc duyệt liên tục, `std::vector` nhanh hơn DSLK đáng kể nhờ bộ nhớ liên tiếp (CPU cache).'
          : 'Cài Stack/Queue trên mảng vòng hoặc `std::vector` có cùng Big-O O(1) nhưng tránh chi phí `new`/`delete` từng nút và tận dụng tốt CPU cache.',
      },
    };
  }

  // General fallback based on current detected code complexity (great for free code too!)
  if (current.tier >= 7) {
    return {
      optimalTier: 4,
      target: {
        algorithm: 'Quy hoạch động (Memoization / Bottom-Up) hoặc Cắt nhánh (Branch & Bound)',
        time: 'Giảm từ hàm mũ O(2ⁿ) xuống đa thức (O(n), O(n·W), O(n²)) nếu bài toán con lặp lại',
        space: 'O(số trạng thái)',
        why: 'Thuật toán hàm mũ tăng cực nhanh (n = 30 đã ~1 tỉ phép tính). Hãy kiểm tra xem có bài toán con trùng lặp để áp dụng Quy hoạch động, hoặc thêm điều kiện cắt nhánh sớm.',
      },
    };
  }
  if (current.tier >= 5) {
    return {
      optimalTier: 4,
      target: {
        algorithm: 'Chia để trị (`std::sort` / Binary Search), Hai con trỏ, hoặc Bảng băm (`unordered_map`)',
        time: 'O(n log n) hoặc O(n)',
        space: 'O(n)',
        why: 'Hai vòng lặp lồng nhau O(n²) sẽ quá thời gian khi n ≥ 10⁵. Tùy bài toán, hãy thử: (1) sắp xếp O(n log n) rồi dùng hai con trỏ / tìm kiếm nhị phân, hoặc (2) dùng `unordered_map` / mảng tổng tiền tố (prefix sum) để bỏ vòng lặp trong, đưa về O(n).',
      },
    };
  }
  if (current.tier === 4.5) {
    return {
      optimalTier: 4,
      target: {
        algorithm: 'Quick Sort pivot ngẫu nhiên / Introsort (`std::sort`) / Merge Sort',
        time: 'O(n log n) ổn định ngay cả trường hợp xấu',
        space: 'O(log n)',
        why: 'Chọn pivot cố định ở đầu/cuối dễ rơi vào trường hợp xấu O(n²) khi mảng đã sắp xếp. Đổi sang pivot ngẫu nhiên, median-of-3 hoặc `std::sort` sẽ khắc phục hoàn toàn.',
      },
    };
  }
  return {
    optimalTier: current.tier,
    target: {
      algorithm: current.name,
      time: current.time,
      space: current.space,
      why: 'Thuật toán hiện tại đã có độ phức tạp Big-O tốt cho bài toán này. Tập trung vào các mẹo tối ưu runtime C++ bên dưới (nếu có) để chạy nhanh hơn trên dữ liệu lớn.',
    },
  };
}

/** Scans the learner's exact C++ code for concrete runtime & memory micro-optimizations. */
function collectRuntimeTips(code: string, exercise: ExerciseItem | null | undefined, current: AlgorithmProfile): RuntimeTip[] {
  const text = cleanCode(code);
  const flat = text.replace(/\s+/g, ' ');
  const tips: RuntimeTip[] = [];
  const id = exercise?.id ?? '';

  // 1. std::endl flushes buffer every time
  if (/\b(?:std::)?endl\b/.test(flat)) {
    tips.push({
      title: 'Thay `endl` bằng `"\\n"`',
      detail: '`endl` ép xả bộ đệm (flush) sau mỗi lần in, chậm hơn `"\\n"` nhiều lần khi in hàng nghìn dòng.',
    });
  }

  // 2. Fast I/O missing when reading cin
  if (/\bcin\s*>>/.test(flat) && !/sync_with_stdio\s*\(\s*false\s*\)/.test(flat)) {
    tips.push({
      title: 'Bật Fast I/O cho `cin`/`cout` khi n lớn',
      detail: 'Thêm `ios::sync_with_stdio(false); cin.tie(nullptr);` ở đầu `main()` giúp tăng tốc đọc/ghi C++ gấp 3–5× trên test lớn (n ≥ 10⁵).',
    });
  }

  // 3. Passing vector/string by value in helper functions
  const passByValue = /\b(?:void|int|long\s+long|bool|double|string)\s+(?!main\b)([A-Za-z_]\w*)\s*\([^)]*\b(vector\s*<[^>]+>|string)\s+([A-Za-z_]\w*)/.exec(flat);
  if (passByValue && !/const\s+(?:vector\s*<[^>]+>|string)\s*&/.test(passByValue[0])) {
    tips.push({
      title: `Truyền \`${passByValue[3]}\` bằng tham chiếu (\`const &\`) trong hàm \`${passByValue[1]}()\``,
      detail: `Hiện hàm đang sao chép toàn bộ \`${passByValue[2]}\` mỗi lần gọi (tốn O(n) thời gian & bộ nhớ mỗi lần gọi). Dùng \`const ${passByValue[2]}& ${passByValue[3]}\` (hoặc \`&\` nếu cần sửa) giúp giảm về O(1).`,
    });
  }

  // 4. Bubble sort without early exit
  if (current.name.startsWith('Bubble Sort') && !current.name.includes('dừng sớm')) {
    tips.push({
      title: 'Thêm cờ dừng sớm `bool swapped` cho Bubble Sort',
      detail: 'Nếu một lượt duyệt không có lần đổi chỗ nào thì dãy đã sắp xếp xong → `break;` ngay, cải thiện trường hợp tốt nhất từ O(n²) xuống O(n).',
    });
  }

  // 5. Merge sort allocating temporary vector inside recursion
  if (current.name.startsWith('Merge Sort') && /\bvector\s*<[^>]+>\s+\w+/.test(text.replace(/int\s+main[\s\S]*$/, ''))) {
    tips.push({
      title: 'Tái sử dụng một mảng tạm `tmp(n)` duy nhất cho Merge Sort',
      detail: 'Cấp phát `vector` mới bên trong mỗi lời gọi đệ quy gây hàng trăm lần cấp phát heap. Tạo sẵn `vector<int> tmp(n)` một lần ngoài hàm đệ quy giúp giảm runtime đáng kể.',
    });
  }

  // 6. Quick sort fixed first/last pivot
  if (current.name.includes('pivot cố định')) {
    tips.push({
      title: 'Đổi sang pivot ngẫu nhiên hoặc Median-of-Three',
      detail: 'Chọn `a[l]` hoặc `a[r]` làm pivot sẽ bị chậm O(n²) với dãy đã sắp hoặc giảm dần. Hoán đổi một phần tử ngẫu nhiên (hoặc trung vị 3 điểm đầu-giữa-cuối) để giữ O(n log n) ổn định.',
    });
  }

  // 7. Matrix multiplication loop order i-j-k -> i-k-j
  if (id === 'L1-02' && /for\s*\([^)]*\bi\b[\s\S]*for\s*\([^)]*\bj\b[\s\S]*for\s*\([^)]*\bk\b/.test(text)) {
    tips.push({
      title: 'Đổi thứ tự vòng lặp `i-j-k` thành `i-k-j`',
      detail: 'Truy cập `b[k][j]` theo hàng liên tiếp (thay vì nhảy theo cột) tăng tốc thực tế 3–5× nhờ CPU cache locality dù Big-O vẫn là O(n³).',
    });
  }

  // 8. N-Queens linear conflict check -> O(1) arrays/bitmask
  if (id === 'L2-09' && /abs\s*\(/.test(flat)) {
    tips.push({
      title: 'Kiểm tra xung đột cột/chéo trong O(1) thay vì vòng `for`',
      detail: 'Dùng 3 mảng đánh dấu `col[c]`, `diag1[r+c]`, `diag2[r-c+n]` (hoặc bitmask) thay cho vòng lặp kiểm tra `abs(col[i] - c) == r - i`.',
    });
  }

  // 9. Roman to int using std::map instead of switch/array
  if (id === 'L9-11' && /\bmap\s*</.test(flat)) {
    tips.push({
      title: 'Thay `std::map<char, int>` bằng `switch` hoặc mảng ASCII `val[128]`',
      detail: 'Mỗi lần tra `map` tốn tìm kiếm cây nhị phân và cấp phát nút; `switch (c)` cho phép tra trong O(1) trực tiếp ở thanh ghi CPU.',
    });
  }

  // 10. vector::push_back in loop without reserve
  if (/\.push_back\s*\(/.test(flat) && !/\.reserve\s*\(/.test(flat) && tips.length < 3) {
    tips.push({
      title: 'Dùng `reserve(n)` khi đã biết trước kích thước `vector`',
      detail: 'Gọi `v.reserve(n)` trước vòng lặp `push_back` tránh cấp phát lại bộ nhớ và sao chép mảng nhiều lần.',
    });
  }

  // 11. Linear recursion that could be iterative
  if (['L2-01', 'L2-02', 'L9-06', 'L9-07', 'L9-08', 'L9-09', 'L9-10'].includes(id) && recursiveFunctions(code).size > 0 && tips.length < 3) {
    tips.push({
      title: 'Khử đệ quy sang vòng lặp để đạt bộ nhớ phụ O(1)',
      detail: 'Chuyển hàm đệ quy đuôi sang vòng `while`/`for` loại bỏ chi phí khung gọi hàm (call stack) và tránh tràn stack với đầu vào lớn.',
    });
  }

  return tips.slice(0, 4);
}

/**
 * Produces complete Runtime & Big-O optimization advice for a passing C++ solution.
 */
export function analyzeOptimization(params: {
  code: string;
  exercise?: ExerciseItem | null;
  results?: TestResult[];
  trace?: TraceEvent[];
}): OptimizationAdvice {
  const { code, exercise, results = [], trace = [] } = params;
  const current = detectCurrentProfile(code, exercise);
  const spec = optimalSpecFor(exercise, current);
  const isOptimalBigO = current.tier <= spec.optimalTier;
  const runtimeTips = collectRuntimeTips(code, exercise, current);

  const times = results.map(r => r.durationMs).filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t >= 0);
  const avgMs = times.length ? Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 10) / 10 : undefined;
  const maxMs = times.length ? Math.max(...times) : undefined;
  const steps = trace.length > 0 ? trace.length : undefined;

  return {
    current,
    isOptimalBigO,
    optimal: spec.target,
    runtimeTips,
    stats: { avgMs, maxMs, steps },
  };
}
