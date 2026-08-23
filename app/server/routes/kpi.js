// Design Ref: §4 #22 — KPI
import { get, ok } from '../router.js';
import * as auth from '../auth.js';
import { collect } from '../kpi.js';

get('/api/kpi', async (ctx) => {
  auth.requireUser(ctx);
  return ok(ctx.res, collect());
});
