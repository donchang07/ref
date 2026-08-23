// Design Ref: §4 #22 — KPI 4종. Plan SC-1: 1차 회신 소요를 화면에서 숫자로 확인한다.
import { getDb } from './db.js';
import { minutesBetween } from './time.js';
import { FIRST_REPLY_TARGET_MIN } from './codes.js';

export function collect() {
  const d = getDb();

  // 1) 1차 회신 소요 — 신고 접수 시각과 첫 회신 시각의 차 (분)
  const replied = d.prepare(`
    SELECT i.incident_no, i.first_reply_at,
           (SELECT MIN(r.reported_at) FROM report r WHERE r.incident_no = i.incident_no) AS first_reported_at
    FROM incident i WHERE i.first_reply_at IS NOT NULL
  `).all().filter((r) => r.first_reported_at);
  const durations = replied.map((r) => minutesBetween(r.first_reported_at, r.first_reply_at));
  const avgFirstReply = durations.length
    ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1)) : null;

  // 2) 중복 조사 건수 — 같은 장애에 두 명 이상이 조사 착수한 건
  const duplicate = d.prepare(`
    SELECT COUNT(*) c FROM (
      SELECT incident_no FROM investigation GROUP BY incident_no HAVING COUNT(DISTINCT actor_id) >= 2
    )
  `).get().c;

  // 3) 원인 분류 일치율 — AI 추정 원인과 최종 확정 원인의 일치
  const causeRows = d.prepare(
    "SELECT ai_cause, confirmed_cause FROM incident WHERE confirmed_cause IS NOT NULL AND ai_cause IS NOT NULL"
  ).all();
  const matched = causeRows.filter((r) => r.ai_cause === r.confirmed_cause).length;
  const causeMatchRate = causeRows.length
    ? Number(((matched / causeRows.length) * 100).toFixed(1)) : null;

  // 4) 재발 장애 비율 — 30일 내 같은 확정 원인의 장애 비율
  const closed = d.prepare(
    "SELECT incident_no, confirmed_cause, occurred_at FROM incident WHERE confirmed_cause IS NOT NULL ORDER BY occurred_at"
  ).all();
  const past = d.prepare('SELECT incident_no, confirmed_cause, occurred_at FROM past_incident').all();
  const all = [...past, ...closed].sort((a, b) => new Date(a.occurred_at) - new Date(b.occurred_at));
  let recurred = 0;
  all.forEach((cur, i) => {
    const hit = all.slice(0, i).some((prev) =>
      prev.confirmed_cause === cur.confirmed_cause &&
      minutesBetween(prev.occurred_at, cur.occurred_at) <= 30 * 24 * 60);
    if (hit) recurred += 1;
  });
  const recurrenceRate = all.length ? Number(((recurred / all.length) * 100).toFixed(1)) : null;

  const totals = d.prepare(`
    SELECT
      (SELECT COUNT(*) FROM incident) AS incidents,
      (SELECT COUNT(*) FROM report) AS reports,
      (SELECT COUNT(*) FROM incident WHERE status <> 'CLOSED') AS open,
      (SELECT COUNT(*) FROM incident WHERE status = 'CLOSED') AS closed,
      (SELECT COUNT(*) FROM incident WHERE is_critical = 1) AS critical
  `).get();

  return {
    firstReply: {
      label: '1차 회신 소요',
      avgMinutes: avgFirstReply,
      targetMinutes: FIRST_REPLY_TARGET_MIN,
      baselineMinutes: 42,
      sample: durations.length,
      unit: '분',
      met: avgFirstReply !== null && avgFirstReply <= FIRST_REPLY_TARGET_MIN,
    },
    duplicateInvestigation: { label: '중복 조사 건수', count: duplicate, target: 0, unit: '건', met: duplicate === 0 },
    causeMatchRate: { label: '원인 분류 일치율', rate: causeMatchRate, sample: causeRows.length, unit: '%' },
    recurrenceRate: { label: '재발 장애 비율', rate: recurrenceRate, windowDays: 30, sample: all.length, unit: '%' },
    totals,
  };
}
