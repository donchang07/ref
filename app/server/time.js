// 데모 시각 유틸 — 저장은 UTC ISO, 표시는 클라이언트에서 KST 변환
export const nowIso = () => new Date().toISOString();
export const iso = (d) => new Date(d).toISOString();
export const minutesBetween = (a, b) => (new Date(b) - new Date(a)) / 60000;
export const addMinutes = (d, m) => new Date(new Date(d).getTime() + m * 60000).toISOString();
export const addYears = (d, y) => {
  const t = new Date(d); t.setUTCFullYear(t.getUTCFullYear() + y); return t.toISOString();
};
/** 채번용 YYMMDD (KST 기준) */
export const yymmdd = (d = new Date()) => {
  const kst = new Date(new Date(d).getTime() + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(kst.getUTCFullYear() % 100)}${p(kst.getUTCMonth() + 1)}${p(kst.getUTCDate())}`;
};
