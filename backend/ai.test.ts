import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createAiRouter } from './src/routes/ai.js';
import { extractJsonObject } from './src/ai/openrouter.js';
import { problemHandler } from './src/problem.js';

function startTestServer(fetchImpl: typeof fetch) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter((_req, _res, next) => next(), fetchImpl));
  app.use(problemHandler);
  return new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise(r => server.close(() => r())),
      });
    });
  });
}

test('extractJsonObject parses plain JSON, fenced JSON, and JSON inside prose', () => {
  assert.deepEqual(extractJsonObject('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJsonObject('```json\n{"ok":true}\n```'), { ok: true });
  assert.deepEqual(extractJsonObject('Here you go:\n{"x":"vi"}\nThanks!'), { x: 'vi' });
});

test('POST /api/v1/ai supports step, tutor, debug-hints, and optimize via OpenRouter', async () => {
  const calls: any[] = [];
  const prevKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = 'sk-or-test-key';
  const mockFetch: typeof fetch = async (input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url: String(input), headers: init?.headers, body });
    const sys = String(body.messages?.[0]?.content ?? '');
    let content = '';
    if (sys.includes('{"action"')) {
      content = JSON.stringify({ action: 'So sánh arr[j] và arr[i]', change: 'Chưa đổi biến nào', next: 'Đi vào nhánh if' });
    } else if (sys.includes('Trợ lý DSA')) {
      content = JSON.stringify({ text: 'Dòng 13 kiểm tra xem `arr[j]` có nhỏ hơn `arr[i]` không.', suggestions: ['Vì sao đổi chỗ?', 'Big-O là gì?'] });
    } else if (sys.includes('alreadyHave')) {
      content = JSON.stringify({ alreadyHave: 'Bạn đã đọc mảng arr và viết 2 vòng lặp.', steps: [{ title: 'Đổi chiều so sánh', detail: 'Sửa `>` thành `<` ở dòng 13.', line: 13 }] });
    } else {
      content = JSON.stringify({
        current: { name: 'Interchange Sort', time: 'O(n²)', space: 'O(1)' },
        isOptimalBigO: false,
        optimal: { algorithm: 'std::sort (Introsort)', time: 'O(n log n)', space: 'O(log n)', why: 'Nhanh hơn nhiều khi n lớn.' },
        runtimeTips: [{ title: 'Dùng Fast I/O', detail: 'Thêm `ios::sync_with_stdio(false);`' }],
      });
    }
    return new Response(JSON.stringify({ model: 'openai/gpt-4.1-mini', choices: [{ message: { content } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const srv = await startTestServer(mockFetch);
  try {
    const status = await (await fetch(`${srv.url}/api/v1/ai/status`)).json() as any;
    assert.equal(status.configured, true);
    assert.equal(status.provider, 'openrouter');

    const stepRes = await (await fetch(`${srv.url}/api/v1/ai`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'step', context: '{"line":13}' }),
    })).json() as any;
    assert.equal(stepRes.action, 'So sánh arr[j] và arr[i]');
    assert.equal(stepRes.provider, 'openrouter');

    const tutorRes = await (await fetch(`${srv.url}/api/v1/ai`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'tutor', question: 'Dòng 13 làm gì?', mode: 'explain', code: 'int main(){}' }),
    })).json() as any;
    assert.match(tutorRes.text, /arr\[j\]/);
    assert.equal(tutorRes.suggestions.length, 2);

    const debugRes = await (await fetch(`${srv.url}/api/v1/ai`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task: 'debug-hints',
        code: Array.from({ length: 15 }, (_, i) => `// line ${i + 1}`).join('\n'),
        failingTest: { verdict: 'wrong_answer', input: '3\n3 1 2', expected: '1 2 3', actual: '3 2 1' },
      }),
    })).json() as any;
    assert.equal(debugRes.steps[0].line, 13);

    const optRes = await (await fetch(`${srv.url}/api/v1/ai`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'optimize', code: 'int main(){}' }),
    })).json() as any;
    assert.equal(optRes.isOptimalBigO, false);
    assert.equal(optRes.optimal.time, 'O(n log n)');
    assert.equal(calls.length, 4);
    assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.ok(!calls[0].body.models || calls[0].body.models.length <= 3, 'OpenRouter allows at most 3 models');
  } finally {
    await srv.close();
    if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevKey;
  }
});
