import { reportAnalytics, type ReportOptions } from "./report-history";
import {
  applyAssetSafety,
  Account,
  Reading,
  Holding,
  TYPE_LABELS,
  money,
  quantity,
} from "./treasury";
export function buildExecutiveReport(
  accounts: Account[],
  readings: Record<string, Reading>,
  generatedAt = Date.now(),
  options: ReportOptions = {},
) {
  const rows = accounts.map((account) => ({
    ...account,
    reading: readings[account.address]
      ? applyAssetSafety(readings[account.address])
      : null,
  }));
  const available = rows.flatMap((row) => (row.reading ? [row.reading] : []));
  const assets = new Map<string, Holding>();
  for (const reading of available)
    for (const holding of reading.holdings) {
      const existing = assets.get(holding.mint);
      if (!existing) assets.set(holding.mint, { ...holding });
      else {
        existing.amount += holding.amount;
        existing.value =
          existing.value === null && holding.value === null
            ? null
            : (existing.value ?? 0) + (holding.value ?? 0);
      }
    }
  const holdings = [...assets.values()].sort(
    (a, b) => (b.value ?? 0) - (a.value ?? 0),
  );
  const pricedHoldings = holdings.filter((h) => h.value !== null);
  const allocationTotal = pricedHoldings.reduce(
    (sum, h) => sum + (h.value ?? 0),
    0,
  );
  const accountTotal = available.reduce((sum, r) => sum + r.value, 0);
  const live = available.filter((r) => r.source === "rpc").length;
  const snapshot = available.length - live;
  const times = available.map((r) => r.observedAt);
  const oldest = times.length ? Math.min(...times) : null;
  const newest = times.length ? Math.max(...times) : null;
  const notices: string[] = [];
  if (rows.length !== available.length)
    notices.push(
      `${rows.length - available.length} account(s) have no balance reading and are excluded from totals. An unread account is not a zero balance.`,
    );
  if (snapshot)
    notices.push(
      `${snapshot} account(s) use the bundled reference snapshot, not current balances. Refresh in the dashboard before issuing a current report.`,
    );
  if (snapshot && live)
    notices.push(
      "This report combines snapshot and RPC readings from different observation times.",
    );
  if (oldest !== null && generatedAt - oldest > 86400000)
    notices.push("One or more balance observations are over 24 hours old.");
  const unpriced = holdings.filter((h) => h.value === null).length;
  const unreviewed = holdings.filter(
    (h) => h.reviewStatus === "unreviewed",
  ).length;
  if (unreviewed)
    notices.push(
      `${unreviewed} unreviewed asset(s) are isolated from valuation. Their external metadata, artwork, and claim links are not loaded.`,
    );
  if (unpriced)
    notices.push(
      `${unpriced} discovered asset(s) have no usable price. Their quantity is known but their value is excluded.`,
    );
  if (Math.abs(accountTotal - allocationTotal) > 0.01)
    notices.push(
      `Account valuations (${money(accountTotal)}) differ from visible token valuations (${money(allocationTotal)}). The reference tracker may include LP look-through or other adjustments. Allocation percentages use visible priced token value only.`,
    );
  return {
    generatedAt,
    includeAppendix: options.includeAppendix ?? true,
    analytics: reportAnalytics(accounts, readings, options, generatedAt),
    rows,
    holdings,
    pricedHoldings,
    allocationTotal,
    accountTotal,
    live,
    snapshot,
    readCount: available.length,
    oldest,
    newest,
    unpriced,
    notices,
  };
}
export type ExecutiveReport = ReturnType<typeof buildExecutiveReport>;
export { executiveReportHtml } from "./report-renderer";
