"use client";
import { Check, ExternalLink } from "lucide-react";
import type { RewardCycle, RewardStep } from "@/lib/rewards";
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
  onStep,
}: {
  cycle: RewardCycle;
  onChange: (patch: Partial<RewardCycle>) => void;
  onStep: (step: RewardStep) => void;
}) {
  const templateKey = cycle.proposalProgram ?? "grip";
  const template = REWARD_TEMPLATES[templateKey];
  const title = streamProposalTitle(cycle, templateKey);
  return (
    <section className="panel rewards-panel rewards-proposal-builder">
      <div className="eyebrow">TEMPLATE → REVIEW → PROPOSAL & BATCHES</div>
      <h2>Use a previous proposal as your template</h2>
      <p>
        Choose the reward program, then select a reviewed proposal from the
        dropdown or load a Grape proposal link as a guide. Your current levels,
        wallets and allocations supply the new amounts.
      </p>
      <div
        className="rewards-template-grid"
        role="group"
        aria-label="Previous proposal templates"
      >
        {(Object.keys(REWARD_TEMPLATES) as RewardTemplate[]).map((key) => {
          const t = REWARD_TEMPLATES[key];
          return (
            <div
              className={`rewards-template-card ${templateKey === key ? "selected" : ""}`}
              key={key}
            >
              <button
                className="rewards-template-choice"
                aria-pressed={templateKey === key}
                onClick={() => {
                  onChange({ proposalProgram: key });
                }}
              >
                <strong>
                  {templateKey === key && <Check size={16} />} {t.label}
                </strong>
                <span>{TEMPLATE_DETAILS[key]}</span>
                <small>{t.precedentLabel}</small>
                <span className="rewards-template-action">
                  {templateKey === key
                    ? "Using this template"
                    : "Use this template"}
                </span>
              </button>
              <a href={t.precedent} target="_blank" rel="noreferrer">
                View original proposal <ExternalLink size={13} />
              </a>
            </div>
          );
        })}
      </div>
      <ProposalGuidePicker
        key={templateKey}
        cycle={cycle}
        templateKey={templateKey}
        onUse={(key, guide) => {
          onChange({
            proposalProgram: key,
            proposalGuides: { ...cycle.proposalGuides, [key]: guide },
          });
        }}
      />
      <div className="rewards-fields">
        <label>
          Proposal reward period
          <input
            value={proposalPeriod(cycle, templateKey)}
            onChange={(e) =>
              onChange({
                period: e.target.value,
                proposalPeriods: {
                  performance:
                    cycle.proposalPeriods?.performance || cycle.period,
                  merit: cycle.proposalPeriods?.merit || cycle.period,
                  [template.track]: e.target.value,
                },
              })
            }
          />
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
      <button className="button primary" onClick={() => onStep("call")}>
        Continue to members & calls
      </button>
    </section>
  );
}
