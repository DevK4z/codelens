import { Bot } from 'lucide-react';
import { Logo } from './Logo';
import { SampleSelector } from './SampleSelector';
import { ThemeToggle } from './ThemeToggle';
import { Sample } from '../data/samples';

export type ConnectionState = 'checking' | 'online' | 'offline';

interface HeaderProps {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  onSelectSample: (sample: Sample) => void;
  onOpenExerciseBank: () => void;
  onOpenExam: () => void;
  onOpenTutor: () => void;
  tutorOpen: boolean;
  connection: ConnectionState;
  onCheckConnection: () => void;
}

const STATUS: Record<ConnectionState, { text: string; title: string }> = {
  online: { text: 'Máy chủ sẵn sàng', title: 'Đã kết nối máy chủ chạy code' },
  checking: { text: 'Đang gọi máy chủ…', title: 'Máy chủ ngủ khi lâu không dùng, thức dậy mất khoảng một phút. Bài mẫu vẫn xem được trong lúc chờ.' },
  offline: { text: 'Chưa kết nối', title: 'Chưa kết nối máy chủ chạy code' },
};

export function Header({ theme, toggleTheme, onSelectSample, onOpenExerciseBank, onOpenExam, onOpenTutor, tutorOpen, connection, onCheckConnection }: HeaderProps) {
  const status = STATUS[connection];
  return (
    <header className="app-header">
      <div className="brand"><Logo /><h1>CodeLens</h1></div>
      <nav className="header-nav" aria-label="Các khu vực">
        <a href="./lo-trinh/index.html" className="nav-link">Lộ trình học</a>
        <button onClick={onOpenExerciseBank} className="nav-link">Ngân hàng bài tập</button>
        <SampleSelector onSelect={onSelectSample} />
        <button onClick={onOpenExam} className="nav-link">Làm bài thi</button>
      </nav>
      <div className="header-tools">
        <div role="status" title={status.title} className={`backend-status is-${connection}`}>
          <span className="backend-dot" aria-hidden="true" />
          <span className={connection === 'online' ? 'sr-only' : ''}>{status.text}</span>
          {connection === 'offline' && <button onClick={onCheckConnection}>Thử lại</button>}
        </div>
        <button onClick={onOpenTutor} aria-pressed={tutorOpen} className="nav-link"><Bot size={16} aria-hidden="true" />Trợ lý DSA</button>
        <ThemeToggle theme={theme} toggleTheme={toggleTheme} />
      </div>
    </header>
  );
}
