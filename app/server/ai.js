// Design Ref: §7 — 사내 검색 자산 호출(모의). 완전 격리: 어떤 예외도 상위 요청을 실패시키지 않는다.
// Plan SC-4: AI 가 죽어도 접수·로그조회·회신은 정상 동작해야 한다.
import { listPastIncidents } from './repo.js';
import { faults } from './faults.js';

const MIN_CONFIDENCE = 0.25;   // 이 미만이면 원인을 지어내지 않고 빈칸으로 둔다
const STOP = new Set(['그리고', '하지만', '에서', '으로', '되는', '있는', '합니다', '했습니다', '입니다', '문의', '발생']);

function tokenize(text) {
  return new Set(String(text || '')
    .toLowerCase()
    .split(/[^0-9a-z가-힣]+/)
    .filter((t) => t.length >= 2 && !STOP.has(t)));
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

/** 점수 = 응답코드 0.5 + 증상코드 0.2 + 문장 유사도 0.25 + 영향범위 0.05 */
function score(input, past) {
  const codeHit = input.responseCode && past.response_code && input.responseCode === past.response_code ? 0.5 : 0;
  const symptomHit = input.symptomCode && input.symptomCode === past.symptom_code ? 0.2 : 0;
  const textHit = jaccard(tokenize(input.symptomText), tokenize(`${past.symptom_text} ${past.cause_detail}`)) * 0.25;
  const scopeHit = input.impactScope && input.impactScope === past.impact_scope ? 0.05 : 0;
  return Number((codeHit + symptomHit + textHit + scopeHit).toFixed(4));
}

/** 내부 구현 — 예외를 던질 수 있다. 직접 호출하지 말고 safeEstimate 를 쓴다. */
export function estimate(input) {
  if (faults.ai) throw new Error('검색 자산 응답 없음');
  const ranked = listPastIncidents()
    .map((p) => ({ past: p, s: score(input, p) }))
    .sort((a, b) => b.s - a.s);

  const similar = ranked.slice(0, 3).filter((r) => r.s > 0).map((r) => ({
    incidentNo: r.past.incident_no,
    occurredAt: r.past.occurred_at,
    responseCode: r.past.response_code,
    confirmedCause: r.past.confirmed_cause,
    causeDetail: r.past.cause_detail,
    actionDetail: r.past.action_detail,
    replyText: r.past.reply_text,
    similarity: Number(r.s.toFixed(2)),
  }));

  const best = ranked[0];
  const confident = best && best.s >= MIN_CONFIDENCE;
  return {
    aiCause: confident ? best.past.confirmed_cause : null,     // 원인을 지어내지 않는다
    confidence: confident ? Number(best.s.toFixed(2)) : null,
    similar,
    degraded: false,
  };
}

/** 격리 래퍼 — 실패 시 빈 결과 + degraded:true. 절대 throw 하지 않는다. */
export function safeEstimate(input) {
  try {
    return estimate(input);
  } catch {
    return { aiCause: null, confidence: null, similar: [], degraded: true };
  }
}
