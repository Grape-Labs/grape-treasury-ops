"use client";
import { useState } from "react";
import { Copy, Download, ExternalLink, Check } from "lucide-react";
import {
  proposalIssues,
  type Amounts,
  type RewardCycle,
  type RewardStep,
} from "@/lib/rewards";
import { batchTransfers, type TransferScope } from "@/lib/reward-transfers";
import {
  REWARD_TEMPLATES,
  proposalPeriod,
  streamProposal,
  streamProposalIssues,
  streamProposalTitle,
  streamPolicyNotes,
  type RewardTemplate,
} from "@/lib/reward-proposals";
import ProposalGuidePicker from "./ProposalGuidePicker";
import { download } from "@/lib/treasury";

const TEMPLATE_DETAILS: Record<RewardTemplate, string> = {
  grip: "Performance awards paid in GRAPE",
  guba: "Performance awards paid in USDC, plus SOL incentives",
  grapeMerit: "Quarterly Merit awards paid in GRAPE",
  gubaMerit: "Quarterly Merit awards paid in USDC",
};
export default function RewardBatchTransfers({
  cycle,
  onChange,
  onStep,
}: {
  cycle: RewardCycle;
  onChange: (patch: Partial<RewardCycle>) => void;
  onStep: (step: RewardStep) => void;
}) {
  const [templateKey, setTemplateKey] = useState<RewardTemplate>("grip");
  const [combinedToken, setCombinedToken] = useState<keyof Amounts>("grape");
  const [status, setStatus] = useState("");
  const template = REWARD_TEMPLATES[templateKey];
  const issues = proposalIssues(cycle);
  const templateIssues = streamProposalIssues(cycle, templateKey);
  const title = streamProposalTitle(cycle, templateKey);
  const proposalText = streamProposal(cycle, templateKey);
  const policyNotes = streamPolicyNotes(cycle, templateKey);
  const slug = proposalPeriod(cycle, templateKey)
    .replace(/[^a-zA-Z0-9-]+/g, "-")
    .slice(0, 100);
  async function copy(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(success);
    } catch {
      setStatus(
        "Clipboard access is unavailable. Select the text in the box and copy it manually.",
      );
    }
  }
  function batchPanel(
    token: keyof Amounts,
    scope: TransferScope,
    custom = false,
  ) {
    const text = issues.length ? "" : batchTransfers(cycle, token, scope);
    const count = text ? text.split("\n").length : 0;
    const symbol = token.toUpperCase();
    const label = custom
      ? `Combined ${symbol}`
      : `${template.label} · ${symbol}`;
    return (
      <section className="rewards-batch-card" key={`${scope}-${token}`}>
        <div className="rewards-section-title">
          <h4>{symbol} recipients</h4>
          <small>{count} wallets</small>
        </div>
        <label>
          {label} — wallet,amount
          <textarea
            className="rewards-batch-text"
            aria-label={`${label} batch recipients`}
            readOnly
            rows={8}
            value={text}
            placeholder={
              issues.length
                ? "Complete the review items below to generate this recipient list."
                : "No payable recipients for this token."
            }
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
        <div className="rewards-actions">
          <button
            className="button primary"
            disabled={!text}
            onClick={() =>
              void copy(
                text,
                `${label} wallet,amount list copied. Paste it into the ${symbol} batch recipient field in governance.so.`,
              )
            }
          >
            <Copy size={16} /> Copy {symbol} wallet,amount
          </button>
          <button
            className="button"
            disabled={!text}
            onClick={() =>
              download(
                `grape-rewards-${slug}-${custom ? "combined" : templateKey}-${token}-batch.csv`,
                text,
                "text/csv",
              )
            }
          >
            <Download size={16} /> Download {symbol} CSV
          </button>
        </div>
        <small>
          No header, names or extra columns. Zero amounts are omitted.
        </small>
      </section>
    );
  }
  return (
    <section className="panel rewards-panel rewards-proposal-builder">
      <div className="eyebrow">PROPOSAL → RECIPIENT BATCH → GOVERNANCE.SO</div>
      <h2>1. Use a previous proposal as your template</h2>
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
                  setTemplateKey(key);
                  setStatus("");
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
          setTemplateKey(key);
          onChange({
            proposalGuides: { ...cycle.proposalGuides, [key]: guide },
          });
          setStatus(
            "Proposal guide selected. Current allocations are unchanged; review and confirm the draft policy before copying.",
          );
        }}
      />
      <div className="rewards-fields">
        <label>
          Proposal reward period
          <input
            value={proposalPeriod(cycle, templateKey)}
            onChange={(e) =>
              onChange({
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
      {policyNotes.length > 0 && (
        <div className="rewards-issues">
          <strong>Policy differences to review</strong>
          <ul>
            {policyNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="rewards-proposal-output-grid">
        <section className="rewards-proposal-document">
          <h3>2. Copy your proposal</h3>
          <p>
            Summary, methodology, pool allocations, recipient wallets, vote
            options and references for {template.label}.
          </p>
          <label>
            Proposal text
            <textarea
              className="rewards-batch-text rewards-proposal-text"
              aria-label={`${template.label} proposal text`}
              rows={16}
              readOnly
              value={proposalText}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <div className="rewards-actions">
            <button
              className="button primary"
              disabled={templateIssues.length > 0}
              onClick={() =>
                void copy(
                  proposalText,
                  `${template.label} proposal text copied.`,
                )
              }
            >
              <Copy size={16} /> Copy proposal text
            </button>
            <button
              className="button"
              disabled={templateIssues.length > 0}
              onClick={() =>
                download(
                  `${templateKey}-${slug}-proposal.md`,
                  proposalText,
                  "text/markdown",
                )
              }
            >
              <Download size={16} /> Export proposal
            </button>
            <button
              className="button"
              onClick={() =>
                download(
                  `${templateKey}-${slug}-proposal-draft.md`,
                  proposalText,
                  "text/markdown",
                )
              }
            >
              Download draft
            </button>
            <button
              className="button"
              onClick={() => void copy(title, "Proposal title copied.")}
            >
              Copy title
            </button>
          </div>
        </section>
        <section className="rewards-proposal-batches">
          <h3>3. Copy your batch instructions</h3>
          <p>
            These are the recipient wallet and amount lists you paste into
            governance.so’s batch transfers / grants recipient field. Choose the
            matching token there.
          </p>
          {templateKey === "guba" && (
            <p>
              <strong>One GUBA proposal, two token batches:</strong> copy the
              USDC list and SOL list separately.
            </p>
          )}
          {(template.tokens as readonly (keyof Amounts)[]).map((token) =>
            batchPanel(token, template.track),
          )}
          <p>Example format:</p>
          <pre className="rewards-batch-example">
            WALLET,AMOUNT{"\n"}WALLET2,AMOUNT
          </pre>
        </section>
      </div>
      {templateIssues.length > 0 && (
        <div className="rewards-issues" role="status">
          <strong>Complete these items to enable copying</strong>
          <ul>
            {templateIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
          <div className="rewards-actions">
            <button className="button" onClick={() => onStep("review")}>
              Review levels & evidence
            </button>
            <button className="button" onClick={() => onStep("call")}>
              Check member wallets
            </button>
            <button className="button" onClick={() => onStep("policy")}>
              Check pools & caps
            </button>
            <a className="button" href="#reward-policy-confirmation">
              Confirm proposal policy ↓
            </a>
          </div>
        </div>
      )}
      <details>
        <summary>Custom combined token exports</summary>
        <p>
          Combine Performance and Merit for a token. These lists do not use a
          historical proposal template. Use separate program batches or combined
          lists to avoid including the same rewards twice.
        </p>
        <label>
          Token
          <select
            value={combinedToken}
            onChange={(e) => {
              setCombinedToken(e.target.value as keyof Amounts);
              setStatus("");
            }}
          >
            <option value="grape">GRAPE</option>
            <option value="usdc">USDC</option>
            <option value="sol">SOL</option>
          </select>
        </label>
        {batchPanel(combinedToken, "combined", true)}
      </details>
      <p role="status" className="rewards-copy-status">
        {status}
      </p>
      <small>
        Before submission, compare governance.so’s decoded instructions and
        token totals with this proposal and these batches. Copying or exporting
        does not create or execute transactions.
      </small>
    </section>
  );
}
