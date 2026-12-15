import { programInTitle, type RecentGrapeProposal } from "./governance-conflicts";
import { redactCheckpointLinks, suggestedGuideProgram, type GuideProgram, type ProposalGuide } from "./proposal-guides";
import type { RewardCycle } from "./rewards";

export function historyProgram(title: string) {
  return programInTitle(title) ?? suggestedGuideProgram(title);
}

export function historyDocument(description: string) {
  if (/#checkpoint=|grape-recovery-v1\./i.test(description)) return;
  try {
    const url = new URL(description);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return;
    return { href: url.href, label: url.hostname === "gist.github.com" ? "Gist" : url.hostname === "gateway.irys.xyz" ? "Irys" : url.hostname };
  } catch { return; }
}

export function filterHistory(rows: RecentGrapeProposal[], query: string, program: string, state: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(row => {
    if (state && row.state !== state) return false;
    if (program && historyProgram(row.title) !== program) return false;
    const text = [row.title, row.id, row.descriptionUrl].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
}

export function withHistoryGuide(cycle: RewardCycle, program: GuideProgram, guide: ProposalGuide): RewardCycle {
  return { ...cycle, proposalProgram: program, policyConfirmed: false,
    proposalGuides: { ...cycle.proposalGuides, [program]: redactCheckpointLinks(guide) } };
}
