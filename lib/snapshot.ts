import { ASSETS } from "./grape-config";
import {
  applyAssetSafety,
  validAddress,
  SOL_MINT,
  type Holding,
  type Reading,
} from "./treasury";
export function snapshotReadings(input: unknown): Record<string, Reading> {
  const snapshot = (input as { snapshot?: any })?.snapshot;
  if (!snapshot || !Array.isArray(snapshot.rows))
    throw new Error("Invalid reference snapshot.");
  const entries: Record<string, Reading> = {};
  for (const row of snapshot.rows) {
    if (!validAddress(row.address)) continue;
    const holdings: Holding[] = [];
    for (const [symbol, amount] of Object.entries(row.balances || {})) {
      const asset = ASSETS.find((a) => a.symbol === symbol);
      if (!asset && symbol !== "SOL") continue;
      holdings.push({
        mint: asset?.mint || SOL_MINT,
        symbol,
        amount: Number(amount),
        usd: snapshot.quotes?.[symbol]?.usd ?? null,
        value: null,
      });
    }
    for (const token of row.otherTokens || []) {
      if (
        token.nft ||
        !validAddress(token.mint) ||
        holdings.some((h) => h.mint === token.mint)
      )
        continue;
      // Do not carry names, URIs, artwork, HTML, NFT appraisals, or precomputed values into app data.
      holdings.push({
        mint: token.mint,
        symbol: "",
        amount: Number(token.amount),
        usd: token.quote?.usd ?? null,
        value: null,
      });
    }
    const observedAt = Number(row.observedAt || snapshot.capturedAt);
    if (!Number.isFinite(observedAt) || observedAt <= 0) continue;
    entries[row.address] = applyAssetSafety({
      address: row.address,
      holdings,
      value: 0,
      observedAt,
      source: "snapshot",
      note: "Reference balances. Totals include configured mint addresses only; NFT appraisals, unreviewed assets, and legacy valuation adjustments are excluded.",
    });
  }
  return entries;
}
