"use client";
import { useRef, useState, type ReactNode } from "react";
import { Copy, Download } from "lucide-react";
import {
  proposalIssues,
  proposalReviewRows,
  type Amounts,
  type RewardCycle,
  type RewardStep,
} from "@/lib/rewards";
import {
  batchTransferPreview,
  type TransferScope,
} from "@/lib/reward-transfers";
import {
  REWARD_TEMPLATES,
  proposalPeriod,
  streamProposal,
  generatedStreamProposal,
  proposalEditBasis,
  proposalTextIsStale,
  streamProposalIssues,
  streamProposalTitle,
  streamPolicyNotes,
  type RewardTemplate,
} from "@/lib/reward-proposals";
import GovernanceDraftBuilder from "./GovernanceDraftBuilder";
import ProposalGistUpload from "./ProposalGistUpload";
import { download } from "@/lib/treasury";
import { useProposalWorksheet } from "./useProposalWorksheet";
import { useRecentProposalCheck } from "./useRecentProposalCheck";
import RecentGrapeProposals from "./RecentGrapeProposals";

const levelNumbers = new Map([[0, 0], [33, 1], [66, 2], [100, 3]]);

export default function RewardBatchTransfers({
  cycle,
  reviewSummary,
  onConfirm,
  onStep,
  onChange,
}: {
  cycle: RewardCycle;
  reviewSummary: ReactNode;
  onConfirm: (checked: boolean) => void;
  onChange: (patch: Partial<RewardCycle>) => void;
  onStep: (step: RewardStep) => void;
}) {
  const gistPanel = useRef<HTMLDetailsElement>(null);
  const templateKey = cycle.proposalProgram ?? "grip";
  const history = useRecentProposalCheck();
  const worksheet = useProposalWorksheet(cycle, templateKey, (ref) => onChange({ proposalSnapshots: { ...cycle.proposalSnapshots, [templateKey]: ref } }));
  const [combinedToken, setCombinedToken] = useState<keyof Amounts>("grape");
  const [status, setStatus] = useState("");
  const template = REWARD_TEMPLATES[templateKey];
  const issues = proposalIssues(cycle);
  const { pending: pendingRows } = proposalReviewRows(cycle, template);
  const templateIssues = streamProposalIssues(cycle, templateKey);
  const title = streamProposalTitle(cycle, templateKey);
  const proposalText = streamProposal(cycle, templateKey);
  const customText = cycle.proposalTextEdits?.[templateKey];
  const staleText = proposalTextIsStale(cycle, templateKey);
  function editProposal(text: string) {
    onChange({
      proposalTextEdits: {
        ...cycle.proposalTextEdits,
        [templateKey]: { text, basis: proposalEditBasis(cycle, templateKey) },
      },
    });
  }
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
    const blockers = custom ? issues : templateIssues;
    const text = batchTransferPreview(cycle, token, scope);
    const exportReady = !blockers.length;
    const count = text ? text.split("\n").length : 0;
    const symbol = token.toUpperCase();
    const label = custom
      ? `Combined ${symbol}`
      : `${template.label} · ${symbol}`;
    return (
      <section className="rewards-batch-card" key={`${scope}-${token}`}>
        <div className="rewards-section-title">
          <h4>
            {symbol}{" "}
            {token === "grape"
              ? "governance-power grants"
              : "transfer recipients"}
          </h4>
          <small>
            {count} {exportReady ? "wallets" : "calculated recipients · draft"}
          </small>
        </div>
        <label>
          {label} — wallet,amount
          {!exportReady && (
            <p className="muted">
              Draft preview below. Calculated amounts are available; copying,
              downloads and proposal creation unlock after review. Missing
              wallets are marked.
            </p>
          )}
          <textarea
            className="rewards-batch-text"
            aria-label={`${label} batch recipients`}
            readOnly
            rows={8}
            value={text}
            placeholder="No payable recipients for this token."
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
        <div className="rewards-actions">
          <button
            className="button primary"
            disabled={!text || !exportReady}
            onClick={() =>
              void copy(
                text,
                `${label} wallet,amount list copied. ${token === "grape" ? "Use Grant governance power in governance.so, not a token transfer." : `Use the ${symbol} batch transfer recipient field in governance.so.`}`,
              )
            }
          >
            <Copy size={16} /> Copy {symbol} wallet,amount
          </button>
          <button
            className="button"
            disabled={!text || !exportReady}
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
      <h2>Proposal & batches</h2>
      <section className="proposal-numbered-step">
      <h3>1. Review information</h3>
      <p>{title}</p>
      <RecentGrapeProposals cycle={cycle} history={history} />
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
        <section
          className="rewards-proposal-document"
          id={`reward-proposal-document-${templateKey}`}
        >
          <h4>Proposal text</h4>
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
              maxLength={200000}
              value={proposalText}
              onChange={(event) => editProposal(event.target.value)}
            />
          </label>
          <p>Edit the text if needed. Changes save automatically; recipient amounts stay the same.</p>
          {customText && (
            <div className="rewards-actions">
              <button
                className="button"
                onClick={() => {
                  const edits = { ...cycle.proposalTextEdits };
                  delete edits[templateKey];
                  onChange({ proposalTextEdits: edits });
                }}
              >
                Reset to generated text
              </button>
              {staleText && (
                <button
                  className="button"
                  onClick={() => editProposal(customText.text)}
                >
                  Keep edits for current figures
                </button>
              )}
            </div>
          )}
          {staleText && (
            <p className="rewards-issues">
              Reward inputs changed. Your text has been preserved. Compare the
              generated proposal below and update any figures before keeping
              these edits.
            </p>
          )}
          {customText && (
            <details>
              <summary>Compare current generated proposal</summary>
              <textarea
                readOnly
                rows={10}
                value={generatedStreamProposal(cycle, templateKey)}
                aria-label="Current generated proposal text"
              />
            </details>
          )}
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
        <details className="rewards-proposal-batches reward-secondary-tools">
          <summary>Recipient batches & exports</summary>

          <p>
            GRAPE lists are for Grant governance power in governance.so, not
            token transfers. USDC and SOL lists are for batch transfers. Choose
            the corresponding action and token there.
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
        </details>
      </div>
      <div id="proposal-review-summary">{reviewSummary}</div>
      {pendingRows.length > 0 && (
        <details id="proposal-pending" open>
          <summary>Review {pendingRows.length} payable contributions</summary>
          <div className="proposal-pending-list">
            <table>
              <thead><tr><th>Task</th><th>Member</th><th>Level</th></tr></thead>
              <tbody>{pendingRows.map(row => (
                <tr key={row.id}>
                  <td>{cycle.categories.find(task => task.id === row.category)?.name}</td>
                  <td>{cycle.members.find(member => member.id === row.member)?.name}</td>
                  <td>{levelNumbers.get(row.level) ?? row.level + "%"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="rewards-actions">
            <button className="button primary" onClick={() => {
              const reviewed = new Set(pendingRows);
              onChange({ contributions: cycle.contributions.map(row => reviewed.has(row) ? { ...row, reviewed: true } : row) });
            }}>I reviewed these {pendingRows.length} contributions</button>
            <button className="button" onClick={() => onStep("review")}>Edit levels</button>
          </div>
        </details>
      )}
      <label id="reward-policy-confirmation" className="rewards-check">
        <input type="checkbox" checked={cycle.policyConfirmed} onChange={(event) => onConfirm(event.target.checked)} />
        I reviewed the proposal, periods, recipient wallets, amounts, budgets and allocation rules.
      </label>
      </section>
      <section className="proposal-numbered-step">
      <h3>2. Upload snapshot & review Gist</h3>
      <section id="proposal-snapshot" className="proposal-worksheet-save" aria-label="Proposal worksheet snapshot">
        {worksheet.current ? (
          <p>✓ Snapshot saved · <a href={worksheet.current.url} target="_blank" rel="noopener noreferrer">{worksheet.current.period} · revision {worksheet.current.revision} ↗</a></p>
        ) : templateIssues.length ? (
          <a className="button primary" href={pendingRows.length ? "#proposal-pending" : !cycle.policyConfirmed ? "#reward-policy-confirmation" : "#proposal-review-summary"}>Finish review to upload ↑</a>
        ) : (
          <>
            {cycle.proposalSnapshots?.[templateKey] && <p role="status">Rewards changed. Upload the updated snapshot.</p>}
            <p>Arweave permanently publishes wallets, amounts, scores and budgets. Names, Discord IDs and notes stay private.</p>
            <p>Free uploads continue automatically. You’ll approve any cost first.</p>
          </>
        )}
        {worksheet.estimate && !worksheet.current && <p>{worksheet.estimate} · {(worksheet.prepared!.quote.bytes / 1024).toFixed(1)} KiB <button className="text-button" disabled={worksheet.pending} onClick={() => void worksheet.recheck()}>Recheck estimate</button>{worksheet.prepared!.quote.winc !== "0" && <a href="https://console.ar.io/topup" target="_blank" rel="noopener noreferrer"> · Manage Turbo credits ↗</a>}</p>}
        {!worksheet.current && !templateIssues.length && (
          <button className="button primary" disabled={worksheet.pending || worksheet.prepared?.quote.canUpload === false}
            onClick={async () => {
              const panel = gistPanel.current;
              const receipt = await worksheet.save();
              if (!receipt || !panel || panel !== gistPanel.current) return;
              panel.open = true;
              requestAnimationFrame(() => {
                panel.querySelector("summary")?.focus({ preventScroll: true });
                panel.scrollIntoView({ block: "center" });
              });
            }}>
            {worksheet.pending ? "Preparing upload…" : worksheet.prepared && worksheet.prepared.quote.winc !== "0" ? "Approve cost & upload snapshot" : "Upload snapshot & continue to Gist"}
          </button>
        )}
        {worksheet.message && <p role="status">{worksheet.message}</p>}
        {worksheet.prepared && <details><summary>Upload recovery</summary><button className="button" onClick={() => download("grape-public-worksheet-recovery.json", worksheet.recovery())}>Download prepared worksheet</button></details>}
      </section>
      <details ref={gistPanel} open={!!worksheet.current} key={`gist-${templateKey}`} className="reward-gist-section">
          <summary>{cycle.proposalDocuments?.[templateKey] ? "Update current Gist or load another" : "Save or load a Gist"}</summary>
          <ProposalGistUpload
            key={templateKey}
            cycle={cycle}
            program={templateKey}
            text={proposalText}
            reviewIssues={templateIssues}
            reviewTarget={pendingRows.length ? "proposal-pending" : !cycle.policyConfirmed ? "reward-policy-confirmation" : "proposal-review-summary"}
            document={cycle.proposalDocuments?.[templateKey]}
            ensureWorksheet={worksheet.ensure}
            worksheetPending={worksheet.pending}
            onPublished={(document) => onChange({ proposalDocuments: { ...cycle.proposalDocuments, [templateKey]: document } })}
          />
          </details>
      </section>
      <details className="reward-secondary-tools">
      <summary>Export tools & review issues</summary>
      {templateIssues.length > 0 && (
        <div className="rewards-issues" role="status">
          <strong>
            Rewards are populated — complete review to enable exports
          </strong>
          <ul>
            {templateIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
          <div className="rewards-actions">
            <button className="button" onClick={() => onStep("review")}>
              Review levels & work notes
            </button>
            <button className="button" onClick={() => onStep("call")}>
              Check member wallets
            </button>
            <button className="button" onClick={() => onStep("policy")}>
              Check pools & caps
            </button>
            <a className="button" href="#reward-policy-confirmation">
              Confirm proposal policy ↑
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
      </details>
      <section className="proposal-numbered-step">
      <h3>3. Review & create proposal</h3>
      <GovernanceDraftBuilder
        key={templateKey}
        cycle={cycle}
        ready={!templateIssues.length}
        history={history}
        publishedDocument={cycle.proposalDocuments?.[templateKey]}
        onProposalRecord={(address, status) => onChange({ proposalRecords: { ...cycle.proposalRecords, [templateKey]: { address, status, recordedAt: new Date().toISOString() } } })}
        onDocumentChange={(url) => {
          const documents = { ...cycle.proposalDocuments };
          if (url) documents[templateKey] = { url };
          else delete documents[templateKey];
          onChange({ proposalDocuments: documents });
        }}
      />
      </section>
    </section>
  );
}
