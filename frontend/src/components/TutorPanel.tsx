import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Bot, Loader2, Send, Sparkles, X } from 'lucide-react';
import { reply, suggestions, type TutorContext, type TutorMode, type TutorTurn } from '../tutor/tutor';
import { askTutorWithAI } from '../engine/ai';
import { API_BASE, getServerAiStatus, subscribeServerAiStatus } from '../engine/api';

interface Message extends TutorTurn { step?: number; chips?: string[]; source?: 'openrouter' | 'local'; model?: string }

// `code` and **bold** inside a line, rendered as elements (never as HTML).
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) =>
    part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code>
      : part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong>
      : <Fragment key={i}>{part}</Fragment>);
}

// Paragraphs, "- " bullet lists and ``` blocks.
function render(text: string): ReactNode[] {
  return text.split(/```\n?([\s\S]*?)```/g).flatMap((chunk, i) => i % 2
    ? [<pre key={`pre${i}`}>{chunk.replace(/\n$/, '')}</pre>]
    : chunk.split(/\n{2,}/).filter(p => p.trim()).map((para, j) => {
      const lines = para.split('\n').filter(l => l.trim());
      const withBreaks = (ls: string[]) => ls.map((l, k) => <Fragment key={k}>{k > 0 && <br />}{inline(l)}</Fragment>);
      // A paragraph whose tail is all "- " lines is a lead-in followed by a list.
      const first = lines.findIndex(l => l.startsWith('- '));
      if (first >= 0 && lines.slice(first).every(l => l.startsWith('- ')))
        return <div key={`${i}-${j}`}>{first > 0 && <p>{withBreaks(lines.slice(0, first))}</p>}<ul>{lines.slice(first).map((l, k) => <li key={k}>{inline(l.slice(2))}</li>)}</ul></div>;
      return <p key={`${i}-${j}`}>{withBreaks(lines)}</p>;
    }));
}

export function TutorPanel({ context, onClose }: { context: TutorContext; onClose: () => void }) {
  const [mode, setMode] = useState<TutorMode>('hint');
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [aiStatus, setAiStatus] = useState(getServerAiStatus);
  useEffect(() => subscribeServerAiStatus(setAiStatus), []);

  const [messages, setMessages] = useState<Message[]>(() => [{
    role: 'tutor',
    text: 'Chào bạn! Mình là **Trợ lý DSA** của CodeLens (sử dụng OpenRouter AI). Bạn có thể hỏi về đề bài đang mở, sửa lỗi trên code hiện tại, tối ưu runtime & Big-O, hoặc giải thích từng bước thực thi.',
    chips: suggestions(context, 'hint'),
  }]);
  const end = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages, thinking]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || thinking) return;
    const stepIdx = context.trace.length ? context.step : undefined;
    const userTurn: Message = { role: 'user', text: q, step: stepIdx };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setInput('');

    const event = context.trace[context.step];
    const shouldTryAi = Boolean(API_BASE);
    if (!shouldTryAi) {
      const local = reply(q, context, mode, messages);
      setMessages(list => [...list, {
        role: 'tutor', text: local.text, intent: local.intent === 'unknown' ? undefined : local.intent,
        level: local.level, topic: local.topic, mode: local.mode, chips: local.suggestions, source: 'local',
      }]);
      return;
    }

    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    setThinking(true);
    const timeout = window.setTimeout(() => pending.abort(), 25_000);
    try {
      const aiReply = await askTutorWithAI({
        question: q,
        mode,
        code: context.code,
        history: messages.slice(-8).map(m => ({ role: m.role, text: m.text })),
        exercise: context.exercise ? { id: context.exercise.id, title: context.exercise.title, statement: context.exercise.statement } : null,
        stepInfo: event || context.compilationError || context.runtimeError ? {
          step: event ? context.step + 1 : undefined,
          totalSteps: context.trace.length || undefined,
          line: event?.line,
          variables: event?.variables,
          stdout: event?.stdout,
          compilationError: context.compilationError,
          runtimeError: context.runtimeError,
        } : undefined,
      }, pending.signal);
      if (pending.signal.aborted) return;
      setMessages(list => [...list, {
        role: 'tutor',
        text: aiReply.text,
        mode,
        chips: aiReply.suggestions.length ? aiReply.suggestions : suggestions(context, mode, true),
        source: 'openrouter',
        model: aiReply.model,
      }]);
    } catch (err) {
      if (pending.signal.aborted) return;
      const local = reply(q, context, mode, messages);
      const reason = err instanceof Error && err.message ? err.message : 'OpenRouter tạm chưa phản hồi';
      setMessages(list => [...list, {
        role: 'tutor',
        text: `${local.text}\n\n*(Đang dùng chế độ ngoại tuyến: ${reason})*`,
        intent: local.intent === 'unknown' ? undefined : local.intent,
        level: local.level,
        topic: local.topic,
        mode: local.mode,
        chips: local.suggestions,
        source: 'local',
      }]);
    } finally {
      window.clearTimeout(timeout);
      if (controller.current === pending) setThinking(false);
    }
  };

  const chips = !thinking ? (messages[messages.length - 1]?.chips ?? []) : [];
  const event = context.trace[context.step];

  return <section className="tutor-panel" aria-label="Trợ lý DSA">
    <header>
      <Bot size={18} aria-hidden="true" />
      <div>
        <strong>Trợ lý DSA {aiStatus.configured && <span className="ai-tag"><Sparkles size={11} aria-hidden="true" />OpenRouter</span>}</strong>
        <span>{event ? `Đang xem bước ${context.step + 1} · dòng ${event.line}` : aiStatus.configured ? `AI chính · ${aiStatus.model}` : 'Chế độ hỗ trợ cục bộ'}</span>
      </div>
      <div className="tutor-mode" role="group" aria-label="Phong cách trả lời">
        <button aria-pressed={mode === 'hint'} onClick={() => setMode('hint')}>Gợi mở</button>
        <button aria-pressed={mode === 'explain'} onClick={() => setMode('explain')}>Giải thích thẳng</button>
      </div>
      <button className="tutor-close" onClick={onClose} aria-label="Đóng trợ lý"><X size={16} /></button>
    </header>
    <div className="tutor-messages" aria-live="polite">
      {messages.map((m, i) => <div key={i} className={`tutor-msg ${m.role}`}>
        {m.role === 'user' && m.step !== undefined && <span className="tutor-at">bước {m.step + 1}</span>}
        {m.role === 'user' ? <p>{m.text}</p> : render(m.text)}
      </div>)}
      {thinking && (
        <div className="tutor-msg tutor tutor-thinking">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          <span>OpenRouter AI đang suy nghĩ…</span>
        </div>
      )}
      <div ref={end} />
    </div>
    {chips.length > 0 && <div className="tutor-chips">{chips.map(c => <button key={c} onClick={() => void ask(c)}>{c}</button>)}</div>}
    <form onSubmit={e => { e.preventDefault(); void ask(input); }}>
      <input aria-label="Câu hỏi cho trợ lý" value={input} disabled={thinking} onChange={e => setInput(e.target.value)} placeholder="Hỏi AI về bài này, lỗi code, Big-O…" />
      <button type="submit" disabled={!input.trim() || thinking} aria-label="Gửi"><Send size={16} /></button>
    </form>
  </section>;
}
