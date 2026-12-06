import { type Contribution, type Amounts, type RewardCycle } from "./rewards";
export const REWARD_LEVELS = [
  {
    value: 0,
    label: "Level 0 (0%)",
    cue: "No contribution credited for this task in this period.",
  },
  {
    value: 33,
    label: "Level 1 (33%)",
    cue: "DAO review cue: limited or partial delivery against the agreed task.",
  },
  {
    value: 66,
    label: "Level 2 (66%)",
    cue: "DAO review cue: substantial delivery, with some agreed work remaining.",
  },
  {
    value: 100,
    label: "Level 3 (100%)",
    cue: "DAO review cue: full delivery against the agreed task and evidence.",
  },
] as const;
export function editContribution(
  c: RewardCycle,
  id: string,
  patch: Partial<
    Pick<
      Contribution,
      "member" | "category" | "level" | "evidence" | "reviewed"
    >
  >,
): RewardCycle {
  const row = c.contributions.find((r) => r.id === id);
  if (!row) throw Error("Contribution was not found.");
  const next = { ...row, ...patch };
  if (
    !c.members.some((m) => m.id === next.member) ||
    !c.categories.some((cat) => cat.id === next.category)
  )
    throw Error("Select a valid member and task.");
  if (!REWARD_LEVELS.some((l) => l.value === next.level))
    throw Error("Select Level 0, 1, 2 or 3.");
  if (
    (next.member !== row.member || next.category !== row.category) &&
    c.contributions.some(
      (r) =>
        r.id !== id && r.member === next.member && r.category === next.category,
    )
  )
    throw Error(
      "That member already has this task. Review the existing row instead.",
    );
  if (
    next.level !== row.level ||
    next.member !== row.member ||
    next.category !== row.category ||
    next.evidence !== row.evidence
  )
    next.reviewed = false;
  return {
    ...c,
    policyConfirmed: false,
    contributions: c.contributions.map((r) => (r.id === id ? next : r)),
  };
}

export function rewardRuleDescription(
  c: RewardCycle,
  track: "performance" | "merit",
): string {
  const legacy =
    c.calculationProfile === "gripv2" ||
    (!c.calculationProfile && c.sheetImport?.profile === "GRIPv2");
  if (legacy && track === "performance")
    return "GRIPv2: GRAPE uses the active-contributor count for a sole positive score; USDC and SOL use all category rows for that branch. A sole positive row receives task pool / applicable count × score; otherwise the task pool is shared proportionally by score. GRAPE and USDC rewards round per row to whole units; SOL does not. Member caps apply after aggregation.";
  if (track === "performance")
    return "GRIPv3: one active contributor receives task pool × single-contributor cap × score. Multiple active contributors receive task pool × shared-task cap × individual score / sum of active scores. Level 0 is excluded from active count; no active contributors means no reward. Member caps apply separately after aggregation.";
  return `${legacy ? "GRIPv2" : "GRIPv3"}: monthly Merit pools are multiplied by ${c.months} months. A sole positive row receives category pool / all category rows × score; otherwise category pools are shared proportionally. Zero-score category rows count in that denominator. ${legacy ? "GRAPE and USDC" : "USDC"} rewards round per row to whole units${legacy ? "" : "; GRAPE retains calculated precision"}. Member caps apply after aggregation.`;
}

// Filtering is presentation-only; never remove zero rows from the calculation.
export function scoringRowHasAward(
  level: number,
  amount: Amounts | undefined,
  editing = true,
) {
  if (!editing) return level > 0; // Snapshot mode has no authoritative task payouts.
  return (
    !!amount &&
    (["grape", "usdc", "sol"] as const).some(
      (token) => Number(amount[token].toFixed(token === "sol" ? 9 : 6)) > 0,
    )
  );
}
