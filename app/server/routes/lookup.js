// Design Ref: §4 #4~#6, #23~#24, #27 — 코드/가맹점/거래 조회, 알림, 알람, 감사 기록
import { get, ok } from '../router.js';
import * as auth from '../auth.js';
import * as repo from '../repo.js';
import * as paymentLog from '../integrations/paymentLog.js';
import * as merchantSys from '../integrations/merchant.js';
import * as monitoring from '../integrations/monitoring.js';
import { CHANNELS, SYMPTOMS, IMPACT_SCOPES, STATUSES, CAUSES, ROLES, MERGE_WINDOW_MIN, ELAPSED_WARN_MIN, FIRST_REPLY_TARGET_MIN } from '../codes.js';
import { OPS_TOOL_URL } from '../rules.js';
import { notFound } from '../errors.js';

get('/api/meta/codes', async (ctx) => {
  auth.requireUser(ctx);
  return ok(ctx.res, {
    channels: CHANNELS, symptoms: SYMPTOMS, impactScopes: IMPACT_SCOPES,
    statuses: STATUSES, causes: CAUSES, roles: ROLES,
    rules: { mergeWindowMinutes: MERGE_WINDOW_MIN, elapsedWarnMinutes: ELAPSED_WARN_MIN, firstReplyTargetMinutes: FIRST_REPLY_TARGET_MIN },
    opsToolUrl: OPS_TOOL_URL,
  });
});

get('/api/merchants', async (ctx) => {
  const user = auth.requireUser(ctx);
  // 연락처(개인정보)는 접수 화면 컨텍스트(context=intake)에서만 반환한다
  const intake = ctx.query.get('context') === 'intake' && (user.role === 'OPS' || user.role === 'LEAD');
  const rows = merchantSys.search(ctx.query.get('q') || '', { withContact: intake });
  return ok(ctx.res, {
    merchants: rows.map((m) => ({
      merchantCode: m.merchant_code, merchantName: m.merchant_name, contractService: m.contract_service,
      ...(intake ? { managerName: m.manager_name, managerContact: m.manager_contact } : {}),
    })),
    contactVisible: intake,
  });
});

get('/api/payment-log/:transactionId', async (ctx) => {
  const user = auth.requirePaymentLogRead(ctx);
  const tx = ctx.params.transactionId;
  // 조회한 거래ID·조회자·시각을 감사 기록에 남긴다
  repo.writeAudit(user.user_id, 'PAYMENT_LOG_READ', tx, `by=${user.user_id}`);
  const row = paymentLog.lookup(tx);
  if (!row) throw notFound('거래를 찾을 수 없습니다');
  return ok(ctx.res, {
    transaction: {
      transactionId: row.transaction_id, merchantCode: row.merchant_code, responseCode: row.response_code,
      responseMessage: row.response_message, processedAt: row.processed_at, payMethod: row.pay_method, amount: row.amount,
    },
    feed: paymentLog.feedState(),
  });
});

get('/api/notifications', async (ctx) => {
  const user = auth.requireUser(ctx);
  return ok(ctx.res, { notifications: repo.listNotifications(user.role) });
});

get('/api/monitoring/alarms', async (ctx) => {
  auth.requireUser(ctx);
  return ok(ctx.res, { alarms: monitoring.alarms(20) });
});

get('/api/audit', async (ctx) => {
  auth.requireRole(ctx, 'LEAD');
  return ok(ctx.res, { audit: repo.listAudit(ctx.query.get('limit') || 100) });
});
