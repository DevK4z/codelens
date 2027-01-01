import { useEffect, useState } from 'react';
import { Lightbulb, Loader2, Sparkles } from 'lucide-react';
import type { ExerciseItem } from '../data/exercises';
import { EXERCISE_PROBLEMS } from '../data/exerciseProblems';
import type { CodeCompletionAdvice } from '../check/codeAdvice';
import type { TestResult } from '../check/repair';
import { getDebugHintsWithAI, type DebugHintsAIResponse } from '../engine/ai';
import { getServerAiStatus, subscribeServerAiStatus } from '../engine/api';
import { InlineCodeText } from './InlineCodeText';

interface AiDebugHintsBlockProps {
  code: string;
  exercise?: ExerciseItem | null;
  failingTest?: TestResult | null;
  compileError?: string;
  passedCount?: number;
  totalCount?: number;
  /** Instant local hints rendered immediately and kept as fallback when AI is offline. */
  localAdvice?: CodeCompletionAdvice;
  heading?: string;
}

/** Displays instant local code-based hints and automatically upgrades them with OpenRouter AI when configured. */
export function AiDebugHintsBlock({
  code, exercise, failingTest, compileError, passedCount, totalCount,
  localAdvice, heading = 'Gợi ý hoàn thành theo code hiện tại của bạn',
}: AiDebugHintsBlockProps) {
  const [aiStatus, setAiStatus] = useState(getServerAiStatus);
  useEffect(() => subscribeServerAiStatus(setAiStatus), []);

  const [aiHints, setAiHints] = useState<DebugHintsAIResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const testKey = failingTest ? `${failingTest.verdict}|${failingTest.input}|${failingTest.actual}` : '';
  useEffect(() => {
    setAiHints(null);
    if (!aiStatus.configured || !code.trim()) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const prob = exercise ? EXERCISE_PROBLEMS[exercise.id] : undefined;
    getDebugHintsWithAI({
      code,
      exercise: exercise ? {
        id: exercise.id,
        title: exercise.title,
        statement: prob?.problem || exercise.statement,
        input: prob?.input,
        output: prob?.output,
      } : null,
      failingTest: failingTest ? {
        verdict: failingTest.verdict,
        input: failingTest.input,
        expected: failingTest.expected,
        actual: failingTest.actual,
      } : null,
      compileError,
      passedCount,
      totalCount,
    }, controller.signal)
      .then(res => { if (!controller.signal.aborted) setAiHints(res); })
      .catch(() => { /* Keep instant local hints when AI is unavailable. */ })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [aiStatus.configured, code, exercise?.id, testKey, compileError, passedCount, totalCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = aiHints ?? localAdvice;
  if (!active && !loading) return null;

  return (
    <div className="check-guide">
      <h3>
        <Lightbulb size={15} aria-hidden="true" />
        <span>{heading}</span>
        {loading ? (
          <span className="ai-tag is-loading"><Loader2 size={11} className="animate-spin" aria-hidden="true" />AI đang phân tích code…</span>
        ) : aiHints ? (
          <span className="ai-tag" title={`Phân tích bởi OpenRouter (${aiHints.model || aiStatus.model})`}><Sparkles size={11} aria-hidden="true" />OpenRouter AI</span>
        ) : null}
      </h3>
      {active && (
        <>
          <p><InlineCodeText text={active.alreadyHave} /></p>
          {active.steps.length > 0 && (
            <ol className="check-steps">
              {active.steps.map((step, i) => (
                <li key={i}>
                  <span>
                    <strong><InlineCodeText text={step.title} /></strong>
                    {step.line ? <> <span className="check-line-tag">dòng {step.line}</span></> : null}
                  </span>
                  <p><InlineCodeText text={step.detail} /></p>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
