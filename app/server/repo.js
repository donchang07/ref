// Design Ref: §3 — 데이터 접근 계층. SQL 은 전부 여기에만 둔다.
import { getDb, nextNo } from './db.js';
import { nowIso, addYears, yymmdd } from './time.js';

/* ---------- user ---------- */
export const getUser = (id) => getDb().prepare('SELECT * FROM user WHERE user_id = ?').get(id);
export const listUsers = () => getDb().prepare('SELECT user_id, name, role, can_read_payment_log FROM user ORDER BY role, user_id').all();

/* ---------- merchant ---------- */
export function searchMerchants(q, { withContact = false } = {}) {
  const cols = withContact
    ? 'merchant_code, merchant_name, contract_service, manager_name, manager_contact'
    : 'merchant_code, merchant_name, contract_service';
  const like = `%${(q || '').trim()}%`;
  return getDb().prepare(
    `SELECT ${cols} FROM merchant WHERE merchant_code LIKE ? OR merchant_name LIKE ? ORDER BY merchant_code LIMIT 50`
  ).all(like, like);
}
export const getMerchant = (code) => getDb().prepare('SELECT * FROM merchant WHERE merchant_code = ?').get(code);

/* ---------- audit (보존 5년) ---------- */
export function writeAudit(actorId, action, target, detail) {
  const at = nowIso();
  getDb().prepare(
    'INSERT INTO audit(actor_id, action, target, detail, created_at, retention_until) VALUES(?,?,?,?,?,?)'
  ).run(actorId ?? null, action, target ?? null, detail ?? null, at, addYears(at, 5));
}
export const listAudit = (limit = 100) =>
  getDb().prepare('SELECT * FROM audit ORDER BY id DESC LIMIT ?').all(Math.min(Number(limit) || 100, 500));

/* ---------- incident ---------- */
export function createIncident(fields) {
  const at = nowIso();
  const no = nextNo('INC', yymmdd());
  getDb().prepare(`
    INSERT INTO incident(incident_no, response_code, occurred_at, status, ai_cause, ai_confidence,
      impact_scope, affected_count, owner_id, created_at, updated_at, retention_until)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(no, fields.responseCode ?? null, fields.occurredAt, 'RECEIVED', fields.aiCause ?? null,
    fields.aiConfidence ?? null, fields.impactScope, 0, fields.ownerId ?? null, at, at, addYears(at, 5));
  return no;
}

export const getIncident = (no) => getDb().prepare('SELECT * FROM incident WHERE incident_no = ?').get(no);

export function updateIncident(no, patch) {
  const keys = Object.keys(patch);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  getDb().prepare(`UPDATE incident SET ${sets}, updated_at = ? WHERE incident_no = ?`)
    .run(...keys.map((k) => patch[k]), nowIso(), no);
}

export function recountIncident(no) {
  const d = getDb();
  const row = d.prepare('SELECT COUNT(*) c, COUNT(DISTINCT merchant_code) m FROM report WHERE incident_no = ?').get(no);
  d.prepare('UPDATE incident SET affected_count = ? WHERE incident_no = ?').run(row.m, no);
  return { reportCount: row.c, merchantCount: row.m };
}

/** 업무 규칙 BR-1 후보 조회: 동일 응답코드 + 종결 아님 + 시간창 내 */
export function findOpenByResponseCode(responseCode, sinceIso) {
  if (!responseCode) return [];
  return getDb().prepare(`
    SELECT i.*, (SELECT COUNT(*) FROM report r WHERE r.incident_no = i.incident_no) AS report_count
    FROM incident i
    WHERE i.response_code = ? AND i.status <> 'CLOSED' AND i.occurred_at >= ?
    ORDER BY i.occurred_at DESC
  `).all(responseCode, sinceIso);
}

export function listIncidents(tab, userId) {
  const base = `
    SELECT i.*,
      (SELECT COUNT(*) FROM report r WHERE r.incident_no = i.incident_no) AS report_count,
      (SELECT r.symptom_code FROM report r WHERE r.incident_no = i.incident_no ORDER BY r.reported_at LIMIT 1) AS first_symptom,
      (SELECT r.symptom_note FROM report r WHERE r.incident_no = i.incident_no ORDER BY r.reported_at LIMIT 1) AS first_note,
      (SELECT r.merchant_code FROM report r WHERE r.incident_no = i.incident_no ORDER BY r.reported_at LIMIT 1) AS first_merchant,
      (SELECT r.report_no FROM report r WHERE r.incident_no = i.incident_no ORDER BY r.reported_at LIMIT 1) AS first_report_no,
      (SELECT m.merchant_name FROM report r JOIN merchant m ON m.merchant_code = r.merchant_code
        WHERE r.incident_no = i.incident_no ORDER BY r.reported_at LIMIT 1) AS first_merchant_name
    FROM incident i`;
  if (tab === 'closed') return getDb().prepare(`${base} WHERE i.status = 'CLOSED' ORDER BY i.closed_at DESC LIMIT 100`).all();
  if (tab === 'mine') return getDb().prepare(`${base} WHERE i.owner_id = ? AND i.status <> 'CLOSED' ORDER BY i.is_critical DESC, i.occurred_at ASC`).all(userId);
  return getDb().prepare(`${base} WHERE i.status <> 'CLOSED' ORDER BY i.is_critical DESC, i.occurred_at ASC`).all();
}

/* ---------- report ---------- */
export function createReport(incidentNo, f) {
  const no = nextNo('RPT', yymmdd());
  getDb().prepare(`
    INSERT INTO report(report_no, incident_no, merchant_code, channel, transaction_id, response_code,
      symptom_code, symptom_note, impact_scope, contact, occurred_at, reported_at, reporter_id)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(no, incidentNo, f.merchantCode, f.channel, f.transactionId ?? null, f.responseCode ?? null,
    f.symptomCode, f.symptomNote ?? null, f.impactScope, f.contact ?? null, f.occurredAt, f.reportedAt,
    f.reporterId ?? null);
  return no;
}

/** 연락처(개인정보)는 제외하고 반환 — 목록·상세·통계 공통 */
export const listReports = (incidentNo) => getDb().prepare(`
  SELECT r.report_no, r.incident_no, r.merchant_code, m.merchant_name, r.channel, r.transaction_id,
         r.response_code, r.symptom_code, r.symptom_note, r.impact_scope, r.occurred_at, r.reported_at,
         r.reporter_id, r.detached_reason
  FROM report r LEFT JOIN merchant m ON m.merchant_code = r.merchant_code
  WHERE r.incident_no = ? ORDER BY r.reported_at ASC
`).all(incidentNo);

export const getReport = (no) => getDb().prepare('SELECT * FROM report WHERE report_no = ?').get(no);
export const moveReport = (reportNo, toIncidentNo, reason) =>
  getDb().prepare('UPDATE report SET incident_no = ?, detached_reason = ? WHERE report_no = ?')
    .run(toIncidentNo, reason ?? null, reportNo);

/* ---------- past incident / 검색 자산 ---------- */
export const listPastIncidents = () => getDb().prepare('SELECT * FROM past_incident').all();

/* ---------- 부수 테이블 ---------- */
export function claimInvestigation(no, actorId) {
  getDb().prepare('INSERT INTO investigation(incident_no, actor_id, started_at) VALUES(?,?,?) ON CONFLICT(incident_no, actor_id) DO NOTHING')
    .run(no, actorId, nowIso());
  return getDb().prepare('SELECT COUNT(*) c FROM investigation WHERE incident_no = ?').get(no).c;
}
export const listInvestigators = (no) =>
  getDb().prepare('SELECT actor_id, started_at FROM investigation WHERE incident_no = ? ORDER BY started_at').all(no);

export const addFollowUp = (no, actorId, note) =>
  getDb().prepare('INSERT INTO follow_up(incident_no, actor_id, note, created_at) VALUES(?,?,?,?)').run(no, actorId, note, nowIso());
export const listFollowUps = (no) =>
  getDb().prepare('SELECT * FROM follow_up WHERE incident_no = ? ORDER BY id').all(no);

export const addDevNote = (no, actorId, note) =>
  getDb().prepare('INSERT INTO dev_note(incident_no, actor_id, note, created_at) VALUES(?,?,?,?)').run(no, actorId, note, nowIso());
export const listDevNotes = (no) =>
  getDb().prepare('SELECT * FROM dev_note WHERE incident_no = ? ORDER BY id').all(no);

export const addNotification = (toRole, no, kind, message) =>
  getDb().prepare('INSERT INTO notification(to_role, incident_no, kind, message, created_at) VALUES(?,?,?,?,?)')
    .run(toRole, no, kind, message, nowIso());
export const listNotifications = (role, limit = 30) =>
  getDb().prepare('SELECT * FROM notification WHERE to_role = ? ORDER BY id DESC LIMIT ?').all(role, limit);

export const addNotice = (n) =>
  getDb().prepare('INSERT INTO notice(incident_no, title, body, approved_by, sent_at, status) VALUES(?,?,?,?,?,?)')
    .run(n.incidentNo, n.title, n.body, n.approvedBy, nowIso(), n.status);
export const listNotices = (no) =>
  getDb().prepare('SELECT * FROM notice WHERE incident_no = ? ORDER BY id').all(no);

export const listAlarms = (limit = 20) =>
  getDb().prepare('SELECT * FROM alarm ORDER BY occurred_at DESC LIMIT ?').all(limit);
