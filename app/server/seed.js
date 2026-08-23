// Design Ref: §3 — 데모 시드. 연동 4종(결제로그·가맹점·모니터링·공지)의 원천 데이터를 모의한다.
import { getDb } from './db.js';
import * as repo from './repo.js';
import { addMinutes, nowIso } from './time.js';

const USERS = [
  ['ops1', '김운영', 'OPS', 1],
  ['ops2', '이서비스', 'OPS', 1],
  ['ops3', '정운영', 'OPS', 0],          // 결제 로그 조회 권한 없음 — 권한없음 상태 시연용
  ['lead1', '박파트장', 'LEAD', 1],
  ['dev1', '이개발', 'DEV', 0],
];

const MERCHANTS = [
  ['H1002', '스마트마켓', '카드·간편결제', '최담당', '02-311-0102'],
  ['H1187', '굿데이커머스', '카드·계좌이체', '한담당', '02-311-1187'],
  ['H2231', '하나로플라워', '간편결제', '오담당', '031-441-2231'],
  ['H3310', '온리원몰', '카드·가상계좌', '남담당', '02-980-3310'],
  ['H4021', '베스트북스', '카드', '유담당', '051-720-4021'],
  ['H4455', '데일리푸드', '카드·간편결제', '서담당', '02-777-4455'],
  ['H5120', '트래블온', '해외카드', '문담당', '02-501-5120'],
  ['H6303', '리빙하우스', '카드·계좌이체', '강담당', '032-620-6303'],
];

const CODE_MSG = {
  E4102: '승인 응답 시간 초과',
  E4110: '매입사 응답 없음',
  S2001: '정산 파일 미생성',
  D3005: '동일 거래 중복 요청',
  U5001: '결제창 렌더링 오류',
  N7001: '네트워크 구간 오류',
  '0000': '정상 승인',
};

const PAST = [
  ['INC-260714-011', '2026-07-14T05:12:00.000Z', 'E4102', 'PAY_FAIL', '카드 승인 지연 후 실패가 반복된다는 다수 가맹점 문의', 'MULTI',
    'ACQ_LINE', '매입사 회선 구간 지연으로 승인 응답이 임계치를 초과했다', '대체 회선으로 전환하고 매입사에 회선 증설을 요청했다',
    '매입사 회선 지연으로 일부 승인이 지연되었으며 대체 회선 전환 후 정상화되었습니다.'],
  ['INC-260602-003', '2026-06-02T02:40:00.000Z', 'E4102', 'SLOW', '승인 응답이 느려지다 실패로 떨어진다', 'MULTI',
    'TIMEOUT', '승인 타임아웃 임계값이 실제 매입사 응답 분포보다 짧게 설정되어 있었다', '타임아웃을 8초로 상향하고 재시도 간격을 조정했다',
    '승인 타임아웃 설정을 조정하여 정상화되었습니다.'],
  ['INC-260419-007', '2026-04-19T15:05:00.000Z', 'E4110', 'PAY_FAIL', '특정 카드사 결제만 전부 실패한다', 'MULTI',
    'CARD_MAINT', '카드사 정기 점검이 사전 공지 없이 진행되었다', '카드사 점검 일정을 공지 채널에 사전 등록하도록 절차를 바꿨다',
    '카드사 정기 점검으로 일시적으로 승인이 중단되었습니다.'],
  ['INC-260523-002', '2026-05-23T21:10:00.000Z', 'S2001', 'SETTLE', '전일 정산 파일이 오지 않았다는 문의', 'MERCHANT',
    'SETTLE_BATCH', '정산 배치가 선행 작업 지연으로 시작되지 못했다', '배치 선행 조건을 완화하고 지연 시 알림을 추가했다',
    '정산 배치 지연으로 파일 생성이 늦어졌으며 재실행 후 정상 전송되었습니다.'],
  ['INC-260318-005', '2026-03-18T01:30:00.000Z', 'D3005', 'DUP', '같은 주문이 두 번 결제되었다는 신고', 'SINGLE',
    'CLIENT_RETRY', '가맹점 결제창에서 응답 지연 시 재요청을 보내 중복 승인이 발생했다', '멱등키 적용을 안내하고 중복 승인 자동 탐지 규칙을 추가했다',
    '가맹점 재요청으로 중복 승인이 발생하여 중복 건은 취소 처리되었습니다.'],
  ['INC-260210-009', '2026-02-10T04:22:00.000Z', 'U5001', 'UI_ERR', '결제창이 열리지 않고 흰 화면만 보인다', 'MERCHANT',
    'MERCHANT_CONFIG', '가맹점 도메인이 허용 목록에 등록되지 않았다', '허용 도메인을 등록하고 등록 누락 검사를 배포 절차에 추가했다',
    '가맹점 도메인 등록 누락으로 결제창이 표시되지 않았습니다.'],
  ['INC-251115-004', '2025-11-15T06:45:00.000Z', 'N7001', 'SLOW', '전 구간 응답이 느리다', 'MULTI',
    'NETWORK', '내부 스위치 이중화 구간에서 패킷 손실이 발생했다', '해당 스위치를 교체하고 이중화 경로를 점검했다',
    '내부 네트워크 구간 장애로 응답이 지연되었습니다.'],
  ['INC-250908-012', '2025-09-08T08:00:00.000Z', 'E4102', 'PAY_FAIL', '배포 직후부터 승인 실패가 늘었다', 'MULTI',
    'PG_DEPLOY', '승인 모듈 배포에 포함된 커넥션 풀 설정이 축소되어 있었다', '설정을 원복하고 배포 전 부하 검증 항목을 추가했다',
    '내부 배포 영향으로 일부 승인이 실패했으며 원복 후 정상화되었습니다.'],
];

export function ensureSeed() {
  const d = getDb();
  const seeded = d.prepare('SELECT COUNT(*) c FROM user').get().c;
  if (seeded) return false;

  const insUser = d.prepare('INSERT INTO user(user_id, name, role, can_read_payment_log) VALUES(?,?,?,?)');
  USERS.forEach((u) => insUser.run(...u));

  const insM = d.prepare('INSERT INTO merchant(merchant_code, merchant_name, contract_service, manager_name, manager_contact) VALUES(?,?,?,?,?)');
  MERCHANTS.forEach((m) => insM.run(...m));

  const insPast = d.prepare(`INSERT INTO past_incident(incident_no, occurred_at, response_code, symptom_code,
    symptom_text, impact_scope, confirmed_cause, cause_detail, action_detail, reply_text) VALUES(?,?,?,?,?,?,?,?,?,?)`);
  PAST.forEach((p) => insPast.run(...p));

  // ---- 결제 시스템 로그 (모의) ----
  const insLog = d.prepare('INSERT INTO payment_log(transaction_id, merchant_code, response_code, response_message, processed_at, pay_method, amount) VALUES(?,?,?,?,?,?,?)');
  const now = nowIso();
  const tx = (n) => `TX${new Date(now).toISOString().slice(0, 10).replace(/-/g, '')}A${String(n).padStart(5, '0')}`;
  const logs = [
    [tx(1), 'H1002', 'E4102', -28, '신용카드', 54000],
    [tx(2), 'H1187', 'E4102', -25, '신용카드', 128000],
    [tx(3), 'H3310', 'E4102', -22, '간편결제', 33000],
    [tx(4), 'H4455', 'E4102', -20, '신용카드', 19800],
    [tx(5), 'H1002', 'S2001', -19, '계좌이체', 402000],
    [tx(6), 'H4021', 'S2001', -17, '계좌이체', 88000],
    [tx(7), 'H1187', 'D3005', -13, '신용카드', 25000],
    [tx(8), 'H1187', 'D3005', -12, '신용카드', 25000],
    [tx(9), 'H2231', 'U5001', -7, '간편결제', 46000],
    [tx(10), 'H5120', '0000', -5, '해외카드', 312000],
    [tx(11), 'H6303', 'N7001', -3, '계좌이체', 71000],
    [tx(12), 'H4455', '0000', -2, '간편결제', 12500],
  ];
  logs.forEach(([id, mc, code, offset, method, amount]) =>
    insLog.run(id, mc, code, CODE_MSG[code] ?? '-', addMinutes(now, offset), method, amount));

  // ---- 모니터링 알람 (모의) ----
  const insAlarm = d.prepare('INSERT INTO alarm(source, metric, threshold, value, occurred_at, message) VALUES(?,?,?,?,?,?)');
  insAlarm.run('APPROVAL', '승인 실패율', '3%', '11.4%', addMinutes(now, -26), '승인 실패율 임계 초과 — 응답코드 E4102 집중');
  insAlarm.run('LATENCY', '승인 평균 응답시간', '1.5s', '6.2s', addMinutes(now, -24), '승인 응답 지연 임계 초과');
  insAlarm.run('SETTLE', '정산 배치 완료 시각', '05:00', '미완료', addMinutes(now, -18), '정산 배치 미완료');

  // ---- 진행 중 장애 / 신고 ----
  const mkIncident = (f) => repo.createIncident(f);
  const mkReport = (no, f) => repo.createReport(no, f);

  // 1) E4102 다수 가맹점 — 조사중
  const incA = mkIncident({ responseCode: 'E4102', occurredAt: addMinutes(now, -28), impactScope: 'MULTI', aiCause: 'ACQ_LINE', aiConfidence: 0.81, ownerId: 'ops1' });
  [['H1002', 'PHONE', tx(1), -27, '카드 승인 대기 후 실패가 반복된다는 문의'],
   ['H1187', 'EMAIL', tx(2), -24, '결제 지연 후 실패가 반복됩니다'],
   ['H3310', 'ALARM', tx(3), -21, '승인 실패율 임계 초과 알람'],
   ['H4455', 'CHAT', tx(4), -19, '카드 결제만 계속 실패한다고 합니다']]
    .forEach(([mc, ch, txid, off, note]) => mkReport(incA, {
      merchantCode: mc, channel: ch, transactionId: txid, responseCode: 'E4102', symptomCode: 'PAY_FAIL',
      symptomNote: note, impactScope: 'MULTI', contact: `${mc} 운영팀`, occurredAt: addMinutes(now, off),
      reportedAt: addMinutes(now, off), reporterId: 'ops1',
    }));
  repo.recountIncident(incA);
  repo.updateIncident(incA, { status: 'INVESTIGATING', owner_id: 'ops1' });
  repo.claimInvestigation(incA, 'ops1');

  // 2) S2001 정산 누락 — 조사중
  const incB = mkIncident({ responseCode: 'S2001', occurredAt: addMinutes(now, -19), impactScope: 'MERCHANT', aiCause: 'SETTLE_BATCH', aiConfidence: 0.62, ownerId: 'ops2' });
  [['H1002', 'EMAIL', tx(5), -18, '전일 정산 파일이 도착하지 않았습니다'],
   ['H4021', 'PHONE', tx(6), -16, '정산 내역이 누락되었다는 문의']]
    .forEach(([mc, ch, txid, off, note]) => mkReport(incB, {
      merchantCode: mc, channel: ch, transactionId: txid, responseCode: 'S2001', symptomCode: 'SETTLE',
      symptomNote: note, impactScope: 'MERCHANT', contact: `${mc} 정산담당`, occurredAt: addMinutes(now, off),
      reportedAt: addMinutes(now, off), reporterId: 'ops2',
    }));
  repo.recountIncident(incB);
  repo.updateIncident(incB, { status: 'INVESTIGATING', owner_id: 'ops2' });
  repo.claimInvestigation(incB, 'ops2');

  // 3) 화면 오류 단건 — 접수 (응답코드 미확인 = 조회중 표시)
  const incC = mkIncident({ responseCode: null, occurredAt: addMinutes(now, -6), impactScope: 'SINGLE' });
  mkReport(incC, {
    merchantCode: 'H2231', channel: 'CHAT', transactionId: null, responseCode: null, symptomCode: 'UI_ERR',
    symptomNote: '결제창이 열리지 않고 흰 화면만 보인다고 합니다', impactScope: 'SINGLE',
    contact: 'H2231 오담당', occurredAt: addMinutes(now, -6), reportedAt: addMinutes(now, -6), reporterId: 'ops1',
  });
  repo.recountIncident(incC);

  // 4) D3005 중복 결제 — 원인확정 + 1차 회신 완료
  const incD = mkIncident({ responseCode: 'D3005', occurredAt: addMinutes(now, -13), impactScope: 'SINGLE', aiCause: 'CLIENT_RETRY', aiConfidence: 0.74, ownerId: 'ops1' });
  [['H1187', 'PHONE', tx(7), -13, '같은 주문이 두 번 결제되었습니다'],
   ['H1187', 'EMAIL', tx(8), -11, '중복 결제 건 확인 요청']]
    .forEach(([mc, ch, txid, off, note]) => mkReport(incD, {
      merchantCode: mc, channel: ch, transactionId: txid, responseCode: 'D3005', symptomCode: 'DUP',
      symptomNote: note, impactScope: 'SINGLE', contact: 'H1187 한담당', occurredAt: addMinutes(now, off),
      reportedAt: addMinutes(now, off), reporterId: 'ops1',
    }));
  repo.recountIncident(incD);
  repo.updateIncident(incD, {
    status: 'CAUSE_CONFIRMED', owner_id: 'ops1', confirmed_cause: 'CLIENT_RETRY',
    cause_detail: '가맹점 결제창에서 응답 지연 시 재요청이 발생해 중복 승인이 되었다',
    first_reply_at: addMinutes(now, -5),
    reply_text: '중복 승인 원인은 가맹점 재요청으로 확인되었으며 중복 건 처리 방법을 안내드립니다.',
  });
  repo.claimInvestigation(incD, 'ops1');

  // 5) 종결 이력 3건 (KPI 표본)
  const closed = [
    { code: 'N7001', off: -240, cause: 'NETWORK', ai: 'NETWORK', reply: 10, symptom: 'SLOW', mc: 'H6303',
      note: '전 구간 응답이 느립니다', action: '네트워크 구간 우회 후 정상화, 스위치 교체 요청' },
    { code: 'U5001', off: -400, cause: 'MERCHANT_CONFIG', ai: 'MERCHANT_CONFIG', reply: 8, symptom: 'UI_ERR', mc: 'H2231',
      note: '결제창이 표시되지 않습니다', action: '허용 도메인 등록 후 정상 동작 확인' },
    { code: 'E4110', off: -1500, cause: 'CARD_MAINT', ai: 'ACQ_LINE', reply: 14, symptom: 'PAY_FAIL', mc: 'H5120',
      note: '특정 카드사 결제가 전부 실패합니다', action: '카드사 점검 일정 확인 후 가맹점 공지 발송' },
  ];
  closed.forEach((c) => {
    const no = mkIncident({ responseCode: c.code, occurredAt: addMinutes(now, c.off), impactScope: 'MERCHANT', aiCause: c.ai, aiConfidence: 0.7, ownerId: 'ops2' });
    mkReport(no, {
      merchantCode: c.mc, channel: 'PHONE', transactionId: null, responseCode: c.code, symptomCode: c.symptom,
      symptomNote: c.note, impactScope: 'MERCHANT', contact: `${c.mc} 담당자`,
      occurredAt: addMinutes(now, c.off), reportedAt: addMinutes(now, c.off), reporterId: 'ops2',
    });
    repo.recountIncident(no);
    repo.updateIncident(no, {
      status: 'CLOSED', owner_id: 'ops2', confirmed_cause: c.cause,
      cause_detail: `${c.note} — 조사 결과 확인된 원인`,
      action_detail: c.action,
      first_reply_at: addMinutes(now, c.off + c.reply),
      reply_text: '확인된 내용과 조치 결과를 안내드립니다.',
      closed_at: addMinutes(now, c.off + 60),
    });
    repo.claimInvestigation(no, 'ops2');
  });

  repo.writeAudit('system', 'SEED', 'demo', `users=${USERS.length} merchants=${MERCHANTS.length} past=${PAST.length}`);
  return true;
}
