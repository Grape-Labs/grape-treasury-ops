import type { LegacyHistory } from "./legacy-history";
import {
  Account,
  Reading,
  applyAssetSafety,
  isReviewedMint,
  parseWatchlist,
  SOL_MINT,
} from "./treasury";
export const HISTORY_KEY = "grape-treasury-ops:captures:v1";
export const MAX_CAPTURES = 120;
export const MONTH_MS = (86400000 * 365.2425) / 12;
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const GRAPE_MINT = "8upjSpvjcdpuzhfR1zriwg5NXkwDruejqNE9WNbPRtyA";
export type Capture = {
  version: 1;
  capturedAt: number;
  savedAt: number;
  accounts: Account[];
  readings: Record<string, Reading>;
  origin: "saved" | "imported" | "current";
};
export type ReportOptions = {
  includeAppendix?: boolean;
  history?: Capture[];
  burnMode?: "history" | "budget" | "legacy";
  legacyHistory?: LegacyHistory;
  monthlyBudgetUsd?: number | null;
  monthlyBudgetBasis?: string;
  includeStakedSol?: boolean;
};
export function makeCapture(
  accounts: Account[],
  readings: Record<string, Reading>,
  savedAt = Date.now(),
  origin: Capture["origin"] = "saved",
): Capture {
  const clean: Record<string, Reading> = {};
  for (const a of accounts) {
    const r = readings[a.address];
    if (!r) continue;
    const safe = applyAssetSafety(r);
    clean[a.address] = {
      address: a.address,
      holdings: safe.holdings.filter((h) => isReviewedMint(h.mint)),
      value: safe.value,
      observedAt: safe.observedAt,
      source: safe.source,
    };
  }
  const times = Object.values(clean)
    .map((r) => r.observedAt)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!times.length)
    throw new Error("Load balance readings before saving a capture.");
  return {
    version: 1,
    capturedAt: Math.max(...times),
    savedAt,
    accounts: accounts.map((a) => ({ ...a })),
    readings: clean,
    origin,
  };
}
export function scopeKey(c: Capture) {
  return c.accounts
    .map((a) => `${a.address}:${a.accountType}`)
    .sort()
    .join("|");
}
export function basisKey(c: Capture) {
  return c.accounts
    .map((a) => `${a.address}:${c.readings[a.address]?.source || "missing"}`)
    .sort()
    .join("|");
}
export function mergeCaptures(
  existing: Capture[],
  incoming: Capture[],
): Capture[] {
  const map = new Map<string, Capture>();
  for (const c of [...existing, ...incoming])
    map.set(`${c.capturedAt}|${scopeKey(c)}|${basisKey(c)}`, c);
  const ordered = [...map.values()].sort((a, b) => a.capturedAt - b.capturedAt);
  if (ordered.length <= MAX_CAPTURES) return ordered;
  // Preserve long-term baselines when frequent refreshes would otherwise evict all monthly history.
  const selected = new Set<Capture>();
  const add = (c: Capture) => {
    if (selected.size < MAX_CAPTURES) selected.add(c);
  };
  const complete = (c: Capture) =>
    c.accounts.length > 0 && c.accounts.every((a) => !!c.readings[a.address]);
  add(ordered[0]);
  ordered.slice(-20).reverse().forEach(add);
  const months = new Map<string, Capture>(),
    days = new Map<string, Capture>();
  for (const c of ordered) {
    const utc = new Date(c.capturedAt).toISOString();
    const cohort = scopeKey(c) + "|" + basisKey(c);
    const month = cohort + "|" + utc.slice(0, 7);
    const day = cohort + "|" + utc.slice(0, 10);
    const first = months.get(month);
    if (!first || (!complete(first) && complete(c))) months.set(month, c);
    const last = days.get(day);
    if (!last || complete(c) || !complete(last)) days.set(day, c);
  }
  [...months.values()].sort((a, b) => b.capturedAt - a.capturedAt).forEach(add);
  [...days.values()].sort((a, b) => b.capturedAt - a.capturedAt).forEach(add);
  ordered.slice().reverse().forEach(add);
  return [...selected].sort((a, b) => a.capturedAt - b.capturedAt);
}
export function parseCaptureArchive(
  input: unknown,
  now = Date.now(),
  origin: "saved" | "imported" = "imported",
): Capture[] {
  const archive = input as { version?: unknown; captures?: unknown };
  if (
    archive?.version !== 1 ||
    !Array.isArray(archive.captures) ||
    archive.captures.length > MAX_CAPTURES
  )
    throw new Error(
      `Use a Treasury OPS history archive (version 1, up to ${MAX_CAPTURES} captures).`,
    );
  const captures = archive.captures.map((entry: any) => {
    const accounts = parseWatchlist(entry?.accounts);
    if (!accounts.length)
      throw new Error("A capture needs at least one tracked account.");
    if (
      entry.version !== 1 ||
      !entry.readings ||
      typeof entry.readings !== "object" ||
      Array.isArray(entry.readings)
    )
      throw new Error("Invalid capture readings.");
    const readings: Record<string, Reading> = {};
    for (const a of accounts) {
      const r = entry.readings[a.address];
      if (!r) continue;
      if (
        r.address !== a.address ||
        !["snapshot", "rpc"].includes(r.source) ||
        !Array.isArray(r.holdings) ||
        r.holdings.length > 100 ||
        !Number.isFinite(r.observedAt) ||
        r.observedAt <= 0 ||
        r.observedAt > now + 300000
      )
        throw new Error("Capture has invalid observations or future dates.");
      readings[a.address] = applyAssetSafety({
        address: a.address,
        source: r.source,
        observedAt: r.observedAt,
        value: 0,
        holdings: r.holdings,
      });
    }
    return makeCapture(
      accounts,
      readings,
      now,
      origin === "imported" || entry.origin === "imported"
        ? "imported"
        : "saved",
    );
  });
  return mergeCaptures([], captures);
}
export function captureMetrics(c: Capture, includeStakedSol = true) {
  let value = 0,
    usdc = 0,
    cashUsd = 0,
    liquidSol = 0,
    liquidSolUsd = 0,
    stakedSol = 0,
    stakedSolUsd = 0,
    totalSol = 0,
    grape = 0;
  let cashPriced = true,
    solPriced = true,
    allPriced = true;
  let readCount = 0;
  let observedOldest = Infinity;
  for (const a of c.accounts) {
    const raw = c.readings[a.address];
    if (!raw) continue;
    readCount++;
    const r = applyAssetSafety(raw);
    observedOldest = Math.min(observedOldest, r.observedAt);
    value += r.value;
    for (const h of r.holdings) {
      if (!isReviewedMint(h.mint)) continue;
      if (h.value === null) allPriced = false;
      const liquid = a.accountType === "W" || a.accountType === "T";
      if (h.mint === GRAPE_MINT) grape += h.amount;
      if (h.mint === USDC_MINT && liquid) {
        usdc += h.amount;
        if (h.value === null) cashPriced = false;
        else cashUsd += h.value;
      }
      if (h.mint === SOL_MINT) {
        totalSol += h.amount;
        if (liquid) {
          liquidSol += h.amount;
          if (h.value === null) solPriced = false;
          else liquidSolUsd += h.value;
        } else if (a.accountType === "S") {
          stakedSol += h.amount;
          if (includeStakedSol && h.value === null) solPriced = false;
          else stakedSolUsd += h.value ?? 0;
        }
      }
    }
  }
  const complete = c.accounts.length > 0 && readCount === c.accounts.length;
  const sol = liquidSol + (includeStakedSol ? stakedSol : 0);
  return {
    capture: c,
    value,
    usdc,
    cashUsd: cashPriced ? cashUsd : null,
    sol,
    solUsd: solPriced
      ? liquidSolUsd + (includeStakedSol ? stakedSolUsd : 0)
      : null,
    totalSol,
    stakedSol,
    grape,
    complete,
    allPriced,
    readCount,
    observedOldest: Number.isFinite(observedOldest) ? observedOldest : null,
  };
}
export function reportAnalytics(
  accounts: Account[],
  readings: Record<string, Reading>,
  options: ReportOptions = {},
  now = Date.now(),
) {
  let current: Capture | null = null;
  try {
    current = makeCapture(accounts, readings, now, "current");
  } catch {}
  const history = mergeCaptures([], options.history || []).filter(
    (c) => !current || c.capturedAt < current.capturedAt,
  );
  const all = current ? mergeCaptures(history, [current]) : history;
  // A different watchlist or a reference/RPC basis change is not a comparable movement.
  const matches = current
    ? all.filter(
        (c) =>
          scopeKey(c) === scopeKey(current) &&
          basisKey(c) === basisKey(current),
      )
    : [];
  const timeline = all.map((c) => ({
    ...captureMetrics(c),
    comparableToCurrent:
      !!current &&
      scopeKey(c) === scopeKey(current) &&
      basisKey(c) === basisKey(current),
  }));
  const currentMetrics = current ? captureMetrics(current) : null;
  const comparable = matches
    .map((c) => captureMetrics(c))
    .filter((m) => m.complete);
  const previous = currentMetrics?.complete
    ? (comparable
        .filter((m) => m.capture.capturedAt < current!.capturedAt)
        .at(-1) ?? null)
    : null;
  const valueChange =
    previous &&
    currentMetrics?.complete &&
    previous.allPriced &&
    currentMetrics.allPriced
      ? currentMetrics.value - previous.value
      : null;
  const intervals = [] as {
    from: number;
    to: number;
    months: number;
    usdc: number;
    sol: number;
    cashMonthly: number;
    solMonthly: number;
  }[];
  for (let i = 1; i < comparable.length; i++) {
    const a = comparable[i - 1],
      b = comparable[i];
    const months = (b.capture.capturedAt - a.capture.capturedAt) / MONTH_MS;
    if (months <= 0) continue;
    intervals.push({
      from: a.capture.capturedAt,
      to: b.capture.capturedAt,
      months,
      usdc: a.usdc - b.usdc,
      sol: a.sol - b.sol,
      cashMonthly: (a.usdc - b.usdc) / months,
      solMonthly: (a.sol - b.sol) / months,
    });
  }
  const baseline = comparable[0] ?? null;
  const spanMonths =
    baseline && currentMetrics?.complete
      ? (current!.capturedAt - baseline.capture.capturedAt) / MONTH_MS
      : 0;
  const enoughHistory =
    spanMonths >= (28 * 86400000) / MONTH_MS && intervals.length > 0;
  const usdcPrice =
    currentMetrics && currentMetrics.usdc > 0 && currentMetrics.cashUsd !== null
      ? currentMetrics.cashUsd / currentMetrics.usdc
      : null;
  const solPrice =
    currentMetrics && currentMetrics.sol > 0 && currentMetrics.solUsd !== null
      ? currentMetrics.solUsd / currentMetrics.sol
      : null;
  const mode = options.burnMode ?? "history";
  const budget =
    Number.isFinite(options.monthlyBudgetUsd) &&
    (options.monthlyBudgetUsd ?? 0) > 0
      ? options.monthlyBudgetUsd!
      : null;
  const cashDrawdown =
    enoughHistory && baseline && currentMetrics
      ? (baseline.usdc - currentMetrics.usdc) / spanMonths
      : null;
  const solDrawdown =
    enoughHistory && baseline && currentMetrics
      ? (baseline.sol - currentMetrics.sol) / spanMonths
      : null;
  const legacy = options.legacyHistory ?? null;
  const legacyPoints =
    legacy?.records.filter((p) => p.liquidUsdc !== null) ?? [];
  const legacyFirst = legacyPoints[0],
    legacyLast = legacyPoints.at(-1);
  const legacyMonths =
    legacyFirst && legacyLast
      ? (Date.parse(legacyLast.utcDay) - Date.parse(legacyFirst.utcDay)) /
        MONTH_MS
      : 0;
  const legacyDrawdown =
    legacyFirst && legacyLast && legacyMonths >= (28 * 86400000) / MONTH_MS
      ? (legacyFirst.liquidUsdc! - legacyLast.liquidUsdc!) / legacyMonths
      : null;
  const legacyBurn =
    legacyDrawdown !== null && usdcPrice !== null
      ? legacyDrawdown * usdcPrice
      : null;
  const cashBurn =
    mode === "legacy"
      ? legacyBurn
      : mode === "budget"
        ? budget
        : cashDrawdown !== null && usdcPrice !== null
          ? cashDrawdown * usdcPrice
          : null;
  const combinedBurn =
    mode === "legacy"
      ? legacyBurn
      : mode === "budget"
        ? budget
        : cashDrawdown !== null &&
            solDrawdown !== null &&
            usdcPrice !== null &&
            (solDrawdown === 0 || solPrice !== null)
          ? cashDrawdown * usdcPrice + solDrawdown * (solPrice ?? 0)
          : null;
  const hasReadings=!!currentMetrics&&currentMetrics.readCount>0;
  const partialReserves=hasReadings&&!currentMetrics!.complete;
  const unreadAccounts=accounts.filter(account=>!currentMetrics?.capture.readings[account.address]);
  const cashReserve = hasReadings ? currentMetrics!.cashUsd : null;
  const combinedReserve =
    currentMetrics && hasReadings &&
    currentMetrics.cashUsd !== null &&
    currentMetrics.solUsd !== null
      ? currentMetrics.cashUsd + currentMetrics.solUsd
      : null;
  const runway = (reserve: number | null, burn: number | null) =>
    reserve === null || burn === null || burn <= 0 ? null : reserve / burn;
  return {
    partialReserves,
    unreadAccounts,
    monthlyBudgetBasis: options.monthlyBudgetBasis ?? null,
    legacy,
    legacyMonths,
    legacyDrawdown,
    current: currentMetrics,
    timeline,
    previous,
    valueChange,
    intervals,
    spanMonths,
    enoughHistory,
    mode,
    budget,
    cashBurn,
    combinedBurn,
    cashReserve,
    combinedReserve,
    cashRunway: runway(cashReserve, cashBurn),
    combinedRunway: runway(combinedReserve, combinedBurn),
    includeStakedSol: true,
    scopeMismatch: history.filter(
      (c) =>
        current &&
        (scopeKey(c) !== scopeKey(current) ||
          basisKey(c) !== basisKey(current)),
    ).length,
  };
}
export type ReportAnalytics = ReturnType<typeof reportAnalytics>;

export function saveBrowserCapture(
  accounts: Account[],
  readings: Record<string, Reading>,
) {
  const raw = localStorage.getItem(HISTORY_KEY);
  const previous = raw
    ? parseCaptureArchive(JSON.parse(raw), Date.now(), "saved")
    : [];
  const captures = mergeCaptures(previous, [makeCapture(accounts, readings)]);
  localStorage.setItem(HISTORY_KEY, JSON.stringify({ version: 1, captures }));
  return captures;
}
