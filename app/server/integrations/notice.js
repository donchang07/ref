// 연동: 공지 시스템 (쓰기, 요청 시) — 파트장 승인 건만 호출된다
import { addNotice } from '../repo.js';
export function send({ incidentNo, title, body, approvedBy }) {
  addNotice({ incidentNo, title, body, approvedBy, status: 'SENT' });
  return { sent: true, target: '전체 가맹점', sentAt: new Date().toISOString() };
}
