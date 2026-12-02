import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyAssetSafety,
  priceHoldings,
  csvCell,
  type Reading,
} from "../lib/treasury";
import { snapshotReadings } from "../lib/snapshot";
import {
  buildExecutiveReport,
  executiveReportHtml,
} from "../lib/executive-report";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const spam = "HNT72fiRxX1QoqfWvKUd7a2vCeiJdPfcFdHfyqc7YwvL";
const reading: Reading = {
  address: wallet,
  observedAt: 1000,
  source: "rpc",
  value: 1e12,
  holdings: [
    {
      mint: usdc,
      symbol: "Claim at evil.example",
      amount: 10,
      usd: 1,
      value: 9999,
    },
    {
      mint: spam,
      symbol: "<img src=x onerror=alert(1)>",
      amount: 1,
      usd: 1e12,
      value: 1e12,
    },
  ],
};
test("unknown tokens cannot spoof symbols or inflate totals; invalid quantities and mints are discarded", () => {
  const safe = applyAssetSafety({
    ...reading,
    holdings: [
      ...reading.holdings,
      {
        mint: "../../evil.example",
        symbol: "SOL",
        amount: 1,
        usd: 1,
        value: 1,
      },
      { mint: usdc, symbol: "USDC", amount: Infinity, usd: 1, value: 1 },
    ],
  });
  assert.equal(safe.value, 10);
  assert.equal(safe.holdings.length, 2);
  assert.equal(safe.holdings[0].symbol, "USDC");
  assert.equal(safe.holdings[1].reviewStatus, "unreviewed");
  assert.equal(safe.holdings[1].usd, null);
  assert.equal(safe.holdings[1].value, null);
  assert.ok(!JSON.stringify(safe).includes("evil.example"));
  assert.ok(!JSON.stringify(safe).includes("<img"));
});
test("unknown mints are not sent to the price service, even when it returns a fake listing", async () => {
  const original = global.fetch;
  const requested: string[] = [];
  global.fetch = async (input) => {
    requested.push(String(input));
    return Response.json([
      {
        chainId: "solana",
        baseToken: { address: spam },
        priceUsd: "999999999",
        liquidity: { usd: 1e12 },
      },
      {
        chainId: "ethereum",
        baseToken: { address: usdc },
        priceUsd: "999",
        liquidity: { usd: 1e15 },
      },
      {
        chainId: "solana",
        baseToken: { address: usdc },
        priceUsd: "1",
        liquidity: { usd: 100 },
      },
    ]);
  };
  try {
    const [safe] = await priceHoldings([reading], new AbortController().signal);
    assert.equal(safe.value, 10);
    assert.equal(safe.holdings[1].value, null);
    assert.ok(requested[0].includes(usdc));
    assert.ok(!requested[0].includes(spam));
    requested.length = 0;
    await priceHoldings(
      [{ ...reading, holdings: [reading.holdings[1]] }],
      new AbortController().signal,
    );
    assert.equal(requested.length, 0);
  } finally {
    global.fetch = original;
  }
});
test("snapshot normalization strips metadata and rejects stale aggregate and unknown-token values", () => {
  const safe = snapshotReadings({
    snapshot: {
      capturedAt: 1000,
      quotes: { USDC: { usd: 1 } },
      rows: [
        {
          address: wallet,
          value: 1e12,
          nftValue: 1e12,
          balances: { USDC: "10" },
          note: "https://evil.example/claim",
          otherTokens: [
            {
              mint: spam,
              symbol: '=HYPERLINK("https://evil.example")',
              name: "Claim reward",
              uri: "https://evil.example",
              amount: "1",
              value: 1e12,
              quote: { usd: 1e12 },
            },
          ],
        },
      ],
    },
  });
  assert.equal(safe[wallet].value, 10);
  assert.ok(!JSON.stringify(safe).includes("evil.example"));
  assert.ok(!JSON.stringify(safe).includes("Claim reward"));
  assert.equal(safe[wallet].holdings[1].reviewStatus, "unreviewed");
});
test("executive reports reapply asset policy and block script and external resource loading", () => {
  const report = buildExecutiveReport(
    [{ address: wallet, label: "Treasury", accountType: "W" }],
    { [wallet]: reading },
    2000,
  );
  assert.equal(report.accountTotal, 10);
  assert.equal(report.pricedHoldings.length, 1);
  const html = executiveReportHtml(report, "", true);
  assert.ok(!html.includes("onerror="));
  assert.ok(!html.includes("onclick="));
  assert.ok(html.includes("script-src 'none'"));
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(report.notices.some((n) => n.includes("unreviewed")));
});
test("CSV cells neutralize formula prefixes, fullwidth variants, control and bidi characters", () => {
  for (const text of [
    "=1+1",
    "+1",
    "-1",
    "@SUM(A1)",
    "\n=1",
    "\t=1",
    "  =1",
    "＝1+1",
    "\u202e=1",
  ])
    assert.ok(csvCell(text).startsWith("\"'"));
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("123.45"), '"123.45"');
  assert.ok(!csvCell("abc\u202edef").includes("\u202e"));
});
