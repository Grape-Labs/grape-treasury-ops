import { makeCapture, parseCaptureArchive, scopeKey } from "./report-history";
import { type Account, type Reading, isReviewedMint } from "./treasury";
const day = (time: number) => new Date(time).toISOString().slice(0, 10);
export async function balanceCacheKey(
  wallet: string,
  accounts: Account[],
  endpoint: string,
) {
  const scope = accounts
    .map((a) => `${a.address}:${a.accountType}`)
    .sort()
    .join("|");
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${wallet}|${scope}|${endpoint}`),
  );
  return (
    "grape-treasury-ops:balances:v1:" +
    Array.from(new Uint8Array(bytes), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("")
  );
}
export function encodeBalanceCache(
  accounts: Account[],
  readings: Record<string, Reading>,
  now = Date.now(),
): string | null {
  if (
    !accounts.length ||
    !accounts.every((a) => {
      const r = readings[a.address];
      return (
        r &&
        r.source === "rpc" &&
        !r.error &&
        r.observedAt <= now &&
        day(r.observedAt) === day(now) &&
        r.holdings.every(
          (h) => !isReviewedMint(h.mint) || h.amount === 0 || h.usd !== null,
        )
      );
    })
  )
    return null;
  return JSON.stringify({
    version: 1,
    capture: makeCapture(accounts, readings, now),
  });
}
export function decodeBalanceCache(
  raw: string | null,
  accounts: Account[],
  now = Date.now(),
): Record<string, Reading> | null {
  try {
    if (!raw || raw.length > 3 * 1024 * 1024) return null;
    const value = JSON.parse(raw);
    if (value.version !== 1) return null;
    const [capture] = parseCaptureArchive(
      { version: 1, captures: [value.capture] },
      now,
    );
    const scope = accounts
      .map((a) => `${a.address}:${a.accountType}`)
      .sort()
      .join("|");
    if (
      scopeKey(capture) !== scope ||
      !encodeBalanceCache(accounts, capture.readings, now)
    )
      return null;
    return capture.readings;
  } catch {
    return null;
  }
}
