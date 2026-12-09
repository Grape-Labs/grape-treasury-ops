import type { RewardCycle } from "./rewards";
export function currentRewardMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Athens",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  return `${parts.find((p) => p.type === "year")!.value}-${parts.find((p) => p.type === "month")!.value}`;
}
export function rewardMonthLabel(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    throw Error("Choose a valid reward month.");
  return new Date(month + "-01T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
export function startRewardMonth(
  cycle: RewardCycle,
  month: string,
): RewardCycle {
  const performance = rewardMonthLabel(month),
    year = month.slice(0, 4),
    quarter = Math.ceil(Number(month.slice(5)) / 3);
  const merit = `Q${quarter} ${year}`;
  return {
    ...cycle,
    sheetImport: cycle.sheetImport
      ? { ...cycle.sheetImport, mode: "recalculate" }
      : undefined,
    period: performance,
    proposalPeriods: { performance, merit },
    proposalTextEdits: undefined,
    proposalDocuments: undefined,
    proposalGistGuides: undefined,
    versionLineage: undefined,
    calls: [],
    contributions: cycle.contributions.map((row) => ({
      ...row,
      reviewed: false,
    })),
    policyConfirmed: false,
  };
}
