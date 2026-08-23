// L2 — 화면 상태 처리 5종 (정상 · 데이터 없음 · 처리 중 · 오류 · 권한 없음) × 3화면
import { chromium } from 'playwright';
import { startTestServer, ok, report, results } from './harness.mjs';

const srv = await startTestServer();
const browser = await chromium.launch();

async function session(userId) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(srv.base);
  await page.waitForSelector('.login-card');
  await page.selectOption('.login-card select', userId);
  await page.click('.login-card button');
  await page.waitForSelector('.hf-gnb');
  return { ctx, page };
}
const text = (page, sel) => page.locator(sel).first().innerText();

/* ================= SCR-F01-01 신고 목록 ================= */
{
  const { ctx, page } = await session('ops1');

  // 정상
  await page.waitForSelector('table.hf tbody tr');
  const rows = await page.locator('table.hf tbody tr').count();
  ok('L2-01 [F01-01/정상] 목록에 장애가 표시된다', rows >= 4);
  const firstElapsed = await text(page, 'table.hf tbody tr:first-child td:last-child');
  ok('L2-02 [F01-01/정상] 경과 시간이 분 단위 숫자로 보인다', /\d+분/.test(firstElapsed));
  ok('L2-03 [F01-01/정상] 15분 초과 건이 강조된다', await page.locator('table.hf tbody td.warn-text').count() >= 1);
  ok('L2-04 [F01-01/정상] 묶인 건수는 2건 이상에만 표시된다',
    (await page.locator('table.hf tbody tr td:nth-child(5)').allInnerTexts()).every((t) => t.trim() === '' || Number(t) >= 2));
  ok('L2-05 [F01-01/개인정보] 목록에 연락처 컬럼이 없다', !(await page.locator('table.hf thead').innerText()).includes('연락처'));

  // 권한 없음 — 중대 선언은 파트장에게만
  ok('L2-06 [F01-01/권한없음] 서비스운영 담당에게 중대 선언 버튼이 없다',
    await page.locator('#btn-critical').count() === 0);

  // 처리 중
  await page.route('**/api/incidents?tab=open', async (r) => { await new Promise((res) => setTimeout(res, 900)); await r.continue(); });
  await page.click('.hf-nav button:nth-child(3)');
  await page.waitForSelector('.tile');
  await page.click('.hf-nav button:nth-child(1)');
  let sawSpinner = true;
  try { await page.waitForSelector('#screen .spinner', { timeout: 1500 }); } catch { sawSpinner = false; }
  ok('L2-07 [F01-01/처리중] 로딩 표시가 나타난다', sawSpinner);
  await page.unroute('**/api/incidents?tab=open');
  await page.waitForSelector('table.hf tbody tr', { timeout: 10000 });

  // 데이터 없음
  await page.route('**/api/incidents*', (r) => r.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { tab: 'open', incidents: [], logFeed: { ok: true, lastReceivedAt: new Date().toISOString() }, canDeclareCritical: false, counts: { open: 0, mine: 0, closed: 0 } } }),
  }));
  await page.click('.hf-nav button:nth-child(3)'); await page.waitForSelector('.tile');
  await page.click('.hf-nav button:nth-child(1)'); await page.waitForSelector('.empty');
  ok('L2-08 [F01-01/데이터없음] 진행 중인 장애가 없습니다', (await text(page, '.empty')).includes('진행 중인 장애가 없습니다'));

  // 오류 — 결제 로그 연동 실패 시 마지막 수신 시각 표시
  await page.unroute('**/api/incidents*');
  await page.route('**/api/incidents?tab=open', (r) => r.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { tab: 'open', incidents: [], logFeed: { ok: false, lastReceivedAt: '2026-08-23T05:38:12.000Z' }, canDeclareCritical: false, counts: { open: 0, mine: 0, closed: 0 } } }),
  }));
  await page.click('.hf-nav button:nth-child(3)'); await page.waitForSelector('.tile');
  await page.click('.hf-nav button:nth-child(1)'); await page.waitForSelector('.banner-warn');
  const warn = await text(page, '.banner-warn');
  ok('L2-09 [F01-01/오류] 연동 실패와 마지막 수신 시각을 상단에 표시', warn.includes('결제 로그 연동 실패') && warn.includes('마지막 수신'));

  // 오류 — 목록 자체 실패
  await page.unroute('**/api/incidents?tab=open');
  await page.route('**/api/incidents?tab=open', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'INTERNAL', message: '서버 오류' } }) }));
  await page.click('.hf-nav button:nth-child(3)'); await page.waitForSelector('.tile');
  await page.click('.hf-nav button:nth-child(1)'); await page.waitForSelector('.banner-error');
  ok('L2-10 [F01-01/오류] 목록 실패 시 오류 배너와 재시도', (await text(page, '.banner-error')).includes('목록을 불러오지 못했습니다'));
  await ctx.close();
}

/* 권한 — 파트장에게는 중대 선언 버튼이 보인다 */
{
  const { ctx, page } = await session('lead1');
  await page.waitForSelector('table.hf tbody tr');
  ok('L2-11 [F01-01/권한] 파트장에게 중대 선언 버튼이 보인다', await page.locator('#btn-critical').count() === 1);

  // GAP-02 회귀 — 다수 가맹점 신고가 들어오면 파트장 화면 상단에 알림이 뜬다
  await page.evaluate(() => fetch('/api/reports', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ merchantCode: 'H3310', channel: 'ALARM', symptomCode: 'SLOW',
      impactScope: 'MULTI', responseCode: 'Q9001', symptomNote: '다수 가맹점 알림 확인' }),
  }));
  await page.click('.hf-nav button:nth-child(3)');
  await page.waitForSelector('.tile:has-text("재발 장애 비율")');
  await page.click('.hf-nav button:nth-child(1)');
  await page.waitForSelector('.banner-info', { timeout: 8000 });
  ok('L2-44 [F01-01/규칙] 다수 가맹점 영향 알림이 목록 상단에 표시된다',
    (await page.locator('.banner-info').first().innerText()).includes('다수 가맹점 영향 신고 접수'));
  await ctx.close();
}

/* ================= SCR-F01-02 신고 접수 ================= */
{
  const { ctx, page } = await session('ops1');
  await page.click('.hf-nav button:nth-child(2)');
  await page.waitForSelector('.panel-head');

  // 정상 — 좌 입력 / 우 자동 조회
  ok('L2-12 [F01-02/정상] 좌측 입력과 우측 자동 조회 결과가 함께 있다',
    (await page.locator('.panel-head h2').allInnerTexts()).join('|').includes('신고 내용')
    && (await page.locator('.panel-head h2').allInnerTexts()).join('|').includes('자동 조회 결과'));
  ok('L2-13 [F01-02/정상] 필수 항목 전이면 신규 접수 버튼이 비활성',
    await page.locator('.panel-foot .btn-primary').isDisabled());
  ok('L2-14 [F01-02/정상] 거래ID 전이면 거래 조회 버튼이 비활성', await page.locator('.btn-navy').isDisabled());

  // 데이터 없음 — 없는 거래
  await page.fill('input[placeholder^="예: TX"]', 'TX-NOT-EXIST');
  ok('L2-15 [F01-02/정상] 거래ID 를 넣으면 조회 버튼이 활성', !(await page.locator('.btn-navy').isDisabled()));
  await page.click('.btn-navy');
  await page.waitForSelector('.empty:has-text("거래를 찾을 수 없습니다")', { timeout: 8000 }).catch(() => {});
  ok('L2-16 [F01-02/데이터없음] 거래를 찾을 수 없습니다',
    (await page.locator('.panel .empty').allInnerTexts()).join('|').includes('거래를 찾을 수 없습니다'));

  // 처리 중 — 조회 중에는 조회 버튼 비활성
  let plMode = 'pass';   // pass | slow | error
  await page.route('**/api/payment-log/**', async (r) => {
    if (plMode === 'slow') { await new Promise((res) => setTimeout(res, 900)); return r.continue(); }
    if (plMode === 'error') {
      return r.fulfill({ status: 503, contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: { code: 'UPSTREAM_DOWN', message: '조회 실패' } }) });
    }
    return r.continue();
  });
  plMode = 'slow';
  await page.fill('input[placeholder^="예: TX"]', 'TX-SLOW-1');
  await page.click('.btn-navy');
  ok('L2-17 [F01-02/처리중] 조회 중에는 조회 버튼이 비활성', await page.locator('.btn-navy').isDisabled());
  ok('L2-18 [F01-02/처리중] 조회 중 표시가 보인다', (await page.locator('.loading').first().innerText()).includes('조회하는 중'));
  await page.waitForTimeout(1400);

  // 오류 — 조회 실패 시 수동 입력으로 전환
  plMode = 'error';
  await page.fill('input[placeholder^="예: TX"]', 'TX-ERR-1');
  await page.click('.btn-navy');
  await page.waitForSelector('.banner-error', { timeout: 8000 });
  ok('L2-19 [F01-02/오류] 조회 실패 안내', (await text(page, '.banner-error')).includes('직접 입력'));
  ok('L2-20 [F01-02/오류] 응답코드 수동 입력 필드로 전환', await page.locator('input[placeholder="예: E4102"]').isVisible());
  await ctx.close();
}

/* 권한 없음 — 결제 로그 조회 권한이 없는 담당자 */
{
  const { ctx, page } = await session('ops3');
  await page.click('.hf-nav button:nth-child(2)');
  await page.waitForSelector('.banner-warn');
  ok('L2-21 [F01-02/권한없음] 결제 로그 조회 권한 없음 안내', (await text(page, '.banner-warn')).includes('결제 로그 조회 권한이 없습니다'));
  ok('L2-22 [F01-02/권한없음] 응답코드 수동 입력이 열린다', await page.locator('input[placeholder="예: E4102"]').isVisible());
  await ctx.close();
}

/* 권한 없음 — 개발 담당은 접수하지 않는다 */
{
  const { ctx, page } = await session('dev1');
  await page.click('.hf-nav button:nth-child(2)');
  await page.waitForSelector('.banner-warn');
  ok('L2-23 [F01-02/권한없음] 개발 담당은 접수 화면을 쓸 수 없다', (await text(page, '.banner-warn')).includes('개발 담당은 신고를 접수하지 않습니다'));
  await ctx.close();
}

/* ================= SCR-F01-03 조사와 조치 ================= */
{
  const { ctx, page } = await session('ops1');
  await page.waitForSelector('table.hf tbody tr');
  await page.click('table.hf tbody tr:first-child');
  await page.waitForSelector('#inc-head h1');

  // 정상
  const heads = (await page.locator('.panel-head h2').allInnerTexts()).join('|');
  ok('L2-24 [F01-03/정상] 자동 조회 결과·AI·신고내용·원인조치·1차회신 패널',
    ['자동 조회 결과', 'AI 추정 원인', '신고 내용', '원인과 조치', '1차 회신'].every((t) => heads.includes(t)));
  ok('L2-25 [F01-03/정상] 경과 시간과 1차 회신 소요가 숫자로 보인다',
    /\d+분|미회신/.test(await page.locator('#inc-head').innerText()));
  ok('L2-26 [F01-03/규칙] 확정 원인 기본값이 비어 있다 (AI 추정 자동 선택 없음)',
    (await page.locator('.panel select').first().inputValue()) === '');
  ok('L2-27 [F01-03/규칙] 결제 취소·재처리는 외부 운영 도구 링크로만 제공',
    (await page.locator('a[target="_blank"]').first().innerText()).includes('운영 도구'));

  // 처리 중 — 조치 내용 없이는 종결 버튼 비활성
  const closeBtn = page.locator('button:text-is("종결")').first();
  ok('L2-28 [F01-03/처리중] 조치 내용 없이는 종결 버튼이 비활성', await closeBtn.isDisabled());

  // GAP-01 회귀 — 개발 확인 요청 체크가 입력과 버튼을 제어한다
  const devCheck = page.locator('.panel input[type="checkbox"]').first();
  const devArea = page.locator('.panel').filter({ has: page.locator('h2:text-is("원인과 조치")') }).locator('textarea').nth(2);
  ok('L2-40 [F01-03/규칙] 체크 전에는 개발 요청 입력이 잠겨 있다', await devArea.isDisabled());
  ok('L2-41 [F01-03/규칙] 체크 전에는 개발 요청 버튼이 비활성',
    await page.locator('button:text-is("개발 요청")').isDisabled());
  await devCheck.check();
  ok('L2-42 [F01-03/규칙] 체크하면 요청 내용 입력이 열린다', !(await devArea.isDisabled()));
  await devArea.fill('매입사 응답 로그 확인 요청');
  await page.waitForTimeout(150);
  ok('L2-43 [F01-03/규칙] 요청 내용을 넣으면 개발 요청이 활성',
    !(await page.locator('button:text-is("개발 요청")').isDisabled()));

  // 데이터 없음 — AI 장애 주입 시 유사 장애 없음
  await page.route('**/api/incidents/INC-*', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    if (json?.data?.ai) { json.data.ai = { aiCause: null, aiCauseLabel: null, confidence: null, similar: [], degraded: true }; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(json) });
  });
  await page.reload();
  await page.waitForSelector('#inc-head h1');
  ok('L2-29 [F01-03/데이터없음] 유사한 과거 장애가 없습니다',
    (await page.locator('.empty').allInnerTexts()).join('|').includes('유사한 과거 장애가 없습니다'));
  ok('L2-30 [F01-03/오류] AI 사용 불가 안내가 뜨고 화면은 계속 동작',
    (await page.locator('.banner-warn').allInnerTexts()).join('|').includes('AI 원인 추정을 사용할 수 없습니다'));
  await page.unroute('**/api/incidents/INC-*');
  await ctx.close();
}

/* 권한 없음 — 담당자가 아니면 조회만 */
{
  const { ctx, page } = await session('ops2');   // INC-260823-001 담당은 ops1
  await page.goto(`${srv.base}/#/incident/INC-260823-001`);
  await page.waitForSelector('#inc-head h1');
  ok('L2-31 [F01-03/권한없음] 담당자가 아니면 조회만 가능 안내',
    (await page.locator('.banner-warn').allInnerTexts()).join('|').includes('조회만 가능합니다'));
  ok('L2-32 [F01-03/권한없음] 입력 필드가 비활성', await page.locator('.panel select').first().isDisabled());
  await ctx.close();
}

/* 오류 — 이미 다른 담당자가 원인을 확정한 건은 조회 모드 */
{
  const { ctx, page } = await session('ops1');
  await page.goto(`${srv.base}/#/incident/INC-260823-004`);   // 시드: 원인확정 상태
  await page.waitForSelector('#inc-head h1');
  ok('L2-33 [F01-03/오류] 원인 확정된 건은 안내 배너를 띄운다',
    (await page.locator('.banner-info').allInnerTexts()).join('|').includes('원인이 확정된 건입니다'));
  ok('L2-34 [F01-03/오류] 확정 원인 입력은 조회 모드로 잠긴다', await page.locator('.panel select').first().isDisabled());
  await ctx.close();
}

/* 종결 건 — 수정 불가, 후속 기록만 */
{
  const { ctx, page } = await session('ops2');
  await page.goto(`${srv.base}/#/list`);
  await page.waitForSelector('table.hf tbody tr');
  await page.click('.tabs button:nth-child(3)');
  await page.waitForSelector('table.hf tbody tr');
  await page.click('table.hf tbody tr:first-child');
  await page.waitForSelector('#inc-head h1');
  ok('L2-35 [F01-03/종결] 종결 안내와 후속 기록 패널',
    (await page.locator('.banner-ok').first().innerText()).includes('종결된 장애입니다')
    && (await page.locator('.panel-head h2').allInnerTexts()).join('|').includes('후속 기록'));
  await ctx.close();
}

/* ================= KPI ================= */
{
  const { ctx, page } = await session('ops1');
  await page.click('.hf-nav button:nth-child(3)');
  await page.waitForSelector('.tile:has-text("재발 장애 비율")', { timeout: 10000 });
  const tiles = (await page.locator('.tile').allInnerTexts()).join('|');
  ok('L2-36 [KPI] 1차 회신 소요를 화면에서 숫자로 확인할 수 있다', /1차 회신 소요[\s\S]*?\d/.test(tiles));
  ok('L2-37 [KPI] 4종 지표가 모두 표시된다',
    ['1차 회신 소요', '중복 조사 건수', '원인 분류 일치율', '재발 장애 비율'].every((t) => tiles.includes(t)));
  ok('L2-38 [KPI] 서비스운영 담당에게 감사 기록 패널이 없다',
    !(await page.locator('.panel-head h2').allInnerTexts()).join('|').includes('감사 기록'));
  await ctx.close();
}
{
  const { ctx, page } = await session('lead1');
  await page.click('.hf-nav button:nth-child(3)');
  await page.waitForSelector('.tile:has-text("재발 장애 비율")', { timeout: 10000 });
  await page.waitForSelector('.panel-head h2:has-text("감사 기록")', { timeout: 10000 }).catch(() => {});
  ok('L2-39 [KPI/권한] 파트장에게는 감사 기록이 보인다',
    (await page.locator('.panel-head h2').allInnerTexts()).join('|').includes('감사 기록'));
  await ctx.close();
}

await browser.close();
await srv.stop();
process.exit(report('L2 UI') ? 0 : 1);
