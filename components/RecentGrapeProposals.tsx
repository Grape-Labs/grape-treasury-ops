"use client";
import { assessProposalConflicts, governanceProposalUrl, proposalConflictTarget } from "@/lib/governance-conflicts";
import type { RewardCycle } from "@/lib/rewards";
import type { ProposalHistoryState } from "./useRecentProposalCheck";
export default function RecentGrapeProposals({ cycle, history }: { cycle: RewardCycle; history: ProposalHistoryState }) {
  const program = cycle.proposalProgram ?? "grip";
  const target = proposalConflictTarget(cycle);
  const matches = history.check ? assessProposalConflicts(history.check, target) : [];
  const activeMatches = matches.filter((match) => match.severity !== "history");
  return <section className="recent-proposal-check" aria-label="Recent Grape DAO proposal check">
    <div className="rewards-section-title"><h3>{history.pending ? "Checking recent Grape proposals…" : history.error ? "Proposal check needs a retry" : activeMatches.length ? "Review existing proposals before creating another" : "Recent Grape proposals checked"}</h3><button className="button" disabled={history.pending} onClick={() => void history.refresh()}>Refresh proposals</button></div>
    {history.error && <p role="alert">{history.error}</p>}
    {activeMatches.map((match) => {
      const proposal = history.check!.proposals.find((proposal) => proposal.id === match.id)!;
      return <div key={match.id} className="rewards-issues"><strong>{proposal.title}</strong><p>{match.reason} Status: {proposal.state}.</p><a className="button" href={governanceProposalUrl(match.id)} target="_blank" rel="noopener noreferrer">{proposal.state === "Draft" ? "Open existing draft" : "View existing proposal"} ↗</a></div>;
    })}
    {history.check && <details key={activeMatches.map((match) => match.id).join()} open={activeMatches.length > 0}><summary>Latest {history.check.proposals.length} proposals · all Grape governance accounts</summary>
      <div className="recent-proposal-table"><table><thead><tr><th>Proposal</th><th>Status</th><th>Created</th><th>Review</th></tr></thead><tbody>{history.check.proposals.map((proposal) => {
        const match = matches.find((match) => match.id === proposal.id);
        return <tr key={proposal.id}><td><a href={governanceProposalUrl(proposal.id)} target="_blank" rel="noopener noreferrer">{proposal.title} ↗</a></td><td>{proposal.state}</td><td>{proposal.createdAt ? new Date(proposal.createdAt).toLocaleDateString() : "Unknown"}</td><td>{match?.severity === "blocking" ? "Same program & period" : match?.severity === "review" ? "Possible duplicate" : match?.severity === "history" ? "Previous rejected/cancelled attempt" : "No likely match"}</td></tr>;
      })}</tbody></table></div>
      <small>Checked {new Date(history.check.checkedAt).toLocaleString()}. This covers the latest 10 proposals; older proposals and simultaneous submissions can fall outside this check.</small>
    </details>}
  </section>;
}
