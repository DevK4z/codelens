import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Clock, Cpu, Gauge, Loader2, Sparkles, Zap } from 'lucide-react';
import type { ExerciseItem } from '../data/exercises';
import { EXERCISE_PROBLEMS } from '../data/exerciseProblems';
import type { OptimizationAdvice } from '../check/optimizeAdvice';
import { getOptimizationWithAI, type OptimizeAIResponse } from '../engine/ai';
import { getServerAiStatus, subscribeServerAiStatus } from '../engine/api';
import { InlineCodeText } from './InlineCodeText';

interface OptimizationCardProps {
  advice: OptimizationAdvice;
  code?: string;
  exercise?: ExerciseItem | null;
  /** Starts with compact side-by-side summary so the visualization canvas stays tall above the fold. */
  defaultExpanded?: boolean;
}

/** Shows Big-O & runtime analysis of the passing code, automatically enriched by OpenRouter AI when available. */
export function OptimizationCard({ advice, code, exercise, defaultExpanded = false }: OptimizationCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [aiStatus, setAiStatus] = useState(getServerAiStatus);
  useEffect(() => subscribeServerAiStatus(setAiStatus), []);

  const [aiResult, setAiResult] = useState<OptimizeAIResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    setAiResult(null);
    if (!aiStatus.configured || !code?.trim()) {
      setAiLoading(false);
      return;
    }
    const controller = new AbortController();
    setAiLoading(true);
    const problemText = exercise ? (EXERCISE_PROBLEMS[exercise.id]?.problem || exercise.statement) : undefined;
    getOptimizationWithAI({
      code,
      exercise: exercise ? { id: exercise.id, title: exercise.title, statement: problemText || exercise.statement, chapter: exercise.chapter } : null,
      stats: advice.stats,
    }, controller.signal)
      .then(res => { if (!controller.signal.aborted) setAiResult(res); })
      .catch(() => { /* Keep instant local Big-O analysis if AI is unreachable. */ })
      .finally(() => { if (!controller.signal.aborted) setAiLoading(false); });
    return () => controller.abort();
  }, [aiStatus.configured, code, exercise?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = aiResult?.current ?? advice.current;
  const isOptimalBigO = aiResult ? aiResult.isOptimalBigO : advice.isOptimalBigO;
  const optimal = aiResult?.optimal ?? advice.optimal;
  const runtimeTips = aiResult && aiResult.runtimeTips.length > 0 ? aiResult.runtimeTips : advice.runtimeTips;
  const stats = advice.stats;
  const hasStats = stats.avgMs !== undefined || stats.steps !== undefined;

  return (
    <div className="opt-card" aria-label="Gợi ý tối ưu hóa thuật toán và Big-O">
      <div className="opt-head">
        <span className="opt-title">
          <Gauge size={14} aria-hidden="true" />
          <strong>Gợi ý tối ưu Runtime &amp; Big-O</strong>
        </span>
        <span className={`opt-pill ${isOptimalBigO ? 'is-optimal' : 'is-improvable'}`}>
          {isOptimalBigO
            ? <><CheckCircle2 size={12} aria-hidden="true" />Big-O tối ưu ({current.time})</>
            : <><Zap size={12} aria-hidden="true" />{current.time} → {optimal.time}</>}
        </span>
        {aiLoading ? (
          <span className="ai-tag is-loading"><Loader2 size={11} className="animate-spin" aria-hidden="true" />AI đang phân tích…</span>
        ) : aiResult ? (
          <span className="ai-tag" title={`Phân tích bởi OpenRouter (${aiResult.model || aiStatus.model})`}><Sparkles size={11} aria-hidden="true" />OpenRouter AI</span>
        ) : null}
        {hasStats && (
          <span className="opt-stats">
            {stats.avgMs !== undefined && <><Clock size={12} aria-hidden="true" />TB {stats.avgMs} ms{stats.maxMs !== undefined && stats.maxMs > stats.avgMs ? ` (tối đa ${stats.maxMs} ms)` : ''}</>}
            {stats.avgMs !== undefined && stats.steps !== undefined && ' · '}
            {stats.steps !== undefined && <>{stats.steps} bước</>}
          </span>
        )}
      </div>

      <div className="opt-compare">
        <div className="opt-box">
          <span className="opt-box-label">Hiện tại</span>
          <strong className="opt-algo">{current.name}</strong>
          <div className="opt-badges">
            <span>Time: <b>{current.time}</b></span>
            <span>Space: <b>{current.space}</b></span>
          </div>
        </div>
        <div className={`opt-box ${isOptimalBigO ? 'is-optimal' : 'is-recommended'}`}>
          <span className="opt-box-label">
            <Sparkles size={11} aria-hidden="true" />
            {isOptimalBigO ? 'Đánh giá tối ưu' : 'Thuật toán tối ưu nhất'}
          </span>
          <strong className="opt-algo"><InlineCodeText text={optimal.algorithm} /></strong>
          <div className="opt-badges">
            <span>Mục tiêu: <b>{optimal.time}</b></span>
            <span>Space: <b>{optimal.space}</b></span>
          </div>
        </div>
      </div>

      <div className="opt-footer">
        {!expanded && runtimeTips.length > 0 && (
          <span className="opt-tip-preview">
            <Cpu size={12} aria-hidden="true" />
            <span>
              <strong>Mẹo C++:</strong>{' '}
              {runtimeTips.slice(0, 2).map((t, i) => (
                <span key={i}>{i > 0 && ' · '}<InlineCodeText text={t.title} /></span>
              ))}
            </span>
          </span>
        )}
        <button type="button" className="viz-tool opt-more" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
          {expanded ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
          {expanded ? 'Thu gọn phân tích' : `Xem phân tích & ${runtimeTips.length > 0 ? `${runtimeTips.length} mẹo C++` : 'chi tiết'}`}
        </button>
      </div>

      {expanded && (
        <div className="opt-details">
          <p className="opt-why"><InlineCodeText text={optimal.why} /></p>

          {optimal.extraOption && (
            <p className="opt-extra">
              <strong>Trường hợp đặc biệt: </strong>
              <InlineCodeText text={optimal.extraOption} />
            </p>
          )}

          {optimal.exerciseNote && (
            <p className="opt-note"><InlineCodeText text={optimal.exerciseNote} /></p>
          )}

          {runtimeTips.length > 0 && (
            <div className="opt-tips">
              <h4><Cpu size={13} aria-hidden="true" />Cải thiện runtime trực tiếp trên code hiện tại</h4>
              <ul>
                {runtimeTips.map((tip, i) => (
                  <li key={i}>
                    <strong><InlineCodeText text={tip.title} />:</strong>{' '}
                    <span><InlineCodeText text={tip.detail} /></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
