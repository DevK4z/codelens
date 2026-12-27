import type { ReactNode } from 'react';
import { SAMPLES, type Sample } from '../data/samples';

const STARTERS = ['binary-search', 'bubble-sort', 'factorial'];

/** Khung kết quả khi chưa chạy gì: nói việc cần làm và đưa sẵn vài bài mẫu xem được ngay, không cần máy chủ. */
export function StartHere({ title, children, onSelectSample }: { title: string; children: ReactNode; onSelectSample?: (sample: Sample) => void }) {
  const samples = STARTERS.flatMap(id => SAMPLES.find(s => s.id === id) ?? []);
  return (
    <div className="start-here">
      <div><h3>{title}</h3><p>{children}</p></div>
      {onSelectSample && <div className="start-list" style={{ '--line': 'var(--line-base)' } as React.CSSProperties}>
        {samples.map(s => <button key={s.id} onClick={() => onSelectSample(s)}>
          <span className="station" aria-hidden="true" /><span><b>{s.name}</b><small>{s.description}</small></span>
        </button>)}
      </div>}
    </div>
  );
}
