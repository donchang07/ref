// Design Ref: §9 — SPA 셸. 해시 라우팅 · 로그인 · 공통 위젯
import { api, ApiError } from './api.js';
import { renderList } from './screens/list.js';
import { renderIntake } from './screens/intake.js';
import { renderInvestigate } from './screens/investigate.js';
import { renderKpi } from './screens/kpi.js';

/* ---------- DOM 헬퍼 ---------- */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k === 'disabled') el.disabled = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  children.flat(Infinity).forEach((c) => {
    if (c === null || c === undefined || c === false) return;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  });
  return el;
}
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

/* ---------- 공통 상태 위젯 (상태 처리 5종) ---------- */
export const loadingBox = (text = '불러오는 중…') => h('div', { class: 'loading' }, h('span', { class: 'spinner' }), text);
export const emptyBox = (text) => h('div', { class: 'empty' }, text);
export const errorBox = (text, onRetry) => h('div', { class: 'banner banner-error' },
  h('div', {}, text), onRetry ? h('button', { class: 'btn btn-sm', style: 'margin-left:auto', onClick: onRetry }, '다시 시도') : null);
export const deniedBox = (text = '이 화면을 볼 권한이 없습니다') => h('div', { class: 'banner banner-warn' }, text);

export function toast(message, kind = 'info') {
  const el = h('div', { class: `toast toast-${kind}` }, message);
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), 4200);
}

export function modal(title, bodyNode, actions) {
  const root = document.getElementById('modal-root');
  const close = () => clear(root);
  const back = h('div', { class: 'modal-back', onClick: (e) => { if (e.target === back) close(); } },
    h('div', { class: 'modal' },
      h('div', { class: 'panel-head' }, h('h2', {}, title), h('button', { class: 'btn btn-sm', onClick: close }, '닫기')),
      h('div', { class: 'panel-body' }, bodyNode),
      actions ? h('div', { class: 'panel-foot' }, ...actions(close)) : null));
  clear(root).append(back);
  return close;
}

/* ---------- 세션 ---------- */
export const state = { user: null, codes: null };

export const label = (kind, code) => {
  const list = { channel: state.codes?.channels, symptom: state.codes?.symptoms, impact: state.codes?.impactScopes,
    status: state.codes?.statuses, cause: state.codes?.causes, role: state.codes?.roles }[kind] || [];
  return list.find((x) => x.code === code)?.label ?? code ?? '—';
};

/* ---------- 라우팅 ---------- */
const ROUTES = [
  { path: /^#\/list/, screen: 'list', render: renderList },
  { path: /^#\/intake/, screen: 'intake', render: renderIntake },
  { path: /^#\/incident\/([^/?]+)/, screen: 'incident', render: renderInvestigate },
  { path: /^#\/kpi/, screen: 'kpi', render: renderKpi },
];

export const go = (hash) => { window.location.hash = hash; };

function shell(active) {
  const nav = (key, hash, text) => h('button', {
    'aria-current': active === key ? 'page' : null, onClick: () => go(hash),
  }, text);
  return h('div', {},
    h('div', { class: 'hf-util' },
      h('span', {}, '헥토파이낸셜 서비스운영'),
      h('span', {}, '|'),
      h('strong', {}, `${state.user.name} (${label('role', state.user.role)})`),
      h('button', {
        onClick: async () => { await api.post('/api/auth/logout'); state.user = null; boot(); },
      }, '로그아웃')),
    h('div', { class: 'hf-gnb' },
      h('div', { class: 'hf-logo' }, h('b', {}, 'hecto'), h('span', {}, '결제 장애 대응')),
      h('nav', { class: 'hf-nav' },
        nav('list', '#/list', '신고 목록'),
        nav('intake', '#/intake', '신고 접수'),
        nav('kpi', '#/kpi', '지표'))),
    h('div', { id: 'screen' }));
}

let currentScreen = null;

async function route() {
  if (!state.user) return;
  const hash = window.location.hash || '#/list';
  const hit = ROUTES.find((r) => r.path.test(hash)) || ROUTES[0];
  const params = hash.match(hit.path)?.slice(1) ?? [];

  const root = document.getElementById('root');
  if (currentScreen !== hit.screen || !document.getElementById('screen')) {
    clear(root).append(shell(hit.screen));
    currentScreen = hit.screen;
  } else {
    // 활성 메뉴 갱신
    clear(root).append(shell(hit.screen));
  }
  const mount = document.getElementById('screen');
  clear(mount).append(loadingBox());
  try {
    await hit.render(mount, ...params);
  } catch (err) {
    clear(mount).append(h('div', { class: 'hf-main' }, errorBox(err.message || '화면을 불러오지 못했습니다', () => route())));
  }
}

/* ---------- 로그인 화면 ---------- */
async function renderLogin(root) {
  const { users } = await api.get('/api/auth/users');
  const sel = h('select', {},
    ...users.map((u) => h('option', { value: u.userId },
      `${u.name} · ${({ OPS: '서비스운영 담당', LEAD: '운영 파트장', DEV: '개발 담당' })[u.role]}${u.canReadPaymentLog ? '' : ' (결제로그 조회 불가)'}`)));
  const err = h('div', { class: 'err-msg' });
  const submit = async () => {
    err.textContent = '';
    try {
      const { user } = await api.post('/api/auth/login', { userId: sel.value });
      state.user = user;
      state.codes = await api.get('/api/meta/codes');
      if (!window.location.hash) window.location.hash = '#/list';
      route();
    } catch (e) { err.textContent = e.message; }
  };
  clear(root).append(h('div', { class: 'login-wrap' },
    h('div', { class: 'login-card' },
      h('div', { class: 'hf-logo', style: 'gap:10px' },
        h('b', { style: 'color:var(--hf-navy)' }, 'hecto'),
        h('span', { style: 'color:var(--hf-muted)' }, '결제 장애 대응')),
      h('h1', {}, '결제 장애 신고와 대응 이력'),
      h('p', { class: 'muted', style: 'margin:0;font-size:13px' }, '내부망 데모 — 역할을 선택해 로그인합니다.'),
      h('div', { class: 'field' }, h('label', {}, '사용자'), sel),
      err,
      h('button', { class: 'btn btn-primary', style: 'height:42px', onClick: submit }, '로그인'))));
}

/* ---------- 부트 ---------- */
export async function boot() {
  const root = document.getElementById('root');
  try {
    const { user } = await api.get('/api/auth/me');
    state.user = user;
    state.codes = await api.get('/api/meta/codes');
    if (!window.location.hash) window.location.hash = '#/list';
    route();
  } catch (e) {
    if (e instanceof ApiError && (e.code === 'UNAUTHENTICATED' || e.status === 401)) return renderLogin(root);
    clear(root).append(h('div', { class: 'hf-main' }, errorBox(e.message, boot)));
  }
}

window.addEventListener('hashchange', route);
boot();
