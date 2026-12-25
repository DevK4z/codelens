// The input template learners write for their own programs, e.g.
//   {n:1..8}
//   {-20..20 * n}
// Everything outside braces is copied as is. Later parts may use the names defined earlier.
import type { Rng } from './random.ts';

export const TEMPLATE_HELP = 'Mỗi {…} là một phần sinh ngẫu nhiên: {n:1..8} là số nguyên n từ 1 đến 8; {-20..20 * n} là n số trên một dòng; thêm "tăng" để dãy tăng dần, "khác nhau" để không trùng; {abc * n} là xâu n ký tự lấy từ a, b, c.';

const BOUND = '-?(?:\\d+|[a-z_]\\w*)(?:[+-]\\d+)?';
const RANGE = new RegExp(`^(?:([a-z_]\\w*)\\s*:\\s*)?(${BOUND})\\s*\\.\\.\\s*(${BOUND})(?:\\s*\\*\\s*(${BOUND}))?((?:\\s*(?:tăng|khác nhau))*)$`, 'i');
const TEXT = new RegExp(`^([^\\s*]+)\\s*\\*\\s*(${BOUND})$`, 'i');

export class TemplateError extends Error { name = 'TemplateError'; }

/** `size` from 0 to 1 scales the upper bounds, so the first tests stay small and easy to follow. */
export function fillTemplate(template: string, r: Rng, size = 1): string {
  const known = new Map<string, number>();
  const bound = (text: string): number => {
    const m = /^(-?)(\d+|[a-z_]\w*)([+-]\d+)?$/i.exec(text)!;
    const base = /^\d/.test(m[2]) ? Number(m[2]) : known.get(m[2]);
    if (base === undefined) throw new TemplateError(`Mẫu input dùng "${m[2]}" trước khi khai báo. Hãy viết {${m[2]}:1..8} ở phía trên.`);
    return (m[1] ? -base : base) + Number(m[3] ?? 0);
  };
  const text = template.replace(/\{([^{}]*)\}/g, (_, raw: string) => {
    const body = raw.trim(), range = RANGE.exec(body);
    if (range) {
      const [, name, from, to, times, flags] = range;
      const lo = bound(from), hi = bound(to);
      if (hi < lo) throw new TemplateError(`Khoảng ${lo}..${hi} trong mẫu input bị ngược.`);
      if (times === undefined) {
        const value = r.int(lo, name ? lo + Math.round((hi - lo) * Math.max(size, 0.15)) : hi);
        if (name) known.set(name, value);
        return String(value);
      }
      const count = Math.max(0, bound(times));
      if (count > 2000) throw new TemplateError('Mẫu input sinh quá 2000 số trên một dòng. Hãy giảm giới hạn của n.');
      let list = Array.from({ length: count }, () => r.int(lo, hi));
      if (/khác nhau/i.test(flags)) {
        if (hi - lo + 1 < count) throw new TemplateError(`Khoảng ${lo}..${hi} không đủ ${count} số khác nhau.`);
        const seen = new Set<number>();
        while (seen.size < count) seen.add(r.int(lo, hi));
        list = [...seen];
      }
      if (/tăng/i.test(flags)) list.sort((a, b) => a - b);
      return list.join(' ');
    }
    const word = TEXT.exec(body);
    if (word) { const letters = [...word[1]]; return Array.from({ length: Math.max(0, Math.min(2000, bound(word[2]))) }, () => r.pick(letters)).join(''); }
    throw new TemplateError(`Không hiểu phần {${body}} trong mẫu input.`);
  });
  if (/[{}]/.test(text)) throw new TemplateError('Mẫu input có dấu { hoặc } chưa đóng.');
  return text;
}

/** A starting template with the same shape as an input the learner already uses. */
export function guessTemplate(stdin: string): string {
  const lines = stdin.replace(/\r/g, '').trimEnd().split('\n');
  if (!stdin.trim()) return '';
  let n: number | undefined;
  const around = (values: number[]) => {
    const lo = Math.min(...values), hi = Math.max(...values), pad = Math.max(3, Math.ceil((hi - lo) / 2));
    return `${lo >= 1 ? 1 : lo >= 0 ? 0 : lo - pad}..${hi + pad}`;
  };
  return lines.map((line, i) => {
    const parts = line.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return line;
    if (!parts.every(p => /^-?\d{1,9}$/.test(p)))
      return parts.map(p => /^-?\d{1,9}$/.test(p) ? `{${around([Number(p)])}}` : /^[A-Za-z]+$/.test(p) ? `{${[...new Set(p)].join('')} * ${p.length}}` : p).join(' ');
    const values = parts.map(Number);
    if (n !== undefined && values.length === n && n > 1)
      return `{${around(values)} * n${values.every((v, k) => !k || values[k - 1] < v) ? ' tăng' : ''}}`;
    const count = lines[i + 1]?.trim().split(/\s+/).length;
    const at = n === undefined && count !== undefined && count > 1 ? values.indexOf(count) : -1;
    if (at >= 0) n = values[at];
    return values.map((v, k) => k === at ? `{n:1..${Math.min(12, Math.max(6, v))}}` : `{${around([v])}}`).join(' ');
  }).join('\n');
}
