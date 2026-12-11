import { assessProposalConflicts, type RecentProposalCheck } from "./governance-conflicts";
import { REWARD_TEMPLATES, type RewardTemplate } from "./reward-proposals";
import { currentRewardMonth, rewardMonthLabel } from "./reward-period";
import type { RewardCycle } from "./rewards";

export type RewardPeriodHint = { program: RewardTemplate; period: string; month: string; proposals: RecentProposalCheck["proposals"]; possibleGap: boolean };
function shiftMonth(month: string, delta: number) {
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}
export function rewardPeriodHints(check: RecentProposalCheck, now = new Date()): RewardPeriodHint[] {
  const current = currentRewardMonth(now), previous = shiftMonth(current, -1);
  const quarterStart = `${current.slice(0, 4)}-${String(Math.floor((Number(current.slice(5)) - 1) / 3) * 3 + 1).padStart(2, "0")}`;
  const quarterEnd = shiftMonth(quarterStart, -1);
  const quarter = `Q${Math.ceil(Number(quarterEnd.slice(5)) / 3)} ${quarterEnd.slice(0, 4)}`;
  const result: RewardPeriodHint[] = [];
  for (const program of Object.keys(REWARD_TEMPLATES) as RewardTemplate[]) {
    const template = REWARD_TEMPLATES[program];
    const candidates = template.track === "performance"
      ? Array.from({ length: 6 }, (_, index) => shiftMonth(previous, -index)).reverse()
      : [quarterEnd];
    // Older catch-up hints need a visible completed predecessor; absence alone is not evidence.
    let completedPredecessor = false;
    for (const month of candidates) {
      const period = template.track === "performance" ? rewardMonthLabel(month) : quarter;
      const matches = assessProposalConflicts(check, { program, period, title: `${template.title} | ${period}` });
      const proposals = check.proposals.filter((proposal) => matches.some((match) => match.id === proposal.id && match.severity === "blocking"));
      const completed = proposals.some((proposal) => proposal.state === "Completed");
      if (!completed && (month === previous || template.track === "merit" || completedPredecessor)) {
        result.push({ program, period, month, proposals, possibleGap: proposals.length === 0 });
      }
      if (completed) completedPredecessor = true;
    }
  }
  return result;
}
export function shouldShowPeriodHints(cycle: RewardCycle, incomingLink: boolean) {
  return !incomingLink && !cycle.versionLineage && !cycle.forkedFrom && !cycle.sheetImport;
}
