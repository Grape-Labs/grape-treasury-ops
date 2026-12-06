import bs58 from "bs58";
import { ASSETS, TOKEN_PROGRAMS, STAKE_PROGRAM } from "./grape-config";
export type AccountType = "W" | "T" | "S" | "W-LP";
export type Account = {
  label: string;
  address: string;
  accountType: AccountType;
};
export type Holding = {
  mint: string;
  symbol: string;
  amount: number;
  usd: number | null;
  value: number | null;
  account?: string;
  reviewStatus?: "reviewed" | "unreviewed";
};
export type Reading = {
  address: string;
  holdings: Holding[];
  value: number;
  observedAt: number;
  source: "snapshot" | "rpc";
  error?: string;
  note?: string;
};
export const TYPE_LABELS: Record<AccountType, string> = {
  W: "Wallet",
  T: "Token account",
  S: "Stake account",
  "W-LP": "Liquidity",
};
export const short = (s: string) => `${s.slice(0, 5)}…${s.slice(-5)}`;
export const money = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(n);
export const quantity = (n: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 }).format(n);
export function validAddress(s: string) {
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
}
export function parseWatchlist(input: unknown): Account[] {
  const rows = Array.isArray(input)
    ? input
    : (input as { accounts?: unknown })?.accounts;
  if (!Array.isArray(rows) || rows.length > 200)
    throw new Error("Choose a watchlist with up to 200 accounts.");
  const seen = new Set<string>();
  return rows.map((r) => {
    if (
      !r ||
      typeof r.address !== "string" ||
      !validAddress(r.address) ||
      typeof r.label !== "string" ||
      !r.label.trim() ||
      r.label.length > 120 ||
      !Object.hasOwn(TYPE_LABELS, r.accountType)
    )
      throw new Error(
        "Every account needs a valid Solana address, label, and account type.",
      );
    if (seen.has(r.address))
      throw new Error("Duplicate account addresses are not allowed.");
    seen.add(r.address);
    return {
      address: r.address,
      label: r.label.trim(),
      accountType: r.accountType,
    };
  });
}
export function download(
  name: string,
  value: string,
  mime = "application/json",
) {
  const url = URL.createObjectURL(new Blob([value], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function validateRpc(url: string) {
  const u = new URL(url);
  if (
    u.protocol !== "https:" &&
    !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))
  )
    throw new Error("Use an HTTPS RPC endpoint.");
  return u.toString();
}
export async function rpc<T>(
  endpoint: string,
  method: string,
  params: unknown[],
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal,
  });
  if (!response.ok)
    throw new Error(
      `RPC request failed (${response.status}). Check your endpoint and rate limit.`,
    );
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || "RPC request failed.");
  return data.result;
}
export const SOL_MINT = "So11111111111111111111111111111111111111112";
// Mint identity, never a remote symbol or market listing, controls valuation eligibility.
export function isReviewedMint(mint: string) {
  return mint === SOL_MINT || ASSETS.some((asset) => asset.mint === mint);
}
export function applyAssetSafety(reading: Reading): Reading {
  const holdings = reading.holdings
    .filter(
      (h) => validAddress(h.mint) && Number.isFinite(h.amount) && h.amount > 0,
    )
    .map((h) => {
      const reviewed = isReviewedMint(h.mint);
      const asset = ASSETS.find((a) => a.mint === h.mint);
      const usd =
        reviewed && h.usd !== null && Number.isFinite(h.usd) && h.usd > 0
          ? h.usd
          : null;
      const value =
        usd === null || !Number.isFinite(h.amount * usd)
          ? null
          : h.amount * usd;
      return {
        mint: h.mint,
        account: h.account,
        amount: h.amount,
        symbol: reviewed
          ? h.mint === SOL_MINT && h.symbol === "SOL"
            ? "SOL"
            : asset?.symbol || "SOL"
          : short(h.mint),
        usd,
        value,
        reviewStatus: reviewed
          ? ("reviewed" as const)
          : ("unreviewed" as const),
      };
    });
  return {
    ...reading,
    holdings,
    value: holdings.reduce((sum, h) => sum + (h.value ?? 0), 0),
  };
}
export function csvCell(value: string) {
  const text = value
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ");
  const safe = /^[=+@-]/.test(text.trimStart()) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
export class AccountNotFoundError extends Error {
  constructor(public readonly address: string) {
    super("No on-chain account was found at this address on Solana mainnet.");
    this.name = "AccountNotFoundError";
  }
}
export async function readAccount(
  account: Account,
  endpoint: string,
  signal: AbortSignal,
): Promise<Reading> {
  const result = await rpc<{ value: any }>(
    endpoint,
    "getAccountInfo",
    [account.address, { encoding: "jsonParsed", commitment: "confirmed" }],
    signal,
  );
  if (result.value === null) throw new AccountNotFoundError(account.address);
  if (!result.value)
    throw new Error(
      "RPC returned an invalid account response. Try refreshing again.",
    );
  const info = result.value;
  const holdings: Holding[] = [];
  const pushToken = (entry: any, address: string) => {
    const parsed = entry.data?.parsed?.info;
    if (!parsed?.tokenAmount || !parsed.mint) return;
    const amount = Number(parsed.tokenAmount.uiAmountString);
    if (!Number.isFinite(amount) || amount <= 0 || !validAddress(parsed.mint))
      return;
    const known = ASSETS.find((a) => a.mint === parsed.mint);
    holdings.push({
      mint: parsed.mint,
      symbol: known?.symbol || short(parsed.mint),
      amount,
      usd: null,
      value: null,
      account: address,
    });
  };
  if (TOKEN_PROGRAMS.includes(info.owner)) pushToken(info, account.address);
  else {
    holdings.push({
      mint: SOL_MINT,
      symbol: "SOL",
      amount: info.lamports / 1e9,
      usd: null,
      value: null,
      account: account.address,
    });
    if (info.owner !== STAKE_PROGRAM) {
      for (const programId of TOKEN_PROGRAMS) {
        const tokens = await rpc<{ value: any[] }>(
          endpoint,
          "getTokenAccountsByOwner",
          [
            account.address,
            { programId },
            { encoding: "jsonParsed", commitment: "confirmed" },
          ],
          signal,
        );
        tokens.value.forEach((t) => pushToken(t.account, t.pubkey));
      }
    }
  }
  return applyAssetSafety({
    address: account.address,
    holdings,
    value: 0,
    observedAt: Date.now(),
    source: "rpc",
    note:
      account.accountType === "W-LP"
        ? "LP shares are shown as tokens. Underlying pool reserves are not independently valued."
        : undefined,
  });
}
export async function priceHoldings(
  readings: Reading[],
  signal: AbortSignal,
): Promise<Reading[]> {
  const mints = [
    ...new Set(
      readings.flatMap((r) =>
        r.holdings
          .filter((h) => isReviewedMint(h.mint) && validAddress(h.mint))
          .map((h) => h.mint),
      ),
    ),
  ];
  const quotes = new Map<string, number>();
  for (let i = 0; i < mints.length; i += 30) {
    const response = await fetch(
      `https://api.dexscreener.com/tokens/v1/solana/${mints.slice(i, i + 30).join(",")}`,
      { signal },
    );
    if (!response.ok)
      throw new Error(
        "Price service unavailable. Balances were read, but valuation is unavailable.",
      );
    const pairs = await response.json();
    if (!Array.isArray(pairs)) throw new Error("Invalid price response.");
    const sorted = pairs.sort(
      (a: any, b: any) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0),
    );
    sorted.forEach((p: any) => {
      const price = Number(p.priceUsd);
      if (
        p.chainId === "solana" &&
        mints.includes(p.baseToken?.address) &&
        !quotes.has(p.baseToken.address) &&
        Number.isFinite(price) &&
        price > 0
      )
        quotes.set(p.baseToken.address, price);
    });
  }
  return readings.map((r) => {
    const holdings = r.holdings.map((h) => {
      const usd = quotes.get(h.mint) ?? null;
      return { ...h, usd, value: usd === null ? null : h.amount * usd };
    });
    return applyAssetSafety({ ...r, holdings });
  });
}
// Prefer explicitly tracked token accounts over the same token account discovered inside its owner wallet.
export function deduplicate(readings: Reading[]): Reading[] {
  const explicit = new Set(readings.map((r) => r.address));
  const seen = new Set<string>();
  return readings.map((r) => {
    const holdings = r.holdings.filter((h) => {
      if (!h.account) return true;
      if (h.account !== r.address && explicit.has(h.account)) return false;
      if (seen.has(h.account)) return false;
      seen.add(h.account);
      return true;
    });
    return {
      ...r,
      holdings,
      value: holdings.reduce((sum, h) => sum + (h.value ?? 0), 0),
    };
  });
}
