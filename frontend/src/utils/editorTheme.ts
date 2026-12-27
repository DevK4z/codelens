import { loader } from '@monaco-editor/react';

// Trình soạn thảo nằm cùng địa chỉ với trang (xem vite.config.ts), không tải từ CDN.
loader.config({ paths: { vs: new URL('monaco/vs', document.baseURI).href } });

/** Hai giao diện của trình soạn thảo, cùng nền và cùng họ màu với phần còn lại (globals.css). */
export function defineEditorThemes(monaco: any) {
  // Chỉ cần tô màu JavaScript; bộ phân tích TypeScript (7 MB) không được đóng gói.
  (monaco.typescript ?? monaco.languages.typescript)?.javascriptDefaults?.setModeConfiguration({});
  const define = (name: string, base: 'vs' | 'vs-dark', c: Record<'bg' | 'ink' | 'soft' | 'line' | 'raised' | 'keyword' | 'string' | 'number' | 'type' | 'accent', string>) =>
    monaco.editor.defineTheme(name, {
      base, inherit: true,
      rules: [
        { token: '', foreground: c.ink },
        { token: 'comment', foreground: c.soft },
        { token: 'keyword', foreground: c.keyword },
        { token: 'string', foreground: c.string },
        { token: 'number', foreground: c.number },
        { token: 'type', foreground: c.type },
        { token: 'delimiter', foreground: c.ink },
      ],
      colors: {
        'editor.background': `#${c.bg}`, 'editor.foreground': `#${c.ink}`,
        'editorLineNumber.foreground': `#${c.soft}`, 'editorLineNumber.activeForeground': `#${c.ink}`,
        'editor.lineHighlightBackground': `#${c.raised}66`, 'editor.lineHighlightBorder': '#00000000',
        'editorIndentGuide.background1': `#${c.line}`, 'editorWidget.background': `#${c.raised}`, 'editorWidget.border': `#${c.line}`,
        'editorCursor.foreground': `#${c.accent}`, 'editor.selectionBackground': `#${c.accent}40`, 'focusBorder': `#${c.accent}`,
      },
    });
  define('codelens-dark', 'vs-dark', { bg: '111418', ink: 'eef0f3', soft: '7f8894', line: '2d333c', raised: '252b34', keyword: 'b9a2ff', string: 'ffbe78', number: '74e0b4', type: '8fb8ff', accent: '7aacff' });
  define('codelens-light', 'vs', { bg: 'ffffff', ink: '121417', soft: '6a737f', line: 'dde1e7', raised: 'eaedf1', keyword: '6b3fd4', string: 'a8500a', number: '08784a', type: '1d5fd1', accent: '1d5fd1' });
}
