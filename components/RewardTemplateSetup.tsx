"use client";
import { useState } from "react";
import type { RewardCycle } from "@/lib/rewards";
import { streamProposalTitle } from "@/lib/reward-proposals";
import ProposalGuidePicker from "./ProposalGuidePicker";
export default function RewardTemplateSetup({
  cycle,
  onChange,
  showGuide = false,
}: {
  cycle: RewardCycle;
  onChange: (patch: Partial<RewardCycle>) => void;
  showGuide?: boolean;
}) {
  const [guideOpen, setGuideOpen] = useState(showGuide);
  const templateKey = cycle.proposalProgram ?? "grip";
  const title = streamProposalTitle(cycle, templateKey);
  return (
    <section className="panel rewards-panel rewards-proposal-builder">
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
