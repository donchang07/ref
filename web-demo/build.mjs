// 브라우저 단독 실행용 데모 번들러
//
// app/ 의 서버 코드(라우트·업무 규칙·AI·KPI·시드·DDL)와 화면 코드를 그대로 가져와
// 단일 HTML 파일로 묶는다. SQLite 는 sql.js(asm.js 빌드)로 대체하고, node:http 대신
// fetch 를 가로채 같은 라우터에 태운다. 즉 데모도 실서버와 같은 코드 경로를 탄다.
//
// 사용: node web-demo/build.mjs   →  web-demo/hecto-incident-demo.html
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..');
const APP = join(ROOT, 'app');
const SQLJS = process.env.SQLJS
  || [join(ROOT, 'node_modules/sql.js/dist/sql-asm.js'), join(here, 'vendor/sql-asm.js')].find(existsSync);
if (!SQLJS) throw new Error('sql.js 를 찾지 못했습니다. `npm install sql.js` 후 다시 실행하세요.');

/* ---------- ESM → 레지스트리 변환 ---------- */
function transform(src, id) {
  const exported = [];
  let out = src;

  // import
  out = out.replace(/^import\s+\*\s+as\s+(\w+)\s+from\s+'([^']+)';$/gm,
    (_, ns, spec) => `const ${ns} = __req(${JSON.stringify(resolveId(spec, id))});`);
  out = out.replace(/^import\s+\{([^}]+)\}\s+from\s+'([^']+)';$/gm,
    (_, names, spec) => `const {${names}} = __req(${JSON.stringify(resolveId(spec, id))});`);
  out = out.replace(/^import\s+'([^']+)';$/gm,
    (_, spec) => `__req(${JSON.stringify(resolveId(spec, id))});`);

  // export
  out = out.replace(/^export\s+(async\s+)?function\s+(\w+)/gm, (_, a, n) => { exported.push(n); return `${a || ''}function ${n}`; });
  out = out.replace(/^export\s+class\s+(\w+)/gm, (_, n) => { exported.push(n); return `class ${n}`; });
  out = out.replace(/^export\s+const\s+(\w+)/gm, (_, n) => { exported.push(n); return `const ${n}`; });

  return `__def(${JSON.stringify(id)}, function () {\n${out}\nreturn { ${exported.join(', ')} };\n});`;
}

const resolveId = (spec, fromId) => {
  if (!spec.startsWith('.')) return spec;
  return relative(APP, resolve(dirname(join(APP, fromId)), spec)).split('\\').join('/');
};

const read = (rel) => readFileSync(join(APP, rel), 'utf8');
const strip = (src) => src
  .replace(/^import .*;$/gm, '')
  .replace(/^export\s+(async\s+)?function\s+(\w+)/gm, (_, a, n) => `${a || ''}function ${n}`)
  .replace(/^export\s+class\s+/gm, 'class ')
  .replace(/^export\s+const\s+/gm, 'const ');

/* ---------- 서버 모듈 (그대로 사용) ---------- */
const SERVER_MODULES = [
  'server/codes.js', 'server/time.js', 'server/errors.js', 'server/faults.js',
  'server/repo.js', 'server/ai.js', 'server/rules.js', 'server/kpi.js', 'server/seed.js',
  'server/integrations/paymentLog.js', 'server/integrations/merchant.js',
  'server/integrations/monitoring.js', 'server/integrations/notice.js',
  'server/routes/auth.js', 'server/routes/lookup.js', 'server/routes/reports.js',
  'server/routes/incidents.js', 'server/routes/kpi.js', 'server/routes/admin.js',
];

// db.js 는 node:sqlite → sql.js 로 바꾼다. 스키마(DDL)는 원본에서 그대로 떼어 쓴다.
const dbSrc = read('server/db.js');
const DDL = dbSrc.match(/const DDL = `([\s\S]*?)`;/)[1];
const dbModule = `__def("server/db.js", function () {
const DDL = \`${DDL}\`;
let db = null;
function getDb() {
  if (db) return db;
  db = new __SQL();
  db.run(DDL);
  return db;
}
function closeDb() { if (db) { db.close(); db = null; } }
function nextNo(prefix, dateStr) {
  const d = getDb();
  const key = prefix + '-' + dateStr;
  d.prepare('INSERT INTO seq(name, value) VALUES(?, 0) ON CONFLICT(name) DO NOTHING').run(key);
  d.prepare('UPDATE seq SET value = value + 1 WHERE name = ?').run(key);
  const { value } = d.prepare('SELECT value FROM seq WHERE name = ?').get(key);
  const no = prefix + '-' + dateStr + '-' + String(value).padStart(3, '0');
  if (no.length !== 14) throw new Error('채번 형식 오류(문자 14 아님): ' + no);
  return no;
}
const DB_PATH = ':memory:';
return { getDb, closeDb, nextNo, DB_PATH };
});`;

// router.js — readJson 만 브라우저용으로 교체 (스트림 대신 이미 파싱된 본문을 읽는다)
let routerSrc = read('server/router.js');
routerSrc = routerSrc.replace(/export function readJson\(req[\s\S]*$/,
  `export function readJson(req) { return Promise.resolve(req.__body ?? {}); }\n`);

// auth.js — node:crypto 제거
const authSrc = read('server/auth.js')
  .replace("import { randomUUID } from 'node:crypto';", 'const randomUUID = () => crypto.randomUUID();');

const serverBundle = [
  transform(routerSrc, 'server/router.js'),
  transform(authSrc, 'server/auth.js'),
  dbModule,
  ...SERVER_MODULES.map((m) => transform(read(m), m)),
].join('\n\n');

/* ---------- 프런트엔드 (연결식 번들, 화면은 IIFE 로 감싸 이름 충돌을 막는다) ---------- */
const screens = ['list', 'intake', 'investigate', 'kpi'];
const frontBundle = [
  strip(read('public/js/api.js')),
  `let ${screens.map((s) => `render${s[0].toUpperCase()}${s.slice(1)}`).join(', ')};`,
  ...screens.map((s) => {
    const name = `render${s[0].toUpperCase()}${s.slice(1)}`;
    return `(function () {\n${strip(read(`public/js/screens/${s}.js`))}\n${name} = ${name}_local;\n})();`
      .replace(new RegExp(`function ${name}\\(`), `function ${name}_local(`)
      .replace(new RegExp(`${name} = ${name}_local`), `${name} = ${name}_local`);
  }),
  strip(read('public/js/app.js')),
].join('\n\n');

/* ---------- 조립 ---------- */
const css = readFileSync(join(APP, 'public/css/hecto.css'), 'utf8');
const sqljs = readFileSync(SQLJS, 'utf8');

const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>결제 장애 대응 · 헥토파이낸셜 (브라우저 데모)</title>
<style>
${css}
.demo-note { background: #061a33; color: #9fb4cc; font-size: 12px; padding: 7px 28px; line-height: 1.6; }
.demo-note b { color: #fff; }
</style>
</head>
<body>
<div class="demo-note">브라우저 안에서 도는 데모입니다 — 실제 서버 코드와 SQLite 스키마를 그대로 쓰며, 데이터는 <b>이 탭의 메모리</b>에만 남고 새로고침하면 초기화됩니다. 로그인은 역할만 고르면 됩니다.</div>
<div id="root"><div class="loading"><span class="spinner"></span>SQLite 엔진을 불러오는 중…</div></div>
<div class="toast-wrap" id="toasts"></div>
<div id="modal-root"></div>

<script>
${sqljs}
</script>

<script>
(function () {
  'use strict';

  /* ===== node:sqlite (DatabaseSync) 를 sql.js 위에 얹는 얇은 어댑터 ===== */
  function makeAdapter(SQL) {
    const norm = (p) => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
    return class Database {
      constructor() { this._db = new SQL.Database(); }
      run(sql) { this._db.run(sql); }
      exec(sql) { this._db.run(sql); }
      close() { this._db.close(); }
      prepare(sql) {
        const db = this._db;
        return {
          all(...params) {
            const st = db.prepare(sql); st.bind(norm(params));
            const rows = []; while (st.step()) rows.push(st.getAsObject()); st.free(); return rows;
          },
          get(...params) {
            const st = db.prepare(sql); st.bind(norm(params));
            const row = st.step() ? st.getAsObject() : undefined; st.free(); return row;
          },
          run(...params) { db.run(sql, norm(params)); return { changes: db.getRowsModified() }; },
        };
      }
    };
  }

  /* ===== 모듈 레지스트리 ===== */
  const __mods = {}, __cache = {};
  function __def(id, fn) { __mods[id] = fn; }
  function __req(id) {
    if (!(id in __cache)) {
      if (!__mods[id]) throw new Error('모듈을 찾을 수 없습니다: ' + id);
      __cache[id] = __mods[id]();
    }
    return __cache[id];
  }
  let __SQL;

  /* ===== 서버 코드 (app/server 에서 그대로 가져옴) ===== */
${serverBundle}

  /* ===== node:http 대신 fetch 를 가로채 같은 라우터에 태운다 ===== */
  function startDemoServer() {
    const { match, sendJson, fail } = __req('server/router.js');
    const auth = __req('server/auth.js');
    const { getDb } = __req('server/db.js');
    const { ensureSeed } = __req('server/seed.js');
    const { startFeed } = __req('server/integrations/paymentLog.js');

    ['server/routes/auth.js', 'server/routes/lookup.js', 'server/routes/reports.js',
     'server/routes/incidents.js', 'server/routes/kpi.js', 'server/routes/admin.js'].forEach(__req);

    getDb();
    ensureSeed();
    startFeed();

    let cookie = '';   // 브라우저 쿠키 대신 데모 전용 세션 보관

    const realFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : input.url;
      if (!url.startsWith('/api/')) return realFetch(input, init);

      const u = new URL(url, 'http://demo.local');
      const method = (init && init.method) || 'GET';
      const hit = match(method, u.pathname);

      const res = {
        _status: 200, _headers: {}, _body: '',
        setHeader(k, v) { this._headers[k] = v; },
        writeHead(status, headers) { this._status = status; Object.assign(this._headers, headers || {}); return this; },
        end(body) { this._body = body ?? ''; },
      };
      if (!hit) {
        sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: '없는 API 경로입니다' } });
      } else {
        const req = { method, url, headers: { cookie }, __body: init && init.body ? JSON.parse(init.body) : {} };
        const ctx = { req, res, params: hit.params, query: u.searchParams, user: null };
        try {
          ctx.user = auth.userFromCookie(cookie);
          await hit.handler(ctx);
        } catch (err) { fail(res, err); }
      }
      const setCookie = res._headers['Set-Cookie'];
      if (setCookie) cookie = setCookie.split(';')[0];
      return new Response(res._body, {
        status: res._status,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    };
  }

  /* ===== 화면 (app/public 에서 그대로 가져옴) ===== */
  function startUi() {
${frontBundle}
  }

  /* ===== 부팅 ===== */
  initSqlJs().then(function (SQL) {
    __SQL = makeAdapter(SQL);
    startDemoServer();
    startUi();
  }).catch(function (e) {
    document.getElementById('root').innerHTML =
      '<div class="hf-main"><div class="banner banner-error">SQLite 엔진을 불러오지 못했습니다 — ' + e.message + '</div></div>';
  });
})();
</script>
</body>
</html>
`;

const outPath = join(here, 'hecto-incident-demo.html');
writeFileSync(outPath, html);
console.log(`${outPath} — ${(html.length / 1024 / 1024).toFixed(2)} MB (단독 실행용)`);

// Artifact 배포용 — doctype/html/head/body 래퍼 없이 내용만 남긴다
const artifact = html
  .replace(/^[\s\S]*?<meta name="viewport"[^>]*>\n/, '')
  .replace(/<\/head>\n<body>\n/, '')
  .replace(/<\/body>\n<\/html>\n?$/, '');
const artifactPath = join(here, 'artifact.html');
writeFileSync(artifactPath, artifact.replace(/<title>[^<]*<\/title>/, '<title>헥토 결제 장애 대응</title>'));
console.log(`${artifactPath} — ${(artifact.length / 1024 / 1024).toFixed(2)} MB (Artifact 배포용)`);
