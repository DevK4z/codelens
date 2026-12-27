const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');

/** Tên phím chạy chương trình trên máy này. */
export const RUN_KEY = isMac ? '⌘ Enter' : 'Ctrl + Enter';
