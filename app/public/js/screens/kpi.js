// KPI — 1차 회신 소요 · 중복 조사 건수 · 원인 분류 일치율 · 재발 장애 비율
import { api, fmtDateTime } from '../api.js';
import { h, clear, state, errorBox, loadingBox, emptyBox } from '../app.js';

export async function renderKpi(mount) {
  clear(mount);
  mount.append(
    h('div', { class: 'hf-page-head' },
      h('div', {}, h('span', { class: 'scr' }, 'KPI'), h('h1', {}, '수집되는 지표'))),
    h('div', { class: 'hf-main' }, loadingBox()));
  const body = mount.querySelector('.hf-main');

  let k;
  try { k = await api.get('/api/kpi'); }
  catch (e) { clear(body).append(errorBox(e.message, () => renderKpi(mount))); return; }
  clear(body);

  const fr = k.firstReply;
  body.append(h('div', { class: 'grid-4' },
    h('div', { class: `tile ${fr.met ? 'green' : 'red'}` },
      h('span', { class: 'k' }, '1차 회신 소요'),
      h('span', { class: 'v' }, fr.avgMinutes === null ? '—' : String(fr.avgMinutes), h('small', {}, ' 분')),
      h('span', { class: 'muted', style: 'font-size:11px' }, `목표 ${fr.targetMinutes}분 · 개선 전 ${fr.baselineMinutes}분 · 표본 ${fr.sample}건`)),
    h('div', { class: `tile ${k.duplicateInvestigation.met ? 'green' : 'red'}` },
      h('span', { class: 'k' }, '중복 조사 건수'),
      h('span', { class: 'v' }, String(k.duplicateInvestigation.count), h('small', {}, ' 건')),
      h('span', { class: 'muted', style: 'font-size:11px' }, '목표 0건 — 같은 장애에 2명 이상 조사 착수')),
    h('div', { class: 'tile navy' },
      h('span', { class: 'k' }, '원인 분류 일치율'),
      h('span', { class: 'v' }, k.causeMatchRate.rate === null ? '—' : String(k.causeMatchRate.rate), h('small', {}, ' %')),
      h('span', { class: 'muted', style: 'font-size:11px' }, `AI 추정 원인과 확정 원인의 일치 · 표본 ${k.causeMatchRate.sample}건`)),
    h('div', { class: 'tile navy' },
      h('span', { class: 'k' }, '재발 장애 비율'),
      h('span', { class: 'v' }, k.recurrenceRate.rate === null ? '—' : String(k.recurrenceRate.rate), h('small', {}, ' %')),
      h('span', { class: 'muted', style: 'font-size:11px' }, `30일 내 같은 원인 · 표본 ${k.recurrenceRate.sample}건`))));

  body.append(h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '누적 현황')),
    h('div', { class: 'panel-body' },
      h('dl', { class: 'dl', style: 'grid-template-columns:140px minmax(0,1fr)' },
        h('dt', {}, '전체 장애'), h('dd', {}, `${k.totals.incidents}건`),
        h('dt', {}, '진행 중'), h('dd', {}, `${k.totals.open}건`),
        h('dt', {}, '종결'), h('dd', {}, `${k.totals.closed}건`),
        h('dt', {}, '중대 선언'), h('dd', {}, `${k.totals.critical}건`),
        h('dt', {}, '누적 신고'), h('dd', {}, `${k.totals.reports}건`)))));

  // 모니터링 시스템 연동 — 알람 이벤트
  const alarmPanel = h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '모니터링 알람'),
      h('span', { class: 'muted', style: 'font-size:12px' }, '연동 · 1분 1회 수신')));
  try {
    const { alarms } = await api.get('/api/monitoring/alarms');
    if (!alarms.length) alarmPanel.append(emptyBox('수신된 알람이 없습니다'));
    else alarmPanel.append(h('table', { class: 'hf' },
      h('thead', {}, h('tr', {}, h('th', {}, '구분'), h('th', {}, '지표'), h('th', {}, '임계'), h('th', {}, '값'),
        h('th', {}, '내용'), h('th', { class: 'num' }, '수신'))),
      h('tbody', {}, ...alarms.map((a) => h('tr', { style: 'cursor:default' },
        h('td', {}, a.source), h('td', {}, a.metric), h('td', {}, a.threshold), h('td', { class: 'warn-text' }, a.value),
        h('td', {}, a.message), h('td', { class: 'num muted' }, fmtDateTime(a.occurred_at)))))));
  } catch { alarmPanel.append(errorBox('모니터링 알람을 불러오지 못했습니다')); }
  body.append(alarmPanel);

  // 데모용 장애 주입 — 상태 처리(오류/저하) 확인
  const fault = await api.get('/api/admin/fault').catch(() => null);
  if (fault) {
    const mk = (key, text) => {
      const btn = h('button', {
        class: `btn ${fault.faults[key] ? 'btn-danger' : ''}`,
        onClick: async () => {
          const next = await api.post('/api/admin/fault', { [key]: !fault.faults[key] });
          fault.faults = next.faults; renderKpi(mount);
        },
      }, `${text}: ${fault.faults[key] ? '장애 주입 중' : '정상'}`);
      return btn;
    };
    body.append(h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h2', {}, '데모 — 연동 장애 주입'),
        h('span', { class: 'muted', style: 'font-size:12px' }, '상태 처리(오류·저하)를 화면에서 확인합니다')),
      h('div', { class: 'panel-body row', style: 'flex-wrap:wrap' },
        mk('paymentLog', '결제 로그 연동'), mk('ai', 'AI 검색 자산'),
        h('span', { class: 'muted', style: 'font-size:12px' }, `마지막 로그 수신 ${fmtDateTime(fault.logFeed.lastReceivedAt)}`))));
  }

  if (state.user.role === 'LEAD') {
    const auditPanel = h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h2', {}, '감사 기록'),
        h('span', { class: 'muted', style: 'font-size:12px' }, '결제 로그 조회 이력 포함 · 보존 5년')));
    try {
      const { audit } = await api.get('/api/audit?limit=30');
      auditPanel.append(h('table', { class: 'hf' },
        h('thead', {}, h('tr', {}, h('th', { style: 'width:170px' }, '시각'), h('th', { style: 'width:100px' }, '조회자'),
          h('th', { style: 'width:170px' }, '행위'), h('th', {}, '대상'), h('th', {}, '상세'))),
        h('tbody', {}, ...audit.map((a) => h('tr', { style: 'cursor:default' },
          h('td', { class: 'muted' }, fmtDateTime(a.created_at)), h('td', {}, a.actor_id),
          h('td', {}, h('span', { class: 'mono', style: 'font-weight:500' }, a.action)),
          h('td', {}, a.target || '—'), h('td', { class: 'muted' }, a.detail || '—'))))));
    } catch (e) { auditPanel.append(errorBox(e.message)); }
    body.append(auditPanel);
  }
}
