// 서버 통신 얇은 래퍼 — 오류는 {code, message, fields} 로 정규화한다
export class ApiError extends Error {
  constructor(code, message, fields, status) {
    super(message); this.code = code; this.fields = fields || null; this.status = status;
  }
}

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError('NETWORK', '서버에 연결할 수 없습니다', null, 0);
  }
  let json = null;
  try { json = await res.json(); } catch { /* 본문 없음 */ }
  if (!res.ok || !json?.ok) {
    const e = json?.error || {};
    throw new ApiError(e.code || 'INTERNAL', e.message || '요청을 처리하지 못했습니다', e.fields, res.status);
  }
  return json.data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
};

/* ---------- 표시 유틸 ---------- */
const KST = { timeZone: 'Asia/Seoul' };
export const fmtTime = (iso) => (iso ? new Intl.DateTimeFormat('ko-KR', { ...KST, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—');
export const fmtDateTime = (iso) => (iso ? new Intl.DateTimeFormat('ko-KR', { ...KST, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(iso)) : '—');
export const fmtDate = (iso) => (iso ? new Intl.DateTimeFormat('ko-KR', { ...KST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)) : '—');
export const fmtAmount = (n) => (n === null || n === undefined ? '—' : `${Number(n).toLocaleString('ko-KR')} 원`);
export const fmtMinutes = (m) => (m === null || m === undefined ? '—' : `${m}분`);
