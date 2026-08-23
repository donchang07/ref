// Design Ref: §4 #1~#3 — 데모 로그인과 역할 가드. 내부망 전용 가정(외부 인증 없음).
import { randomUUID } from 'node:crypto';
import * as repo from './repo.js';
import { unauthenticated, forbidden, notFound } from './errors.js';

const sessions = new Map();   // sid -> { userId, createdAt }
export const COOKIE = 'hf_sid';

export function login(userId) {
  const user = repo.getUser(userId);
  if (!user) throw notFound('등록되지 않은 사용자입니다');
  const sid = randomUUID();
  sessions.set(sid, { userId: user.user_id, createdAt: Date.now() });
  repo.writeAudit(user.user_id, 'LOGIN', user.user_id, `role=${user.role}`);
  return { sid, user: publicUser(user) };
}

export function logout(sid) { sessions.delete(sid); }

export function userFromCookie(cookieHeader) {
  const sid = parseCookies(cookieHeader)[COOKIE];
  if (!sid) return null;
  const s = sessions.get(sid);
  if (!s) return null;
  const u = repo.getUser(s.userId);
  return u ?? null;
}

export function requireUser(ctx) {
  if (!ctx.user) throw unauthenticated();
  return ctx.user;
}

export function requireRole(ctx, ...roles) {
  const u = requireUser(ctx);
  if (!roles.includes(u.role)) throw forbidden(`이 기능은 ${roles.join('/')} 권한이 필요합니다`);
  return u;
}

/** 결제 로그에는 거래 금액과 결제 수단이 포함되므로 조회 권한을 별도로 부여한다 */
export function requirePaymentLogRead(ctx) {
  const u = requireUser(ctx);
  if (!u.can_read_payment_log) throw forbidden('결제 로그 조회 권한이 없습니다');
  return u;
}

export const publicUser = (u) => ({
  userId: u.user_id, name: u.name, role: u.role, canReadPaymentLog: !!u.can_read_payment_log,
});

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
