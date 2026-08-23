// SCR-F01-02 신고 접수 — 거래ID 하나만 있으면 나머지는 자동으로 채워진다
import { api, fmtDateTime, fmtAmount } from '../api.js';
import { h, clear, state, go, toast, emptyBox, errorBox, loadingBox, label } from '../app.js';

export async function renderIntake(mount) {
  clear(mount);
  mount.append(
    h('div', { class: 'hf-page-head' },
      h('div', {}, h('span', { class: 'scr' }, 'SCR-F01-02'), h('h1', {}, '신고 접수'))),
    h('div', { class: 'hf-main' }, loadingBox()));
  const body = mount.querySelector('.hf-main');

  // 권한 없음 — 해당 없음, 서비스운영 전원 접수 가능. 개발 담당은 접수하지 않는다.
  if (state.user.role === 'DEV') {
    clear(body).append(h('div', { class: 'banner banner-warn' }, '개발 담당은 신고를 접수하지 않습니다. 요청받은 건의 기술 정보만 확인할 수 있습니다.'),
      h('button', { class: 'btn', onClick: () => go('#/list') }, '신고 목록으로'));
    return;
  }

  const codes = state.codes;
  const form = {
    merchantCode: '', channel: '', transactionId: '', symptomCode: '', symptomNote: '',
    impactScope: '', contact: '', responseCode: '',
  };
  let lookupState = 'idle';      // idle | loading | found | notfound | error
  let lookupData = null;
  let similar = [];

  clear(body);
  const errBanner = h('div');
  const left = h('div', { class: 'panel' });
  const right = h('div', { class: 'stack' });
  body.append(errBanner, h('div', { class: 'grid-2', style: 'align-items:start;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)' }, left, right));

  /* ---------- 좌: 입력 ---------- */
  const fieldErr = {};
  const mkErr = (key) => (fieldErr[key] = h('div', { class: 'err-msg' }));

  const merchantInput = h('input', {
    type: 'search', placeholder: '가맹점 코드 또는 이름 검색', list: 'merchant-list', autocomplete: 'off',
    onInput: async (e) => {
      form.merchantCode = '';
      const raw = e.target.value.trim();
      // 'H1002 · 스마트마켓' 처럼 코드와 이름이 함께 입력돼도 코드로 다시 조회한다
      const code = raw.split('·')[0].trim();
      await searchMerchants(code || raw);
      const picked = merchants.find((m) => m.merchantCode === code)
        || merchants.find((m) => `${m.merchantCode} · ${m.merchantName}` === raw)
        || merchants.find((m) => m.merchantName === raw);
      if (picked) { form.merchantCode = picked.merchantCode; applyMerchant(picked); }
      sync();
    },
  });
  const datalist = h('datalist', { id: 'merchant-list' });
  let merchants = [];
  async function searchMerchants(q) {
    try {
      const res = await api.get(`/api/merchants?context=intake&q=${encodeURIComponent(q)}`);
      merchants = res.merchants;
      clear(datalist).append(...merchants.map((m) => h('option', { value: `${m.merchantCode} · ${m.merchantName}` })));
    } catch { /* 가맹점 검색 실패는 접수를 막지 않는다 */ }
  }
  const contactInput = h('input', { type: 'text', placeholder: '가맹점 담당자 연락처 (선택)', onInput: (e) => { form.contact = e.target.value; } });
  function applyMerchant(m) {
    if (m.managerContact && !contactInput.value) {
      contactInput.value = `${m.managerName ?? ''} ${m.managerContact}`.trim();
      form.contact = contactInput.value;
    }
  }

  const channelSeg = h('div', { class: 'seg' }, ...codes.channels.map((c) =>
    h('button', {
      type: 'button', 'aria-pressed': 'false',
      onClick: (e) => {
        form.channel = c.code;
        [...channelSeg.children].forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
        sync();
      },
    }, c.label)));

  const txInput = h('input', { type: 'text', maxlength: '30', placeholder: '예: TX20260823A00001',
    onInput: (e) => { form.transactionId = e.target.value.trim(); sync(); } });
  const lookupBtn = h('button', { class: 'btn btn-navy', disabled: true, onClick: doLookup }, '거래 조회');

  const symptomSel = h('select', { onChange: (e) => { form.symptomCode = e.target.value; sync(); } },
    h('option', { value: '' }, '선택하세요'), ...codes.symptoms.map((s) => h('option', { value: s.code }, s.label)));
  const noteArea = h('textarea', { rows: '4', maxlength: '500', placeholder: '최대 500자',
    onInput: (e) => { form.symptomNote = e.target.value; sync(); } });
  const scopeSel = h('select', { onChange: (e) => { form.impactScope = e.target.value; sync(); } },
    h('option', { value: '' }, '선택하세요'), ...codes.impactScopes.map((s) => h('option', { value: s.code }, s.label)));

  // 오류 상태 — 결제 로그 조회 실패 시 응답코드를 수동으로 입력할 수 있게 전환된다
  const manualWrap = h('div', { class: 'field', style: 'display:none' },
    h('label', {}, '응답코드 직접 입력 ', h('span', { class: 'hint' }, '— 결제 로그 조회 실패 시')),
    h('input', { type: 'text', maxlength: '10', placeholder: '예: E4102', onInput: (e) => { form.responseCode = e.target.value.trim().toUpperCase(); sync(); } }));

  const submitBtn = h('button', { class: 'btn btn-primary', disabled: true, onClick: () => submit(null) }, '신규 접수');

  left.append(
    h('div', { class: 'panel-head' }, h('h2', {}, '신고 내용'), h('span', { class: 'muted', style: 'font-size:12px' }, '* 는 필수')),
    h('div', { class: 'panel-body stack' },
      h('div', { class: 'grid-2' },
        h('div', { class: 'field' }, h('label', {}, '가맹점 코드 ', h('span', { class: 'req' }, '*')), merchantInput, datalist, mkErr('merchantCode')),
        h('div', { class: 'field' }, h('label', {}, '접수 경로 ', h('span', { class: 'req' }, '*')), channelSeg, mkErr('channel'))),
      h('div', { class: 'field' },
        h('label', {}, '거래ID ', h('span', { class: 'hint' }, '— 입력하면 결제 로그를 자동 조회합니다')),
        h('div', { class: 'row' }, txInput, lookupBtn), mkErr('transactionId')),
      manualWrap,
      h('div', { class: 'grid-2' },
        h('div', { class: 'field' }, h('label', {}, '증상 ', h('span', { class: 'req' }, '*')), symptomSel, mkErr('symptomCode')),
        h('div', { class: 'field' }, h('label', {}, '영향 범위 ', h('span', { class: 'req' }, '*')), scopeSel, mkErr('impactScope'))),
      h('div', { class: 'field' },
        h('label', {}, '증상 상세 ', h('span', { class: 'hint' }, '— 최대 500자, 증상이 기타면 필수')), noteArea, mkErr('symptomNote')),
      h('div', { class: 'field' },
        h('label', {}, '연락처 ', h('span', { class: 'hint' }, '— 개인정보. 접수 화면에서만 표시됩니다')), contactInput)),
    h('div', { class: 'panel-foot' },
      h('button', { class: 'btn', onClick: () => go('#/list') }, '취소'), submitBtn));

  /* ---------- 우: 자동 조회 결과 ---------- */
  const lookupPanel = h('div', { class: 'panel' });
  const similarPanel = h('div', { class: 'panel' });
  right.append(lookupPanel, similarPanel);

  function renderLookup() {
    clear(lookupPanel).append(h('div', { class: 'panel-head' },
      h('h2', {}, '자동 조회 결과'),
      state.user.canReadPaymentLog
        ? h('span', { class: `badge ${lookupState === 'error' ? 'badge-warn' : 'badge-ok'}` },
          lookupState === 'error' ? '결제 로그 조회 실패' : '결제 로그 조회 가능')
        : h('span', { class: 'badge badge-warn' }, '조회 권한 없음')));

    const b = h('div', { class: 'panel-body' });
    if (!state.user.canReadPaymentLog) {
      // 권한 없음 — 결제 로그에는 금액·결제수단이 포함되어 별도 권한이 필요하다
      b.append(h('div', { class: 'banner banner-warn' }, '결제 로그 조회 권한이 없습니다. 응답코드를 직접 입력해 접수할 수 있습니다.'));
      manualWrap.style.display = '';
    } else if (lookupState === 'loading') {
      b.append(h('div', { class: 'loading' }, h('span', { class: 'spinner' }), '결제 로그를 조회하는 중…'));
    } else if (lookupState === 'notfound') {
      b.append(emptyBox('거래를 찾을 수 없습니다'));
    } else if (lookupState === 'error') {
      b.append(h('div', { class: 'banner banner-error' }, '결제 로그 조회에 실패했습니다. 응답코드를 직접 입력해 접수를 계속하세요.'));
    } else if (lookupState === 'found' && lookupData) {
      b.append(h('dl', { class: 'dl' },
        h('dt', {}, '응답코드'), h('dd', {}, h('span', { class: 'mono', style: 'color:var(--hf-red)' }, lookupData.responseCode), ' ',
          h('span', { class: 'muted' }, lookupData.responseMessage || '')),
        h('dt', {}, '처리 시각'), h('dd', {}, fmtDateTime(lookupData.processedAt)),
        h('dt', {}, '결제 수단'), h('dd', {}, lookupData.payMethod || '—'),
        h('dt', {}, '금액'), h('dd', {}, fmtAmount(lookupData.amount))),
        h('div', { class: 'banner banner-info', style: 'margin-top:12px;font-size:12px' },
          '조회한 거래ID · 조회자 · 시각이 감사 기록에 남습니다.'));
    } else {
      b.append(emptyBox('거래ID를 입력하고 [거래 조회] 를 누르세요'));
    }
    lookupPanel.append(b);
  }

  function renderSimilar() {
    clear(similarPanel).append(h('div', { class: 'panel-head' }, h('h2', {}, '유사 진행 장애'),
      h('span', { class: 'muted', style: 'font-size:12px' }, `같은 응답코드 · ${state.codes.rules.mergeWindowMinutes}분 이내`)));
    const b = h('div', { class: 'panel-body' });
    if (!similar.length) {
      b.append(emptyBox('같은 응답코드로 조사 중인 장애가 없습니다'));
    } else {
      similar.forEach((s) => {
        b.append(h('div', { class: 'stack', style: 'gap:8px;padding-bottom:12px' },
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            s.isCritical ? h('span', { class: 'badge badge-critical' }, '중대') : null,
            h('strong', {}, s.incidentNo),
            h('span', { class: 'badge badge-status' }, s.statusLabel),
            h('span', { class: 'muted', style: 'font-size:12px' },
              `${s.bundledCount}건 묶임 · ${s.affectedCount}개 가맹점 · 담당 ${s.ownerName ?? s.ownerId ?? '미지정'}`)),
          h('div', { class: 'muted', style: 'font-size:13px' }, s.aiCauseLabel ? `AI 추정: ${s.aiCauseLabel}` : 'AI 추정 원인 없음'),
          h('div', { class: 'row' },
            h('button', { class: 'btn btn-primary btn-sm', onClick: () => submit(s.incidentNo) }, '기존 장애에 붙이기'),
            h('button', { class: 'btn btn-sm', onClick: () => go(`#/incident/${s.incidentNo}`) }, '장애 상세 보기'))));
      });
    }
    similarPanel.append(b);
  }

  /* ---------- 동작 ---------- */
  async function doLookup() {
    lookupState = 'loading'; lookupBtn.disabled = true; renderLookup();
    try {
      const res = await api.get(`/api/payment-log/${encodeURIComponent(form.transactionId)}`);
      lookupData = res.transaction;
      lookupState = 'found';
      form.responseCode = res.transaction.responseCode;
      manualWrap.style.display = 'none';
      await refreshSimilar();
    } catch (e) {
      lookupData = null;
      if (e.code === 'NOT_FOUND') lookupState = 'notfound';
      else if (e.code === 'FORBIDDEN') { lookupState = 'idle'; manualWrap.style.display = ''; toast(e.message, 'err'); }
      else { lookupState = 'error'; manualWrap.style.display = ''; }
    }
    renderLookup(); sync();
  }

  async function refreshSimilar() {
    const code = form.responseCode || lookupData?.responseCode;
    if (!code) { similar = []; renderSimilar(); return; }
    try {
      const res = await api.get(`/api/reports/similar-open?responseCode=${encodeURIComponent(code)}`);
      similar = res.similar;
    } catch { similar = []; }
    renderSimilar();
  }

  function validate() {
    return Boolean(form.merchantCode && form.channel && form.symptomCode && form.impactScope
      && (form.symptomCode !== 'ETC' || form.symptomNote.trim()));
  }

  function sync() {
    lookupBtn.disabled = !form.transactionId || lookupState === 'loading';
    submitBtn.disabled = !validate();
    if (form.responseCode) refreshSimilarDebounced();
  }
  let debounce = null;
  const refreshSimilarDebounced = () => { clearTimeout(debounce); debounce = setTimeout(refreshSimilar, 250); };

  async function submit(attachTo) {
    Object.values(fieldErr).forEach((e) => { e.textContent = ''; });
    clear(errBanner);
    submitBtn.disabled = true;
    try {
      const payload = { ...form, incidentNo: attachTo || undefined };
      const res = attachTo ? await api.post('/api/reports/attach', payload) : await api.post('/api/reports', payload);
      let msg = `${res.reportNo} 접수 완료`;
      if (res.merged) msg += ` — 기존 장애 ${res.incidentNo} 에 묶였습니다 (총 ${res.bundledCount}건)`;
      if (res.leadNotified) msg += ' · 파트장에게 알림을 보냈습니다';
      toast(msg, 'ok');
      if (res.paymentLog?.degraded) toast('결제 로그 조회는 실패했으나 접수는 정상 처리되었습니다', 'info');
      go(`#/incident/${res.incidentNo}`);
    } catch (e) {
      submitBtn.disabled = false;
      if (e.fields) {
        Object.entries(e.fields).forEach(([k, v]) => { if (fieldErr[k]) fieldErr[k].textContent = v; });
        errBanner.append(h('div', { class: 'banner banner-error' }, e.message));
      } else {
        errBanner.append(errorBox(e.message));
      }
    }
  }

  renderLookup();
  renderSimilar();
  await searchMerchants('');
  sync();
}
