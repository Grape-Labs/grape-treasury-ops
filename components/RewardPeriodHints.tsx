"use client";
import { useState } from "react";
import { useRecentProposalCheck } from "./useRecentProposalCheck";
import { rewardPeriodHints, type RewardPeriodHint } from "@/lib/reward-period-hints";
import { currentRewardMonth, rewardMonthLabel } from "@/lib/reward-period";
import { REWARD_TEMPLATES } from "@/lib/reward-proposals";
import { governanceProposalUrl } from "@/lib/governance-conflicts";

export default function RewardPeriodHints({ onChoose }: { onChoose: (hint: RewardPeriodHint) => void }) {
  const history = useRecentProposalCheck();
  const [now] = useState(() => new Date());
  return <details className="reward-secondary-tools" open>
    <summary>What to work on · {rewardMonthLabel(currentRewardMonth(now))}</summary>
    <p>Performance usually covers the previous month; Merit covers the last completed quarter. Choose a period to open its saved draft or a separate copy.</p>
    {history.pending ? <p role="status">Checking recent Grape DAO proposal titles…</p> : history.error ? <p role="status">Period hints are unavailable. Your working draft is unchanged.</p> : history.check && <>
      {rewardPeriodHints(history.check, now).map((hint) => <div className="reward-local-draft" key={`${hint.program}:${hint.period}`}>
        <span><strong>{REWARD_TEMPLATES[hint.program].label} · {hint.period}</strong><br />{hint.possibleGap ? "No matching title in the latest 10 — check whether this needs catching up." : hint.proposals.map((proposal) => <a key={proposal.id} href={governanceProposalUrl(proposal.id)} target="_blank" rel="noopener noreferrer">{proposal.state} in governance.so ↗ </a>)}</span>
        <button className="button" onClick={() => onChoose(hint)}>Work on {hint.period}</button>
      </div>)}
      <small>Titles only, latest 10 proposals. Existing drafts and active votes are not proof that rewards have been paid. Older proposals may be outside this check.</small>
    </>}
    <button className="text-button" disabled={history.pending} onClick={() => void history.refresh()}>Refresh proposal hints</button>
  </details>;
}
