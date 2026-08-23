// Design Ref: §6 — 업무 규칙 BR-1 ~ BR-7. 모든 상태 전이는 여기를 통과한다.
import * as repo from './repo.js';
import { MERGE_WINDOW_MIN } from './codes.js';
import { addMinutes, nowIso, minutesBetween } from './time.js';
import { validation, conflict, forbidden } from './errors.js';

/** BR-1 — 같은 응답코드로 30분 안에 들어온 신고는 하나의 장애로 묶는다 */
export function findMergeTarget(responseCode, occurredAt) {
  if (!responseCode) return null;
  const since = addMinutes(occurredAt, -MERGE_WINDOW_MIN);
  const candidates = repo.findOpenByResponseCode(responseCode, since);
  const inWindow = candidates.filter(
    (c) => Math.abs(minutesBetween(c.occurred_at, occurredAt)) <= MERGE_WINDOW_MIN
  );
  return inWindow[0] ?? null;
}

/** BR-6 — 종결된 장애는 수정할 수 없다. 추가 내용은 후속 기록으로 남긴다. */
export function assertMutable(incident) {
  if (incident.status === 'CLOSED') {
    throw conflict('종결된 장애는 수정할 수 없습니다. 후속 기록으로 남겨 주세요.');
  }
}

/** 담당자 가드 — 담당자가 없으면 누구나 착수 가능, 있으면 담당자·파트장만 */
export function assertOwner(incident, user) {
  if (user.role === 'LEAD') return;
  if (incident.owner_id && incident.owner_id !== user.user_id) {
    throw forbidden('담당자가 아니므로 조회만 가능합니다');
  }
}

/** BR-5 — 중대 장애 선언과 전체 공지는 파트장만 */
export function assertLead(user) {
  if (user.role !== 'LEAD') throw forbidden('중대 선언과 전체 공지는 운영 파트장만 가능합니다');
}

/** BR-3 — 조치 내용 없이 종결할 수 없다 */
export function assertClosable(incident, actionDetail) {
  const text = (actionDetail ?? incident.action_detail ?? '').trim();
  if (!text) throw validation('조치 내용 없이 종결할 수 없습니다', { actionDetail: '조치 내용을 입력하세요' });
  if (!incident.confirmed_cause) {
    throw validation('원인 확정 후에 종결할 수 있습니다', { confirmedCause: '확정 원인을 먼저 입력하세요' });
  }
  return text;
}

/** BR-2 — AI 추정 원인은 확정 원인의 기본값이 되지 않는다. 두 값을 각각 저장한다. */
export function assertConfirmable(incident, confirmedCause, causeDetail) {
  if (incident.confirmed_cause) {
    throw conflict(`이미 ${incident.owner_id ?? '다른 담당자'} 가 원인을 확정한 건입니다`);
  }
  if (!confirmedCause) throw validation('확정 원인을 선택하세요', { confirmedCause: '필수' });
  if (!(causeDetail ?? '').trim()) throw validation('원인 상세를 입력하세요', { causeDetail: '필수' });
}

/** BR-4 — 영향 범위가 다수 가맹점이면 파트장에게 즉시 알림 */
export function notifyLeadIfMulti(incidentNo, impactScope, merchantCode) {
  if (impactScope !== 'MULTI') return false;
  repo.addNotification('LEAD', incidentNo, 'MULTI_MERCHANT',
    `다수 가맹점 영향 신고 접수 — ${incidentNo} (${merchantCode})`);
  return true;
}

/** BR-7 — 결제 취소·재처리는 이 앱에서 실행하지 않는다. 운영 도구 링크만 제공한다. */
export const OPS_TOOL_URL = 'https://ops.internal.hectofinancial.local/payments';

/** 상태 전이 규칙 */
export function nextStatus(current, event) {
  const table = {
    RECEIVED: { claim: 'INVESTIGATING', confirm: 'CAUSE_CONFIRMED' },
    INVESTIGATING: { confirm: 'CAUSE_CONFIRMED' },
    CAUSE_CONFIRMED: { act: 'ACTING', close: 'CLOSED' },
    ACTING: { close: 'CLOSED' },
  };
  return table[current]?.[event] ?? current;
}

export const touch = () => nowIso();
