import { cp, mkdir, readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const MONACO = join(import.meta.dirname, 'node_modules/monaco-editor/min/vs');
// CodeLens chỉ cần tô màu C, C++, Python, Java và JavaScript: bỏ trình phân tích TypeScript/CSS/HTML/JSON và các bản dịch (khoảng 10 MB).
const UNUSED = /(?:^|\/)(?:(?:ts|css|html|json)\.worker-[^/]*|nls\.messages\.[a-z-]+\.js\.js)$/;
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.map': 'application/json' };

/** Phục vụ trình soạn thảo Monaco cùng địa chỉ với trang thay vì từ CDN: app máy tính mở được khi không có mạng. */
function localMonaco(): Plugin {
  let outDir = '';
  return {
    name: 'codelens-local-monaco',
    configResolved(config) { outDir = join(config.root, config.build.outDir); },
    configureServer(server) {
      server.middlewares.use('/monaco/vs', async (req, res, next) => {
        const path = normalize(decodeURIComponent((req.url ?? '').split('?')[0]));
        if (path.split(sep).includes('..')) return next();
        try {
          const body = await readFile(join(MONACO, path));
          res.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream');
          res.end(body);
        } catch { next(); }
      });
    },
    async closeBundle() {
      const target = join(outDir, 'monaco/vs');
      await mkdir(target, { recursive: true });
      await cp(MONACO, target, { recursive: true, filter: source => !UNUSED.test(source.replaceAll(sep, '/')) });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), localMonaco()],
  // `tauri dev` cần đúng cổng này và không cần theo dõi mã Rust.
  clearScreen: false,
  server: {
    port: 5173,
    watch: { ignored: ['**/src-tauri/**'] },
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
