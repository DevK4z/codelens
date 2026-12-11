import { useState } from 'react';
import { Splitter, useStoredNumber } from './Splitter';
import { Database, Layers, Lightbulb, Terminal } from 'lucide-react';
import { TraceEvent, VariableRoleMap, VariableRole } from '../engine/types';
import { VariablePanel } from './VariablePanel';
import { CallStackPanel } from './CallStackPanel';
import { ConsolePanel } from './ConsolePanel';
import { ExplanationPanel } from './ExplanationPanel';

interface BottomTabsProps {
  event: TraceEvent | null;
  prevEvent: TraceEvent | null;
  nextEvent?: TraceEvent | null;
  variableRoles: VariableRoleMap;
  onRoleChange: (varName: string, role: VariableRole) => void;
  stdout: string;
  compilationError?: string;
  runtimeError?: string;
  sandboxWarning?: string;
  code: string;
  trace: TraceEvent[];
  step: number;
  frame: number | null;
  onSelectFrame: (index: number | null) => void;
}

type TabType = 'vars' | 'callstack' | 'explanation' | 'console';

export function BottomTabs({ 
  event, prevEvent, nextEvent, variableRoles, onRoleChange,
  stdout, compilationError, runtimeError, sandboxWarning, code, trace, step, frame, onSelectFrame
}: BottomTabsProps) {
  const [expanded, setExpanded] = useState(false);
  const [height, setHeight] = useStoredNumber('codelens.drawer', 250, 120, 640);
  const [activeTab, setActiveTab] = useState<TabType>('vars');

  const tabs = [
    { id: 'vars', label: 'Biến', icon: <Database size={16} /> },
    { id: 'callstack', label: 'Call Stack', icon: <Layers size={16} /> },
    { id: 'explanation', label: 'Giải thích', icon: <Lightbulb size={16} /> },
    { id: 'console', label: 'Console', icon: <Terminal size={16} /> },
  ];

  return (
    <div style={expanded ? { height: `min(${height}px, 60dvh)` } : undefined} className={`bottom-drawer shrink-0 flex flex-col border-t border-[var(--border)] bg-[var(--bg-panel)] relative z-10`}>
      {expanded && <Splitter direction="rows" label="Chiều cao bảng bên dưới" value={height} min={120} max={640} step={20} initial={250} onChange={setHeight}
        fromPointer={(_x, y, bar) => bar.parentElement!.getBoundingClientRect().bottom - y} />}
      <div className="flex shrink-0 overflow-x-auto bg-[var(--bg-secondary)] border-b border-[var(--border)]">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => { setActiveTab(tab.id as TabType); setExpanded(true); }}
            className={`flex shrink-0 items-center gap-2 px-4 max-sm:px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              activeTab === tab.id 
                ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--bg-panel)]' 
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
        <button onClick={() => setExpanded(value => !value)} aria-expanded={expanded} className="ml-auto px-3 shrink-0 whitespace-nowrap text-xs text-[var(--text-secondary)]">{expanded ? 'Thu gọn' : 'Mở rộng'}</button>
      </div>
      {expanded && <div className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'vars' && <VariablePanel event={event} variableRoles={variableRoles} onRoleChange={onRoleChange} code={code} />}
        {activeTab === 'callstack' && <CallStackPanel event={event} code={code} trace={trace} step={step} selected={frame} onSelect={onSelectFrame} />}
        {activeTab === 'explanation' && <ExplanationPanel event={event} prevEvent={prevEvent} nextEvent={nextEvent} code={code} stdout={stdout} />}
        {activeTab === 'console' && (
          <ConsolePanel 
            stdout={stdout} 
            compilationError={compilationError} 
            runtimeError={runtimeError} 
            sandboxWarning={sandboxWarning} 
          />
        )}
      </div>}
    </div>
  );
}
