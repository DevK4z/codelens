import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES } from './src/data/exercises.ts';
import { analyzeCodeForHints, diagnoseCompileError } from './src/check/codeAdvice.ts';
import { analyzeOptimization, detectCurrentProfile } from './src/check/optimizeAdvice.ts';
import type { TestResult } from './src/check/repair.ts';

const byId = (id: string) => EXERCISES.find(e => e.id === id)!;

test('diagnoseCompileError gives actionable Vietnamese hints for common C++ syntax errors', () => {
  const semi = diagnoseCompileError("code.cpp:4:5: error: expected ';' before 'cout'", 'int main() {\n  int x = 1\n  cout << x;\n}');
  assert.equal(semi.line, 4);
  assert.ok(semi.hints.some(h => /chấm phẩy/.test(h)));

  const stream = diagnoseCompileError("code.cpp:3:9: error: no match for 'operator<<' (operand types are 'std::istream' and 'int')", 'int main() {\n  int n;\n  cin << n;\n}');
  assert.equal(stream.line, 3);
  assert.ok(stream.hints.some(h => /cin.*>>/.test(h)));

  const undecl = diagnoseCompileError("code.cpp:2:5: error: 'sort' was not declared in this scope", 'int main() {\n  sort(a, a+n);\n}');
  assert.ok(undecl.hints.some(h => /using namespace std|#include/.test(h)));
});

test('analyzeCodeForHints tailors guidance to the learner existing code on failure', () => {
  const partialSort = `#include <iostream>
#include <vector>
using namespace std;
int main() {
  int n;
  cin >> n;
  vector<int> arr(n);
  for (int i = 0; i < n; i++) cin >> arr[i];
  for (int i = 0; i < n; i++) cout << arr[i] << " ";
}`;
  const failing: TestResult[] = [
    { input: '4\n4 1 3 2', expected: '1 2 3 4', actual: '4 1 3 2 ', verdict: 'wrong_answer' },
  ];
  const advice = analyzeCodeForHints({ code: partialSort, results: failing, exercise: byId('L7-01') });
  assert.match(advice.alreadyHave, /arr/);
  assert.ok(advice.steps.some(s => /Interchange Sort/.test(s.title) && s.detail.includes('arr')));
});

test('analyzeCodeForHints detects reversed order, overflow, and missing I/O', () => {
  const reversedCode = `int main() {
  int n; cin >> n;
  vector<int> a(n);
  for (int i = 0; i < n; i++) cin >> a[i];
  for (int i = 0; i < n - 1; i++)
    for (int j = i + 1; j < n; j++)
      if (a[j] > a[i]) swap(a[i], a[j]);
  for (int x : a) cout << x << " ";
}`;
  const rev = analyzeCodeForHints({
    code: reversedCode,
    results: [{ input: '4\n3 1 4 2', expected: '1 2 3 4', actual: '4 3 2 1', verdict: 'wrong_answer' }],
    exercise: byId('L7-01'),
  });
  assert.ok(rev.steps.some(s => /ngược/.test(s.title) && s.line === 7));

  const overflowCode = `int main() { int n; cin >> n; int f = 1; for (int i = 1; i <= n; i++) f *= i; cout << f; }`;
  const ov = analyzeCodeForHints({
    code: overflowCode,
    results: [{ input: '15', expected: '1307674368000', actual: '2004310016', verdict: 'wrong_answer' }],
    exercise: byId('L2-02'),
  });
  assert.ok(ov.steps.some(s => /long long/.test(s.detail)));

  const emptyCode = `int main() { return 0; }`;
  const noIo = analyzeCodeForHints({
    code: emptyCode,
    results: [{ input: '5', expected: '120', actual: '', verdict: 'wrong_answer' }],
    exercise: byId('L2-02'),
  });
  assert.ok(noIo.steps.some(s => /đọc dữ liệu/.test(s.title)));
  assert.ok(noIo.steps.some(s => /in kết quả/.test(s.title)));
});

test('analyzeOptimization identifies Interchange Sort O(n^2) and recommends O(n log n) + C++ runtime tips', () => {
  const interchange = `#include <iostream>
#include <vector>
using namespace std;
void printArr(vector<int> a) {
  for (int x : a) cout << x << endl;
}
int main() {
  int n; cin >> n;
  vector<int> a(n);
  for (int i = 0; i < n; i++) cin >> a[i];
  for (int i = 0; i < n - 1; i++)
    for (int j = i + 1; j < n; j++)
      if (a[j] < a[i]) swap(a[i], a[j]);
  printArr(a);
}`;
  const opt = analyzeOptimization({
    code: interchange,
    exercise: byId('L7-01'),
    results: [{ input: '3\n3 1 2', expected: '1 2 3', actual: '1 2 3', verdict: 'accepted', durationMs: 4 }],
  });
  assert.equal(opt.current.time, 'O(n²)');
  assert.equal(opt.isOptimalBigO, false);
  assert.match(opt.optimal.time, /O\(n log n\)/);
  assert.match(opt.optimal.algorithm, /std::sort|Merge Sort|Heap Sort/);
  assert.equal(opt.stats.avgMs, 4);
  assert.ok(opt.runtimeTips.some(t => /endl/.test(t.title)));
  assert.ok(opt.runtimeTips.some(t => /Fast I\/O/.test(t.title)));
  assert.ok(opt.runtimeTips.some(t => /tham chiếu/.test(t.title)));
});

test('analyzeOptimization recognizes already-optimal O(n log n) sorting and LIS O(n log n)', () => {
  const stdSort = `#include <bits/stdc++.h>
using namespace std;
int main() {
  ios::sync_with_stdio(false); cin.tie(nullptr);
  int n; cin >> n;
  vector<int> a(n);
  for (int &x : a) cin >> x;
  sort(a.begin(), a.end());
  for (int x : a) cout << x << "\\n";
}`;
  const optSort = analyzeOptimization({ code: stdSort, exercise: byId('L7-01') });
  assert.equal(optSort.isOptimalBigO, true);
  assert.equal(optSort.current.time, 'O(n log n)');

  const lisFast = `#include <bits/stdc++.h>
using namespace std;
int main() {
  int n; cin >> n;
  vector<int> tails;
  for (int i = 0, x; i < n; i++) {
    cin >> x;
    auto it = lower_bound(tails.begin(), tails.end(), x);
    if (it == tails.end()) tails.push_back(x);
    else *it = x;
  }
  cout << tails.size() << "\\n";
}`;
  const optLis = analyzeOptimization({ code: lisFast, exercise: byId('L3.1-04') });
  assert.equal(optLis.isOptimalBigO, true);
  assert.equal(optLis.current.time, 'O(n log n)');

  const fibRec = `long long fib(int n) { if (n <= 1) return 1; return fib(n - 1) + fib(n - 2); }`;
  const optFib = analyzeOptimization({ code: fibRec, exercise: byId('L2-03') });
  assert.equal(optFib.current.time, 'O(2ⁿ)');
  assert.equal(optFib.isOptimalBigO, false);
  assert.match(optFib.optimal.time, /O\(log n\)/);

  const gcdSub = `int gcdSub(int a, int b) { if (a == b) return a; return a > b ? gcdSub(a - b, b) : gcdSub(a, b - a); }`;
  assert.equal(detectCurrentProfile(gcdSub, byId('L2-01')).time, 'O(max(a, b))');
  const gcdMod = `int gcd(int a, int b) { return b == 0 ? a : gcd(b, a % b); }`;
  assert.equal(detectCurrentProfile(gcdMod, byId('L2-01')).time, 'O(log min(a, b))');

  // Braceless 3-nested matrix multiplication loops (like reference solutions) must be detected as O(n^3).
  const matMul = `int main() {
    for (int i = 0; i < n; i++)
      for (int j = 0; j < n; j++)
        for (int k = 0; k < n; k++)
          c[i][j] += a[i][k] * b[k][j];
  }`;
  assert.equal(detectCurrentProfile(matMul, byId('L1-02')).time, 'O(n^3)');
});
