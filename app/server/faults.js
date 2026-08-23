// 데모용 장애 주입 스위치 — 상태 처리(오류/저하) 시연에 사용
export const faults = { paymentLog: false, ai: false };
export function setFaults(patch) {
  if (typeof patch?.paymentLog === 'boolean') faults.paymentLog = patch.paymentLog;
  if (typeof patch?.ai === 'boolean') faults.ai = patch.ai;
  return { ...faults };
}
