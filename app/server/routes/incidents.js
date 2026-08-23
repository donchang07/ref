// Design Ref: §4 #7~#8, #12~#21 — 목록/상세/조사·조치/중대선언/공지/분리
import { get, post, ok, readJson } from '../router.js';
import * as auth from '../auth.js';
import * as repo from '../repo.js';
import * as rules from '../rules.js';
import { safeEstimate } from '../ai.js';
import * as paymentLog from '../integrations/paymentLog.js';
import * as noticeSys from '../integrations/notice.js';
import { LABEL, CAUSES, ELAPSED_WARN_MIN } from '../codes.js';
import { nowIso, minutesBetween } from '../time.js';
import { notFound, validation } from '../errors.js';

const round = (n) => (n === null || n === undefined ? null : Math.round(n));

/** 증상 요약 — 최대 40자 */
function summarize(symptomCode, note) {
  const base = (note || '').trim() || LABEL.symptom[symptomCode] || '';
  return base.length > 40 ? `${base.slice(0, 39)}…` : base;
}

function elapsedMinutes(row) {
  const from = row.first_reported_at || row.occurred_at || row.created_at;
  const to = row.closed_at || nowIso();
  return round(minutesBetween(from, to));
}

function loadIncident(no) {
  const inc = repo.getIncident(no);
  if (!inc) throw notFound('장애를 찾을 수 없습니다');
  return inc;
}

/* ---------- #7 목록 ---------- */
get('/api/incidents', async (ctx) => {
  const user = auth.requireUser(ctx);
  const tab = ctx.query.get('tab') || 'open';
  const feed = paymentLog.feedState();
  const rows = repo.listIncidents(tab, user.user_id).map((r) => {
    const reports = repo.listReports(r.incident_no);
    const firstReportedAt = reports[0]?.reported_at ?? r.created_at;
    const elapsed = elapsedMinutes({ ...r, first_reported_at: firstReportedAt });
    return {
      // 묶인 신고가 1건이면 신고번호를, 2건 이상이면 장애번호를 대표로 보여 준다
      displayNo: r.report_count > 1 ? r.incident_no : (r.first_report_no || r.incident_no),
      incidentNo: r.incident_no,
      merchantCode: r.report_count > 1 && r.affected_count > 1 ? null : r.first_merchant,
      merchantName: r.report_count > 1 && r.affected_count > 1
        ? `다수 가맹점 (${r.affected_count}곳)` : (r.first_merchant_name || r.first_merchant),
      summary: summarize(r.first_symptom, r.first_note),
      // 로그 조회가 끝나지 않은 건은 '조회중'으로 표시하고 목록은 먼저 보여 준다
      responseCode: r.response_code,
      responseCodePending: !r.response_code && r.status !== 'CLOSED',   // 로그 조회 미완료 → '조회중'
      bundledCount: r.report_count,
      aiCause: r.ai_cause,
      aiCauseLabel: r.ai_cause ? LABEL.cause[r.ai_cause] ?? r.ai_cause : null,
      status: r.status,
      statusLabel: LABEL.status[r.status],
      elapsedMinutes: elapsed,
      elapsedWarn: elapsed !== null && elapsed > ELAPSED_WARN_MIN && r.status !== 'CLOSED',
      isCritical: !!r.is_critical,
      ownerId: r.owner_id,
      firstReplyAt: r.first_reply_at,
      firstReplyMinutes: r.first_reply_at ? round(minutesBetween(firstReportedAt, r.first_reply_at)) : null,
      occurredAt: r.occurred_at,
      closedAt: r.closed_at,
    };
  });
  return ok(ctx.res, {
    tab,
    incidents: rows,
    logFeed: feed,           // 오류 상태: 마지막 수신 시각을 상단에 표시
    canDeclareCritical: user.role === 'LEAD',
    counts: {
      open: repo.listIncidents('open', user.user_id).length,
      mine: repo.listIncidents('mine', user.user_id).length,
      closed: repo.listIncidents('closed', user.user_id).length,
    },
  });
});

/* ---------- #8 상세 ---------- */
export function buildIncidentView(no, user) {
  const inc = loadIncident(no);
  const reports = repo.listReports(no);         // 연락처 제외
  const firstReportedAt = reports[0]?.reported_at ?? inc.created_at;

  // 시간대 분포 (5분 단위)
  const buckets = new Map();
  reports.forEach((r) => {
    const t = new Date(r.occurred_at);
    t.setUTCSeconds(0, 0);
    t.setUTCMinutes(Math.floor(t.getUTCMinutes() / 5) * 5);
    const k = t.toISOString();
    buckets.set(k, (buckets.get(k) || 0) + 1);
  });

  const ai = safeEstimate({
    responseCode: inc.response_code,
    symptomCode: reports[0]?.symptom_code,
    symptomText: reports.map((r) => r.symptom_note).filter(Boolean).join(' '),
    impactScope: inc.impact_scope,
  });

  const investigators = repo.listInvestigators(no);
  const readOnly = inc.status === 'CLOSED'
    || (user.role === 'DEV')
    || (!!inc.owner_id && inc.owner_id !== user.user_id && user.role !== 'LEAD');

  return {
    incident: {
      incidentNo: inc.incident_no,
      responseCode: inc.response_code,
      occurredAt: inc.occurred_at,
      status: inc.status,
      statusLabel: LABEL.status[inc.status],
      aiCause: inc.ai_cause,
      aiCauseLabel: inc.ai_cause ? LABEL.cause[inc.ai_cause] ?? inc.ai_cause : null,
      aiConfidence: inc.ai_confidence,
      confirmedCause: inc.confirmed_cause,
      confirmedCauseLabel: inc.confirmed_cause ? LABEL.cause[inc.confirmed_cause] ?? inc.confirmed_cause : null,
      causeDetail: inc.cause_detail,
      actionDetail: inc.action_detail,
      firstReplyAt: inc.first_reply_at,
      firstReplyMinutes: inc.first_reply_at ? round(minutesBetween(firstReportedAt, inc.first_reply_at)) : null,
      replyText: inc.reply_text,
      isCritical: !!inc.is_critical,
      ownerId: inc.owner_id,
      ownerName: inc.owner_id ? (repo.getUser(inc.owner_id)?.name ?? inc.owner_id) : null,
      impactScope: inc.impact_scope,
      impactScopeLabel: LABEL.impact[inc.impact_scope],
      devRequest: inc.dev_request,
      closedAt: inc.closed_at,
      createdAt: inc.created_at,
      retentionUntil: inc.retention_until,
      elapsedMinutes: elapsedMinutes({ ...inc, first_reported_at: firstReportedAt }),
      elapsedWarn: elapsedMinutes({ ...inc, first_reported_at: firstReportedAt }) > ELAPSED_WARN_MIN && inc.status !== 'CLOSED',
    },
    reports: reports.map((r) => ({
      reportNo: r.report_no, merchantCode: r.merchant_code, merchantName: r.merchant_name,
      channel: r.channel, channelLabel: LABEL.channel[r.channel], transactionId: r.transaction_id,
      responseCode: r.response_code, symptomCode: r.symptom_code, symptomLabel: LABEL.symptom[r.symptom_code],
      symptomNote: r.symptom_note, impactScope: r.impact_scope, impactScopeLabel: LABEL.impact[r.impact_scope],
      occurredAt: r.occurred_at, reportedAt: r.reported_at, reporterId: r.reporter_id,
      detachedReason: r.detached_reason,
    })),
    aggregate: {
      responseCode: inc.response_code,
      reportCount: reports.length,
      merchantCount: new Set(reports.map((r) => r.merchant_code)).size,
      distribution: [...buckets.entries()].sort().map(([at, count]) => ({ at, count })),
      firstReportedAt,
    },
    ai: {
      aiCause: ai.aiCause,
      aiCauseLabel: ai.aiCause ? LABEL.cause[ai.aiCause] ?? ai.aiCause : null,
      confidence: ai.confidence,
      similar: ai.similar.map((s) => ({ ...s, confirmedCauseLabel: LABEL.cause[s.confirmedCause] ?? s.confirmedCause })),
      degraded: ai.degraded,      // 추정 실패면 빈칸으로 두고 담당자가 직접 조사한다
    },
    followUps: repo.listFollowUps(no),
    devNotes: repo.listDevNotes(no),
    notices: repo.listNotices(no),
    investigators,
    duplicateInvestigation: investigators.length >= 2,
    causes: CAUSES,
    permissions: {
      readOnly,
      canInvestigate: !readOnly && (user.role === 'OPS' || user.role === 'LEAD'),
      canDeclareCritical: user.role === 'LEAD',
      canSendNotice: user.role === 'LEAD',
      canDevNote: user.role === 'DEV' && inc.status !== 'CLOSED',
      canFollowUp: inc.status === 'CLOSED',
    },
    opsToolUrl: rules.OPS_TOOL_URL,   // 결제 취소·재처리는 이 앱에서 실행하지 않는다
  };
}

get('/api/incidents/:no', async (ctx) => {
  const user = auth.requireUser(ctx);
  return ok(ctx.res, buildIncidentView(ctx.params.no, user));
});

/* ---------- #12 조사 착수 ---------- */
post('/api/incidents/:no/claim', async (ctx) => {
  const user = auth.requireRole(ctx, 'OPS', 'LEAD');
  const inc = loadIncident(ctx.params.no);
  rules.assertMutable(inc);
  const investigators = repo.claimInvestigation(inc.incident_no, user.user_id);
  const patch = { status: rules.nextStatus(inc.status, 'claim') };
  if (!inc.owner_id) patch.owner_id = user.user_id;
  repo.updateIncident(inc.incident_no, patch);
  repo.writeAudit(user.user_id, 'CLAIM', inc.incident_no, `investigators=${investigators}`);
  return ok(ctx.res, { ...buildIncidentView(inc.incident_no, user), duplicateWarning: investigators >= 2 });
});

/* ---------- #13 1차 회신 ---------- */
post('/api/incidents/:no/first-reply', async (ctx) => {
  const user = auth.requireRole(ctx, 'OPS', 'LEAD');
  const body = await readJson(ctx.req);
  const inc = loadIncident(ctx.params.no);
  rules.assertMutable(inc);
  rules.assertOwner(inc, user);
  const text = (body.replyText || '').trim();
  if (!text) throw validation('회신 문안을 입력하세요', { replyText: '필수' });
  const at = nowIso();
  repo.updateIncident(inc.incident_no, {
    reply_text: text,
    first_reply_at: inc.first_reply_at ?? at,       // 첫 회신 시각만 자동 기록
    owner_id: inc.owner_id ?? user.user_id,
  });
  repo.writeAudit(user.user_id, 'FIRST_REPLY', inc.incident_no, `at=${inc.first_reply_at ?? at}`);
  return ok(ctx.res, buildIncidentView(inc.incident_no, user));
});

/* ---------- #14 개발 확인 요청 ---------- */
post('/api/incidents/:no/dev-request', async (ctx) => {
  const user = auth.requireRole(ctx, 'OPS', 'LEAD');
  const body = await readJson(ctx.req);
  const inc = loadIncident(ctx.params.no);
  rules.assertMutable(inc);
  rules.assertOwner(inc, user);
  const text = (body.request || '').trim();
  if (!text) throw validation('요청 내용을 입력하세요', { request: '필수' });
  repo.updateIncident(inc.incident_no, { dev_request: text });
  repo.addNotification('DEV', inc.incident_no, 'DEV_REQUEST', `개발 확인 요청 — ${inc.incident_no}`);
  repo.writeAudit(user.user_id, 'DEV_REQUEST', inc.incident_no, text.slice(0, 100));
  return ok(ctx.res, buildIncidentView(inc.incident_no, user));
});

/* ---------- #15 개발 조치 등록 ---------- */
post('/api/incidents/:no/dev-note', async (ctx) => {
  const user = auth.requireRole(ctx, 'DEV');
  const body = await readJson(ctx.req);
  const inc = loadIncident(ctx.params.no);
  rules.assertMutable(inc);
  const note = (body.note || '').trim();
  if (!note) throw validation('조치 내용을 입력하세요', { note: '필수' });
  repo.addDevNote(inc.incident_no, user.user_id, note);
  repo.updateIncident(inc.incident_no, { status: rules.nextStatus(inc.status, 'act') });
  repo.writeAudit(user.user_id, 'DEV_NOTE', inc.incident_no, note.slice(0, 100));
  return ok(ctx.res, buildIncidentView(inc.incident_no, user));
});

/* ---------- #16 원인 확정 ---------- */
post('/api/incidents/:no/confirm-cause', async (ctx) => {
  const user = auth.requireRole(ctx, 'OPS', 'LEAD');
  const body = await readJson(ctx.req);
  const inc = loadIncident(ctx.params.no);
  rules.assertMutable(inc);
  rules.assertOwner(inc, user);
  rules.assertConfirmable(inc, body.confirmedCause, body.causeDetail);
  if (!CAUSES.some((c) => c.code === body.confirmedCause)) throw validation('원인 코드가 올바르지 않습니다', { confirmedCause: '코드 오류' });
  repo.updateIncident(inc.incident_no, {
    confirmed_cause: body.confirmedCause,          // ai_cause 와 별도로 저장한다
    cause_detail: String(body.causeDetail).slice(0, 500),
    status: rules.nextStatus(inc.status, 'confirm'),
    owner_id: inc.owner_id ?? user.user_id,
  });
  repo.writeAudit(user.user_id, 'CONFIRM_CAUSE', inc.incident_no, `${body.confirmedCause} (ai=${inc.ai_cause ?? '-'})`);
  return ok(ctx.res, buildIncidentView(inc.incident_no, user));
});

/* ---------- #17 종결 ---------- */
post('/api/incidents/:no/close', async (ctx) => {
  const user = auth.requireRole(ctx, 'OPS', 'LEAD');
  const body = await readJson(ctx.req);
  const inc = loadIncident(ctx.params.no);
  rules.assertMutable(inc);
  rules.assertOwner(inc, user);
  const action = rules.assertClosable(inc, body.actionDetail);
  const at = nowIso();
  repo.updateIncident(inc.incident_no, {
    action_detail: action.slice(0, 500), status: 'CLOSED', closed_at: at,
  });
  repo.writeAudit(user.user_id, 'CLOSE', inc.incident_no, action.slice(0, 100));
  return ok(ctx.res, buildIncidentView(inc.incident_no, user));
});

/* ---------- #18 후속 기록 ---------- */
post('/api/incidents/:no/follow-up', async (ctx) => {
  const user = auth.requireUser(ctx);
  const body = await readJson(ctx.req);
  const inc = loadIncident(ctx.params.no);
  const note = (body.note || '').trim();
  if (!note) throw validation('후속 기록 내용을 입력하세요', { note: '필수' });
  if (inc.status !== 'CLOSED') throw validation('후속 기록은 종결된 장애에만 남깁니다', { note: '종결 건 전용' });
  repo.addFollowUp(inc.incident_no, user.user_id, note.slice(0, 500));
  repo.writeAudit(user.user_id, 'FOLLOW_UP', inc.incident_no, note.slice(0, 100));
  return ok(ctx.res, buildIncidentView(inc.incident_no, user));
});

/* ---------- #19 중대 선언 (파트장 전용) ---------- */
post('/api/incidents/:no/critical', async (ctx) => {
  const user = auth.requireUser(ctx);
  rules.assertLead(user);
  const inc = loadIncident(ctx.params.no);
  rules.assertMutable(inc);
  repo.updateIncident(inc.incident_no, { is_critical: 1 });
  repo.addNotification('LEAD', inc.incident_no, 'CRITICAL', `중대 장애 선언 — ${inc.incident_no}`);
  repo.addNotification('OPS', inc.incident_no, 'CRITICAL', `중대 장애 선언 — ${inc.incident_no}`);
  repo.writeAudit(user.user_id, 'DECLARE_CRITICAL', inc.incident_no, null);
  return ok(ctx.res, buildIncidentView(inc.incident_no, user));
});

/* ---------- #20 전체 가맹점 공지 (파트장 승인) ---------- */
post('/api/incidents/:no/notice', async (ctx) => {
  const user = auth.requireUser(ctx);
  rules.assertLead(user);
  const body = await readJson(ctx.req);
  const inc = loadIncident(ctx.params.no);
  if (!inc.is_critical) throw validation('중대 장애로 선언된 건만 전체 공지를 발송합니다', { incidentNo: '중대 선언 필요' });
  const title = (body.title || '').trim();
  const noticeBody = (body.body || '').trim();
  if (!title || !noticeBody) throw validation('공지 제목과 내용을 입력하세요', { title: '필수', body: '필수' });
  const result = noticeSys.send({ incidentNo: inc.incident_no, title, body: noticeBody, approvedBy: user.user_id });
  repo.writeAudit(user.user_id, 'SEND_NOTICE', inc.incident_no, title.slice(0, 100));
  return ok(ctx.res, { ...buildIncidentView(inc.incident_no, user), noticeResult: result });
});

/* ---------- #21 신고 분리 (분리 사유 필수) ---------- */
post('/api/incidents/:no/split', async (ctx) => {
  const user = auth.requireRole(ctx, 'OPS', 'LEAD');
  const body = await readJson(ctx.req);
  const inc = loadIncident(ctx.params.no);
  rules.assertMutable(inc);
  rules.assertOwner(inc, user);
  const reason = (body.reason || '').trim();
  if (!reason) throw validation('분리 사유를 남겨야 합니다', { reason: '필수' });
  const reportNo = body.reportNo;
  const rep = repo.getReport(reportNo);
  if (!rep || rep.incident_no !== inc.incident_no) throw notFound('해당 장애에 묶인 신고가 아닙니다');
  if (repo.listReports(inc.incident_no).length <= 1) throw validation('신고가 1건인 장애는 분리할 수 없습니다', { reportNo: '분리 불가' });

  const newNo = repo.createIncident({
    responseCode: rep.response_code, occurredAt: rep.occurred_at,
    impactScope: rep.impact_scope, ownerId: user.user_id,
  });
  repo.moveReport(reportNo, newNo, reason);
  repo.recountIncident(inc.incident_no);
  repo.recountIncident(newNo);
  repo.writeAudit(user.user_id, 'SPLIT_REPORT', `${inc.incident_no}->${newNo}`, reason.slice(0, 200));
  return ok(ctx.res, { splitTo: newNo, reason, source: buildIncidentView(inc.incident_no, user) });
});
