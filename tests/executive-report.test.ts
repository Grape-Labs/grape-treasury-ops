import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildExecutiveReport,
  executiveReportHtml,
} from "../lib/executive-report";
import type { Account, Reading } from "../lib/treasury";
const accounts: Account[] = [
  { label: "Treasury", address: "a", accountType: "W" },
  { label: "Reserve", address: "b", accountType: "T" },
];
const reading: Reading = {
  address: "a",
  observedAt: 1000,
  source: "snapshot",
  value: 125,
  holdings: [
    {
      mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      symbol: "USDC",
      amount: 100,
      usd: 1,
      value: 100,
    },
    {
      mint: "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL",
      symbol: "Unknown",
      amount: 20,
      usd: null,
      value: null,
    },
  ],
};
test("executive report excludes unread accounts and recalculates totals from reviewed positions", () => {
  const report = buildExecutiveReport(accounts, { a: reading }, 100000000);
  assert.equal(report.accountTotal, 100);
  assert.equal(report.allocationTotal, 100);
  assert.equal(report.readCount, 1);
  assert.equal(report.rows[1].reading, null);
  assert.equal(report.unpriced, 1);
  assert.ok(report.notices.some((n) => n.includes("no balance reading")));
  assert.ok(report.notices.some((n) => n.includes("unreviewed")));
  assert.ok(report.notices.some((n) => n.includes("over 24 hours")));
});
test("report distinguishes an empty dataset from a zero balance", () => {
  const report = buildExecutiveReport(accounts, {}, 1000);
  const html = executiveReportHtml(report, "");
  assert.equal(report.oldest, null);
  assert.ok(html.includes("Unavailable"));
  assert.ok(html.includes("NO BALANCE DATA"));
  assert.ok(!html.includes("NaN"));
  assert.ok(!html.includes("Infinity"));
  const zero = buildExecutiveReport(
    [accounts[0]],
    { a: { ...reading, source: "rpc", value: 0, holdings: [] } },
    1000,
  );
  assert.equal(zero.readCount, 1);
  assert.equal(zero.accountTotal, 0);
});
test("report includes only tracked accounts, aggregates mints, and flags mixed sources", () => {
  const report = buildExecutiveReport(
    accounts,
    {
      a: reading,
      b: { ...reading, address: "b", source: "rpc" },
      ignored: { ...reading, address: "ignored", value: 999 },
    },
    2000,
  );
  assert.equal(report.accountTotal, 200);
  assert.equal(report.holdings[0].amount, 200);
  assert.equal(report.live, 1);
  assert.equal(report.snapshot, 1);
  assert.ok(
    report.notices.some((n) => n.includes("different observation times")),
  );
});
test("standalone export escapes user-controlled text and embeds only PNG data URLs", () => {
  const report = buildExecutiveReport(
    [{ ...accounts[0], label: '<script>alert("secret")</script>' }],
    { a: { ...reading, note: "<img src=x onerror=alert(1)>" } },
    1000,
  );
  const html = executiveReportHtml(
    report,
    "https://untrusted.example/logo.png",
    true,
  );
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<img src=x"));
  assert.ok(!html.includes("untrusted.example"));
  assert.ok(html.includes("Ctrl+P / Cmd+P"));
  assert.ok(html.includes("script-src 'none'"));
  assert.ok(!html.includes("api_key"));
  assert.ok(!html.includes("rpc.shyft"));
  const embedded = executiveReportHtml(report, "data:image/png;base64,AAAA");
  assert.ok(embedded.includes('src="data:image/png;base64,AAAA"'));
  assert.ok(!embedded.includes("onclick="));
});

test("summary rail omits unavailable comparable value changes but retains available reserve metrics", () => {
  const report = buildExecutiveReport(accounts, { a: reading }, 1000);
  const html = executiveReportHtml(report, "");
  assert.ok(!html.includes("<dt>Comparable value change</dt>"));
  assert.ok(
    !html.includes(
      "No matching earlier capture. Historical source values are shown separately.",
    ),
  );
  assert.ok(html.includes("SOL in reserve scenario"));
  report.analytics.valueChange = 0;
  const withZero = executiveReportHtml(report, "");
  assert.ok(withZero.includes("<dt>Comparable value change</dt>"));
});

test("planned spending produces runway without historical captures and preserves its assumption basis in exports", () => {
  const report = buildExecutiveReport([accounts[0]], { a: reading }, 1000, {
    burnMode: "budget",
    monthlyBudgetUsd: 6700,
    monthlyBudgetBasis:
      "Rewards plus recurring payments; planned, not executed.",
  });
  assert.equal(report.analytics.cashBurn, 6700);
  assert.ok(
    report.analytics.cashRunway !== null && report.analytics.cashRunway > 0,
  );
  const html = executiveReportHtml(report, "");
  assert.ok(html.includes("planned, not executed."));
  assert.ok(html.includes("Planned rewards + recurring payments"));
});
