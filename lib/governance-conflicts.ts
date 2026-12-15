import { proposalPeriod, streamProposalTitle, type RewardTemplate } from "./reward-proposals";
import type { RewardCycle } from "./rewards";

export const RECENT_PROPOSAL_LIMIT = 10;
export type RecentGrapeProposal = {
  id: string; title: string; state: string; createdAt: string | null; descriptionUrl: string;
};
export type RecentProposalCheck = { checkedAt: string; proposals: RecentGrapeProposal[] };
export type ProposalConflictTarget = { program: RewardTemplate; period: string; title: string };
export type ProposalConflict = { id: string; severity: "blocking" | "review" | "history"; reason: string };
export function proposalConflictTarget(cycle: RewardCycle): ProposalConflictTarget {
  const program = cycle.proposalProgram ?? "grip";
  return { program, period: proposalPeriod(cycle, program), title: streamProposalTitle(cycle, program) };
}
const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const monthIndex = (value: string) => value === "sept" ? 8 : months.includes(value) ? months.indexOf(value) : monthNames.indexOf(value);
export function periods(value: string) {
  const text = normalize(value).replace(/([a-z])(?=20\d{2})/g, "$1 "), found = new Set<string>();
  for (const match of text.matchAll(/\b([a-z]+)\s+(20\d{2})\b/g)) {
    const month = monthIndex(match[1]);
    if (month >= 0) found.add(`${match[2]}-m${month + 1}`);
  }
  for (const match of text.matchAll(/\b(20\d{2})\s+(0?[1-9]|1[0-2])\b/g)) found.add(`${match[1]}-m${Number(match[2])}`);
  for (const match of text.matchAll(/\bq\s*([1-4])\s*(20\d{2})\b/g)) found.add(`${match[2]}-q${match[1]}`);
  for (const match of text.matchAll(/\b([a-z]+)\s+([a-z]+)\s+(20\d{2})\b/g)) {
    const first = monthIndex(match[1]), last = monthIndex(match[2]);
    if (first >= 0 && first % 3 === 0 && last === first + 2) found.add(`${match[3]}-q${first / 3 + 1}`);
  }
  return found;
}
function overlap(a: Set<string>, b: Set<string>) {
  return [...a].some((left) => [...b].some((right) => {
    const l = /^(20\d{2})-([mq])(\d+)$/.exec(left)!, r = /^(20\d{2})-([mq])(\d+)$/.exec(right)!;
    return l[1] === r[1] && l[2] !== r[2] && (l[2] === "m" ? Math.ceil(Number(l[3]) / 3) === Number(r[3]) : Number(l[3]) === Math.ceil(Number(r[3]) / 3));
  }));
}
export function programInTitle(value: string): RewardTemplate | undefined {
  const title = normalize(value), merit = /\bmerit\b/.test(title);
  if (/\bguba\b/.test(title)) return merit ? "gubaMerit" : "guba";
  if (/\bgrip(?:v[23])?\b/.test(title)) return merit ? "grapeMerit" : "grip";
  if (merit && /\bgrape\b/.test(title)) return "grapeMerit";
}
export function assessProposalConflicts(check: RecentProposalCheck, target: ProposalConflictTarget, excludeId?: string): ProposalConflict[] {
  const wantedPeriod = periods(target.period);
  return check.proposals.filter((proposal) => proposal.id !== excludeId).flatMap((proposal) => {
    const program = programInTitle(proposal.title), candidatePeriods = periods(proposal.title);
    const samePeriod = wantedPeriod.size && candidatePeriods.size ? [...wantedPeriod].some((period) => candidatePeriods.has(period)) : !!normalize(target.period) && normalize(proposal.title).includes(normalize(target.period));
    const overlappingPeriod = overlap(wantedPeriod, candidatePeriods);
    const clearlyDifferentPeriod = wantedPeriod.size > 0 && candidatePeriods.size > 0 && !samePeriod && !overlappingPeriod;
    const exactTitle = normalize(proposal.title) === normalize(target.title);
    let severity: ProposalConflict["severity"] | undefined, reason = "";
    if ((program === target.program && samePeriod) || exactTitle) { severity = "blocking"; reason = "This reward program and period already have a proposal."; }
    else if (!clearlyDifferentPeriod && program === target.program && overlappingPeriod) {
      severity = "review"; reason = "This title covers an overlapping month or quarter for the same reward program. Check that the rewards are separate.";
    } else if (!clearlyDifferentPeriod && program === target.program && candidatePeriods.size === 0) {
      severity = "review"; reason = "This proposal names the same reward program but its period is unclear.";
    }
    if (!severity) return [];
    if (["Cancelled", "Defeated", "Vetoed"].includes(proposal.state)) { severity = "history"; reason = "A previous matching attempt was cancelled or rejected; it does not block a replacement."; }
    return [{ id: proposal.id, severity, reason }];
  });
}
export function conflictBlockers(check: RecentProposalCheck, target: ProposalConflictTarget, reviewed: string[] = [], excludeId?: string) {
  const matches = assessProposalConflicts(check, target, excludeId);
  return matches.filter((match) => match.severity === "blocking" || (match.severity === "review" && !reviewed.includes(match.id)));
}
export const governanceProposalUrl = (id: string) => `https://www.governance.so/proposal/By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip/${id}`;
