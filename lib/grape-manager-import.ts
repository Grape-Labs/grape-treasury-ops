import {
  freshCycle,
  parseCycle,
  type RewardCycle,
  type Category,
} from "./rewards";
type Row = Record<string, unknown>;
const obj = (x: unknown): Row => {
  if (!x || typeof x !== "object" || Array.isArray(x))
    throw Error("Invalid Grape Manager backup object.");
  return x as Row;
};
const list = (x: unknown): Row[] => {
  if (!Array.isArray(x) || x.length > 2000)
    throw Error("Invalid Grape Manager record list (maximum 2,000 rows).");
  return x.map(obj);
};
const text = (x: unknown) => {
  if (typeof x !== "string" || x.length > 10000)
    throw Error("Invalid text in Grape Manager backup.");
  return x;
};
const num = (x: unknown) => {
  if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1e15)
    throw Error("Invalid amount in Grape Manager backup.");
  return x;
};
const fraction = (x: unknown) => {
  const n = num(x);
  if (n > 1) throw Error("Invalid task weight in backup.");
  return n;
};
const pct = (x: unknown) => {
  const n = num(x);
  if (n > 100) throw Error("Invalid percentage in backup.");
  return n / 100;
};
export function isGrapeManagerBackup(x: unknown): boolean {
  return !!x && typeof x === "object" && (x as Row).appName === "Grape Manager";
}
export function managerPeriods(input: unknown) {
  const root = obj(input);
  if (root.appName !== "Grape Manager" || root.version !== "2.4")
    throw Error("Supported Grape Manager backup version: 2.4.");
  const multi = root.multiPeriod ? obj(root.multiPeriod) : null;
  const periods = multi ? list(multi.periods) : [];
  const options = periods.map((p) => ({
    id: text(p.id),
    name: text(p.name),
    active: p.id === multi?.activePeriodId,
  }));
  if (new Set(options.map((p) => p.id)).size !== options.length)
    throw Error("Duplicate period identifiers in backup.");
  return options.length
    ? options
    : [{ id: "current", name: "Current saved data", active: true }];
}
export function importManagerPeriod(
  input: unknown,
  periodId: string,
  resolveDuplicates = false,
): { cycle: RewardCycle; warnings: string[] } {
  const options = managerPeriods(input);
  if (!options.some((p) => p.id === periodId))
    throw Error("Choose a period from this backup.");
  const root = obj(input),
    data = obj(root.data),
    period = root.multiPeriod
      ? list(obj(root.multiPeriod).periods).find((p) => p.id === periodId)
      : undefined;
  const config = obj(data.emissionsConfig);
  const source = period ?? data;
  const budget = obj(period?.budgets ?? config.customBudgets);
  const meritConfig = period?.meritConfig ? obj(period.meritConfig) : null;
  const months = num(meritConfig?.months ?? period?.months ?? config.months);
  if (!Number.isInteger(months) || months < 1 || months > 12)
    throw Error("Merit duration must be between 1 and 12 months.");
  const warnings = [
    "Imported as an unreviewed GRIPv3 draft. Source-app payout equivalence is not certified; review calculated totals before proposing.",
    "Only the selected period’s members, tasks, levels, notes and budgets are imported. Other periods remain in your original backup.",
    "Proposal-fee records, boosts, audit logs, sidebar settings, Discord IDs and saved source-app result summaries are not imported. Keep the original backup privately for complete recovery.",
  ];
  const cycle: RewardCycle = {
    ...freshCycle(),
    title: "Grape DAO rewards",
    period: options.find((p) => p.id === periodId)!.name,
    months,
    calculationProfile: "gripv3",
    members: [],
    categories: [],
    contributions: [],
  };
  const performance = {
    grape: num(budget.perform),
    usdc: num(budget.guba),
    sol: num(budget.sol),
  };
  const merit = {
    grape: meritConfig
      ? num(meritConfig.totalPoolGrape) / months
      : num(budget.merit),
    usdc: meritConfig
      ? num(meritConfig.totalPoolUsdc) / months
      : num(budget.gubaMerit),
    sol: 0,
  };
  cycle.performance = performance;
  cycle.merit = merit;
  const max = pct(period?.maxUserCapPct ?? config.maxUserCapPct),
    meritMax = pct(meritConfig?.maxUserCapPct ?? config.maxUserCapPct);
  cycle.performanceGrapeCap = performance.grape * max;
  cycle.performanceUsdcCap = performance.usdc * max;
  cycle.performanceSolCap = performance.sol * max;
  cycle.meritGrapeCap = merit.grape * months * meritMax;
  cycle.meritUsdcCap = merit.usdc * months * meritMax;
  const names = new Map<string, string>();
  for (const row of list(source.members)) {
    const name = text(row.name).trim(),
      key = name.toLowerCase();
    if (!name || names.has(key))
      throw Error(
        "Duplicate or empty member names require correction before import.",
      );
    const id = text(row.id);
    names.set(key, id);
    cycle.members.push({ id, name, wallet: text(row.walletAddress).trim() });
  }
  const taskMap = new Map<string, Category>();
  const addTasks = (rows: Row[], track: "performance" | "merit") => {
    for (const row of rows) {
      const sourceId = text(row.id),
        id = track + ":" + sourceId;
      if (taskMap.has(id)) throw Error("Duplicate task identifiers in backup.");
      const weights = obj(row.weightLevels);
      if (
        [0, 33, 66, 100].some(
          (level, index) => weights[`level${index}`] !== level,
        )
      )
        throw Error(
          "Custom weight levels require manual conversion; only 0/33/66/100 are supported.",
        );
      const ratio = fraction(row.poolRatio);
      const cat: Category = {
        id,
        name: text(row.taskName),
        track,
        ratio,
        singleCap: pct(row.poolCapSingle),
        multiCap: pct(row.poolCapMulti),
      };
      if (track === "merit")
        cat.tokenRatios = {
          grape: ratio,
          usdc: fraction(row.usdcPoolRatio ?? ratio),
          sol: 0,
        };
      cycle.categories.push(cat);
      taskMap.set(id, cat);
    }
  };
  addTasks(list(period?.pools ?? data.gusPools), "performance");
  if (period?.meritPools) addTasks(list(period.meritPools), "merit");
  let duplicates = 0,
    positiveDuplicates = 0,
    missingMembers = 0;
  const addScores = (rows: Row[], track: "performance" | "merit") => {
    for (const row of rows) {
      const name = text(row.memberName).trim(),
        key = name.toLowerCase(),
        category = track + ":" + text(row.taskId);
      if (!taskMap.has(category))
        throw Error(
          "A scoring row references a missing task; fix the source backup before import.",
        );
      let member = names.get(key);
      if (!member) {
        member = `unmatched-member-${names.size}`;
        names.set(key, member);
        cycle.members.push({ id: member, name, wallet: "" });
        missingMembers++;
      }
      const weight = num(row.weightLevel);
      if (![0, 1, 2, 3].includes(weight))
        throw Error("Unknown scoring level in backup.");
      const level = [0, 33, 66, 100][weight],
        evidence = text(row.notes ?? "");
      const existing = cycle.contributions.find(
        (c) => c.member === member && c.category === category,
      );
      if (existing) {
        if (existing.level > 0 && level > 0) {
          if (!resolveDuplicates)
            throw Error(
              "Multiple positive scores exist for the same member/task. Enable the explicit highest-level consolidation option to create a draft, or correct the source backup.",
            );
          positiveDuplicates++;
        }
        duplicates++;
        existing.level = Math.max(existing.level, level);
        if (evidence && !existing.evidence.includes(evidence))
          existing.evidence = [existing.evidence, evidence]
            .filter(Boolean)
            .join("\n");
      } else
        cycle.contributions.push({
          id: track + ":" + text(row.id),
          member,
          category,
          level,
          evidence,
          reviewed: false,
        });
    }
  };
  addScores(list(source.scoreEntries), "performance");
  if (period?.meritScoreEntries)
    addScores(list(period.meritScoreEntries), "merit");
  if (missingMembers)
    warnings.push(
      `${missingMembers} scoring names were absent from the period member directory. Added them with empty wallets; resolve their identities and wallets before proposing.`,
    );
  if (positiveDuplicates)
    warnings.push(
      `${positiveDuplicates} positive duplicate rows were consolidated to their highest level by your explicit choice. Source payouts may differ; reconcile them before approving.`,
    );
  if (duplicates)
    warnings.push(
      `${duplicates} duplicate member/task rows were consolidated. This can change Merit’s all-row denominator and therefore payouts. Compare with the original app before approving.`,
    );
  if (meritConfig?.scalePoolByMonths === false)
    warnings.push(
      "Source Merit month-scaling is disabled. Total Merit budgets were divided across the imported month count to preserve the configured full-period budget.",
    );
  if (!meritConfig)
    warnings.push(
      "No separate Merit configuration found. Merit uses the saved monthly budgets and duration; review it before use.",
    );
  return { cycle: parseCycle(cycle), warnings };
}
