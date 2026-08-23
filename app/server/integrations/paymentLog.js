// 연동: 결제 시스템 로그 (읽기, 1분 1회 수신 가정)
// Design Ref: §4 #6 — 조회 실패 시 503 + degraded, 접수/회신은 계속 동작해야 한다
import { getDb } from '../db.js';
import { faults } from '../faults.js';
import { upstreamDown } from '../errors.js';
import { nowIso } from '../time.js';

let lastReceivedAt = nowIso();
let pollTimer = null;

/** 1분 주기 수신 시뮬레이션 — 장애 주입 중에는 수신 시각이 갱신되지 않는다 */
export function startFeed(intervalMs = 60000) {
  if (pollTimer) return;
  pollTimer = setInterval(() => { if (!faults.paymentLog) lastReceivedAt = nowIso(); }, intervalMs);
  pollTimer.unref?.();
}
export function stopFeed() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

export const feedState = () => ({ ok: !faults.paymentLog, lastReceivedAt });

/** 거래 조회. 실패 시 UPSTREAM_DOWN, 미존재는 null */
export function lookup(transactionId) {
  if (faults.paymentLog) throw upstreamDown('결제 로그 시스템 조회에 실패했습니다');
  const row = getDb().prepare('SELECT * FROM payment_log WHERE transaction_id = ?').get(String(transactionId).trim());
  lastReceivedAt = nowIso();
  return row ?? null;
}
