// L1 — API 엔드포인트 테스트 (인증·권한·검증·병합·종결거부·409·503)
import { startTestServer, client, ok, eq, report, results } from './harness.mjs';

const srv = await startTestServer();
const ops1 = client(srv.base);
const ops3 = client(srv.base);
const lead = client(srv.base);
const dev = client(srv.base);
const anon = client(srv.base);

/* --- 인증 --- */
ok('L1-01 사용자 목록 조회', (await anon.get('/api/auth/users')).status === 200);
eq('L1-02 등록되지 않은 사용자 로그인 거부', (await anon.post('/api/auth/login', { userId: 'nobody' })).status, 404);
eq('L1-03 미로그인 상태의 me 는 401', (await anon.get('/api/auth/me')).status, 401);
ok('L1-04 ops1 로그인', (await ops1.post('/api/auth/login', { userId: 'ops1' })).status === 200);
await ops3.post('/api/auth/login', { userId: 'ops3' });
await lead.post('/api/auth/login', { userId: 'lead1' });
await dev.post('/api/auth/login', { userId: 'dev1' });
eq('L1-05 로그인 후 me 200', (await ops1.get('/api/auth/me')).status, 200);

/* --- 코드 --- */
const codes = (await ops1.get('/api/meta/codes')).data;
eq('L1-06 접수 경로 4종', codes.channels.length, 4);
eq('L1-07 증상 6종', codes.symptoms.length, 6);
eq('L1-08 영향 범위 3종', codes.impactScopes.length, 3);
eq('L1-09 상태 5종', codes.statuses.length, 5);
eq('L1-10 그룹핑 시간창 30분', codes.rules.mergeWindowMinutes, 30);

/* --- 가맹점 · 개인정보 --- */
const mIntake = (await ops1.get('/api/merchants?context=intake&q=H1002')).data;
ok('L1-11 접수 화면에서는 담당자 연락처가 보인다', !!mIntake.merchants[0].managerContact);
const mList = (await ops1.get('/api/merchants?q=H1002')).data;
ok('L1-12 접수 화면 밖에서는 연락처가 보이지 않는다', mList.merchants[0].managerContact === undefined);

/* --- 결제 로그 · 감사 --- */
const anyTx = (await ops1.get('/api/incidents/INC-260823-001')).data?.reports?.[0]?.transactionId;
const txRes = await ops1.get(`/api/payment-log/${anyTx}`);
eq('L1-13 거래 조회 200', txRes.status, 200);
ok('L1-14 응답코드·처리시각·결제수단·금액을 반환', Boolean(txRes.data.transaction.responseCode
  && txRes.data.transaction.processedAt && txRes.data.transaction.payMethod && txRes.data.transaction.amount));
eq('L1-15 없는 거래는 404', (await ops1.get('/api/payment-log/NOPE-0000')).status, 404);
eq('L1-16 결제 로그 권한 없는 담당자는 403', (await ops3.get(`/api/payment-log/${anyTx}`)).status, 403);

await ops1.post('/api/admin/fault', { paymentLog: true });
eq('L1-17 결제 로그 연동 실패 시 503', (await ops1.get(`/api/payment-log/${anyTx}`)).status, 503);
const degradedList = await ops1.get('/api/incidents?tab=open');
ok('L1-18 연동 실패 중에도 목록은 정상 응답', degradedList.status === 200 && degradedList.data.logFeed.ok === false);
const degradedIntake = await ops1.post('/api/reports', {
  merchantCode: 'H4021', channel: 'PHONE', symptomCode: 'PAY_FAIL', impactScope: 'SINGLE',
  transactionId: 'TX-DEGRADED-1', responseCode: 'X9999', symptomNote: '연동 실패 중 접수',
});
ok('L1-19 연동 실패 중에도 접수는 성공하고 degraded 를 알린다',
  degradedIntake.status === 200 && degradedIntake.data.paymentLog.degraded === true);
await ops1.post('/api/admin/fault', { paymentLog: false });

/* --- 접수 검증 --- */
const missing = await ops1.post('/api/reports', {});
eq('L1-20 필수 항목 누락은 400', missing.status, 400);
ok('L1-21 누락 필드를 되돌려 준다', Boolean(missing.error.fields.merchantCode && missing.error.fields.channel
  && missing.error.fields.symptomCode && missing.error.fields.impactScope));
const etc = await ops1.post('/api/reports', { merchantCode: 'H1002', channel: 'PHONE', symptomCode: 'ETC', impactScope: 'SINGLE' });
ok('L1-22 증상이 기타면 증상 상세가 필수', etc.status === 400 && !!etc.error.fields.symptomNote);
eq('L1-23 없는 가맹점은 400',
  (await ops1.post('/api/reports', { merchantCode: 'ZZZZ', channel: 'PHONE', symptomCode: 'PAY_FAIL', impactScope: 'SINGLE' })).status, 400);

/* --- 그룹핑 (BR-1) --- */
const base = { merchantCode: 'H4455', channel: 'PHONE', symptomCode: 'PAY_FAIL', impactScope: 'SINGLE', responseCode: 'Z1001', symptomNote: '테스트 그룹핑' };
const r1 = (await ops1.post('/api/reports', base)).data;
ok('L1-24 첫 신고는 새 장애를 만든다', r1.merged === false && r1.bundledCount === 1);
const r2 = (await ops1.post('/api/reports', { ...base, merchantCode: 'H5120' })).data;
ok('L1-25 30분 내 같은 응답코드는 기존 장애에 묶인다', r2.merged === true && r2.incidentNo === r1.incidentNo && r2.bundledCount === 2);
const sim = (await ops1.get('/api/reports/similar-open?responseCode=Z1001')).data;
ok('L1-26 유사 진행 장애를 찾는다', sim.similar.some((s) => s.incidentNo === r1.incidentNo));
const attached = (await ops1.post('/api/reports/attach', { ...base, merchantCode: 'H6303', incidentNo: r1.incidentNo })).data;
eq('L1-27 기존 장애에 붙이기', attached.bundledCount, 3);

/* --- 다수 가맹점 알림 (BR-4) --- */
const multi = (await ops1.post('/api/reports', { merchantCode: 'H3310', channel: 'ALARM', symptomCode: 'SLOW', impactScope: 'MULTI', responseCode: 'Z2002', symptomNote: '다수 가맹점 영향' })).data;
ok('L1-28 다수 가맹점이면 파트장에게 알림', multi.leadNotified === true);
ok('L1-29 파트장 알림 목록에서 확인된다',
  (await lead.get('/api/notifications')).data.notifications.some((n) => n.kind === 'MULTI_MERCHANT'));

/* --- 조사 · 중복 조사 --- */
const inc = r1.incidentNo;
const claimed = await ops1.post(`/api/incidents/${inc}/claim`);
eq('L1-30 조사 착수 시 상태는 조사중', claimed.data.incident.status, 'INVESTIGATING');
const claimed2 = await lead.post(`/api/incidents/${inc}/claim`);
ok('L1-31 두 명이 착수하면 중복 조사로 기록', claimed2.data.duplicateInvestigation === true);

/* --- 1차 회신 --- */
eq('L1-32 회신 문안 없이 1차 회신 불가', (await ops1.post(`/api/incidents/${inc}/first-reply`, { replyText: '  ' })).status, 400);
const replied = await ops1.post(`/api/incidents/${inc}/first-reply`, { replyText: '확인 중입니다' });
ok('L1-33 1차 회신 시각이 자동 기록되고 소요가 숫자로 나온다',
  !!replied.data.incident.firstReplyAt && typeof replied.data.incident.firstReplyMinutes === 'number');
const replyAt = replied.data.incident.firstReplyAt;
const replied2 = await ops1.post(`/api/incidents/${inc}/first-reply`, { replyText: '추가 안내' });
eq('L1-34 첫 회신 시각은 이후 회신에도 바뀌지 않는다', replied2.data.incident.firstReplyAt, replyAt);

/* --- 원인 확정 (BR-2) --- */
eq('L1-35 확정 원인 없이 확정 불가', (await ops1.post(`/api/incidents/${inc}/confirm-cause`, { causeDetail: 'x' })).status, 400);
eq('L1-36 원인 상세 없이 확정 불가', (await ops1.post(`/api/incidents/${inc}/confirm-cause`, { confirmedCause: 'TIMEOUT' })).status, 400);
const confirmed = await ops1.post(`/api/incidents/${inc}/confirm-cause`, { confirmedCause: 'TIMEOUT', causeDetail: '승인 타임아웃 초과' });
eq('L1-37 원인 확정 시 상태 전이', confirmed.data.incident.status, 'CAUSE_CONFIRMED');
ok('L1-38 AI 추정 원인과 확정 원인을 각각 저장한다',
  'aiCause' in confirmed.data.incident && confirmed.data.incident.confirmedCause === 'TIMEOUT');
eq('L1-39 이미 확정된 건은 409', (await lead.post(`/api/incidents/${inc}/confirm-cause`, { confirmedCause: 'NETWORK', causeDetail: 'y' })).status, 409);

/* --- 종결 (BR-3) --- */
const closeNoAction = await ops1.post(`/api/incidents/${inc}/close`, {});
ok('L1-40 조치 내용 없이 종결 불가', closeNoAction.status === 400 && !!closeNoAction.error.fields.actionDetail);
const closed = await ops1.post(`/api/incidents/${inc}/close`, { actionDetail: '타임아웃 상향 후 정상화' });
eq('L1-41 조치 내용을 넣으면 종결된다', closed.data.incident.status, 'CLOSED');

/* --- 종결 후 수정 불가 (BR-6) --- */
eq('L1-42 종결 건은 회신 수정 불가 409', (await ops1.post(`/api/incidents/${inc}/first-reply`, { replyText: 'z' })).status, 409);
eq('L1-43 종결 건에 후속 기록은 가능', (await ops1.post(`/api/incidents/${inc}/follow-up`, { note: '재발 감시' })).status, 200);
eq('L1-44 진행 중 장애에는 후속 기록 불가', (await ops1.post(`/api/incidents/${multi.incidentNo}/follow-up`, { note: 'x' })).status, 400);

/* --- 권한 (BR-5) --- */
eq('L1-45 중대 선언은 서비스운영 담당 불가 403', (await ops1.post(`/api/incidents/${multi.incidentNo}/critical`)).status, 403);
eq('L1-46 중대 선언은 파트장만 가능', (await lead.post(`/api/incidents/${multi.incidentNo}/critical`)).status, 200);
eq('L1-47 중대 아닌 건은 공지 발송 불가', (await lead.post(`/api/incidents/${r1.incidentNo}/notice`, { title: 't', body: 'b' })).status, 400);
const noticeRes = await lead.post(`/api/incidents/${multi.incidentNo}/notice`, { title: '결제 지연 안내', body: '현재 확인 중입니다' });
ok('L1-48 중대 건은 전체 가맹점 공지 발송', noticeRes.status === 200 && noticeRes.data.noticeResult.sent === true);
eq('L1-49 공지 발송은 서비스운영 담당 불가', (await ops1.post(`/api/incidents/${multi.incidentNo}/notice`, { title: 't', body: 'b' })).status, 403);

/* --- 분리 (분리 사유 필수) --- */
const sBase = { merchantCode: 'H1002', channel: 'PHONE', symptomCode: 'SLOW', impactScope: 'SINGLE', responseCode: 'Z3003', symptomNote: '분리 테스트' };
const s1 = (await ops1.post('/api/reports', sBase)).data;
const s2 = (await ops1.post('/api/reports', { ...sBase, merchantCode: 'H4021' })).data;
ok('L1-50 분리 대상 장애에 신고 2건이 묶였다', s2.merged === true && s2.bundledCount === 2);
const splitTarget = (await ops1.get(`/api/incidents/${s1.incidentNo}`)).data;
const pick = splitTarget.reports[1].reportNo;
const noReason = await ops1.post(`/api/incidents/${s1.incidentNo}/split`, { reportNo: pick });
ok('L1-50b 분리 사유 없이 분리 불가', noReason.status === 400 && !!noReason.error.fields.reason);
const splitRes = await ops1.post(`/api/incidents/${s1.incidentNo}/split`, { reportNo: pick, reason: '다른 가맹점 설정 문제로 판단' });
ok('L1-50c 사유를 남기면 새 장애로 분리된다', splitRes.status === 200 && splitRes.data.splitTo !== s1.incidentNo);
const afterSplit = (await ops1.get(`/api/incidents/${splitRes.data.splitTo}`)).data;
ok('L1-50d 분리된 신고에 분리 사유가 남는다', afterSplit.reports[0].detachedReason === '다른 가맹점 설정 문제로 판단');

/* --- 개발 담당 --- */
eq('L1-51 개발 담당은 접수 불가 403',
  (await dev.post('/api/reports', { merchantCode: 'H1002', channel: 'PHONE', symptomCode: 'PAY_FAIL', impactScope: 'SINGLE' })).status, 403);
eq('L1-52 서비스운영은 기술 조치 등록 불가 403', (await ops1.post(`/api/incidents/${multi.incidentNo}/dev-note`, { note: 'x' })).status, 403);
eq('L1-53 개발 담당은 기술 조치 등록 가능', (await dev.post(`/api/incidents/${multi.incidentNo}/dev-note`, { note: '커넥션 풀 확대' })).status, 200);

/* --- AI 격리 (SC-4) --- */
await ops1.post('/api/admin/fault', { ai: true });
const aiDown = await ops1.get(`/api/incidents/${multi.incidentNo}`);
ok('L1-54 AI 장애 시에도 상세는 200', aiDown.status === 200);
ok('L1-55 AI 실패 시 추정 원인은 빈칸이고 degraded 로 알린다',
  aiDown.data.ai.aiCause === null && aiDown.data.ai.similar.length === 0 && aiDown.data.ai.degraded === true);
const aiDownIntake = await ops1.post('/api/reports', { merchantCode: 'H1187', channel: 'CHAT', symptomCode: 'UI_ERR', impactScope: 'SINGLE', symptomNote: 'AI 다운 중 접수' });
eq('L1-56 AI 장애 중에도 접수는 정상', aiDownIntake.status, 200);
eq('L1-57 AI 장애 중에도 1차 회신 정상',
  (await ops1.post(`/api/incidents/${aiDownIntake.data.incidentNo}/first-reply`, { replyText: '확인 중' })).status, 200);
await ops1.post('/api/admin/fault', { ai: false });

/* --- 개인정보 노출 --- */
const detail = (await ops1.get(`/api/incidents/${multi.incidentNo}`)).data;
ok('L1-58 상세의 신고 목록에 연락처가 없다', detail.reports.every((r) => !('contact' in r)));
const listBody = JSON.stringify((await ops1.get('/api/incidents?tab=open')).data);
ok('L1-59 목록 응답에 연락처 문자열이 없다', !listBody.includes('managerContact') && !listBody.includes('contact"'));

/* --- KPI · 감사 --- */
const kpi = (await ops1.get('/api/kpi')).data;
ok('L1-60 KPI 4종을 반환', Boolean(kpi.firstReply && kpi.duplicateInvestigation && kpi.causeMatchRate && kpi.recurrenceRate));
ok('L1-61 1차 회신 소요가 숫자로 계산된다', typeof kpi.firstReply.avgMinutes === 'number');
ok('L1-62 중복 조사 건수가 집계된다', kpi.duplicateInvestigation.count >= 1);
eq('L1-63 감사 기록은 파트장만 조회', (await ops1.get('/api/audit')).status, 403);
const audit = (await lead.get('/api/audit?limit=200')).data.audit;
ok('L1-64 결제 로그 조회가 감사 기록에 남는다', audit.some((a) => a.action === 'PAYMENT_LOG_READ' && a.target && a.actor_id));

/* --- 모니터링 · 미존재 경로 --- */
ok('L1-65 모니터링 알람 수신', (await ops1.get('/api/monitoring/alarms')).data.alarms.length >= 1);
eq('L1-66 없는 API 경로는 404', (await ops1.get('/api/nope')).status, 404);

/* --- 제외 기능 확인 (BR-7) --- */
const cancel = await ops1.post(`/api/incidents/${multi.incidentNo}/cancel-payment`, {});
eq('L1-67 결제 취소 실행 엔드포인트는 존재하지 않는다', cancel.status, 404);
const reprocess = await ops1.post('/api/payments/reprocess', {});
eq('L1-68 재처리 실행 엔드포인트는 존재하지 않는다', reprocess.status, 404);
ok('L1-69 대신 운영 도구 링크만 제공한다', typeof detail.opsToolUrl === 'string' && detail.opsToolUrl.startsWith('http'));

/* --- 비기능 요구사항 (응답 시간 · 동시 사용 40명) --- */
{
  const t0 = Date.now();
  await ops1.get('/api/incidents?tab=open');
  const listMs = Date.now() - t0;
  ok('L1-70 목록 응답 2초 이내', listMs < 2000, `${listMs}ms`);

  const t1 = Date.now();
  await ops1.get(`/api/payment-log/${anyTx}`);
  const logMs = Date.now() - t1;
  ok('L1-71 로그 조회 응답 3초 이내', logMs < 3000, `${logMs}ms`);

  const t2 = Date.now();
  const many = await Promise.all(Array.from({ length: 40 }, () => ops1.get('/api/incidents?tab=open')));
  const concurrentMs = Date.now() - t2;
  ok('L1-72 동시 40명 요청이 모두 성공', many.every((r) => r.status === 200), `실패 ${many.filter((r) => r.status !== 200).length}건`);
  ok('L1-73 동시 40명에서도 평균 2초 이내', concurrentMs / 40 < 2000, `평균 ${(concurrentMs / 40).toFixed(1)}ms`);
}

await srv.stop();
process.exit(report('L1 API') ? 0 : 1);
