// L3 — 전체 사용자 여정: 접수→병합→회신→확정→종결 / AI 다운 / 파트장 중대선언·공지
import { chromium } from 'playwright';
import { startTestServer, ok, report } from './harness.mjs';

const srv = await startTestServer();
const browser = await chromium.launch();
const pageErrors = [];

async function session(userId) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${userId}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) pageErrors.push(`${userId}: ${m.text()}`); });
  await page.goto(srv.base);
  await page.waitForSelector('.login-card');
  await page.selectOption('.login-card select', userId);
  await page.click('.login-card button');
  await page.waitForSelector('.hf-gnb');
  return { ctx, page };
}

async function intake(page, { merchant, channel, symptom, scope, note, tx }) {
  await page.click('.hf-nav button:nth-child(2)');
  await page.waitForSelector('input[list="merchant-list"]');
  await page.fill('input[list="merchant-list"]', merchant);
  await page.waitForTimeout(350);
  await page.fill('input[list="merchant-list"]', merchant);
  await page.waitForTimeout(350);
  await page.click(`.seg button:has-text("${channel}")`);
  if (tx) {
    await page.fill('input[placeholder^="예: TX"]', tx);
    await page.click('.btn-navy');
    await page.waitForTimeout(700);
  }
  await page.selectOption('.panel-body select >> nth=0', { label: symptom });
  await page.selectOption('.panel-body select >> nth=1', { label: scope });
  await page.fill('.panel-body textarea', note);
  await page.waitForTimeout(200);
}

/* ================= 시나리오 1 — 접수부터 종결까지 ================= */
{
  const { ctx, page } = await session('ops1');
  const tx = await page.evaluate(async () => {
    const r = await fetch('/api/incidents/INC-260823-001').then((x) => x.json());
    return r.data.reports[0].transactionId;
  });

  await intake(page, { merchant: 'H1002 · 스마트마켓', channel: '전화', symptom: '결제 실패', scope: '다수 가맹점', note: '카드 승인 지연 후 실패가 반복됩니다', tx });
  ok('E2E-01 필수 입력이 끝나면 신규 접수가 활성', !(await page.locator('.panel-foot .btn-primary').isDisabled()));

  // 같은 응답코드로 이미 조사 중인 장애가 있으므로 유사 진행 장애가 뜬다
  const similarText = await page.locator('.panel').nth(2).innerText();
  ok('E2E-02 유사 진행 장애가 표시된다', similarText.includes('유사 진행 장애') && !similarText.includes('조사 중인 장애가 없습니다'));

  await page.click('.panel-foot .btn-primary');
  await page.waitForSelector('#inc-head h1', { timeout: 10000 });
  const incNo = await page.locator('#inc-head h1').innerText();
  ok('E2E-03 접수 후 장애 상세로 이동', /^INC-\d{6}-\d{3}$/.test(incNo));
  const reportsPanel = page.locator('.panel').filter({ has: page.locator('h2:has-text("묶인 신고")') });
  const bundled = await reportsPanel.locator('tbody tr').count();
  ok('E2E-04 같은 응답코드 30분 내 신고가 하나의 장애로 묶였다', bundled >= 2, `묶인 신고 ${bundled}건`);

  // 1차 회신
  const causePanel = page.locator('.panel').filter({ has: page.locator('h2:text-is("원인과 조치")') });
  const replyPanel = page.locator('.panel').filter({ has: page.locator('h2:text-is("1차 회신")') });
  const replyArea = replyPanel.locator('textarea').first();
  await replyArea.fill('승인 지연 원인을 확인 중이며 정상화 시점을 곧 안내드리겠습니다.');
  await page.click('button:has-text("1차 회신")');
  await page.waitForSelector('.badge-ok', { timeout: 8000 });
  const replyBadge = await page.locator('.badge-ok').first().innerText();
  ok('E2E-05 1차 회신 시각과 소요가 숫자로 기록된다', /\d+분/.test(replyBadge));

  // 원인 확정 — AI 추정이 자동 선택되어 있지 않은지 확인
  ok('E2E-06 확정 원인은 담당자가 직접 고른다 (AI 자동 선택 없음)',
    (await page.locator('.panel select').first().inputValue()) === '');
  await causePanel.locator('select').selectOption({ label: '매입사 회선 지연' });
  await causePanel.locator('textarea').nth(0).fill('매입사 회선 지연으로 승인 응답이 임계치를 초과했다');
  await page.waitForTimeout(150);
  await page.click('button:has-text("원인 확정")');
  await page.waitForSelector('.toast-ok', { timeout: 8000 });
  await page.waitForTimeout(900);
  const headText = await page.locator('#inc-head').innerText();
  ok('E2E-07 원인 확정 후 상태가 원인확정으로 바뀐다', headText.includes('원인확정'), headText.replace(/\n/g, ' '));

  // 조치 없이 종결 불가
  const closeBtn = page.locator('button:text-is("종결")').first();
  ok('E2E-08 조치 내용 없이는 종결할 수 없다', await closeBtn.isDisabled());
  const causePanel2 = page.locator('.panel').filter({ has: page.locator('h2:text-is("원인과 조치")') });
  await causePanel2.locator('textarea').nth(1).fill('대체 회선 전환 후 승인 정상화 확인');
  await page.waitForTimeout(150);
  ok('E2E-09 조치 내용을 넣으면 종결 버튼이 열린다', !(await closeBtn.isDisabled()));
  await closeBtn.click();
  await page.waitForSelector('.banner-ok', { timeout: 8000 });
  ok('E2E-10 종결되면 수정 불가 안내가 뜬다',
    (await page.locator('.banner-ok').first().innerText()).includes('수정할 수 없으며'));

  // 후속 기록
  const followPanel = page.locator('.panel').filter({ has: page.locator('h2:text-is("후속 기록")') });
  await followPanel.locator('textarea').first().fill('동일 원인 재발 여부를 일주일간 관찰');
  await followPanel.locator('button:has-text("후속 기록 추가")').click();
  await page.waitForTimeout(800);
  ok('E2E-11 종결 건에는 후속 기록만 남길 수 있다',
    (await page.locator('.panel').filter({ has: page.locator('h2:text-is("후속 기록")') }).innerText()).includes('동일 원인 재발 여부'));

  // KPI 반영
  await page.click('.hf-nav button:nth-child(3)');
  await page.waitForSelector('.tile:has-text("재발 장애 비율")');
  ok('E2E-12 KPI 화면에서 1차 회신 소요를 숫자로 확인',
    /\d/.test(await page.locator('.tile:has-text("1차 회신 소요")').innerText()));
  await ctx.close();
}

/* ================= 시나리오 2 — AI 검색 자산 장애 ================= */
{
  const { ctx, page } = await session('ops2');
  await page.evaluate(() => fetch('/api/admin/fault', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ai: true }),
  }));
  await intake(page, { merchant: 'H4021 · 베스트북스', channel: '메일', symptom: '응답 지연', scope: '단건', note: 'AI 장애 중 접수 시나리오' });
  await page.click('.panel-foot .btn-primary');
  await page.waitForSelector('#inc-head h1', { timeout: 10000 });
  ok('E2E-13 AI 장애 중에도 신고 접수가 끝까지 된다', /^INC-/.test(await page.locator('#inc-head h1').innerText()));
  ok('E2E-14 AI 사용 불가를 화면에서 알린다',
    (await page.locator('.banner-warn').allInnerTexts()).join('|').includes('AI 원인 추정을 사용할 수 없습니다'));
  ok('E2E-15 추정 원인은 빈칸으로 둔다',
    (await page.locator('.panel').nth(1).innerText()).includes('추정 실패'));
  await page.locator('.panel').filter({ has: page.locator('h2:text-is("1차 회신")') }).locator('textarea').first().fill('AI 없이도 회신은 나갑니다');
  await page.click('button:has-text("1차 회신")');
  await page.waitForSelector('.badge-ok', { timeout: 8000 });
  ok('E2E-16 AI 장애 중에도 1차 회신이 기록된다', /\d+분/.test(await page.locator('.badge-ok').first().innerText()));
  await page.evaluate(() => fetch('/api/admin/fault', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ai: false }),
  }));
  await ctx.close();
}

/* ================= 시나리오 3 — 파트장 중대 선언과 전체 공지 ================= */
{
  const { ctx, page } = await session('lead1');
  await page.waitForSelector('table.hf tbody tr');
  await page.click('table.hf tbody tr:first-child input[type="radio"]');
  ok('E2E-17 파트장은 건을 선택해 중대 선언할 수 있다', !(await page.locator('#btn-critical').isDisabled()));
  await page.click('#btn-critical');
  await page.waitForSelector('.modal');
  await page.click('.modal-back .btn-danger');
  await page.waitForSelector('#inc-head h1', { timeout: 10000 });
  ok('E2E-18 중대 선언 후 장애 상세로 이동하고 중대 배지가 붙는다',
    (await page.locator('#inc-head').innerText()).includes('중대'));
  await page.waitForSelector('.modal', { timeout: 8000 });
  ok('E2E-19 중대 선언은 곧바로 전체 공지 화면으로 연결된다',
    (await page.locator('.modal .panel-head h2').innerText()).includes('전체 가맹점 공지 발송'));
  await page.fill('.modal input[type="text"]', '[결제 장애 안내] 승인 지연');
  await page.fill('.modal textarea', '현재 일부 승인 건에서 지연이 발생하고 있습니다.');
  await page.click('.modal-back .btn-danger');
  await page.waitForSelector('.toast-ok:has-text("공지를 발송")', { timeout: 8000 }).catch(() => {});
  const toasts = (await page.locator('.toast-ok').allInnerTexts()).join(' | ');
  ok('E2E-20 전체 가맹점 공지가 발송된다', toasts.includes('공지를 발송'), toasts);
  await page.waitForTimeout(900);
  ok('E2E-21 발송된 공지가 이력에 남는다',
    (await page.locator('.panel-head h2').allInnerTexts()).join('|').includes('발송된 전체 공지'));
  await ctx.close();
}

/* ================= 시나리오 4 — 중복 조사 방지 ================= */
{
  const a = await session('ops1');
  await a.page.goto(`${srv.base}/#/incident/INC-260823-002`);   // 담당 ops2
  await a.page.waitForSelector('#inc-head h1');
  ok('E2E-22 다른 담당자의 조사 중 건은 조회만 가능',
    (await a.page.locator('.banner-warn').allInnerTexts()).join('|').includes('조회만 가능합니다'));
  await a.ctx.close();
}

await browser.close();
await srv.stop();
ok('E2E-23 브라우저 콘솔 오류 없음', pageErrors.length === 0, pageErrors.join(' / '));
process.exit(report('L3 E2E') ? 0 : 1);
