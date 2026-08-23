// Design Ref: §4 #9~#11 — 신고 접수, 기존 장애에 붙이기, 유사 진행 장애
import { get, post, ok, readJson } from '../router.js';
import * as auth from '../auth.js';
import * as repo from '../repo.js';
import * as rules from '../rules.js';
import { safeEstimate } from '../ai.js';
import * as paymentLog from '../integrations/paymentLog.js';
import { CHANNELS, SYMPTOMS, IMPACT_SCOPES, LABEL, MERGE_WINDOW_MIN, isCode } from '../codes.js';
import { nowIso, addMinutes, minutesBetween } from '../time.js';
import { validation, notFound } from '../errors.js';

function validate(body) {
  const fields = {};
  if (!body.merchantCode) fields.merchantCode = '가맹점 코드는 필수입니다';
  else if (!repo.getMerchant(body.merchantCode)) fields.merchantCode = '등록되지 않은 가맹점입니다';
  if (!body.channel) fields.channel = '접수 경로는 필수입니다';
  else if (!isCode(CHANNELS, body.channel)) fields.channel = '접수 경로 코드가 올바르지 않습니다';
  if (!body.symptomCode) fields.symptomCode = '증상은 필수입니다';
  else if (!isCode(SYMPTOMS, body.symptomCode)) fields.symptomCode = '증상 코드가 올바르지 않습니다';
  if (body.symptomCode === 'ETC' && !(body.symptomNote || '').trim()) {
    fields.symptomNote = '증상이 기타면 증상 상세는 필수입니다';
  }
  if ((body.symptomNote || '').length > 500) fields.symptomNote = '증상 상세는 500자 이내입니다';
  if (!body.impactScope) fields.impactScope = '영향 범위는 필수입니다';
  else if (!isCode(IMPACT_SCOPES, body.impactScope)) fields.impactScope = '영향 범위 코드가 올바르지 않습니다';
  if ((body.transactionId || '').length > 30) fields.transactionId = '거래ID는 30자 이내입니다';
  if (Object.keys(fields).length) throw validation('입력값을 확인하세요', fields);
}

/** 거래ID 가 있으면 결제 로그를 조회해 응답코드·발생시각을 채운다. 실패해도 접수는 계속된다. */
function resolveFromPaymentLog(body, user) {
  const result = { responseCode: (body.responseCode || '').trim() || null, occurredAt: null, degraded: false, found: null };
  const tx = (body.transactionId || '').trim();
  if (!tx) return result;
  try {
    if (user.can_read_payment_log) repo.writeAudit(user.user_id, 'PAYMENT_LOG_READ', tx, `context=intake`);
    const row = user.can_read_payment_log ? paymentLog.lookup(tx) : null;
    if (row) {
      result.found = true;
      result.responseCode = row.response_code;
      result.occurredAt = row.processed_at;
    } else if (user.can_read_payment_log) {
      result.found = false;
    }
  } catch {
    // 결제 로그 조회 실패 — 수동 입력된 응답코드를 사용하고 접수는 계속한다
    result.degraded = true;
  }
  return result;
}

/* ---------- #11 유사 진행 장애 ---------- */
get('/api/reports/similar-open', async (ctx) => {
  auth.requireUser(ctx);
  const code = ctx.query.get('responseCode');
  const at = ctx.query.get('at') || nowIso();
  if (!code) return ok(ctx.res, { similar: [], windowMinutes: MERGE_WINDOW_MIN });
  const since = addMinutes(at, -MERGE_WINDOW_MIN);
  const rows = repo.findOpenByResponseCode(code, since)
    .filter((r) => Math.abs(minutesBetween(r.occurred_at, at)) <= MERGE_WINDOW_MIN);
  return ok(ctx.res, {
    windowMinutes: MERGE_WINDOW_MIN,
    similar: rows.map((r) => ({
      incidentNo: r.incident_no, responseCode: r.response_code, occurredAt: r.occurred_at,
      status: r.status, statusLabel: LABEL.status[r.status], bundledCount: r.report_count,
      affectedCount: r.affected_count, ownerId: r.owner_id,
      ownerName: r.owner_id ? (repo.getUser(r.owner_id)?.name ?? r.owner_id) : null, isCritical: !!r.is_critical,
      aiCause: r.ai_cause, aiCauseLabel: r.ai_cause ? LABEL.cause[r.ai_cause] ?? r.ai_cause : null,
    })),
  });
});

/* ---------- #9 신고 접수 ---------- */
post('/api/reports', async (ctx) => {
  const user = auth.requireRole(ctx, 'OPS', 'LEAD');
  const body = await readJson(ctx.req);
  validate(body);

  const log = resolveFromPaymentLog(body, user);
  const reportedAt = nowIso();
  const occurredAt = log.occurredAt || body.occurredAt || reportedAt;

  // BR-1 — 같은 응답코드로 30분 안에 들어온 신고는 하나의 장애로 묶는다
  const target = rules.findMergeTarget(log.responseCode, occurredAt);
  let incidentNo;
  let merged = false;

  if (target) {
    incidentNo = target.incident_no;
    merged = true;
  } else {
    const ai = safeEstimate({
      responseCode: log.responseCode, symptomCode: body.symptomCode,
      symptomText: body.symptomNote, impactScope: body.impactScope,
    });
    incidentNo = repo.createIncident({
      responseCode: log.responseCode, occurredAt, impactScope: body.impactScope,
      aiCause: ai.aiCause, aiConfidence: ai.confidence,
    });
  }

  const reportNo = repo.createReport(incidentNo, {
    merchantCode: body.merchantCode, channel: body.channel, transactionId: (body.transactionId || '').trim() || null,
    responseCode: log.responseCode, symptomCode: body.symptomCode, symptomNote: (body.symptomNote || '').slice(0, 500),
    impactScope: body.impactScope, contact: (body.contact || '').trim() || null,
    occurredAt, reportedAt, reporterId: user.user_id,
  });
  const counts = repo.recountIncident(incidentNo);

  // BR-4 — 영향 범위가 다수 가맹점이면 파트장에게 즉시 알림
  const leadNotified = rules.notifyLeadIfMulti(incidentNo, body.impactScope, body.merchantCode);
  if (body.impactScope === 'MULTI') repo.updateIncident(incidentNo, { impact_scope: 'MULTI' });

  repo.writeAudit(user.user_id, merged ? 'REPORT_MERGED' : 'REPORT_CREATED', reportNo, `incident=${incidentNo}`);

  return ok(ctx.res, {
    reportNo, incidentNo, merged, bundledCount: counts.reportCount, leadNotified,
    paymentLog: { degraded: log.degraded, found: log.found, responseCode: log.responseCode },
  });
});

/* ---------- #10 기존 장애에 붙이기 ---------- */
post('/api/reports/attach', async (ctx) => {
  const user = auth.requireRole(ctx, 'OPS', 'LEAD');
  const body = await readJson(ctx.req);
  validate(body);
  const inc = repo.getIncident(body.incidentNo);
  if (!inc) throw notFound('붙일 장애를 찾을 수 없습니다');
  rules.assertMutable(inc);

  const log = resolveFromPaymentLog(body, user);
  const reportedAt = nowIso();
  const occurredAt = log.occurredAt || body.occurredAt || reportedAt;

  const reportNo = repo.createReport(inc.incident_no, {
    merchantCode: body.merchantCode, channel: body.channel, transactionId: (body.transactionId || '').trim() || null,
    responseCode: log.responseCode || inc.response_code, symptomCode: body.symptomCode,
    symptomNote: (body.symptomNote || '').slice(0, 500), impactScope: body.impactScope,
    contact: (body.contact || '').trim() || null, occurredAt, reportedAt, reporterId: user.user_id,
  });
  const counts = repo.recountIncident(inc.incident_no);
  const leadNotified = rules.notifyLeadIfMulti(inc.incident_no, body.impactScope, body.merchantCode);
  repo.writeAudit(user.user_id, 'REPORT_ATTACHED', reportNo, `incident=${inc.incident_no}`);

  return ok(ctx.res, {
    reportNo, incidentNo: inc.incident_no, merged: true, bundledCount: counts.reportCount, leadNotified,
    paymentLog: { degraded: log.degraded, found: log.found, responseCode: log.responseCode },
  });
});
