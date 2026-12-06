import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AccountNotFoundError,
  parseWatchlist,
  deduplicate,
  validateRpc,
  readAccount,
  priceHoldings,
  type Reading,
} from "../lib/treasury";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
const token = "CTAEFZWNCgMLxQEgQGUzxCmbewFx5m4fno5uKX14yHnT";
test("watchlist validation rejects duplicates, invalid keys, and invalid types", () => {
  const row = { address: wallet, label: "Treasury", accountType: "W" };
  assert.equal(parseWatchlist({ accounts: [row] }).length, 1);
  assert.throws(() => parseWatchlist([row, row]), /Duplicate/);
  assert.throws(() => parseWatchlist([{ ...row, address: "invalid" }]));
  assert.throws(() => parseWatchlist([{ ...row, accountType: "__proto__" }]));
  assert.throws(() => parseWatchlist([{ ...row, label: " " }]));
});
test("tracked token account is counted once even when discovered under its owner", () => {
  const make = (address: string): Reading => ({
    address,
    observedAt: 1,
    source: "rpc",
    value: 100,
    holdings: [
      {
        account: token,
        mint: "USDC",
        symbol: "USDC",
        amount: 100,
        usd: 1,
        value: 100,
      },
    ],
  });
  const result = deduplicate([make(wallet), make(token)]);
  assert.equal(result[0].value, 0);
  assert.equal(result[1].value, 100);
  assert.equal(
    result.reduce((s, r) => s + r.value, 0),
    100,
  );
});
test("RPC endpoint requires HTTPS except localhost", () => {
  assert.throws(() => validateRpc("http://example.com"));
  assert.throws(() => validateRpc("javascript:alert(1)"));
  assert.equal(
    validateRpc("https://rpc.example.com"),
    "https://rpc.example.com/",
  );
  assert.equal(validateRpc("http://localhost:8899"), "http://localhost:8899/");
});
test("direct token account reads token units rather than rent lamports", async () => {
  const original = global.fetch;
  global.fetch = async () =>
    Response.json({
      result: {
        value: {
          owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
          lamports: 2039280,
          data: {
            parsed: {
              info: {
                mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
                tokenAmount: { uiAmountString: "123.45" },
              },
            },
          },
        },
      },
    });
  try {
    const r = await readAccount(
      { address: token, label: "USDC", accountType: "T" },
      "https://rpc.example.com",
      new AbortController().signal,
    );
    assert.equal(r.holdings.length, 1);
    assert.equal(r.holdings[0].amount, 123.45);
    assert.equal(r.holdings[0].symbol, "USDC");
    assert.equal(r.value, 0);
  } finally {
    global.fetch = original;
  }
});
test("pricing prefers highest liquidity, leaves unknown mints unpriced", async () => {
  const original = global.fetch;
  global.fetch = async () =>
    Response.json([
      {
        chainId: "solana",
        baseToken: { address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
        priceUsd: "100",
        liquidity: { usd: 1 },
      },
      {
        chainId: "solana",
        baseToken: { address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
        priceUsd: "2",
        liquidity: { usd: 100000 },
      },
    ]);
  try {
    const r: Reading = {
      address: wallet,
      source: "rpc",
      observedAt: 1,
      value: 0,
      holdings: [
        {
          mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
          symbol: "K",
          amount: 3,
          usd: null,
          value: null,
        },
        { mint: wallet, symbol: "U", amount: 10, usd: null, value: null },
      ],
    };
    const [priced] = await priceHoldings([r], new AbortController().signal);
    assert.equal(priced.value, 6);
    assert.equal(priced.holdings[1].value, null);
  } finally {
    global.fetch = original;
  }
});

test("only an explicit null account response suggests watchlist removal; RPC failures remain retryable", async () => {
  const original = global.fetch;
  const account = {
    address: wallet,
    label: "Treasury",
    accountType: "W" as const,
  };
  try {
    global.fetch = async () => Response.json({ result: { value: null } });
    await assert.rejects(
      readAccount(account, "https://rpc.example", new AbortController().signal),
      (error) =>
        error instanceof AccountNotFoundError && error.address === wallet,
    );
    for (const payload of [
      { error: { message: "Rate limited" } },
      { result: {} },
    ]) {
      global.fetch = async () => Response.json(payload);
      await assert.rejects(
        readAccount(
          account,
          "https://rpc.example",
          new AbortController().signal,
        ),
        (error) =>
          error instanceof Error && !(error instanceof AccountNotFoundError),
      );
    }
  } finally {
    global.fetch = original;
  }
});
