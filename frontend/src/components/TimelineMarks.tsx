import { useMemo } from 'react';
import type { StepFacts } from '../engine/traceFacts';

const KINDS: { label: string; color: string; row: number; has: (f: StepFacts) => boolean }[] = [
  { label: 'điều kiện đúng', color: '#22c55e', row: 0, has: f => f.compared === true },
  { label: 'ghi mảng', color: '#f59e0b', row: 1, has: f => f.writes > 0 && !f.swap },
  { label: 'đổi chỗ', color: '#a855f7', row: 1, has: f => !!f.swap },
  { label: 'gọi hàm', color: '#3b82f6', row: 2, has: f => f.enters },
  { label: 'trả về', color: '#14b8a6', row: 2, has: f => f.leaves },
  { label: 'in ra', color: '#ec4899', row: 3, has: f => f.prints },
];

/** Dots under the step slider for what happens at each step. */
export function TimelineMarks({ facts }: { facts: StepFacts[] }) {
  const marks = useMemo(() => KINDS.map(kind => ({ ...kind, steps: facts.flatMap((f, i) => kind.has(f) ? [i] : []) })).filter(k => k.steps.length), [facts]);
  if (!marks.length || facts.length < 2) return null;
  const rows = [...new Set(marks.map(m => m.row))].sort();
  return <div aria-hidden="true">
    {/* Inset by half a slider thumb, so a dot sits under the thumb at its step. */}
    <svg className="block w-full overflow-visible" height={rows.length * 6} viewBox={`0 0 ${facts.length - 1} ${rows.length * 6}`} preserveAspectRatio="none" style={{ padding: '0 8px' }}>
      {marks.map(m => <path key={m.label} d={m.steps.map(i => `M${i},${rows.indexOf(m.row) * 6 + 3}h0`).join('')} stroke={m.color} strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" fill="none" />)}
    </svg>
    <div className="flex flex-wrap gap-x-3 px-2 mt-0.5 text-[10px] text-[var(--text-secondary)]">{marks.map(m => <span key={m.label}><b style={{ color: m.color }}>●</b> {m.label}</span>)}</div>
  </div>;
}
