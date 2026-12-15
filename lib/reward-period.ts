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
  // Period workspaces must not share mutable budgets, members or category objects.
  cycle = structuredClone(cycle);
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
    proposalRecords: undefined,
    proposalSnapshots: undefined,
    proposalGistGuides: undefined,
    versionLineage: undefined,
    forkedFrom: cycle.versionLineage ?? cycle.forkedFrom,
    calls: [],
    contributions: cycle.contributions.map((row) => ({
      ...row,
      reviewed: false,
    })),
    policyConfirmed: false,
  };
}

export function rewardMonthValue(period: string) {
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(period.trim())) return period.trim();
  const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const match = /^([a-z]+)\s+(\d{4})$/i.exec(period.trim());
  const index = match ? months.indexOf(match[1].toLowerCase()) : -1;
  return match && index >= 0 ? `${match[2]}-${String(index + 1).padStart(2, "0")}` : "";
}
export function rewardPeriodIdentity(cycle: RewardCycle) {
  return JSON.stringify([cycle.proposalPeriods?.performance || cycle.period, cycle.proposalPeriods?.merit || cycle.period].map((period) => period.trim().toLowerCase().replace(/\s+/g, " ")));
}

export function newPeriodWorksheet(cycle: RewardCycle, month: string, merit: string): RewardCycle {
  const next = startRewardMonth(cycle, month);
  next.proposalPeriods = { performance: rewardMonthLabel(month), merit };
  next.calculationProfile = cycle.calculationProfile ?? (cycle.sheetImport?.profile === "GRIPv2" ? "gripv2" : "gripv3");
  delete next.sheetImport;
  delete next.proposalGuides;
  next.title = next.period;
  const reset = changedTracks(cycle, month, merit);
  const categories = new Map(next.categories.map((task) => [task.id, task.track]));
  next.contributions = structuredClone(cycle.contributions).map((row) => {
    if (!reset.includes(categories.get(row.category)!)) return row;
    return { id: row.id, member: row.member, category: row.category, level: 0, reviewed: false, evidence: "" };
  });
  for (const field of ["proposalTextEdits", "proposalDocuments", "proposalRecords", "proposalSnapshots", "proposalGistGuides", "proposalGuides"] as const) {
    const saved = structuredClone(cycle[field]);
    if (!saved) continue;
    if (reset.includes("performance")) {
      delete saved.grip;
      delete saved.guba;
    }
    if (reset.includes("merit")) {
      delete saved.grapeMerit;
      delete saved.gubaMerit;
    }
    if (Object.keys(saved).length) Object.assign(next, { [field]: saved });
  }
  return next;
}

export function changedTracks(cycle: RewardCycle, month: string, merit: string) {
  const tracks: ("performance" | "merit")[] = [];
  if (rewardMonthValue(cycle.proposalPeriods?.performance || cycle.period) !== month) tracks.push("performance");
  const normalize = (label: string) => {
    const text = label.trim().toLowerCase().replace(/\s+/g, " ");
    return text.match(/^q[1-4] \d{4}\b/)?.[0] ?? text;
  };
  if (normalize(cycle.proposalPeriods?.merit || cycle.period) !== normalize(merit)) tracks.push("merit");
  return tracks;
}
