// SCR-F01-03 조사와 조치 — 원인을 확정하고 조치를 기록한다. 이 기록이 다음 장애의 근거가 된다.
import { api, fmtDateTime, fmtTime, fmtDate, fmtMinutes } from '../api.js';
import { h, clear, state, go, toast, emptyBox, errorBox, loadingBox, modal } from '../app.js';

export async function renderInvestigate(mount, incidentNo) {
  clear(mount);
  mount.append(
    h('div', { class: 'hf-page-head', id: 'inc-head' }),
    h('div', { class: 'hf-main', id: 'inc-body' }, loadingBox('장애 상세를 불러오는 중…')));
  await load(incidentNo);
}

async function load(no) {
  const head = document.getElementById('inc-head');
  const body = document.getElementById('inc-body');
  let v;
  try {
    v = await api.get(`/api/incidents/${encodeURIComponent(no)}`);
  } catch (e) {
    clear(head); clear(body).append(errorBox(e.message, () => load(no)));
    return;
  }
  const inc = v.incident;
  const p = v.permissions;

  /* ---------- 헤더 ---------- */
  clear(head).append(
    h('div', {},
      h('span', { class: 'scr' }, 'SCR-F01-03 · ',
        h('a', { href: '#/list' }, '신고 목록'), ' > 장애 상세'),
      h('div', { class: 'row', style: 'gap:10px' },
        inc.isCritical ? h('span', { class: 'badge badge-critical' }, '중대') : null,
        h('h1', {}, inc.incidentNo),
        h('span', { class: `badge ${inc.status === 'CLOSED' ? 'badge-closed' : 'badge-status'}` }, inc.statusLabel),
        v.duplicateInvestigation ? h('span', { class: 'badge badge-warn' }, `중복 조사 ${v.investigators.length}명`) : null)),
    h('div', { class: 'row', style: 'gap:22px;align-items:flex-end' },
      metric('경과 시간', fmtMinutes(inc.elapsedMinutes), inc.elapsedWarn ? 'var(--hf-red)' : 'var(--hf-navy)'),
      metric('1차 회신 소요', inc.firstReplyMinutes === null ? '미회신' : fmtMinutes(inc.firstReplyMinutes),
        inc.firstReplyMinutes === null ? 'var(--hf-muted)' : (inc.firstReplyMinutes <= state.codes.rules.firstReplyTargetMinutes ? 'var(--hf-green)' : 'var(--hf-amber)')),
      metric('담당', inc.ownerName || inc.ownerId || '미지정', 'var(--hf-navy)')));

  clear(body);

  /* ---------- 상태 배너 ---------- */
  if (inc.status === 'CLOSED') {
    body.append(h('div', { class: 'banner banner-ok' },
      `종결된 장애입니다 (${fmtDateTime(inc.closedAt)}). 수정할 수 없으며 추가 내용은 후속 기록으로 남깁니다.`));
  } else if (inc.confirmedCause && !p.readOnly) {
    body.append(h('div', { class: 'banner banner-info' },
      `원인이 확정된 건입니다 — ${inc.confirmedCauseLabel}. 조치 내용을 입력하면 종결할 수 있습니다.`));
  } else if (p.readOnly && state.user.role !== 'DEV') {
    // 오류/권한 상태 — 담당자가 아니면 조회만
    body.append(h('div', { class: 'banner banner-warn' },
      `${inc.ownerId} 담당자가 조사 중인 건입니다. 조회만 가능합니다.`));
  } else if (state.user.role === 'DEV') {
    body.append(h('div', { class: 'banner banner-info' }, '개발 담당은 기술 원인 확인과 조치 등록만 할 수 있습니다.'));
  }
  if (v.ai.degraded) {
    body.append(h('div', { class: 'banner banner-warn' },
      'AI 원인 추정을 사용할 수 없습니다. 추정 원인과 유사 장애는 비워 두고 직접 조사하세요. 접수·조회·회신은 정상 동작합니다.'));
  }

  /* ---------- 상단: 자동 조회 결과 + AI ---------- */
  const agg = v.aggregate;
  const maxCount = Math.max(1, ...agg.distribution.map((d) => d.count));
  const aggPanel = h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '자동 조회 결과')),
    h('div', { class: 'panel-body stack' },
      h('div', { class: 'grid-4' },
        metricBox('응답코드', inc.responseCode ? h('span', { class: 'mono', style: 'color:var(--hf-red)' }, inc.responseCode) : '—'),
        metricBox('발생 건수', `${agg.reportCount}건`),
        metricBox('영향 가맹점 수', `${agg.merchantCount}곳`),
        metricBox('최초 접수', fmtTime(agg.firstReportedAt))),
      h('div', { class: 'field' },
        h('label', {}, '시간대 분포 ', h('span', { class: 'hint' }, '— 5분 단위')),
        agg.distribution.length
          ? h('div', {},
            h('div', { class: 'dist' }, ...agg.distribution.map((d) =>
              h('i', { style: `height:${Math.round((d.count / maxCount) * 100)}%`, title: `${fmtTime(d.at)} · ${d.count}건` }))),
            h('div', { class: 'dist-axis' }, h('span', {}, fmtTime(agg.distribution[0].at)),
              h('span', {}, fmtTime(agg.distribution[agg.distribution.length - 1].at))))
          : emptyBox('분포를 만들 신고가 없습니다'))));

  const aiPanel = h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, 'AI 추정 원인 · 유사 과거 장애'),
      h('span', { class: 'muted', style: 'font-size:12px' }, '표시 전용 — 확정 원인에 자동 입력되지 않습니다')),
    h('div', { class: 'panel-body stack' },
      h('div', { class: 'row', style: 'justify-content:space-between;background:#f7f9fc;border:1px solid #dde5ef;padding:12px 14px' },
        h('div', { class: 'stack', style: 'gap:4px' },
          h('span', { class: 'muted', style: 'font-size:11px' }, '추정 원인'),
          h('strong', { style: 'font-size:16px;color:var(--hf-navy)' },
            v.ai.aiCauseLabel || h('span', { class: 'faint', style: 'font-weight:400' }, '추정 실패 — 빈칸'))),
        v.ai.confidence !== null ? h('span', { class: 'muted' }, `유사도 ${v.ai.confidence}`) : null),
      v.ai.similar.length
        ? h('div', {}, ...v.ai.similar.map((s) =>
          h('div', { class: 'row', style: 'justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--hf-line-soft)' },
            h('div', { class: 'stack', style: 'gap:3px' },
              h('div', {}, h('strong', {}, s.incidentNo), ' ', h('span', { class: 'muted' }, fmtDate(s.occurredAt)),
                ' ', h('span', { class: 'muted', style: 'font-size:12px' }, `유사도 ${s.similarity}`)),
              h('span', { style: 'font-size:12px;color:var(--hf-text-2)' }, `${s.confirmedCauseLabel} → ${s.actionDetail}`)),
            h('button', { class: 'btn btn-sm', onClick: () => showSimilar(s) }, '유사 장애 보기'))))
        : emptyBox('유사한 과거 장애가 없습니다')));

  body.append(h('div', { class: 'grid-2', style: 'align-items:start' }, aggPanel, aiPanel));

  /* ---------- 묶인 신고 ---------- */
  const reportsPanel = h('div', { class: 'panel' },
    h('div', { class: 'panel-head' },
      h('h2', {}, '신고 내용 — 묶인 신고 ', h('span', { style: 'color:var(--hf-blue)' }, String(v.reports.length)), '건'),
      p.canInvestigate && v.reports.length > 1
        ? h('button', { class: 'btn btn-sm', onClick: () => splitDialog(v) }, '선택 신고 분리')
        : null));
  if (!v.reports.length) reportsPanel.append(emptyBox('묶인 신고가 없습니다'));
  else reportsPanel.append(h('table', { class: 'hf' },
    h('thead', {}, h('tr', {}, h('th', { style: 'width:40px' }, ''), h('th', { style: 'width:160px' }, '신고번호'),
      h('th', { style: 'width:200px' }, '가맹점'), h('th', { style: 'width:110px' }, '경로'),
      h('th', {}, '증상'), h('th', { style: 'width:100px', class: 'num' }, '접수 시각'))),
    h('tbody', {}, ...v.reports.map((r) => h('tr', { style: 'cursor:default' },
      h('td', {}, p.canInvestigate && v.reports.length > 1
        ? h('input', { type: 'radio', name: 'split-pick', value: r.reportNo }) : ''),
      h('td', {}, h('strong', {}, r.reportNo)),
      h('td', {}, `${r.merchantCode} ${r.merchantName ?? ''}`),
      h('td', {}, r.channelLabel),
      h('td', {}, h('div', { class: 'stack', style: 'gap:2px' },
        h('span', {}, r.symptomLabel, ' · ', h('span', { class: 'muted' }, r.impactScopeLabel)),
        r.symptomNote ? h('span', { class: 'muted', style: 'font-size:12px' }, r.symptomNote) : null,
        r.detachedReason ? h('span', { class: 'warn-text', style: 'font-size:12px' }, `분리 사유: ${r.detachedReason}`) : null)),
      h('td', { class: 'num muted' }, fmtTime(r.reportedAt)))))));
  body.append(reportsPanel);

  /* ---------- 하단: 원인·조치 / 1차 회신 ---------- */
  body.append(h('div', { class: 'grid-2', style: 'align-items:start' }, causePanel(v, no), replyPanel(v, no)));

  /* ---------- 개발 조치 · 후속 기록 ---------- */
  body.append(devPanel(v, no));
  if (v.followUps.length || p.canFollowUp) body.append(followUpPanel(v, no));
  if (v.notices.length) {
    body.append(h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h2', {}, '발송된 전체 공지')),
      h('div', { class: 'panel-body stack' }, ...v.notices.map((n) =>
        h('div', {}, h('strong', {}, n.title), h('div', { class: 'muted', style: 'font-size:12px' },
          `${fmtDateTime(n.sent_at)} · 승인 ${n.approved_by}`), h('div', { style: 'font-size:13px' }, n.body))))));
  }

  // 중대 선언 직후 공지 화면으로 연결된 경우
  if (window.location.hash.includes('notice=1') && p.canSendNotice && inc.isCritical) {
    noticeDialog(v, no);
  }
}

/* ---------- 조각 ---------- */
const metric = (k, val, color) => h('div', { class: 'stack', style: 'gap:4px;align-items:flex-end' },
  h('span', { class: 'muted', style: 'font-size:11px' }, k),
  h('strong', { style: `font-size:20px;line-height:1;color:${color}` }, val));

const metricBox = (k, val) => h('div', { class: 'stack', style: 'gap:5px' },
  h('span', { class: 'muted', style: 'font-size:11px' }, k),
  h('strong', { style: 'font-size:17px;color:var(--hf-navy)' }, val));

function causePanel(v, no) {
  const inc = v.incident;
  const p = v.permissions;
  const ro = p.readOnly || !p.canInvestigate;

  // 업무 규칙: AI 추정 원인을 확정 원인의 기본값으로 넣지 않는다
  const causeSel = h('select', { disabled: ro || !!inc.confirmedCause },
    h('option', { value: '' }, '선택하세요'),
    ...v.causes.map((c) => h('option', { value: c.code, selected: inc.confirmedCause === c.code }, c.label)));
  const causeDetail = h('textarea', { rows: '3', maxlength: '500', disabled: ro || !!inc.confirmedCause,
    placeholder: '최대 500자', value: inc.causeDetail || '' });
  const actionDetail = h('textarea', { rows: '3', maxlength: '500', disabled: ro,
    placeholder: '최대 500자 — 종결 시 필수', value: inc.actionDetail || '', onInput: () => syncButtons() });
  const devCheck = h('input', { type: 'checkbox', disabled: ro, checked: !!inc.devRequest });
  const devText = h('textarea', {
    rows: '2', maxlength: '500', disabled: ro || !inc.devRequest, placeholder: '개발팀에 확인할 내용',
    value: inc.devRequest || '', onInput: () => syncButtons(),
  });
  // 체크를 켜야 요청 내용 입력과 [개발 요청] 이 열린다
  devCheck.addEventListener('change', () => {
    devText.disabled = ro || !devCheck.checked;
    if (devCheck.checked) devText.focus();
    syncButtons();
  });

  const confirmBtn = h('button', { class: 'btn btn-primary', onClick: doConfirm }, '원인 확정');
  const closeBtn = h('button', { class: 'btn btn-navy', onClick: doClose }, '종결');
  const devBtn = h('button', { class: 'btn', onClick: doDevRequest }, '개발 요청');
  const err = h('div', { class: 'err-msg' });

  function syncButtons() {
    confirmBtn.disabled = ro || !!inc.confirmedCause || !causeSel.value || !causeDetail.value.trim();
    // 업무 규칙: 조치 내용 없이 종결할 수 없다
    closeBtn.disabled = ro || !inc.confirmedCause || !actionDetail.value.trim();
    devBtn.disabled = ro || !devCheck.checked || !devText.value.trim();
  }
  causeSel.addEventListener('change', syncButtons);
  causeDetail.addEventListener('input', syncButtons);

  async function doConfirm() {
    err.textContent = ''; confirmBtn.disabled = true;
    try {
      await api.post(`/api/incidents/${no}/confirm-cause`, { confirmedCause: causeSel.value, causeDetail: causeDetail.value });
      toast('원인을 확정했습니다', 'ok'); load(no);
    } catch (e) {
      err.textContent = e.message; confirmBtn.disabled = false;
      if (e.code === 'CONFLICT') { toast('다른 담당자가 먼저 확정했습니다. 조회 모드로 전환합니다.', 'err'); load(no); }
    }
  }
  async function doClose() {
    err.textContent = ''; closeBtn.disabled = true;
    try {
      await api.post(`/api/incidents/${no}/close`, { actionDetail: actionDetail.value });
      toast('장애를 종결했습니다', 'ok'); load(no);
    } catch (e) { err.textContent = e.message; closeBtn.disabled = false; }
  }
  async function doDevRequest() {
    err.textContent = ''; devBtn.disabled = true;
    try {
      await api.post(`/api/incidents/${no}/dev-request`, { request: devText.value });
      toast('개발 확인을 요청했습니다', 'ok'); load(no);
    } catch (e) { err.textContent = e.message; devBtn.disabled = false; }
  }

  const panel = h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '원인과 조치')),
    h('div', { class: 'panel-body stack' },
      h('div', { class: 'field' },
        h('label', {}, '확정 원인 ', h('span', { class: 'req' }, '*'), ' ', h('span', { class: 'hint' }, '— 기본값 없음. AI 추정을 자동 선택하지 않습니다')),
        causeSel),
      h('div', { class: 'field' }, h('label', {}, '원인 상세 ', h('span', { class: 'req' }, '*')), causeDetail),
      h('div', { class: 'field' }, h('label', {}, '조치 내용 ', h('span', { class: 'hint' }, '— 종결 시 필수')), actionDetail),
      h('div', { class: 'field' },
        h('label', { class: 'check' }, devCheck, '개발 확인 요청'), devText),
      err,
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, devBtn, confirmBtn, closeBtn),
      h('div', { class: 'muted', style: 'font-size:12px;border-top:1px solid var(--hf-line-soft);padding-top:12px' },
        '결제 취소와 재처리는 이 앱에서 실행하지 않습니다. ',
        h('a', { href: v.opsToolUrl, target: '_blank', rel: 'noreferrer noopener' }, '운영 도구에서 처리 →'))));
  syncButtons();
  return panel;
}

function replyPanel(v, no) {
  const inc = v.incident;
  const p = v.permissions;
  const ro = p.readOnly || !p.canInvestigate;
  const ref = v.ai.similar[0];
  const area = h('textarea', { rows: '6', disabled: ro, placeholder: '가맹점에 보낼 회신 문안',
    value: inc.replyText || '', onInput: () => { btn.disabled = ro || !area.value.trim(); } });
  const btn = h('button', { class: 'btn btn-navy', onClick: send }, inc.firstReplyAt ? '회신 문안 저장' : '1차 회신');
  const err = h('div', { class: 'err-msg' });
  btn.disabled = ro || !(inc.replyText || '').trim();

  async function send() {
    err.textContent = ''; btn.disabled = true;
    try {
      await api.post(`/api/incidents/${no}/first-reply`, { replyText: area.value });
      toast('1차 회신을 기록했습니다', 'ok'); load(no);
    } catch (e) { err.textContent = e.message; btn.disabled = false; }
  }

  return h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '1차 회신'),
      inc.firstReplyAt
        ? h('span', { class: 'badge badge-ok' }, `${fmtTime(inc.firstReplyAt)} 회신 · ${fmtMinutes(inc.firstReplyMinutes)}`)
        : h('span', { class: 'badge badge-warn' }, '미회신')),
    h('div', { class: 'panel-body stack' },
      h('div', { class: 'field' }, h('label', {}, '회신 문안 ', h('span', { class: 'hint' }, '— 유사 장애의 문안을 참고로 표시합니다')), area),
      ref?.replyText
        ? h('div', { class: 'banner banner-info', style: 'font-size:12px' },
          h('div', {}, h('strong', {}, `참고 문안 — ${ref.incidentNo} (${ref.confirmedCauseLabel})`),
            h('div', { style: 'margin-top:5px' }, ref.replyText),
            ro ? null : h('button', { class: 'btn btn-sm', style: 'margin-top:8px',
              onClick: () => { area.value = ref.replyText; btn.disabled = false; } }, '문안 불러오기')))
        : null,
      err,
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, btn,
        p.canSendNotice
          ? h('button', { class: 'btn btn-danger', disabled: !inc.isCritical, onClick: () => noticeDialog(v, no) }, '전체 가맹점 공지 발송')
          : null)));
}

function devPanel(v, no) {
  const p = v.permissions;
  const area = h('textarea', { rows: '2', maxlength: '500', placeholder: '기술 원인과 조치 내용' });
  const btn = h('button', { class: 'btn btn-primary', disabled: true, onClick: submit }, '조치 등록');
  area.addEventListener('input', () => { btn.disabled = !area.value.trim(); });
  async function submit() {
    btn.disabled = true;
    try { await api.post(`/api/incidents/${no}/dev-note`, { note: area.value }); toast('기술 조치를 등록했습니다', 'ok'); load(no); }
    catch (e) { toast(e.message, 'err'); btn.disabled = false; }
  }
  return h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '개발 확인 · 기술 조치')),
    h('div', { class: 'panel-body stack' },
      v.incident.devRequest
        ? h('div', { class: 'banner banner-info' }, h('div', {}, h('strong', {}, '요청 내용 '), v.incident.devRequest))
        : h('div', { class: 'muted', style: 'font-size:13px' }, '개발 확인 요청이 없습니다'),
      v.devNotes.length
        ? h('div', { class: 'stack', style: 'gap:8px' }, ...v.devNotes.map((d) =>
          h('div', { style: 'border-left:3px solid var(--hf-line);padding-left:10px' },
            h('div', { class: 'muted', style: 'font-size:12px' }, `${d.actor_id} · ${fmtDateTime(d.created_at)}`),
            h('div', { style: 'font-size:13px' }, d.note))))
        : null,
      p.canDevNote ? h('div', { class: 'stack' }, area, h('div', { class: 'row' }, btn)) : null));
}

function followUpPanel(v, no) {
  const p = v.permissions;
  const area = h('textarea', { rows: '2', maxlength: '500', placeholder: '종결 후 추가로 남길 내용' });
  const btn = h('button', { class: 'btn btn-primary', disabled: true, onClick: submit }, '후속 기록 추가');
  area.addEventListener('input', () => { btn.disabled = !area.value.trim(); });
  async function submit() {
    btn.disabled = true;
    try { await api.post(`/api/incidents/${no}/follow-up`, { note: area.value }); toast('후속 기록을 남겼습니다', 'ok'); load(no); }
    catch (e) { toast(e.message, 'err'); btn.disabled = false; }
  }
  return h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', {}, '후속 기록'),
      h('span', { class: 'muted', style: 'font-size:12px' }, '종결된 장애는 수정할 수 없습니다')),
    h('div', { class: 'panel-body stack' },
      v.followUps.length
        ? h('div', { class: 'stack', style: 'gap:8px' }, ...v.followUps.map((f) =>
          h('div', { style: 'border-left:3px solid var(--hf-line);padding-left:10px' },
            h('div', { class: 'muted', style: 'font-size:12px' }, `${f.actor_id} · ${fmtDateTime(f.created_at)}`),
            h('div', { style: 'font-size:13px' }, f.note))))
        : emptyBox('후속 기록이 없습니다'),
      p.canFollowUp ? h('div', { class: 'stack' }, area, h('div', { class: 'row' }, btn)) : null));
}

/* ---------- 대화상자 ---------- */
function showSimilar(s) {
  // [유사 장애 보기] — 해당 건 상세를 새 창(모달)으로
  modal(`유사 과거 장애 — ${s.incidentNo}`, h('div', { class: 'stack' },
    h('dl', { class: 'dl' },
      h('dt', {}, '발생 시점'), h('dd', {}, fmtDateTime(s.occurredAt)),
      h('dt', {}, '응답코드'), h('dd', {}, h('span', { class: 'mono' }, s.responseCode || '—')),
      h('dt', {}, '확정 원인'), h('dd', {}, s.confirmedCauseLabel),
      h('dt', {}, '원인 상세'), h('dd', {}, s.causeDetail),
      h('dt', {}, '조치 내용'), h('dd', {}, s.actionDetail),
      h('dt', {}, '회신 문안'), h('dd', {}, s.replyText))));
}

function splitDialog(v) {
  const picked = document.querySelector('input[name="split-pick"]:checked');
  if (!picked) { toast('분리할 신고를 표에서 선택하세요', 'err'); return; }
  const reason = h('textarea', { rows: '3', placeholder: '분리 사유 (필수)' });
  const err = h('div', { class: 'err-msg' });
  modal('신고 분리', h('div', { class: 'stack' },
    h('p', { style: 'margin:0' }, `${picked.value} 를 이 장애에서 분리해 새 장애로 만듭니다.`),
    h('div', { class: 'field' }, h('label', {}, '분리 사유 ', h('span', { class: 'req' }, '*')), reason), err),
  (dismiss) => [
    h('button', { class: 'btn', onClick: dismiss }, '취소'),
    h('button', {
      class: 'btn btn-primary',
      onClick: async () => {
        if (!reason.value.trim()) { err.textContent = '분리 사유를 남겨야 합니다'; return; }
        try {
          const res = await api.post(`/api/incidents/${v.incident.incidentNo}/split`, { reportNo: picked.value, reason: reason.value });
          dismiss(); toast(`${res.splitTo} 로 분리했습니다`, 'ok'); load(v.incident.incidentNo);
        } catch (e) { err.textContent = e.message; }
      },
    }, '분리'),
  ]);
}

function noticeDialog(v, no) {
  const inc = v.incident;
  const title = h('input', { type: 'text', value: `[결제 장애 안내] ${inc.responseCode || ''} 승인 오류` });
  const bodyText = h('textarea', { rows: '5', value: inc.replyText || '' });
  const err = h('div', { class: 'err-msg' });
  modal('전체 가맹점 공지 발송 — 파트장 승인', h('div', { class: 'stack' },
    h('div', { class: 'banner banner-warn' }, '전체 가맹점에 발송됩니다. 파트장 승인 건만 발송할 수 있습니다.'),
    h('div', { class: 'field' }, h('label', {}, '제목'), title),
    h('div', { class: 'field' }, h('label', {}, '내용'), bodyText), err),
  (dismiss) => [
    h('button', { class: 'btn', onClick: dismiss }, '취소'),
    h('button', {
      class: 'btn btn-danger',
      onClick: async () => {
        try {
          await api.post(`/api/incidents/${no}/notice`, { title: title.value, body: bodyText.value });
          dismiss(); toast('전체 가맹점 공지를 발송했습니다', 'ok');
          if (window.location.hash.includes('notice=1')) window.location.hash = `#/incident/${no}`;
          else load(no);
        } catch (e) { err.textContent = e.message; }
      },
    }, '공지 발송'),
  ]);
}
