// 무의존 테스트 하네스 — 서버를 임시 DB로 띄우고 쿠키 세션을 관리한다
import { rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const results = { pass: 0, fail: 0, cases: [] };

export function ok(name, cond, extra = '') {
  if (cond) { results.pass += 1; results.cases.push(['PASS', name]); }
  else { results.fail += 1; results.cases.push(['FAIL', name, extra]); }
}
export const eq = (name, actual, expected) =>
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);

export function report(title) {
  console.log(`\n=== ${title} ===`);
  results.cases.forEach(([s, n, e]) => console.log(`${s === 'PASS' ? ' ok ' : 'FAIL'}  ${n}${e ? `  — ${e}` : ''}`));
  console.log(`\n${title}: ${results.pass} passed, ${results.fail} failed`);
  return results.fail === 0;
}

export async function startTestServer() {
  const dir = mkdtempSync(join(tmpdir(), 'hf-test-'));
  process.env.HECTO_DB = join(dir, 'test.db');
  const { start } = await import('../server/index.js');
  const server = await start({ port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    async stop() { server.close(); rmSync(dir, { recursive: true, force: true }); },
  };
}

export function client(base) {
  let cookie = '';
  async function call(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setC = res.headers.getSetCookie?.() ?? [];
    if (setC.length) cookie = setC.map((c) => c.split(';')[0]).join('; ');
    let json = null;
    try { json = await res.json(); } catch { /* 본문 없음 */ }
    return { status: res.status, body: json, data: json?.data, error: json?.error };
  }
  return {
    get: (p) => call('GET', p),
    post: (p, b) => call('POST', p, b),
    reset() { cookie = ''; },
  };
}
