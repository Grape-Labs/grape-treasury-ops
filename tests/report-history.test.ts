import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MONTH_MS,
  makeCapture,
  mergeCaptures,
  parseCaptureArchive,
  reportAnalytics,
  USDC_MINT,
  captureMetrics,
} from "../lib/report-history";
import { Account, Reading, SOL_MINT } from "../lib/treasury";
import { STAKE_ACCOUNT_4 } from "../lib/grape-config";
import {
  buildExecutiveReport,
  executiveReportHtml,
} from "../lib/executive-report";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
const stake = "EhvT3hX9danRYjqDBUfJGDhfWxuWGfag2ei9s8ZqZfVY";
const accounts: Account[] = [
  { address: wallet, label: "Treasury", accountType: "W" },
];
const start = Date.UTC(2026, 0, 1);
function rows(
  at: number,
  cash = 10000,
  sol = 100,
  solPrice = 100,
): Record<string, Reading> {
  return {
    [wallet]: {
      address: wallet,
      observedAt: at,
      source: "rpc",
      value: 999999999,
      holdings: [
        { mint: USDC_MINT, symbol: "USDC", amount: cash, usd: 1, value: cash },
        {
          mint: SOL_MINT,
          symbol: "SOL",
          amount: sol,
          usd: solPrice,
          value: sol * solPrice,
        },
      ],
    },
  };
}
const near = (a: number | null, b: number) =>
  assert.ok(a !== null && Math.abs(a - b) < 0.00001, `${a} should equal ${b}`);
test("current and historical totals are recalculated; constant-price drawdown does not confuse market losses with spending", () => {
  const older = makeCapture(accounts, rows(start, 10000, 100, 200));
  const latest = rows(start + MONTH_MS, 9000, 90, 100);
  const a = reportAnalytics(
    accounts,
    latest,
    { history: [older] },
    start + MONTH_MS,
  );
  near(a.valueChange, -12000);
  near(a.cashBurn, 1000);
  near(a.combinedBurn, 2000);
  near(a.cashRunway, 9);
  near(a.combinedRunway, 9);
  near(a.intervals[0].cashMonthly, 1000);
  assert.equal(a.enoughHistory, true);
});
test("budget scenarios work without history, no default budget or invented runway", () => {
  const a = reportAnalytics(
    accounts,
    rows(start),
    { burnMode: "budget", monthlyBudgetUsd: 2000 },
    start,
  );
  near(a.cashRunway, 5);
  near(a.combinedRunway, 10);
  const missing = reportAnalytics(
    accounts,
    rows(start),
    { burnMode: "budget" },
    start,
  );
  assert.equal(missing.cashRunway, null);
  assert.equal(missing.combinedRunway, null);
  assert.equal(
    reportAnalytics(accounts, rows(start), {}, start).cashRunway,
    null,
  );
});
test("short observation spans are not extrapolated into historical runway", () => {
  const previous = makeCapture(accounts, rows(start));
  const a = reportAnalytics(
    accounts,
    rows(start + 86400000, 9000, 90),
    { history: [previous] },
    start + 86400000,
  );
  assert.equal(a.enoughHistory, false);
  assert.equal(a.cashRunway, null);
  assert.equal(a.cashBurn, null);
});
test("different account scopes, reference/RPC bases, and incomplete captures are excluded", () => {
  const previous = makeCapture(accounts, rows(start));
  const latest = rows(start + MONTH_MS);
  latest[wallet].source = "snapshot";
  const mismatched = reportAnalytics(
    accounts,
    latest,
    { history: [previous] },
    start + MONTH_MS,
  );
  assert.equal(mismatched.previous, null);
  assert.equal(mismatched.scopeMismatch, 1);
  const expanded = [
    ...accounts,
    { address: stake, label: "Stake", accountType: "S" as const },
  ];
  const partial = reportAnalytics(
    expanded,
    rows(start + MONTH_MS),
    { history: [previous], burnMode: "budget", monthlyBudgetUsd: 100 },
    start + MONTH_MS,
  );
  assert.equal(partial.current?.complete, false);
  near(partial.cashRunway,100);
  near(partial.combinedRunway,200);
  assert.equal(partial.partialReserves,true);
  assert.equal(partial.unreadAccounts[0].address,stake);
  assert.equal(partial.valueChange, null);
});
test("combined runway includes all recorded stake SOL, including Stake #4", () => {
  const list: Account[] = [
    ...accounts,
    { address: stake, label: "Stake", accountType: "S" },
    { address: STAKE_ACCOUNT_4.address, label: "Stake #4", accountType: "S" },
  ];
  const readings = rows(start);
  for (const address of [stake, STAKE_ACCOUNT_4.address])
    readings[address] = {
      address,
      source: "rpc",
      observedAt: start,
      value: 0,
      holdings: [
        { mint: SOL_MINT, symbol: "SOL", amount: 10, usd: 100, value: 1000 },
      ],
    };
  const c = makeCapture(list, readings);
  assert.equal(captureMetrics(c).sol, 120);
  assert.equal(captureMetrics(c, true).sol, 120);
  assert.equal(captureMetrics(c, true).totalSol, 120);
  const a = reportAnalytics(
    list,
    readings,
    { burnMode: "budget", monthlyBudgetUsd: 2000, includeStakedSol: true },
    start,
  );
  near(a.combinedRunway, 11);
});
test("net inflows have no finite depletion runway; missing quotes do not become zero valuations", () => {
  const old = makeCapture(accounts, rows(start));
  const incoming = rows(start + MONTH_MS, 11000, 110);
  const a = reportAnalytics(
    accounts,
    incoming,
    { history: [old] },
    start + MONTH_MS,
  );
  assert.ok(a.cashBurn !== null && a.cashBurn < 0);
  assert.equal(a.cashRunway, null);
  const bad = rows(start + MONTH_MS);
  bad[wallet].holdings[0].usd = null;
  const b = reportAnalytics(
    accounts,
    bad,
    { burnMode: "budget", monthlyBudgetUsd: 1000 },
    start + MONTH_MS,
  );
  assert.equal(b.cashReserve, null);
  assert.equal(b.cashRunway, null);
});
test("archive import validates dates and identity, strips metadata, and does not trust aggregate values", () => {
  const c = makeCapture(accounts, rows(start));
  const raw = structuredClone(c);
  raw.readings[wallet].value = 1e12;
  (raw.readings[wallet].holdings[0] as any).uri = "https://evil.example/claim";
  raw.readings[wallet].holdings.push({
    mint: stake,
    symbol: "<script>evil</script>",
    amount: 1,
    usd: 1e12,
    value: 1e12,
  });
  const [parsed] = parseCaptureArchive(
    { version: 1, captures: [raw] },
    start + MONTH_MS,
  );
  assert.equal(parsed.origin, "imported");
  assert.equal(parsed.readings[wallet].value, 20000);
  assert.ok(!JSON.stringify(parsed).includes("evil"));
  assert.equal(parsed.readings[wallet].holdings.length, 2);
  const future = structuredClone(c);
  future.readings[wallet].observedAt = start + MONTH_MS * 10;
  assert.throws(() =>
    parseCaptureArchive({ version: 1, captures: [future] }, start),
  );
  assert.throws(() => parseCaptureArchive({ report: { timeline: [] } }, start));
});
test("unchanged captures do not create false historical intervals; archive is bounded", () => {
  const c = makeCapture(accounts, rows(start));
  const merged = mergeCaptures([c], [{ ...c, savedAt: start + MONTH_MS }]);
  assert.equal(merged.length, 1);
  const a = reportAnalytics(
    accounts,
    rows(start),
    { history: merged },
    start + MONTH_MS,
  );
  assert.equal(a.intervals.length, 0);
  assert.equal(a.cashRunway, null);
  const captures = Array.from({ length: 130 }, (_, i) =>
    makeCapture(accounts, rows(start + i * 86400000)),
  );
  assert.equal(mergeCaptures([], captures).length, 120);
});
test("report contains evidence-led charts, budget assumptions and safeguards without scripts", () => {
  const old = makeCapture(accounts, rows(start));
  const latest = rows(start + MONTH_MS, 9000, 90);
  const report = buildExecutiveReport(accounts, latest, start + MONTH_MS, {
    history: [old],
    burnMode: "budget",
    monthlyBudgetUsd: 1000,
  });
  const html = executiveReportHtml(report, "", true);
  for (const text of [
    "<svg",
    "Reserve projection",
    "Capture register",
    "budget scenario",
    "script-src 'none'",
    "Net USDC drawdown",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(!html.includes("NaN"));
  assert.ok(!html.includes("Infinity"));
  assert.ok(!html.includes("<script"));
});

test("original report history is context only; the explicit legacy scenario uses cash drawdown, not reported asset value", async () => {
  const { parseLegacyHistory } = await import("../lib/legacy-history");
  const source = parseLegacyHistory({
    version: 1,
    observedOn: "2026-02-01",
    provenance: "Original report; approximate",
    notes: [],
    records: [
      {
        utcDay: "2026-01-01",
        reportedValue: 1e12,
        liquidUsdc: 10000,
        totalSol: 1000,
        grape: 1e12,
        approximate: true,
      },
      {
        utcDay: "2026-02-01",
        reportedValue: 1e15,
        liquidUsdc: 9000,
        totalSol: 500,
        grape: 1e15,
        approximate: true,
      },
    ],
  });
  const now = Date.UTC(2026, 1, 1);
  const latest = rows(now, 9000, 90, 100);
  const a = reportAnalytics(
    accounts,
    latest,
    { burnMode: "legacy", legacyHistory: source },
    now,
  );
  const expectedBurn =
    1000 / ((Date.UTC(2026, 1, 1) - Date.UTC(2026, 0, 1)) / MONTH_MS);
  near(a.cashBurn, expectedBurn);
  near(a.combinedBurn, expectedBurn);
  near(a.cashRunway, 9000 / expectedBurn);
  const report = buildExecutiveReport(accounts, latest, now, {
    burnMode: "legacy",
    legacyHistory: source,
  });
  assert.equal(report.accountTotal, 18000);
  assert.equal(report.analytics.previous, null);
  const html = executiveReportHtml(report, "");
  assert.ok(html.includes("Original reported treasury history"));
  assert.ok(html.includes("Original report history register"));
  assert.ok(html.includes("approximate"));
  assert.throws(() =>
    parseLegacyHistory({
      ...source,
      records: [{ ...source.records[0], reportedValue: Infinity }],
    }),
  );
});

test("frequent refreshes retain older monthly baselines and the latest observation", () => {
  const old = makeCapture(accounts, rows(start));
  const later = Array.from({ length: 200 }, (_, i) =>
    makeCapture(accounts, rows(start + MONTH_MS * 2 + i * 60000)),
  );
  const retained = mergeCaptures([old], later);
  assert.equal(retained.length, 120);
  assert.ok(retained.some((c) => c.capturedAt === start));
  assert.equal(retained.at(-1)?.capturedAt, later.at(-1)?.capturedAt);
  assert.ok(retained.some((c) => c.capturedAt === later[0].capturedAt));
});
test("concise report keeps current figures and safeguards while the detailed appendix is optional", () => {
  const report = buildExecutiveReport(accounts, rows(start), start, {
    burnMode: "budget",
    monthlyBudgetUsd: 1000,
    includeAppendix: false,
  });
  const html = executiveReportHtml(report, "");
  assert.ok(html.includes("Treasury executive report"));
  assert.ok(html.includes("Reserve projection"));
  assert.ok(!html.includes("<h2>Account ledger and report notes</h2>"));
  assert.ok(html.includes("Enable the detailed appendix"));
  assert.ok(html.includes("script-src 'none'"));
});

test("known reserve estimates render with partial coverage labels and preserve unavailable missing-price states",()=>{
 const expanded=[...accounts,{address:stake,label:"Unread stake",accountType:"S" as const}];
 const report=buildExecutiveReport(expanded,rows(start),start,{burnMode:"budget",monthlyBudgetUsd:1000});
 near(report.analytics.cashReserve,10000);near(report.analytics.combinedReserve,20000);
 near(report.analytics.combinedRunway,20);
 const html=executiveReportHtml(report,"");assert.ok(html.includes("Known combined starting reserve"));assert.ok(html.includes("Partial reserve coverage: 1 / 2"));assert.ok(html.includes("Unread stake"));assert.ok(html.includes("Runway from known reserves"));
 const bad=rows(start);bad[wallet].holdings[1].usd=null;
 const result=reportAnalytics(expanded,bad,{burnMode:"budget",monthlyBudgetUsd:1000},start);
 near(result.cashReserve,10000);assert.equal(result.combinedReserve,null);assert.equal(result.combinedRunway,null);
 const empty=reportAnalytics(expanded,{}, {burnMode:"budget",monthlyBudgetUsd:1000},start);
 assert.equal(empty.cashReserve,null);assert.equal(empty.combinedReserve,null);assert.equal(empty.partialReserves,false);
});
