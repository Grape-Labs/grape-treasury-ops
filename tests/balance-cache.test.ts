import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balanceCacheKey,
  encodeBalanceCache,
  decodeBalanceCache,
} from "../lib/balance-cache";
import { SOL_MINT, type Account, type Reading } from "../lib/treasury";
const now = Date.parse("2026-12-06T12:00:00Z");
const accounts: Account[] = [
  { address: SOL_MINT, label: "Treasury", accountType: "W" },
];
const readings: Record<string, Reading> = {
  [SOL_MINT]: {
    address: SOL_MINT,
    source: "rpc",
    observedAt: now - 60000,
    value: 999,
    holdings: [
      { mint: SOL_MINT, symbol: "SOL", amount: 2, usd: 100, value: 999 },
    ],
  },
};
test("same-day cache recalculates values and preserves actual observation time", () => {
  const raw = encodeBalanceCache(accounts, readings, now)!;
  const result = decodeBalanceCache(raw, accounts, now)!;
  assert.equal(result[SOL_MINT].value, 200);
  assert.equal(result[SOL_MINT].observedAt, now - 60000);
  assert.equal(
    decodeBalanceCache(raw, accounts, Date.parse("2026-12-07T00:00:00Z")),
    null,
  );
  assert.equal(
    decodeBalanceCache(raw, [{ ...accounts[0], accountType: "T" }], now),
    null,
  );
  assert.equal(decodeBalanceCache("broken", accounts, now), null);
});
test("reference, incomplete, unpriced and future reads cannot satisfy the daily cache", () => {
  assert.equal(encodeBalanceCache(accounts, {}, now), null);
  for (const patch of [
    { source: "snapshot" as const },
    { error: "RPC failed" },
    { observedAt: now + 1 },
    { observedAt: now - 86400000 },
    { holdings: [{ ...readings[SOL_MINT].holdings[0], usd: null }] },
  ]) {
    assert.equal(
      encodeBalanceCache(
        accounts,
        { [SOL_MINT]: { ...readings[SOL_MINT], ...patch } },
        now,
      ),
      null,
    );
  }
  assert.equal(
    decodeBalanceCache(
      JSON.stringify({
        version: 1,
        capture: {
          version: 1,
          accounts,
          readings: {
            [SOL_MINT]: { ...readings[SOL_MINT], source: "snapshot" },
          },
        },
      }),
      accounts,
      now,
    ),
    null,
  );
});
test("cache identity isolates wallet, account type and RPC without retaining RPC credentials", async () => {
  const endpoint = "https://rpc.example/private-api-key";
  const key = await balanceCacheKey("wallet1", accounts, endpoint);
  assert.ok(!key.includes("private-api-key"));
  assert.notEqual(key, await balanceCacheKey("wallet2", accounts, endpoint));
  assert.notEqual(
    key,
    await balanceCacheKey("wallet1", accounts, "https://other.example"),
  );
  assert.notEqual(
    key,
    await balanceCacheKey(
      "wallet1",
      [{ ...accounts[0], accountType: "T" }],
      endpoint,
    ),
  );
  assert.equal(
    key,
    await balanceCacheKey(
      "wallet1",
      [{ ...accounts[0], label: "Renamed" }],
      endpoint,
    ),
  );
});
