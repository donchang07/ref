// Design Ref: §5 — 코드 정의 (접수경로 4 · 증상 6 · 영향범위 3 · 상태 5 · 원인)
export const CHANNELS = [
  { code: 'PHONE', label: '전화' },
  { code: 'EMAIL', label: '메일' },
  { code: 'CHAT', label: '챗' },
  { code: 'ALARM', label: '모니터링 알람' },
];

export const SYMPTOMS = [
  { code: 'PAY_FAIL', label: '결제 실패' },
  { code: 'SLOW', label: '응답 지연' },
  { code: 'DUP', label: '중복 결제' },
  { code: 'SETTLE', label: '정산 누락' },
  { code: 'UI_ERR', label: '화면 오류' },
  { code: 'ETC', label: '기타' },
];

export const IMPACT_SCOPES = [
  { code: 'SINGLE', label: '단건' },
  { code: 'MERCHANT', label: '특정 가맹점 전체' },
  { code: 'MULTI', label: '다수 가맹점' },
];

export const STATUSES = [
  { code: 'RECEIVED', label: '접수' },
  { code: 'INVESTIGATING', label: '조사중' },
  { code: 'CAUSE_CONFIRMED', label: '원인확정' },
  { code: 'ACTING', label: '조치중' },
  { code: 'CLOSED', label: '종결' },
];

export const CAUSES = [
  { code: 'ACQ_LINE', label: '매입사 회선 지연' },
  { code: 'TIMEOUT', label: '승인 타임아웃 임계 초과' },
  { code: 'CARD_MAINT', label: '카드사 정기 점검' },
  { code: 'PG_DEPLOY', label: '내부 배포 영향' },
  { code: 'CLIENT_RETRY', label: '가맹점 재시도 중복 호출' },
  { code: 'SETTLE_BATCH', label: '정산 배치 지연' },
  { code: 'NETWORK', label: '네트워크 구간 장애' },
  { code: 'MERCHANT_CONFIG', label: '가맹점 설정 오류' },
  { code: 'UNKNOWN', label: '원인 미상' },
];

export const ROLES = [
  { code: 'OPS', label: '서비스운영 담당' },
  { code: 'LEAD', label: '운영 파트장' },
  { code: 'DEV', label: '개발 담당' },
];

const map = (list) => Object.fromEntries(list.map((x) => [x.code, x.label]));
export const LABEL = {
  channel: map(CHANNELS), symptom: map(SYMPTOMS), impact: map(IMPACT_SCOPES),
  status: map(STATUSES), cause: map(CAUSES), role: map(ROLES),
};

export const isCode = (list, code) => list.some((x) => x.code === code);

/** 업무 규칙: 동일 응답코드 30분 시간창 */
export const MERGE_WINDOW_MIN = 30;
/** 화면 규칙: 경과 15분 초과 강조 */
export const ELAPSED_WARN_MIN = 15;
/** 목표: 1차 회신 12분 */
export const FIRST_REPLY_TARGET_MIN = 12;
