import type { TraceEvent } from '../engine/types';
import { formatObserved, observedScalars } from '../engine/stepState';
import { globalConstants } from '../engine/lineFocus';

export function StepStatePanel({event, previous, code = ''}: {event: TraceEvent; previous?: TraceEvent | null; code?: string}) {
  // Constants like MOD never change; the tab Biến still lists them.
  const constants = globalConstants(code);
  const values = observedScalars(event, previous).filter(v => !constants.has(v.name));
  const frame = event.callStack[event.callStack.length - 1];
  return <section className="p-4 border-b border-[var(--border)]" aria-label="Trạng thái tại bước hiện tại">
    <div className="flex flex-wrap justify-between gap-2 mb-3 text-sm">
      <strong>{frame?.func || 'Trạng thái chương trình'}</strong>
      <span className="text-[var(--text-secondary)]">{event.detail?.startsWith('GCC/GDB:') ? 'Trước dòng ' : 'Dòng '}{event.line}</span>
    </div>
    <div className="flex flex-wrap gap-2">
      {values.slice(0,12).map(v => <div key={v.name} data-var={v.name} className={`min-w-[84px] max-w-full rounded-lg px-3 py-1.5 ${v.changed ? 'bg-orange-500/15 ring-1 ring-inset ring-orange-500' : 'bg-[var(--bg-panel)]'}`}>
        <div className="text-xs text-[var(--text-secondary)] font-mono break-all">{v.name}</div>
        <div className="font-mono text-[15px] font-semibold break-words" title={JSON.stringify(v.value)}>
          {v.changed && <span className="font-normal text-[var(--text-secondary)]">{formatObserved(v.before)} → </span>}{formatObserved(v.value)}
        </div>
      </div>)}
    </div>
    {values.length > 12 && <p className="text-xs mt-2">Đang hiển thị 12/{values.length} biến đơn. Xem toàn bộ trong tab Biến.</p>}
    {!values.length && <p className="text-xs text-[var(--text-secondary)]">Chưa có biến đơn trong phạm vi này. Mảng và lời gọi hiển thị bên dưới.</p>}
  </section>;
}
