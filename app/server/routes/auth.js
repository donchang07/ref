// Design Ref: §4 #1~#3 — 데모 로그인
import { get, post, ok, readJson } from '../router.js';
import * as auth from '../auth.js';
import * as repo from '../repo.js';
import { validation } from '../errors.js';

post('/api/auth/login', async (ctx) => {
  const body = await readJson(ctx.req);
  if (!body.userId) throw validation('사용자를 선택하세요', { userId: '필수' });
  const { sid, user } = auth.login(String(body.userId));
  ctx.res.setHeader('Set-Cookie', `${auth.COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax`);
  return ok(ctx.res, { user });
});

post('/api/auth/logout', async (ctx) => {
  const sid = (ctx.req.headers.cookie || '').match(new RegExp(`${auth.COOKIE}=([^;]+)`))?.[1];
  if (sid) auth.logout(sid);
  ctx.res.setHeader('Set-Cookie', `${auth.COOKIE}=; Path=/; Max-Age=0`);
  return ok(ctx.res, { loggedOut: true });
});

get('/api/auth/me', async (ctx) => {
  const u = auth.requireUser(ctx);
  return ok(ctx.res, { user: auth.publicUser(u) });
});

get('/api/auth/users', async (ctx) => ok(ctx.res, {
  users: repo.listUsers().map((u) => ({
    userId: u.user_id, name: u.name, role: u.role, canReadPaymentLog: !!u.can_read_payment_log,
  })),
}));
