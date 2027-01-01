import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const conf = JSON.parse(read('./src-tauri/tauri.conf.json'));
const csp: Record<string, string> = conf.app.security.csp;

test('the desktop app is allowed to reach the server it is built for, and only over HTTPS', () => {
  const api = read('./.env.desktop').match(/^VITE_API_BASE_URL=(.+)$/m)?.[1];
  assert.ok(api, 'thiếu VITE_API_BASE_URL trong .env.desktop');
  const { origin, protocol } = new URL(api);
  assert.equal(protocol, 'https:');
  assert.ok(csp['connect-src'].split(' ').includes(origin), `${origin} chưa có trong connect-src`);
  assert.ok(csp['connect-src'].split(' ').includes('https://openrouter.ai'), 'https://openrouter.ai chưa có trong connect-src');
});

test('the desktop app never runs script from elsewhere', () => {
  assert.equal(csp['script-src'], "'self'");
  assert.equal(csp['default-src'], "'self'");
});

test('the backend accepts both desktop origins', () => {
  const app = read('../backend/src/app.ts');
  for (const origin of ['tauri://localhost', 'http://tauri.localhost']) assert.ok(app.includes(`'${origin}'`), origin);
});
