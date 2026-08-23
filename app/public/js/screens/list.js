// SCR-F01-01 신고 목록 — 진행 중인 장애와 개별 신고를 함께 본다
import { api } from '../api.js';
import { fmtDateTime, fmtMinutes } from '../api.js';
import { h, clear, state, go, toast, emptyBox, errorBox, loadingBox, modal } from '../app.js';

let activeTab = 'open';

export async function renderList(mount) {
  clear(mount);
  const head = h('div', { class: 'hf-page-head' },
    h('div', {}, h('span', { class: 'scr' }, 'SCR-F01-01'), h('h1', {}, '신고 목록')),
    h('div', { class: 'row' },
      // 권한 없음 — 중대 선언 버튼은 파트장에게만 보인다
      state.user.role === 'LEAD'
        ? h('button', { class: 'btn btn-danger', id: 'btn-critical', disabled: true, onClick: () => declareCritical(mount) }, '중대 선언')
        : null,
      h('button', { class: 'btn btn-primary', onClick: () => go('#/intake') }, '＋ 신규 신고')));
  const body = h('div', { class: 'hf-main' }, loadingBox('장애 목록을 불러오는 중…'));
  mount.append(head, body);
  await load(mount, body);
}

let selected = null;

async function load(mount, body) {
  let data;
  try {
    data = await api.get(`/api/incidents?tab=${activeTab}`);
  } catch (err) {
    clear(body).append(errorBox(`목록을 불러오지 못했습니다 — ${err.message}`, () => load(mount, body)));
    return;
  }
  clear(body);

  // 업무 규칙 BR-4 — 다수 가맹점 영향·중대 선언 알림을 상단에 띄운다
  try {
    const { notifications } = await api.get('/api/notifications');
    const fresh = notifications.slice(0, 3);
    if (fresh.length) {
      body.append(h('div', { class: 'banner banner-info' },
        h('div', { class: 'stack', style: 'gap:4px' },
          h('strong', {}, `알림 ${notifications.length}건`),
          ...fresh.map((n) => h('div', { style: 'font-size:13px' },
            h('a', { href: `#/incident/${n.incident_no}` }, n.incident_no), ' — ', n.message,
            ' ', h('span', { class: 'muted', style: 'font-size:12px' }, fmtDateTime(n.created_at)))))));
    }
  } catch { /* 알림 조회 실패가 목록을 막지 않는다 */ }

  // 오류 상태 — 결제 로그 연동 실패 시 마지막 수신 시각을 상단에 표시
  if (!data.logFeed.ok) {
    body.append(h('div', { class: 'banner banner-warn' },
      h('div', {}, h('strong', {}, '결제 로그 연동 실패 '),
        `— 마지막 수신 ${fmtDateTime(data.logFeed.lastReceivedAt)}. 목록은 정상 표시되며 응답코드는 조회중으로 남습니다.`)));
  }

  // 요약 타일
  const open = data.incidents.filter((i) => i.status !== 'CLOSED');
  const over = open.filter((i) => i.elapsedWarn).length;
  const replied = data.incidents.filter((i) => i.firstReplyMinutes !== null);
  const avg = replied.length ? Math.round(replied.reduce((a, b) => a + b.firstReplyMinutes, 0) / replied.length) : null;
  body.append(h('div', { class: 'grid-4' },
    tile('진행 중 장애', data.counts.open, ''),
    tile('15분 초과', over, '', 'red'),
    tile('1차 회신 평균', avg === null ? '—' : avg, '분', 'green'),
    tile('묶인 신고 합계', data.incidents.reduce((a, b) => a + b.bundledCount, 0), '건', 'navy')));

  // 탭 + 표
  const panel = h('div', { class: 'panel' });
  const tab = (key, text, count) => h('button', {
    role: 'tab', 'aria-selected': activeTab === key ? 'true' : 'false',
    onClick: () => { activeTab = key; selected = null; load(mount, body); },
  }, text, ' ', h('span', { class: 'muted' }, String(count)));
  panel.append(h('div', { class: 'tabs' },
    h('div', { class: 'tablist', role: 'tablist' },
      tab('open', '진행중', data.counts.open), tab('mine', '내 담당', data.counts.mine), tab('closed', '종결', data.counts.closed)),
    h('span', { class: 'muted', style: 'font-size:12px' }, '경과 시간 순 · 중대 건 상단 고정')));

  if (!data.incidents.length) {
    // 데이터 없음
    panel.append(emptyBox(activeTab === 'closed' ? '종결된 장애가 없습니다' : '진행 중인 장애가 없습니다'));
  } else {
    const tbody = h('tbody', {});
    data.incidents.forEach((i) => {
      const tr = h('tr', {
        class: i.isCritical ? 'critical' : '',
        onClick: (e) => {
          if (e.target.closest('input')) return;
          go(`#/incident/${i.incidentNo}`);
        },
      },
      h('td', {},
        h('div', { class: 'stack', style: 'gap:4px' },
          i.isCritical ? h('span', { class: 'badge badge-critical' }, '중대') : null,
          h('div', { class: 'row', style: 'gap:6px' },
            state.user.role === 'LEAD' && i.status !== 'CLOSED'
              ? h('input', { type: 'radio', name: 'pick', onChange: () => { selected = i.incidentNo; const b = document.getElementById('btn-critical'); if (b) b.disabled = i.isCritical; } })
              : null,
            h('strong', { style: 'color:var(--hf-navy)' }, i.displayNo)))),
      h('td', {}, i.merchantCode ? h('span', {}, i.merchantCode, ' ', h('span', { class: 'muted' }, i.merchantName)) : i.merchantName),
      h('td', {}, i.summary || h('span', { class: 'faint' }, '—')),
      h('td', {}, i.responseCode
        ? h('span', { class: 'mono' }, i.responseCode)
        : h('span', { class: 'faint' }, i.responseCodePending ? '조회중…' : '—')),
      // 묶인 신고 건수 — 1건이면 표시하지 않는다
      h('td', { class: 'num' }, i.bundledCount > 1 ? String(i.bundledCount) : h('span', { class: 'faint' }, '')),
      h('td', {}, i.aiCauseLabel || h('span', { class: 'faint' }, '—')),
      h('td', {}, h('span', { class: `badge ${i.status === 'CLOSED' ? 'badge-closed' : 'badge-status'}` }, i.statusLabel)),
      h('td', { class: `num ${i.elapsedWarn ? 'warn-text' : ''}` }, fmtMinutes(i.elapsedMinutes)));
      tbody.append(tr);
    });
    panel.append(h('table', { class: 'hf' },
      h('thead', {}, h('tr', {},
        h('th', { style: 'width:190px' }, '장애 · 신고번호'), h('th', { style: 'width:190px' }, '가맹점'),
        h('th', {}, '증상 요약'), h('th', { style: 'width:96px' }, '응답코드'),
        h('th', { style: 'width:78px', class: 'num' }, '묶인 건'), h('th', { style: 'width:170px' }, 'AI 추정 원인'),
        h('th', { style: 'width:92px' }, '상태'), h('th', { style: 'width:92px', class: 'num' }, '경과'))),
      tbody));
  }
  body.append(panel);

  if (state.user.role === 'LEAD') {
    body.append(h('p', { class: 'muted', style: 'font-size:12px;margin:0' },
      '중대 선언은 건을 선택한 뒤 상단 [중대 선언] 을 누릅니다. 선언 후 전체 가맹점 공지를 발송할 수 있습니다.'));
  }
}

function tile(k, v, unit, cls = '') {
  return h('div', { class: `tile ${cls}` }, h('span', { class: 'k' }, k),
    h('span', { class: 'v' }, String(v), unit ? h('small', {}, ` ${unit}`) : null));
}

async function declareCritical(mount) {
  if (!selected) { toast('중대 선언할 건을 선택하세요', 'err'); return; }
  const no = selected;
  const close = modal('중대 장애 선언', h('div', { class: 'stack' },
    h('p', { style: 'margin:0' }, `${no} 을(를) 중대 장애로 선언합니다.`),
    h('p', { class: 'muted', style: 'margin:0;font-size:13px' }, '선언 후 전체 가맹점 공지 발송 화면으로 이동합니다.')),
  (dismiss) => [
    h('button', { class: 'btn', onClick: dismiss }, '취소'),
    h('button', {
      class: 'btn btn-danger',
      onClick: async () => {
        try {
          await api.post(`/api/incidents/${no}/critical`);
          dismiss(); toast('중대 장애로 선언했습니다', 'ok'); go(`#/incident/${no}?notice=1`);
        } catch (e) { toast(e.message, 'err'); }
      },
    }, '중대 선언'),
  ]);
  return close;
}
