#!/usr/bin/env node
/**
 * Sensitivity of the real-library budget result to demand the loan files never recorded.
 *
 * The Mendeley loans (10.17632/6rd45bvxjy.1) hold served loans only: a reader who found every
 * copy out left no trace, so real demand is under-counted exactly when the shelf was empty.
 * This study adds that demand back by simulation (semi-synthetic data: the real loans are kept
 * unchanged, only the lost requests are generated) and re-runs eval/budget-improvement.js's
 * real-library comparison on the augmented loans.
 *
 * LOST-DEMAND MODEL (assumption, not measured):
 *   - A title's shelf was empty on a day when every real copy was out (real-copies.js's rule:
 *     a loan holds its copy from the borrow day to the day before the return).
 *   - On each such day, Poisson(rate x the title's mean daily loans on its non-empty days)
 *     extra requests arrive at noon; each keeps a copy for a loan length drawn from the
 *     title's own loans. rate = 1 means demand on empty days equals demand on other days.
 *   - The extra requests are the same for every policy (one RNG, seed 20261501).
 *
 * PRE-REGISTERED PROTOCOL (fixed before any run below):
 *   - Policy = the frozen candidate of budget-improvement.js (SB_NOFLOOR_PROTECT) vs the best
 *     of the 8 realistic baselines (chosen with hindsight), worlds and budgets as there.
 *   - Rates 0.25, 0.5, 1; libraries public (titles >= 10 loans) and univ; scenarios
 *     REAL_HALF, REAL_SINGLE; budget multipliers 0.5, 1, 1.5.
 *   - Claim: at budget x1 the candidate's fill rate beats the best baseline's in EVERY
 *     library x scenario x rate (12 runs). Reported whether it holds or not; the rest is descriptive.
 *
 * EXPLORATORY ADDENDUM (added 2026-12-03 AFTER the run above was seen, so NOT pre-registered):
 *   the lost demand above came to 0.2-1.1% of real loans, a weak test. Part keys x1.5 / x2 / x3
 *   instead scale every title's demand on EVERY day: Poisson((factor - 1) x its mean daily loans)
 *   extra requests per day, loan lengths as above. Reported separately, wins/losses descriptive only.
 *
 * USAGE (from services/analytics-service):
 *   node eval/budget-lost-demand.js --part <public|univ>:<REAL_HALF|REAL_SINGLE>:<rate>   one run
 *   node eval/budget-lost-demand.js --part <public|univ>:<REAL_HALF|REAL_SINGLE>:<x1.5|x2|x3>   exploratory run
 *   node eval/budget-lost-demand.js --merge [--explore] <part files...>                   report
 * OUTPUT: thesis/data/budget_lost_demand_results.json, docs/ANALYSIS/BUDGET_LOST_DEMAND.md
 */

const fs = require('fs');
const path = require('path');
const { REAL_FILES, realWorld, runWorld } = require('./budget-realistic');
const { CANDIDATES, compare } = require('./budget-improvement');
const { DEFAULT_LEAD_TIME_DAYS } = require('../src/utils/lead-time');

const ROOT = path.resolve(__dirname, '../../..');
const CANDIDATE = 'SB_NOFLOOR_PROTECT';
const RATES = [0.25, 0.5, 1];
const FACTORS = ['x1.5', 'x2', 'x3'];
const MULTIPLIERS = [0.5, 1, 1.5];
const SEED = 20261501;
const DAY_MS = 24 * 60 * 60 * 1000;
const partFile = (label, scenario, rate) => path.join(ROOT, `thesis/data/budget_lost_demand_${label}_${scenario}_${rate}.json`);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(lambda, rand) {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = rand();
  while (p > limit) { k += 1; p *= rand(); }
  return k;
}

// variants: realWorld's [{ copies, requests: [{ at, returnAt }] }]; returns copies with the lost requests added.
// everyDay: add Poisson(rate x mean daily loans) on every day instead of only on empty-shelf days.
function addLostDemand(variants, firstDay, endDay, rate, rand = mulberry32(SEED), everyDay = false) {
  const days = endDay - firstDay;
  let added = 0;
  let emptyDays = 0;
  const out = variants.map((v) => {
    const occ = new Int32Array(days + 1);
    const started = new Int32Array(days);
    const lengths = [];
    for (const r of v.requests) {
      const s = Math.floor(r.at / DAY_MS) - firstDay;
      const ret = Math.floor(r.returnAt / DAY_MS) - firstDay;
      lengths.push(Math.max(1, ret - s));
      if (s < 0 || s >= days) continue;
      started[s] += 1;
      occ[s] += 1;
      occ[Math.min(days, Math.max(s + 1, ret))] -= 1;
    }
    const empty = [];
    let served = 0;
    for (let d = 0, cur = 0; d < days; d += 1) {
      cur += occ[d];
      if (cur >= v.copies) empty.push(d); else served += started[d];
    }
    const open = days - empty.length;
    const lambda = rate * (everyDay ? v.requests.length / days : (open > 0 ? served / open : v.requests.length / days));
    const extra = [];
    for (const d of (everyDay ? Array.from({ length: days }, (_, i) => i) : empty)) {
      for (let k = poisson(lambda, rand); k > 0; k -= 1) {
        const at = (firstDay + d) * DAY_MS + DAY_MS / 2;
        extra.push({ at, returnAt: at + lengths[Math.floor(rand() * lengths.length)] * DAY_MS, lost: true });
      }
    }
    added += extra.length;
    emptyDays += empty.length;
    return extra.length ? { ...v, requests: [...v.requests, ...extra].sort((a, b) => a.at - b.at) } : v;
  });
  return { variants: out, added, emptyDays };
}

function runPart(label, scenario, rate) {
  const world = realWorld(REAL_FILES[label].file, REAL_FILES[label].minLoans);
  const factor = FACTORS.includes(rate) ? Number(rate.slice(1)) : null;
  const aug = factor ? addLostDemand(world.variants, world.firstDay, world.endDay, factor - 1, mulberry32(SEED), true)
    : addLostDemand(world.variants, world.firstDay, world.endDay, rate);
  const initial = { REAL_HALF: (v) => Math.max(1, Math.floor(v.copies / 2)), REAL_SINGLE: () => 1 }[scenario];
  const categoryOf = new Map(aug.variants.map((v) => [v.variantId, v.category]));
  const rows = runWorld({
    variants: aug.variants.map((v) => ({ ...v, initialCopies: initial(v) })),
    firstDay: world.firstDay, endDay: world.endDay, leadTimeDays: () => DEFAULT_LEAD_TIME_DAYS,
    reservationsByVariant: new Map(), wishlistsByBook: new Map(), categoryOf: (v) => categoryOf.get(v.variantId),
    multipliers: MULTIPLIERS, tag: { data: label, seed: null, scenario: `${scenario}@${rate}` },
    extra: [{ name: CANDIDATE, make: CANDIDATES[CANDIDATE] }],
  });
  const meta = { label, scenario, rate, titles: world.variants.length, real_loans: world.keptLoans, lost_requests_added: aug.added, empty_title_days: aug.emptyDays };
  fs.writeFileSync(partFile(label, scenario, rate), `${JSON.stringify({ rows, meta })}\n`);
  console.log('done', meta);
}

const pct = (x) => `${(x * 100).toFixed(2)}%`;
const label = { REAL_HALF: 'Một nửa số bản thật', REAL_SINGLE: '1 bản mỗi đầu sách' };

function render(result, explore) {
  if (explore) return renderExplore(result);
  const metaOf = (data, sc) => result.meta.find((m) => m.label === data && `${m.scenario}@${m.rate}` === sc);
  const rows = result.summary.map((x) => {
    const [scenario, rate] = x.scenario.split('@');
    const m = metaOf(x.data, x.scenario);
    return `| ${x.data} | ${label[scenario]} | ${rate} | ${(m.lost_requests_added / m.real_loans * 100).toFixed(1)}% | ${x.multiplier} | ${pct(x.fill.candidate)} | ${x.best_baseline} | ${pct(x.fill.best)} | ${x.vs_best.fill_pp.mean.toFixed(2)} | ${x.vs_best.unmet_reduction_pct.mean.toFixed(1)} | ${x.vs_best.wins}/${x.vs_best.runs} |`;
  });
  const c = result.claim;
  return `<!-- AUTO:budget-lost-demand:start -->
> Sinh bởi \`services/analytics-service/eval/budget-lost-demand.js\` — không sửa tay phần này. Giao thức cố định ở đầu script trước khi chạy.
> Dữ liệu **bán tổng hợp**: lượt mượn THẬT (Mendeley 10.17632/6rd45bvxjy.1) giữ nguyên, cộng thêm lượt "muốn mượn nhưng hết sách"
> do mô phỏng sinh ra theo giả định ở đầu script. Tỷ lệ r là giả định, không đo được từ dữ liệu.

**Kết luận chính (ngân sách × 1):** ${CANDIDATE} có fill rate cao hơn mốc tốt nhất ở **${c.wins}/${c.runs}** cấu hình
(2 thư viện × 2 kịch bản × 3 mức r) → giả thuyết ${c.holds ? '**ĐƯỢC XÁC NHẬN**' : '**KHÔNG được xác nhận**'}.

| Dữ liệu | Kịch bản | r | Lượt bị mất thêm / lượt thật | Ngân sách (× mốc) | ${CANDIDATE} | Mốc tốt nhất | Mốc tốt nhất: fill | Δ fill (điểm %) | Giảm lượt không phục vụ (%) | Thắng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}
<!-- AUTO:budget-lost-demand:end -->`;
}

function renderExplore(result) {
  const metaOf = (data, sc) => result.meta.find((m) => m.label === data && `${m.scenario}@${m.rate}` === sc);
  const rows = result.summary.map((x) => {
    const [scenario, factor] = x.scenario.split('@');
    const m = metaOf(x.data, x.scenario);
    return `| ${x.data} | ${label[scenario]} | ${factor.replace('x', '× ')} | +${(m.lost_requests_added / m.real_loans * 100).toFixed(0)}% | ${x.multiplier} | ${pct(x.fill.candidate)} | ${x.best_baseline} | ${pct(x.fill.best)} | ${x.vs_best.fill_pp.mean.toFixed(2)} | ${x.vs_best.unmet_reduction_pct.mean.toFixed(1)} | ${x.vs_best.wins}/${x.vs_best.runs} |`;
  });
  const c = result.claim;
  return `<!-- AUTO:budget-extra-demand:start -->
> Sinh bởi \`services/analytics-service/eval/budget-lost-demand.js --merge --explore\` — không sửa tay phần này.
> **KHÁM PHÁ, không đăng ký trước:** thiết kế sau khi đã thấy kết quả ở trên. Nhu cầu của mọi đầu sách được nhân lên ở mọi ngày
> (lượt thật giữ nguyên, phần tăng thêm do mô phỏng sinh ra); hệ số là giả định.

Ở ngân sách × 1, ${CANDIDATE} có fill rate cao hơn mốc tốt nhất ở **${c.wins}/${c.runs}** cấu hình (2 thư viện × 2 kịch bản × 3 hệ số).

| Dữ liệu | Kịch bản | Nhu cầu | Lượt thêm / lượt thật | Ngân sách (× mốc) | ${CANDIDATE} | Mốc tốt nhất | Mốc tốt nhất: fill | Δ fill (điểm %) | Giảm lượt không phục vụ (%) | Thắng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}
<!-- AUTO:budget-extra-demand:end -->`;
}

function main(argv = process.argv.slice(2)) {
  if (argv.includes('--part')) {
    const [lib, scenario, rate] = argv[argv.indexOf('--part') + 1].split(':');
    const key = FACTORS.includes(rate) ? rate : Number(rate);
    if (!REAL_FILES[lib] || !['REAL_HALF', 'REAL_SINGLE'].includes(scenario) || !(RATES.includes(key) || FACTORS.includes(key))) throw new Error('usage: --part <public|univ>:<REAL_HALF|REAL_SINGLE>:<0.25|0.5|1|x1.5|x2|x3>');
    return runPart(lib, scenario, key);
  }
  const explore = argv.includes('--explore');
  const parts = argv.slice(argv.indexOf('--merge') + 1).filter((f) => f !== '--explore').map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const summary = compare(parts.flatMap((p) => p.rows), CANDIDATE)
    .sort((a, b) => a.data.localeCompare(b.data) || a.scenario.localeCompare(b.scenario) || a.multiplier - b.multiplier);
  const at1 = summary.filter((x) => x.multiplier === 1);
  const claim = { wins: at1.reduce((a, x) => a + x.vs_best.wins, 0), runs: at1.reduce((a, x) => a + x.vs_best.runs, 0) };
  claim.holds = claim.runs === 12 && claim.wins === claim.runs;
  const result = { protocol: { candidate: CANDIDATE, rates: explore ? FACTORS : RATES, multipliers: MULTIPLIERS, seed: SEED, exploratory: explore }, claim, meta: parts.map((p) => p.meta), summary };
  fs.writeFileSync(path.join(ROOT, `thesis/data/${explore ? 'budget_extra_demand_results' : 'budget_lost_demand_results'}.json`), `${JSON.stringify(result, null, 2)}\n`);
  const doc = path.join(ROOT, 'docs/ANALYSIS/BUDGET_LOST_DEMAND.md');
  const existing = fs.existsSync(doc) ? fs.readFileSync(doc, 'utf8') : '# Phân bổ ngân sách khi bổ sung nhu cầu bị mất\n';
  const tag = explore ? 'budget-extra-demand' : 'budget-lost-demand';
  const marker = new RegExp(`<!-- AUTO:${tag}:start -->[\\s\\S]*<!-- AUTO:${tag}:end -->`);
  fs.writeFileSync(doc, marker.test(existing) ? existing.replace(marker, render(result, explore)) : `${existing}\n${render(result, explore)}\n`);
  console.log('claim', claim);
  return result;
}

if (require.main === module) main();

module.exports = { addLostDemand, mulberry32 };
