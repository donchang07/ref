// Design Ref: §3 — HTTP 부트스트랩. 내부망 전용 가정이므로 기본 바인딩은 127.0.0.1
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './db.js';
import { ensureSeed } from './seed.js';
import { match, fail, sendJson } from './router.js';
import * as auth from './auth.js';
import { startFeed } from './integrations/paymentLog.js';

import './routes/auth.js';
import './routes/lookup.js';
import './routes/reports.js';
import './routes/incidents.js';
import './routes/kpi.js';
import './routes/admin.js';

const here = resolve(fileURLToPath(import.meta.url), '..');
const PUBLIC = resolve(here, '..', 'public');
const PORT = Number(process.env.PORT || 3200);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

async function serveStatic(res, pathname) {
  const rel = normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  const file = join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC)) { res.writeHead(403).end('forbidden'); return; }
  try {
    const buf = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  } catch {
    // SPA 폴백
    try {
      const buf = await readFile(join(PUBLIC, 'index.html'));
      res.writeHead(200, { 'Content-Type': MIME['.html'] }).end(buf);
    } catch { res.writeHead(404).end('not found'); }
  }
}

export function createApp() {
  return createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (!url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);

    const hit = match(req.method, url.pathname);
    if (!hit) return sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: '없는 API 경로입니다' } });

    const ctx = { req, res, params: hit.params, query: url.searchParams, user: null };
    try {
      ctx.user = auth.userFromCookie(req.headers.cookie);
      await hit.handler(ctx);
    } catch (err) {
      fail(res, err);
    }
  });
}

export function start({ port = PORT, host = HOST } = {}) {
  getDb();
  ensureSeed();
  startFeed();
  const server = createApp();
  return new Promise((resolveP) => {
    server.listen(port, host, () => {
      console.log(`헥토파이낸셜 결제 장애 대응 (데모)  →  http://${host}:${server.address().port}`);
      resolveP(server);
    });
  });
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  start();
}
