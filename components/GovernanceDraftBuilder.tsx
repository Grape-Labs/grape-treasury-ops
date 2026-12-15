"use client";
import GovernanceProposalPreview from "./GovernanceProposalPreview";
import { useEffect, useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  Copy,
  CheckCircle2,
  Circle,
  FileText,
  Wallet,
  LoaderCircle,
} from "lucide-react";
import { useWallet } from "./WalletProvider";
import { streamProposal, streamProposalTitle } from "@/lib/reward-proposals";
import type { RewardCycle } from "@/lib/rewards";
import { restorePreparedDraft } from "@/lib/prepared-draft";
import { MAX_DRAFT_SIGN_BATCH } from "@/lib/governance-draft";
import type { GovernanceDraftPlan } from "@/lib/governance-draft";
import { download } from "@/lib/treasury";
import { snapshotReferenceWarning } from "@/lib/reward-proposals";
import { currentProposalSnapshot } from "@/lib/proposal-snapshot";
import { assessProposalConflicts, proposalConflictTarget } from "@/lib/governance-conflicts";
import type { ProposalHistoryState } from "./useRecentProposalCheck";
const LAST = "grape-treasury-ops:last-governance-draft";
const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function toBase64(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value);
}
export default function GovernanceDraftBuilder({
  cycle,
  ready,
  publishedDocument,
  onDocumentChange,
  onProposalRecord,
  history,
}: {
  cycle: RewardCycle;
  ready: boolean;
  publishedDocument?: { url: string; text?: string; previewText?: string };
  onDocumentChange?: (url: string) => void;
  onProposalRecord?: (address: string, status: "draft" | "unverified") => void;
  history: ProposalHistoryState;
}) {
  const { account, signTransactions } = useWallet();
  const [url, setUrl] = useState(publishedDocument?.url ?? ""),
    [governance, setGovernance] = useState(""),
    [source, setSource] = useState("treasury");
  const program = cycle.proposalProgram ?? "grip";
  const worksheet = currentProposalSnapshot(cycle, program);
  const title = streamProposalTitle(cycle, program);
  const proposalText = streamProposal(cycle, program);
  const linkedText = url.trim() === publishedDocument?.url ? publishedDocument.previewText ?? publishedDocument.text : undefined;
  const localWarning = worksheet && linkedText !== undefined ? snapshotReferenceWarning(linkedText, worksheet) : "";
  const textWarning = publishedDocument?.text !== undefined && url.trim() === publishedDocument.url && publishedDocument.text !== proposalText
    ? "The proposal text changed after this Gist was uploaded. Review the differences." : "";
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (publishedDocument?.url) {
      setUrl(publishedDocument.url);
      setOpen(true);
    }
  }, [publishedDocument?.url]);
  const [prepared, setPrepared] = useState<{
    plan: GovernanceDraftPlan;
    ticket: string;
    documentWarning?: string;
  } | null>(null);
  const [pending, setPending] = useState(false),
    [preparing, setPreparing] = useState(false),
    [consent, setConsent] = useState(false),
    [message, setMessage] = useState("");
  const [progress, setProgress] = useState(0),
    [lastProposal, setLastProposal] = useState("");
  const [sourceInfo, setSourceInfo] = useState<{
    governance: string;
    nativeTreasury: string;
  } | null>(null);
  const [sourceError, setSourceError] = useState("");
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [reviewedMatches, setReviewedMatches] = useState(false);
  const target = proposalConflictTarget(cycle);
  const matches = history.check ? assessProposalConflicts(history.check, target) : [];
  const possible = matches.filter((match) => match.severity === "review");
  const blocked = matches.some((match) => match.severity === "blocking");
  const conflictBasis = JSON.stringify([target, matches.map((match) => [match.id, match.severity])]);
  useEffect(() => setReviewedMatches(false), [conflictBasis]);
  const alreadyStarted = !!prepared && (progress > 0 || history.check?.proposals.some((proposal) => proposal.id === prepared.plan.proposal) || cycle.proposalRecords?.[program]?.address === prepared.plan.proposal);
  const conflictNotReady = history.pending || !!history.error || !history.check || blocked || (possible.length > 0 && !reviewedMatches);
  useEffect(() => {
    const controller = new AbortController();
    setSourceInfo(null);
    setSourceError("");
    const timer = setTimeout(() => {
      fetch("/api/rewards/governance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "source",
          program: cycle.proposalProgram ?? "grip",
          governance,
        }),
        signal: controller.signal,
      })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok)
            throw Error(data.error ?? "Unable to resolve treasury wallet.");
          if (!controller.signal.aborted) setSourceInfo(data);
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setSourceError(
              error instanceof Error
                ? error.message
                : "Unable to resolve treasury wallet.",
            );
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cycle.proposalProgram, governance, account?.address, lookupAttempt]);
  const sourceAddress = sourceInfo
    ? source === "governance"
      ? sourceInfo.governance
      : sourceInfo.nativeTreasury
    : "";
  const active = useRef(true),
    generation = useRef(0);
  useEffect(() => {
    active.current = true;
    try {
      const stored = JSON.parse(localStorage.getItem(LAST) ?? "null");
      if (
        stored?.proposal &&
        /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(stored.proposal)
      )
        setLastProposal(stored.proposal);
    } catch {}
    return () => {
      active.current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => {
    generation.current++;
    let restored = null;
    if (account?.address) {
      try {
        restored = restorePreparedDraft(
          sessionStorage.getItem(`${LAST}:prepared:${account.address}:${program}`),
          account.address,
          JSON.stringify([cycle, url, governance, source]),
        );
      } catch {}
    }
    setPrepared(restored);
    setConsent(false);
    setProgress(0);
  }, [cycle, url, governance, source, account?.address]);
  async function request(body: unknown) {
    const response = await fetch("/api/rewards/governance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(body as Record<string, unknown>), cycle }),
    });
    const data = await response.json();
    if (data.recentProposals) history.accept(data.recentProposals);
    if (!response.ok)
      throw Error([
        data.error ?? "Unable to prepare governance draft.",
        ...(Array.isArray(data.programLogs) && data.programLogs.length ? ["Program logs:", ...data.programLogs] : []),
      ].join("\n"));
    return data;
  }
  async function prepare() {
    if (pending || !worksheet || conflictNotReady) return;
    const attempt = generation.current;
    setPreparing(true);
    setPending(true);
    setMessage("");
    try {
      const data = await request({
        action: "prepare",
        cycle,
        descriptionUrl: url,
        governance,
        source,
        reviewedConflicts: reviewedMatches ? possible.map((match) => match.id) : [],
      });
      if (!active.current || attempt !== generation.current) return;
      setPrepared(data);
      try {
        sessionStorage.setItem(`${LAST}:prepared:${account?.address}:${program}`, JSON.stringify({
          wallet: account?.address,
          basis: JSON.stringify([cycle, url, governance, source]),
          expires: Date.now() + 30 * 60_000,
          prepared: data,
        }));
      } catch {}
      setMessage(
        "Instructions prepared for review. GRAPE grants governance power; USDC and SOL transfer from the governance treasury. No transaction has been sent.",
      );
    } catch (error) {
      if (active.current && attempt === generation.current)
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to prepare instructions.",
        );
    } finally {
      if (active.current) {
        setPreparing(false);
        setPending(false);
      }
    }
  }
  async function create() {
    if (!prepared || !consent || !prepared.plan.canCreate || !account || (!alreadyStarted && (conflictNotReady || !worksheet || !ready || prepared.plan.proposalText !== proposalText))) return;
    const attempt = generation.current;
    setPending(true);
    setMessage("");
    const signatures: string[] = [];
    const persist = () => {
      setLastProposal(prepared.plan.proposal);
      try {
        localStorage.setItem(
          LAST,
          JSON.stringify({
            proposal: prepared.plan.proposal,
            signatures,
            createdAt: new Date().toISOString(),
          }),
        );
      } catch {}
    };
    try {
      let index = 0;
      while (index < prepared.plan.batches.length) {
        if (!active.current || attempt !== generation.current) return;
        setProgress(index);
        setMessage("Preparing the next signing batch…");
        const batch = await request({
          action: "buildBatch",
          ...prepared,
          index,
        });
        if (!active.current || attempt !== generation.current) return;
        if (typeof batch.documentWarning === "string")
          setPrepared(previous => previous && ({ ...previous, documentWarning: batch.documentWarning }));
        const steps = batch.steps.filter(
          (step: { skip: boolean }) => !step.skip,
        );
        if (steps.length) {
          setMessage(
            `Approve ${steps.length === 1 ? "this transaction" : `this batch of ${steps.length} transactions`} in your wallet. Signed transactions submit and confirm in order. Network fees, account rent and any required proposal deposit apply. No rewards execute.`,
          );
          const signed = await signTransactions(
            steps.map((step: { transaction: string }) =>
              fromBase64(step.transaction),
            ),
          );
          for (let offset = 0; offset < steps.length; offset++) {
            if (!active.current || attempt !== generation.current) return;
            const step = steps[offset];
            setProgress(step.index);
            setMessage(
              `Submitting draft transaction ${step.index + 1} of ${prepared.plan.batches.length} …`,
            );
            const sent = await request({
              action: "send",
              ticket: step.ticket,
              transaction: toBase64(signed[offset]),
              ...(step.index === 0 ? { plan: prepared.plan } : {}),
            });
            signatures.push(sent.signature);
            persist();
            if (!sent.confirmed)
              throw Error(
                sent.error ??
                  "Confirmation pending. Check governance.so before resuming.",
              );
          }
        } else persist();
        index = batch.nextIndex;
      }
      if (!active.current || attempt !== generation.current) return;
      await request({ action: "verify", ...prepared });
      try { sessionStorage.removeItem(`${LAST}:prepared:${account.address}:${program}`); } catch {}
      setProgress(prepared.plan.batches.length);
      setConsent(false);
      onProposalRecord?.(prepared.plan.proposal, "draft");
      setMessage(
        "Draft and reward instructions created. Voting has not started and no reward payments or grants have executed. Open governance.so to review and sign off when the DAO is ready.",
      );
    } catch (error) {
      if (signatures.length && active.current) onProposalRecord?.(prepared.plan.proposal, "unverified");
      if (active.current)
        setMessage(
          `${error instanceof Error ? error.message : "Draft creation stopped."} Confirmed steps are retained. You can resume this prepared draft or open it in governance.so. Preparation expires after 30 minutes.`,
        );
    } finally {
      if (active.current) setPending(false);
    }
  }
  const prepareBlockers = [
    ...(!account ? ["Connect your wallet to prepare the on-chain draft."] : []),
    ...(!ready ? ["Complete the reward proposal review."] : []),
    ...(history.pending ? ["Wait for the latest Grape proposal check."] : history.error || !history.check ? ["Refresh the recent-proposal check before preparing."] : blocked ? ["An existing proposal already covers this program and period. Open it above instead of creating a duplicate."] : possible.length > 0 && !reviewedMatches ? ["Review the possible duplicate proposals above and confirm they cover different rewards."] : []),
    ...(!worksheet ? ["First save the current worksheet to Arweave using Proposal worksheet above. Preparation will verify the archived file before building instructions."] : []),
    ...(!url.trim()
      ? [
          "Add the proposal description link: upload the prepared text to Gist above, or paste its published URL.",
        ]
      : []),
    ...(!sourceAddress
      ? [
          sourceError
            ? "Resolve the treasury address lookup before preparing."
            : "Wait for the treasury wallet address to load.",
        ]
      : []),
  ];
  const proposal = lastProposal;
  return (
    <details
      className="rewards-guide-source rewards-draft-builder"
      id={`reward-governance-draft-${program}`}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Create an on-chain proposal</summary>
      <div className="draft-setup">
        <header className="draft-setup-header">
          <p>
            Prepare the draft now. Voting and reward execution happen later in
            governance.
          </p>
          <span
            className={`draft-status ${!prepareBlockers.length ? "is-ready" : ""}`}
          >
            {!prepareBlockers.length ? (
              <CheckCircle2 size={15} />
            ) : (
              <Circle size={15} />
            )}{" "}
            {!prepareBlockers.length
              ? "Ready to prepare"
              : `${prepareBlockers.length} ${prepareBlockers.length === 1 ? "item" : "items"} remaining`}
          </span>
        </header>
        <details className="governance-preview-disclosure">
          <summary>Preview on governance.so</summary>
          <GovernanceProposalPreview
            title={title}
            markdown={publishedDocument?.previewText ?? publishedDocument?.text ?? proposalText}
            author={account?.address}
            documentUrl={url}
            source={publishedDocument?.previewText !== undefined ? "Loaded Gist content" : publishedDocument?.text !== undefined ? "Saved Gist content" : "Current draft text · linked document content not loaded"}
          />
        </details>
        <div className="draft-setup-grid">
          <section className="draft-setup-card">
            <div className="draft-card-heading">
              <span>1</span>
              <h4>Proposal preview</h4>
              {ready && <CheckCircle2 size={17} />}
            </div>
            <label>
              Proposal title
              <input readOnly value={title} />
            </label>
            <p className="draft-setup-hint">
              {ready
                ? "Reward review complete."
                : "Complete reward review before preparing the draft."}
            </p>
            <a
              className="text-button"
              href={`#reward-proposal-document-${program}`}
            >
              Edit proposal text ↑
            </a>
          </section>
          <section className="draft-setup-card">
            <div className="draft-card-heading">
              <span>2</span>
              <h4>Published description</h4>
              {url.trim() ? (
                <CheckCircle2 size={17} />
              ) : (
                <FileText size={17} />
              )}
            </div>
            <label>
              Description link (Gist or published proposal document)
              <input
                type="url"
                value={url}
                disabled={pending}
                onChange={(event) => setUrl(event.target.value)}
                onBlur={() => {
                  if (!url.trim()) { onDocumentChange?.(""); return; }
                  try {
                    const parsed = new URL(url.trim());
                    if (parsed.protocol === "https:" && !parsed.username && !parsed.password && url.trim() !== publishedDocument?.url) onDocumentChange?.(url.trim());
                  } catch {}
                }}
                placeholder="Upload the prepared text to Gist above, or paste its published link"
              />
            </label>
            {!url.trim() ? (
              <div className="draft-document-missing">
                <strong>Add the proposal description link</strong>
                <p>
                  Publish the reviewed text using the Gist section, or paste a
                  readable document URL above.
                </p>
                <a
                  className="button primary"
                  href={`#reward-proposal-gist-${program}`}
                >
                  Prepare / upload Gist ↑
                </a>
              </div>
            ) : (
              <div className="rewards-actions">
                <a
                  className="text-button"
                  href={`#reward-proposal-gist-${program}`}
                >
                  Prepare or replace Gist ↑
                </a>
              </div>
            )}
            <small>
              Use a readable proposal document, not an encrypted backup.
              Recipient addresses are public on-chain; keep Discord mappings in
              encrypted records.
            </small>
          </section>
          <section className="draft-setup-card draft-treasury-card">
            <div className="draft-card-heading">
              <span>3</span>
              <h4>Treasury & instructions</h4>
              {sourceAddress ? (
                <CheckCircle2 size={17} />
              ) : (
                <Wallet size={17} />
              )}
            </div>
            <p className="draft-setup-hint">
              {program === "grip" || program === "grapeMerit"
                ? "GRAPE grants governance power to recipients’ DAO deposits."
                : program === "gubaMerit"
                  ? "USDC rewards use treasury transfers."
                  : "USDC and SOL rewards use treasury transfers."}
            </p>
            <details>
              <summary>Advanced governance source settings</summary>
              <label>
                Governance account override (optional)
                <input
                  value={governance}
                  disabled={pending}
                  onChange={(event) => setGovernance(event.target.value)}
                  placeholder="Use the reviewed Grape proposal’s governance"
                />
              </label>
              <label>
                Reward source
                <select
                  value={source}
                  disabled={pending}
                  onChange={(event) => setSource(event.target.value)}
                >
                  <option value="treasury">Native governance treasury</option>
                  <option value="governance">
                    Governance account (token rewards only)
                    {sourceInfo ? ` · ${sourceInfo.governance}` : ""}
                  </option>
                </select>
              </label>
            </details>
            <label>
              Treasury wallet address
              <input
                readOnly
                value={sourceAddress}
                placeholder={
                  sourceError
                    ? "Treasury lookup unavailable"
                    : "Resolving treasury wallet…"
                }
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
            {sourceAddress && (
              <div className="rewards-actions">
                <button
                  className="button"
                  onClick={() =>
                    void navigator.clipboard.writeText(sourceAddress).then(
                      () => setMessage("Treasury wallet address copied."),
                      () =>
                        setMessage(
                          "Select the address above and copy it manually.",
                        ),
                    )
                  }
                >
                  <Copy size={15} />
                  Copy treasury address
                </button>
                <a
                  className="button"
                  href={`https://explorer.solana.com/address/${sourceAddress}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={15} />
                  View treasury wallet
                </a>
              </div>
            )}
            {sourceError && (
              <p role="status">
                {sourceError}{" "}
                <button
                  className="button"
                  onClick={() => setLookupAttempt((value) => value + 1)}
                >
                  Retry address lookup
                </button>
              </p>
            )}
          </section>
        </div>
        {possible.length > 0 && <label className="rewards-check"><input type="checkbox" checked={reviewedMatches} onChange={(event) => setReviewedMatches(event.target.checked)} />I reviewed the possible matches above and confirmed this proposal covers different rewards.</label>}
        {((prepared?.documentWarning ?? localWarning) || textWarning) && (
          <p role="status" className="rewards-issues">
            <strong>Gist warning</strong> · {(prepared?.documentWarning ?? localWarning) || textWarning}{" "}
            <a href={`#reward-proposal-gist-${program}`}>Review Gist</a> or continue with this proposal.
          </p>
        )}
        {prepareBlockers.length > 0 && (
          <div
            id={`prepare-blockers-${program}`}
            className="rewards-issues"
            role="status"
          >
            <strong>Complete the highlighted steps above</strong>
            {prepareBlockers.some(
              (reason) =>
                !reason.startsWith("Add the proposal description link"),
            ) && (
              <ul>
                {prepareBlockers
                  .filter(
                    (reason) =>
                      !reason.startsWith("Add the proposal description link"),
                  )
                  .map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
              </ul>
            )}
          </div>
        )}
        <div className="rewards-draft-prepare-row">
          <button
            className="button primary rewards-draft-action"
            disabled={pending || prepareBlockers.length > 0}
            aria-describedby={
              prepareBlockers.length ? `prepare-blockers-${program}` : undefined
            }
            title={prepareBlockers.join(" ")}
            onClick={() => void prepare()}
          >
            {preparing && <LoaderCircle size={18} className="draft-prepare-spinner spin" aria-hidden="true" />}
            {preparing ? "Preparing draft & instructions…" : "Prepare draft & instructions"}
          </button>
        </div>
        <p role="status" className="draft-prepare-footnote">
          {preparing
            ? "Checking the worksheet and proposal, then building instructions."
            : "Your wallet will ask you to sign after you review the prepared draft."}
        </p>
      </div>
      {prepared && (
        <>
          <p>
            <strong>{prepared.plan.title}</strong>
            <br />
            Governance: <code>{prepared.plan.governance}</code>
            <br />
            Treasury source: <code>{prepared.plan.treasury}</code>
            <br />
            Typically {1 + Math.ceil(Math.max(0, prepared.plan.batches.length - 1) / MAX_DRAFT_SIGN_BATCH)} wallet approval request(s)
            {" · "}
            {prepared.plan.groups.length} recipients
            {" · "}
            {prepared.plan.batches.length} on-chain transactions
            {" · "}execution delay {prepared.plan.holdUpSeconds} seconds.
            <br />
            Instructions are packed within transaction size limits. Transactions
            create the proposal first, then request batch approval for up to {MAX_DRAFT_SIGN_BATCH} instruction transactions at once.
            Each signed transaction is submitted and confirmed in order. Your wallet controls how it displays batch approval. If your wallet displays a security warning, close
            the request and stop; do not bypass it.
          </p>
          <details open>
            <summary>Recipient instruction preview</summary>
            <div className="rewards-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Recipient</th>
                    <th style={{ textAlign: "right" }}>Amount</th>
                    <th>Token</th>
                  </tr>
                </thead>
                <tbody>
                  {prepared.plan.groups.map((group, index) => (
                    <tr key={index}>
                      <td>
                        {group.delivery === "governance-power-grant"
                          ? "Grant governance power"
                          : "Transfer"}
                      </td>
                      <td>
                        <code>{group.recipient}</code>
                      </td>
                      <td
                        style={{
                          textAlign: "right",
                          fontVariantNumeric: "tabular-nums",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {group.amount
                          .split(".")
                          .map((part, index) =>
                            index === 0
                              ? part.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
                              : part,
                          )
                          .join(".")}
                      </td>
                      <td>{group.token.toUpperCase()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <button
            className="button"
            onClick={() =>
              download(
                "grape-governance-draft-instructions.json",
                JSON.stringify(prepared.plan, null, 2),
                "application/json",
              )
            }
          >
            <Download size={15} />
            Download prepared instructions
          </button>
          {prepared.plan.blockers.length > 0 && (
            <div className="rewards-issues">
              <strong>Direct creation unavailable</strong>
              <ul>
                {prepared.plan.blockers.map((blocker) => (
                  <li key={blocker}>{blocker}</li>
                ))}
              </ul>
              <p>
                The prepared instruction package is still available for review
                and use with governance.so.
              </p>
            </div>
          )}
          <label className="rewards-check">
            <input
              type="checkbox"
              disabled={pending || !prepared.plan.canCreate}
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            Create this public on-chain draft and store its reviewed
            instructions. My wallet pays network fees, account rent and any
            required proposal deposit. Do not start voting or execute rewards.
          </label>
          <div className="rewards-draft-prepare-row">
            <button
              className="button primary rewards-draft-action"
              disabled={
                pending ||
                !consent ||
                !prepared.plan.canCreate ||
                (!alreadyStarted && (conflictNotReady || !worksheet || !ready || prepared.plan.proposalText !== proposalText)) ||
                progress === prepared.plan.batches.length
              }
              onClick={() => void create()}
            >
              {pending
                ? `Creating draft ${progress + 1}/${prepared.plan.batches.length}…`
                : progress
                  ? "Resume draft creation"
                  : "Sign & create draft only"}
            </button>
          </div>
        </>
      )}
      {proposal && (
        <a
          className="button"
          target="_blank"
          rel="noreferrer"
          href={`https://www.governance.so/proposal/By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip/${proposal}`}
        >
          <ExternalLink size={15} />
          Open draft in governance.so
        </a>
      )}
      {message && <p role="status" className="governance-operation-message">{message}</p>}
      {history.error && <div className="rewards-actions">
        <button className="button" disabled={history.pending || pending} onClick={() => void history.refresh()}>{history.pending ? "Checking proposals…" : "Retry proposal check"}</button>
      </div>}
    </details>
  );
}
