// Design Ref: §3 — 경로 매칭 + JSON 응답 + 에러 매핑
import { AppError } from './errors.js';

const routes = [];

export function route(method, pattern, handler) {
  const keys = [];
  const regex = new RegExp('^' + pattern.replace(/:([A-Za-z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, regex, keys, handler });
}
export const get = (p, h) => route('GET', p, h);
export const post = (p, h) => route('POST', p, h);

export function match(method, pathname) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.regex.exec(pathname);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    return { handler: r.handler, params };
  }
  return null;
}

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

export const ok = (res, data) => sendJson(res, 200, { ok: true, data });

export function fail(res, err) {
  if (err instanceof AppError) {
    return sendJson(res, err.status, {
      ok: false,
      error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) },
    });
  }
  console.error('[unhandled]', err);
  return sendJson(res, 500, { ok: false, error: { code: 'INTERNAL', message: '서버 오류가 발생했습니다' } });
}

export function readJson(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new AppError('VALIDATION', 400, '요청 본문이 너무 큽니다')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new AppError('VALIDATION', 400, 'JSON 형식이 아닙니다')); }
    });
    req.on('error', reject);
  });
}
