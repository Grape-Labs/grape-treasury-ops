"use client";
import { useState } from "react";
import { Copy, Download } from "lucide-react";
import { proposalIssues, type RewardCycle } from "@/lib/rewards";
import { batchTransfers, TRANSFER_STREAMS } from "@/lib/reward-transfers";
import {
  REWARD_TEMPLATES,
  proposalPeriod,
  streamProposal,
  streamProposalIssues,
  streamProposalTitle,
  streamPolicyNotes,
  templateForStream,
} from "@/lib/reward-proposals";
import { download } from "@/lib/treasury";

export default function RewardBatchTransfers({
  cycle,
  onChange,
}: {
  cycle: RewardCycle;
  onChange: (patch: Partial<RewardCycle>) => void;
}) {
  const [streamId, setStreamId] = useState<string>(TRANSFER_STREAMS[0].id);
  const [status, setStatus] = useState("");
  const stream = TRANSFER_STREAMS.find((s) => s.id === streamId)!;
  const blocked = proposalIssues(cycle).length > 0;
  const text = blocked ? "" : batchTransfers(cycle, stream.token, stream.scope);
  const count = text ? text.split("\n").length : 0;
  const templateKey = templateForStream(stream.id);
  const template = templateKey ? REWARD_TEMPLATES[templateKey] : null;
  const templateText = templateKey ? streamProposal(cycle, templateKey) : "";
  const templateIssues = templateKey
    ? streamProposalIssues(cycle, templateKey)
    : [];
  const policyNotes = templateKey ? streamPolicyNotes(cycle, templateKey) : [];
  const title = templateKey
    ? streamProposalTitle(cycle, templateKey)
    : `${cycle.title} — ${cycle.period} — ${stream.label}`;
  async function copy(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(success);
    } catch {
      setStatus(
        "Select the text above and copy it manually; clipboard access is unavailable.",
      );
    }
  }
  return (
    <section className="panel rewards-panel">
      <h2>Reward proposals & batch transfers / grants</h2>
      <p>
        Select GRIP Performance, GUBA Performance, GRAPE Merit or GUBA Merit.
        GUBA Performance uses one proposal covering USDC and SOL, with a
        separate batch list for each token. Combined lists add rewards for a
        token and have no historical proposal template.
      </p>
      <label>
        Reward program / payout stream
        <select
          value={streamId}
          onChange={(e) => {
            setStreamId(e.target.value);
            setStatus("");
          }}
        >
          <optgroup label="Individual reward streams">
            {TRANSFER_STREAMS.filter((s) => s.scope !== "combined").map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Combined token exports (custom)">
            {TRANSFER_STREAMS.filter((s) => s.scope === "combined").map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <h3>{stream.label}</h3>
      {template && templateKey && (
        <>
          <p>
            Template:{" "}
            <a href={template.precedent} target="_blank" rel="noreferrer">
              {template.precedentLabel} ↗
            </a>
          </p>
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
          <p>
            Proposal sections follow the precedent: Summary, Abstract,
            Methodology, Specifications, Recipient wallets, Vote options and
            References. All amounts come from this draft.
          </p>
        </>
      )}
      <label>
        Proposal title
        <input
          readOnly
          value={title}
          onFocus={(e) => e.currentTarget.select()}
        />
      </label>
      {blocked ? (
        <p>
          Resolve the proposal review items above to generate the recipient
          lists.
        </p>
      ) : (
        <>
          <p>
            {count} recipients · {stream.label} · No header or extra columns
          </p>
          <textarea
            className="rewards-batch-text"
            aria-label={`${stream.label} batch recipients`}
            readOnly
            rows={Math.min(16, Math.max(4, count))}
            value={text}
            placeholder="No recipients for this reward stream."
            onFocus={(e) => e.currentTarget.select()}
          />
          <div className="rewards-actions">
            <button
              className="button primary"
              disabled={!text}
              onClick={() =>
                void copy(text, `${stream.label} recipient list copied.`)
              }
            >
              <Copy size={16} /> Copy {stream.label} batch
            </button>
            <button
              className="button"
              disabled={!text}
              onClick={() =>
                download(
                  `grape-rewards-${cycle.period.replace(/[^a-zA-Z0-9-]+/g, "-").slice(0, 100)}-${stream.id}-batch.csv`,
                  text,
                  "text/csv",
                )
              }
            >
              <Download size={16} /> Download batch CSV
            </button>
            <button
              className="button"
              onClick={() => void copy(title, "Proposal title copied.")}
            >
              <Copy size={16} /> Copy proposal title
            </button>
          </div>
          <p>
            Paste the recipient list into governance.so’s batch field for{" "}
            {stream.token.toUpperCase()}. Each line contains only wallet,amount.
            Export either separate reward streams or the combined list for a
            token to avoid including the same rewards twice.
          </p>
        </>
      )}
      {template && templateKey && (
        <>
          <div className="rewards-actions">
            <button
              className="button"
              onClick={() =>
                download(
                  `${templateKey}-proposal-draft.md`,
                  templateText,
                  "text/markdown",
                )
              }
            >
              Download template draft
            </button>
            <button
              className="button primary"
              disabled={templateIssues.length > 0}
              onClick={() =>
                download(
                  `${templateKey}-${proposalPeriod(cycle, templateKey)
                    .replace(/[^a-zA-Z0-9-]+/g, "-")
                    .slice(0, 100)}-proposal.md`,
                  templateText,
                  "text/markdown",
                )
              }
            >
              <Download size={16} /> Export {template.label} proposal
            </button>
            <button
              className="button"
              disabled={templateIssues.length > 0}
              onClick={() =>
                void copy(templateText, `${template.label} proposal copied.`)
              }
            >
              <Copy size={16} /> Copy proposal text
            </button>
          </div>
          {templateIssues.length > 0 && (
            <ul>
              {templateIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
          <details>
            <summary>{template.label} proposal preview</summary>
            <pre className="rewards-preview">{templateText}</pre>
          </details>
        </>
      )}
      <p role="status">{status}</p>
    </section>
  );
}
