"use client";
import { useState } from "react";
import type { RewardCycle } from "@/lib/rewards";
import {
  REWARD_TEMPLATES,
  proposalPeriod,
  streamProposalTitle,
  type RewardTemplate,
} from "@/lib/reward-proposals";
import ProposalGuidePicker from "./ProposalGuidePicker";
const TEMPLATE_DETAILS: Record<RewardTemplate, string> = {
  grip: "Performance awards granted as GRAPE governance power",
  guba: "Performance awards paid in USDC, plus SOL incentives",
  grapeMerit: "Quarterly Merit awards granted as GRAPE governance power",
  gubaMerit: "Quarterly Merit awards paid in USDC",
};
export default function RewardTemplateSetup({
  cycle,
  onChange,
  onEditPeriod,
  showGuide = false,
}: {
  cycle: RewardCycle;
  onChange: (patch: Partial<RewardCycle>) => void;
  onEditPeriod: () => void;
  showGuide?: boolean;
}) {
  const [guideOpen, setGuideOpen] = useState(showGuide);
  const templateKey = cycle.proposalProgram ?? "grip";
  const title = streamProposalTitle(cycle, templateKey);
  return (
    <section className="panel rewards-panel rewards-proposal-builder">
      <h2>Choose your reward program</h2>
      <div className="rewards-fields">
        <label>
          Program
          <select value={templateKey} onChange={(event) => onChange({ proposalProgram: event.target.value as RewardTemplate })}>
            {(Object.keys(REWARD_TEMPLATES) as RewardTemplate[]).map((key) => (
              <option key={key} value={key}>{REWARD_TEMPLATES[key].label}</option>
            ))}
          </select>
        </label>
      </div>
      <p>{TEMPLATE_DETAILS[templateKey]}</p>
      <details className="reward-secondary-tools" open={guideOpen} onToggle={(event) => setGuideOpen(event.currentTarget.open)}>
        <summary>Optional: previous proposal reference</summary>
      {guideOpen && <ProposalGuidePicker
        key={templateKey}
        cycle={cycle}
        templateKey={templateKey}
        onUse={(key, guide) => {
          onChange({
            proposalProgram: key,
            proposalGuides: { ...cycle.proposalGuides, [key]: guide },
          });
        }}
      />}
      </details>
      <div className="rewards-fields">
        <label>
          Reward period
          <input readOnly value={proposalPeriod(cycle, templateKey)} />
          <button type="button" className="text-button" onClick={onEditPeriod}>Change working period</button>
        </label>
        <label>
          New proposal title
          <input
            readOnly
            value={title}
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      </div>
    </section>
  );
}
