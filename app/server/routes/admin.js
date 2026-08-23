// Design Ref: §4 #25~#26 — 데모용 장애 주입 (상태 처리 시연)
import { get, post, ok, readJson } from '../router.js';
import * as auth from '../auth.js';
import { faults, setFaults } from '../faults.js';
import { feedState } from '../integrations/paymentLog.js';

get('/api/admin/fault', async (ctx) => {
  auth.requireUser(ctx);
  return ok(ctx.res, { faults: { ...faults }, logFeed: feedState() });
});

post('/api/admin/fault', async (ctx) => {
  const user = auth.requireUser(ctx);
  const body = await readJson(ctx.req);
  const next = setFaults(body);
  return ok(ctx.res, { faults: next, logFeed: feedState(), by: user.user_id });
});
