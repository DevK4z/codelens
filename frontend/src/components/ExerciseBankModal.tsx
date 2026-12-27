import { ArrowLeft, Check, Circle, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { ExerciseItem, EXERCISES } from '../data/exercises';
import { EXERCISE_SOLUTIONS } from '../data/exerciseSolutions';
import { chapterName, lineColor, plain } from '../data/chapters';
import { ExerciseStatement } from './ExerciseStatement';

interface ExerciseBankModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (exercise: ExerciseItem) => void;
  onPreview: (exercise: ExerciseItem) => void;
  /** Bài đang làm, để mở ra là thấy ngay. */
  currentId?: string;
}

const PROGRESS_KEY = 'codelens_progress';
const KINDS: Record<ExerciseItem['kind'], string> = { G: 'Bài tập', V: 'Ví dụ', R: 'Lý thuyết' };
const CHAPTERS = [...new Set(EXERCISES.map(e => e.chapter))];
const SEARCHABLE = new Map(EXERCISES.map(e => [e.id, plain(`${e.id} ${e.title} ${chapterName(e.chapter)}`)]));

export function ExerciseBankModal({ isOpen, onClose, onSelect, onPreview, currentId }: ExerciseBankModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [chapter, setChapter] = useState('all');
  const [kind, setKind] = useState('all');
  const [completion, setCompletion] = useState('all');
  const [query, setQuery] = useState('');
  const [chosenId, setChosenId] = useState(currentId);
  // Màn hình hẹp chỉ đủ chỗ cho danh sách hoặc đề bài.
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [progress, setProgress] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') ?? {}; } catch { return {}; }
  });

  useEffect(() => {
    if (!isOpen) { dialog.current?.close(); return; }
    dialog.current?.showModal();
    setView('list');
    if (currentId) setChosenId(currentId);
    // Trên máy cảm ứng, focus vào ô tìm kiếm sẽ bật bàn phím che mất danh sách.
    if (window.matchMedia?.('(pointer: fine)').matches) search.current?.focus();
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const words = plain(query).split(/\s+/).filter(Boolean);
  const filtered = EXERCISES.filter(e =>
    (completion === 'all' || (completion === 'done') === !!progress[e.id])
    && (chapter === 'all' || e.chapter === chapter)
    && (kind === 'all' || e.kind === kind)
    && words.every(word => SEARCHABLE.get(e.id)!.includes(word)));
  const chosen = filtered.find(e => e.id === chosenId) ?? filtered[0];
  const doneIn = useMemo(() => new Map(CHAPTERS.map(id => [id, EXERCISES.filter(e => e.chapter === id && progress[e.id]).length])), [progress]);
  const doneCount = EXERCISES.filter(e => progress[e.id]).length;

  useEffect(() => { if (isOpen) list.current?.querySelector('[aria-current=true]')?.scrollIntoView?.({ block: 'nearest' }); }, [isOpen, chosen?.id]);

  const toggleDone = (id: string) => {
    const next = { ...progress };
    if (next[id]) delete next[id]; else next[id] = true;
    setProgress(next);
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(next)); } catch { /* Giữ trong lần mở này. */ }
  };
  const clearFilters = () => { setChapter('all'); setKind('all'); setCompletion('all'); setQuery(''); };
  /** Mũi tên lên/xuống đi giữa các bài, cả khi đang gõ tìm kiếm. */
  const walk = (e: KeyboardEvent) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || (e.target as Element).closest('select') || !chosen) return;
    e.preventDefault();
    const next = filtered[filtered.indexOf(chosen) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) setChosenId(next.id);
  };
  const start = (exercise: ExerciseItem) => { onSelect(exercise); onClose(); };

  return (
    <dialog ref={dialog} onCancel={onClose} onClose={onClose} aria-label="Ngân hàng bài tập DSA" className="bank">
      <div className="bank-frame">
        <div className="bank-head" onKeyDown={walk}>
          <h2>Ngân hàng bài tập</h2>
          <label className="bank-search">
            <Search size={16} aria-hidden="true" />
            <input ref={search} type="text" aria-label="Tìm bài tập" placeholder="Tìm theo tên hoặc mã, gõ không dấu cũng được" value={query}
              onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && chosen && !e.nativeEvent.isComposing) start(chosen); }} />
          </label>
          <div className="bank-filters">
            <select aria-label="Chương" value={chapter} onChange={e => setChapter(e.target.value)}>
              <option value="all">Mọi chương</option>
              {CHAPTERS.map(id => <option key={id} value={id}>{id} {chapterName(id)}</option>)}
            </select>
            <select aria-label="Loại bài" value={kind} onChange={e => setKind(e.target.value)}>
              <option value="all">Mọi loại</option>
              {Object.entries(KINDS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <select aria-label="Trạng thái học" value={completion} onChange={e => setCompletion(e.target.value)}>
              <option value="all">Đã xong {doneCount}/{EXERCISES.length}</option><option value="todo">Chỉ bài chưa xong</option><option value="done">Chỉ bài đã xong</option>
            </select>
          </div>
          <button aria-label="Đóng ngân hàng bài tập" onClick={onClose} className="icon-button"><X size={20} /></button>
        </div>

        <div className="bank-body" data-view={view}>
          <div className="bank-list" ref={list} onKeyDown={walk}>
            {CHAPTERS.map(id => {
              const items = filtered.filter(e => e.chapter === id);
              return items.length > 0 && <section key={id} aria-label={`${id} ${chapterName(id)}`} style={{ '--line': lineColor(id) } as CSSProperties}>
                <h3>{chapterName(id)}<span>{doneIn.get(id)}/{EXERCISES.filter(e => e.chapter === id).length} xong</span></h3>
                <div className="bank-line">
                  {items.map(ex => <button key={ex.id} className="bank-item" aria-current={ex === chosen} onDoubleClick={() => start(ex)}
                    onClick={() => { setChosenId(ex.id); setView('detail'); }}>
                    <span className={`station ${progress[ex.id] ? 'is-done' : ''}`} aria-hidden="true" />
                    <span>{ex.title}{progress[ex.id] && <span className="sr-only"> (đã xong)</span>}</span>
                    <small>{ex.id}</small>
                  </button>)}
                </div>
              </section>;
            })}
            {!filtered.length && <div className="bank-empty">
              <p>Không có bài nào khớp với tìm kiếm và bộ lọc đang chọn.</p>
              <button className="btn mt-3" onClick={clearFilters}>Bỏ hết bộ lọc</button>
            </div>}
          </div>

          <div className="bank-detail">
            {chosen && <>
              <button className="btn bank-back" onClick={() => setView('list')}><ArrowLeft size={16} aria-hidden="true" />Danh sách bài</button>
              <article key={chosen.id} aria-label={`Đề bài ${chosen.id}`} tabIndex={0}>
                <h3>{chosen.title}</h3>
                <p className="bank-meta" style={{ '--line': lineColor(chosen.chapter) } as CSSProperties}><i aria-hidden="true" />{chosen.id}, {KINDS[chosen.kind].toLowerCase()} chương {chapterName(chosen.chapter)}</p>
                <ExerciseStatement exercise={chosen} />
              </article>
              <div className="bank-actions">
                <button className="btn btn-solid" onClick={() => start(chosen)}>Làm bài này</button>
                {EXERCISE_SOLUTIONS[chosen.id] && <button className="btn" onClick={() => { onClose(); onPreview(chosen); }}>Xem code mẫu</button>}
                <button className="btn" aria-pressed={!!progress[chosen.id]} onClick={() => toggleDone(chosen.id)}>
                  {progress[chosen.id] ? <Check size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}{progress[chosen.id] ? 'Đã xong' : 'Đánh dấu đã xong'}
                </button>
              </div>
            </>}
          </div>
        </div>
      </div>
    </dialog>
  );
}
