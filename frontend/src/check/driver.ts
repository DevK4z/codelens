// Wraps a C++ program so that ONE run executes it on many inputs. A static object placed after the
// learner's code starts before main: it reads every test from stdin, forks once per test, and lets
// each child fall through into the learner's own main() with stdin/stdout redirected to pipes.
// One compile and one request therefore cover a whole test set, and in repair mode also every
// candidate edit (see mutants.ts). Nothing here changes what the program itself computes.

export type BatchVerdict = 'ok' | 'runtime_error' | 'time_limit_exceeded' | 'skipped';
export interface BatchOutput { verdict: BatchVerdict; stdout: string }

/** How the driver compares outputs in repair mode. `length` compares the length of the first token. */
export type CompareMode = 'tokens' | 'first' | 'last-line' | 'lines' | 'length';
const MODES: CompareMode[] = ['tokens', 'first', 'last-line', 'lines', 'length'];

/** Selector used by candidate edits: true when edit k is switched on for this child. */
export const SWITCH = 'CLsw_';
/** Value given to uninitialised locals, so that reading one is always visibly wrong. */
export const JUNK = '(-858993460)';

const DRIVER = String.raw`
#include <string>
#include <vector>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <unistd.h>
#include <poll.h>
#include <signal.h>
#include <sys/wait.h>
#include <sys/time.h>
#include <sys/resource.h>
namespace codelens_ {
typedef std::string Str;
static Str all; static size_t at = 0;
static long num() { return strtol(all.c_str() + at, 0, 10); }
static long next() {
  while (at < all.size() && (all[at] == ' ' || all[at] == '\n')) at++;
  long v = num();
  while (at < all.size() && all[at] != ' ' && all[at] != '\n') at++;
  return v;
}
static Str blob(size_t n) { Str s = all.substr(at, n); at += n; return s; }
static long now() { struct timeval t; gettimeofday(&t, 0); return t.tv_sec * 1000L + t.tv_usec / 1000; }
static std::vector<Str> words(const Str &s) {
  std::vector<Str> out; Str cur;
  for (size_t i = 0; i <= s.size(); i++) {
    if (i == s.size() || (unsigned char)s[i] <= ' ') { if (!cur.empty()) out.push_back(cur); cur.clear(); }
    else cur += s[i];
  }
  return out;
}
static std::vector<std::vector<Str> > rows(const Str &s) {
  std::vector<std::vector<Str> > out; Str cur;
  for (size_t i = 0; i <= s.size(); i++) {
    if (i == s.size() || s[i] == '\n') { std::vector<Str> w = words(cur); if (!w.empty()) out.push_back(w); cur.clear(); }
    else cur += s[i];
  }
  return out;
}
static bool same(const Str &a, const Str &b, long mode) {
  if (mode == 2) { std::vector<std::vector<Str> > x = rows(a), y = rows(b); return x.empty() ? y.empty() : !y.empty() && x.back() == y.back(); }
  if (mode == 3) {
    std::vector<std::vector<Str> > x = rows(a), y = rows(b);
    for (size_t i = 0; i < x.size(); i++) std::sort(x[i].begin(), x[i].end());
    for (size_t i = 0; i < y.size(); i++) std::sort(y[i].begin(), y[i].end());
    std::sort(x.begin(), x.end()); std::sort(y.begin(), y.end());
    return x == y;
  }
  std::vector<Str> x = words(a), y = words(b);
  if (mode == 1) return x.empty() ? y.empty() : !y.empty() && x[0] == y[0];
  if (mode == 4) return (x.empty() ? 0 : x[0].size()) == (y.empty() ? 0 : y[0].size());
  return x == y;
}
// How much of a wrong answer is already right, as a digit, so that partial fixes can be ranked.
static char share(const Str &a, const Str &b) {
  std::vector<Str> x = words(a), y = words(b); size_t hit = 0, all = std::max(x.size(), y.size());
  for (size_t i = 0; i < std::min(x.size(), y.size()); i++) hit += x[i] == y[i];
  return (char)('0' + (all ? hit * 9 / all : 0));
}
// Returns 'C' in the child, which must unwind straight into main().
static char once(const Str &in, Str &out, long cpuMs, size_t cap) {
  int a[2], b[2];
  if (pipe(a)) return 'S';
  if (pipe(b)) { close(a[0]); close(a[1]); return 'S'; }
  pid_t pid = fork();
  if (pid < 0) { close(a[0]); close(a[1]); close(b[0]); close(b[1]); return 'S'; }
  if (pid == 0) {
    dup2(a[0], 0); dup2(b[1], 1);
    close(a[0]); close(a[1]); close(b[0]); close(b[1]); close(2);
    struct rlimit mem = { 220ul << 20, 220ul << 20 }; setrlimit(RLIMIT_AS, &mem);
    struct itimerval limit = { { 0, 0 }, { cpuMs / 1000, (int)(cpuMs % 1000) * 1000 } }; setitimer(ITIMER_PROF, &limit, 0);
    return 'C';
  }
  close(a[0]); close(b[1]);
  size_t sent = 0;
  while (sent < in.size()) { ssize_t n = write(a[1], in.data() + sent, in.size() - sent); if (n <= 0) break; sent += n; }
  close(a[1]);
  long end = now() + cpuMs * 4 + 400; bool late = false, flood = false; char buf[4096];
  for (;;) {
    long left = end - now(); if (left <= 0) { late = true; break; }
    struct pollfd p = { b[0], POLLIN, 0 };
    if (poll(&p, 1, (int)left) <= 0) { late = true; break; }
    ssize_t n = read(b[0], buf, sizeof buf); if (n <= 0) break;
    out.append(buf, n); if (out.size() > cap) { flood = true; break; }
  }
  close(b[0]);
  if (late || flood) kill(pid, SIGKILL);
  int status = 0; waitpid(pid, &status, 0);
  if (late || flood || (WIFSIGNALED(status) && WTERMSIG(status) == SIGPROF)) return 'T';
  return WIFEXITED(status) && WEXITSTATUS(status) == 0 ? 'O' : 'R';
}
struct Boot {
  Boot() {
    signal(SIGPIPE, SIG_IGN);
    char buf[4096]; ssize_t n;
    while ((n = read(0, buf, sizeof buf)) > 0) all.append(buf, n);
    long begun = now(), repair = next(), mode = next(), always = next(), cpu = next(), count = next();
    std::vector<Str> in, want;
    for (long i = 0; i < count; i++) { long x = next(), y = next(); at++; in.push_back(blob(x)); want.push_back(blob(y)); }
    Str report;
    if (!repair) {
      int slow = 0;
      for (long i = 0; i < count; i++) {
        Str out; char v = slow >= 3 || now() - begun > 3800 ? 'S' : once(in[i], out, cpu, 60000);
        if (v == 'C') return;
        slow = v == 'T' ? slow + 1 : 0;
        report += v; report += ' ';
        for (size_t k = 0; k < out.size() && k < 6000; k++) {
          unsigned char c = out[k]; char hex[4];
          if (c > ' ' && c < 127 && c != '%') report += (char)c; else { snprintf(hex, sizeof hex, "%%%02X", c); report += hex; }
        }
        report += '\n';
      }
    } else {
      long sets = next();
      for (long s = 0; s < sets; s++) {
        long id = next(); CLa_ = next(); CLb_ = next();
        char head[24]; snprintf(head, sizeof head, "%ld ", id); report += head;
        bool good = true;
        for (long i = 0; i < count && (good || i < always); i++) {
          if (now() - begun > 4000) { report += '?'; good = false; break; }
          Str out; char v = once(in[i], out, cpu, 60000);
          if (v == 'C') return;
          if (v == 'O') v = same(out, want[i], mode) ? 'A' : share(out, want[i]);
          if (v != 'A') good = false;
          report += v;
          if (v == 'T') break; // more endless loops would only use up the time of the other edits
        }
        report += '\n';
      }
    }
    size_t sent = 0;
    while (sent < report.size()) { ssize_t k = write(1, report.data() + sent, report.size() - sent); if (k <= 0) break; sent += k; }
    _exit(0);
  }
};
static Boot boot;
}
`;

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** Adds the switches after the last #include (keeping GCC's precompiled headers usable) and the driver at the end. */
export function wrapProgram(code: string): string {
  const lines = code.replace(/\r\n?/g, '\n').split('\n');
  let last = -1;
  lines.forEach((line, i) => { if (/^\s*#\s*include\b/.test(line)) last = i; });
  const macros = [...code.matchAll(/^[ \t]*#[ \t]*define[ \t]+(\w+)/gm)].map(m => `#undef ${m[1]}`);
  return [
    ...lines.slice(0, last + 1),
    `static int CLa_, CLb_; static inline bool ${SWITCH}(int k) { return k == CLa_ || k == CLb_; }`,
    `#line ${last + 2} "code.cpp"`,
    ...lines.slice(last + 1),
    ...macros,
    '#line 1 "codelens-driver.h"',
    DRIVER.trim(),
    '',
  ].join('\n');
}

export function batchInput(inputs: string[], cpuMs = 500): string {
  return `0 0 0 ${cpuMs} ${inputs.length}\n${inputs.map(input => `${bytes(input)} 0\n${input}`).join('')}\n`;
}

const VERDICT: Record<string, BatchVerdict> = { O: 'ok', R: 'runtime_error', T: 'time_limit_exceeded', S: 'skipped' };

function unescape(text: string): string {
  try { return decodeURIComponent(text); }
  catch { return text.replace(/%([0-9A-F]{2})/g, (_, hex) => { const c = parseInt(hex, 16); return c < 128 ? String.fromCharCode(c) : '\uFFFD'; }); }
}

/** Undefined when the output is not a complete report (killed run, or a program that never reached the driver). */
export function parseBatch(stdout: string, count: number): BatchOutput[] | undefined {
  const lines = stdout.split('\n').filter(Boolean);
  if (lines.length !== count || !lines.every(line => /^[ORTS] /.test(line))) return undefined;
  return lines.map(line => ({ verdict: VERDICT[line[0]], stdout: unescape(line.slice(2)) }));
}

export interface EditSet { id: number; edits: [number, number] }

/**
 * Input that tries every set of edits. The first `always` tests are run for each set so that partial
 * improvements can be ranked; the rest only while the set still passes everything.
 */
export function repairInput(tests: { input: string; expected: string }[], sets: EditSet[], mode: CompareMode, always: number, cpuMs = 120): string {
  const cases = tests.map(t => `${bytes(t.input)} ${bytes(t.expected)}\n${t.input}${t.expected}`).join('');
  return `1 ${MODES.indexOf(mode)} ${always} ${cpuMs} ${tests.length}\n${cases}\n${sets.length}\n${sets.map(s => `${s.id} ${s.edits[0]} ${s.edits[1]}`).join('\n')}\n`;
}

/** Edit-set id → one letter per test run: A passed, 0-9 wrong (how much already matched), R crashed, T too slow, ? not reached in time. */
export function parseRepair(stdout: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const line of stdout.split('\n')) {
    const m = /^(\d+) ([A0-9RTS?]*)$/.exec(line);
    if (m) out.set(Number(m[1]), m[2]);
  }
  return out;
}
