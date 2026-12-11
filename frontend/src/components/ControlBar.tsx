import { Play, Pause, SkipBack, SkipForward, RotateCcw, Loader2, Redo2 } from 'lucide-react';
import { TimelineMarks } from './TimelineMarks';
import type { StepFacts } from '../engine/traceFacts';

interface ControlBarProps {
  hideRun?: boolean;
  onRun: () => void;
  isLoading: boolean;
  isPlaying: boolean;
  togglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onReset: () => void;
  currentStep: number;
  totalSteps: number;
  onSeek: (step: number) => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  hasTrace: boolean;
  onStepOver: () => void;
  facts: StepFacts[];
  /** Offered only when the run reads input. */
  skipInput?: boolean;
  onSkipInput: (skip: boolean) => void;
  notice?: string;
}

export function ControlBar({ 
  hideRun, onRun, isLoading, isPlaying, togglePlay, onNext, onPrev, onReset,
  currentStep, totalSteps, onSeek, speed, onSpeedChange, hasTrace, onStepOver, facts, skipInput, onSkipInput, notice
}: ControlBarProps) {
  const speeds = [0.25, 0.5, 1, 2, 4];
  
  return (
    <div className="flex flex-wrap items-center gap-4 p-3 bg-[var(--bg-panel)] border-b border-[var(--border)] relative z-10">
      {!hideRun && <button
        onClick={onRun}
        disabled={isLoading}
        className="flex items-center gap-2 px-4 py-2 bg-[var(--accent)] text-white rounded-md font-medium hover:opacity-90 disabled:opacity-50"
      >
        {isLoading ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />}
        Chạy
      </button>}
      
      <div className="h-8 w-px bg-[var(--border)]"></div>
      
      <div className="flex items-center gap-1">
        <button 
          onClick={onReset} disabled={!hasTrace}
          className="p-2 rounded hover:bg-[var(--bg-secondary)] disabled:opacity-30" title="Đặt lại (R)" aria-label="Đặt lại"
        ><RotateCcw size={20} /></button>
        <button 
          onClick={onPrev} disabled={!hasTrace || currentStep === 0}
          className="p-2 rounded hover:bg-[var(--bg-secondary)] disabled:opacity-30" title="Bước trước (←)" aria-label="Bước trước"
        ><SkipBack size={20} /></button>
        <button 
          onClick={togglePlay} disabled={!hasTrace || currentStep === totalSteps - 1}
          className="p-2 rounded hover:bg-[var(--bg-secondary)] disabled:opacity-30 text-[var(--accent)]" title={isPlaying ? "Tạm dừng (Space)" : "Phát (Space)"} aria-label={isPlaying ? "Tạm dừng" : "Phát"}
        >
          {isPlaying ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
        </button>
        <button 
          onClick={onNext} disabled={!hasTrace || currentStep === totalSteps - 1}
          className="p-2 rounded hover:bg-[var(--bg-secondary)] disabled:opacity-30" title="Bước tiếp (→)" aria-label="Bước tiếp"
        ><SkipForward size={20} /></button>
        <button
          onClick={onStepOver} disabled={!hasTrace || currentStep === totalSteps - 1}
          className="p-2 rounded hover:bg-[var(--bg-secondary)] disabled:opacity-30" title="Bước qua: chạy hết lời gọi hàm hoặc vòng lặp ở dòng này (O)" aria-label="Bước qua"
        ><Redo2 size={20} /></button>
      </div>
      
      <div className="flex-1 min-w-[180px] flex items-center gap-3 px-4">
        <span className="text-sm font-medium whitespace-nowrap w-24">
          Bước {hasTrace ? currentStep + 1 : 0} / {totalSteps}
        </span>
        <div className="flex-1 min-w-0">
        <input
          aria-label="Bước thực thi"
          type="range"
          min={0}
          max={Math.max(0, totalSteps - 1)}
          value={currentStep}
          onChange={(e) => onSeek(parseInt(e.target.value))}
          disabled={!hasTrace}
          className="w-full cursor-pointer accent-[var(--accent)]"
        />
        {hasTrace && <TimelineMarks facts={facts} />}
        </div>
      </div>
      
      <div className="h-8 w-px bg-[var(--border)]"></div>
      
      <div className="flex items-center gap-1">
        <span className="text-xs text-[var(--text-secondary)] mr-2">Tốc độ:</span>
        {speeds.map(s => (
          <button
            key={s}
            onClick={() => onSpeedChange(s)}
            disabled={!hasTrace}
            className={`px-2 py-1 text-xs rounded border ${speed === s ? 'bg-[var(--accent)] text-white border-[var(--accent)]' : 'border-[var(--border)] hover:bg-[var(--bg-secondary)]'} disabled:opacity-30`}
          >
            {s}x
          </button>
        ))}
      </div>
      {hasTrace && skipInput !== undefined && <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] whitespace-nowrap" title="Nút Bước tiếp và Phát sẽ lướt qua các dòng chỉ đọc dữ liệu nhập (cin)">
        <input type="checkbox" checked={skipInput} onChange={e => onSkipInput(e.target.checked)} /> Bỏ qua bước nhập (cin)
      </label>}
      {notice && <span role="status" className="notice-amber text-xs px-2 py-1 rounded">{notice}</span>}
    </div>
  );
}

