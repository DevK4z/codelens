import { useEffect, useRef, useState } from 'react';
import Editor, { useMonaco } from '@monaco-editor/react';

interface CodeEditorProps {
  code: string;
  onChange: (code: string) => void;
  theme: 'dark' | 'light';
  currentLine?: number;
  executionStep?: number;
  error?: string | null;
  /** Mã ngôn ngữ Monaco; mặc định cpp. */
  language?: string;
}

export function CodeEditor({ code, onChange, theme, currentLine, executionStep, error: _error, language = 'cpp' }: CodeEditorProps) {
  const monaco = useMonaco();
  const editorRef = useRef<any>(null);
  const [followStep, setFollowStep] = useState(true);
  const decorationsCollectionRef = useRef<any>(null);

  useEffect(() => {
    if (monaco && decorationsCollectionRef.current) {
      // A trace can outlive an edit that shortened the code.
      const lineCount = editorRef.current?.getModel()?.getLineCount() ?? 0;
      if (currentLine && currentLine <= lineCount) {
        decorationsCollectionRef.current.set([{
          range: new monaco.Range(currentLine, 1, currentLine, 1),
          options: {
            isWholeLine: true,
            className: 'highlight-line',
          }
        }]);
        if (followStep) editorRef.current?.revealLineInCenterIfOutsideViewport(currentLine);
      } else {
        decorationsCollectionRef.current.set([]);
      }
    }
  }, [monaco, currentLine, executionStep, followStep]);

  const handleEditorDidMount = (editor: any, api: any) => {
    editorRef.current = editor;
    decorationsCollectionRef.current = editor.createDecorationsCollection(currentLine ? [{
      range: new api.Range(currentLine, 1, currentLine, 1),
      options: { isWholeLine: true, className: 'highlight-line' }
    }] : []);
    if (currentLine && followStep) editor.revealLineInCenterIfOutsideViewport(currentLine);
  };

  return (
    <div className="h-full w-full panel flex flex-col relative border-none rounded-none border-b border-[var(--border)] bg-transparent">
      <label className="flex items-center gap-2 px-3 py-1 text-xs text-[var(--text-secondary)] shrink-0">
        <input type="checkbox" checked={followStep} onChange={event => setFollowStep(event.target.checked)} />
        Tự cuộn theo bước chạy
      </label>
      <div className="flex-1 min-h-0">
        <Editor
          height="100%"
          language={language}
          theme={theme === 'dark' ? 'vs-dark' : 'light'}
          value={code}
          onChange={(val) => onChange(val || '')}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            wordWrap: 'off',
            scrollBeyondLastLine: false,
            lineNumbers: 'on',
            readOnly: false,
            // Monaco 0.55's EditContext input calls Range.setEnd with unchecked offsets and throws
            // IndexSizeError; the classic textarea input has no such path.
            editContext: false
          }}
          onMount={handleEditorDidMount}
        />
      </div>
    </div>
  );
}

