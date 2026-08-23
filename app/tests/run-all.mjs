// L1 → L2 → L3 를 순서대로 실행하고 합계를 낸다
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const suites = [['L1 API', 'l1-api.mjs'], ['L2 UI', 'l2-ui.mjs'], ['L3 E2E', 'l3-e2e.mjs']];
const summary = [];
let failed = 0;

for (const [name, file] of suites) {
  const res = spawnSync(process.execPath, [join(here, file)], { encoding: 'utf8' });
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  const line = out.split('\n').find((l) => /: \d+ passed, \d+ failed/.test(l)) || '결과 없음';
  if (res.status !== 0) { failed += 1; console.log(out); }
  summary.push([name, line.trim()]);
}

console.log('\n================ QA 결과 ================');
summary.forEach(([n, l]) => console.log(`${n.padEnd(8)} ${l}`));
const totals = summary.map(([, l]) => l.match(/(\d+) passed, (\d+) failed/) || [0, 0, 0]);
const pass = totals.reduce((a, m) => a + Number(m[1] || 0), 0);
const fail = totals.reduce((a, m) => a + Number(m[2] || 0), 0);
console.log(`합계      ${pass} passed, ${fail} failed  (통과율 ${((pass / (pass + fail || 1)) * 100).toFixed(1)}%)`);
process.exit(failed ? 1 : 0);
