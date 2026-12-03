"use client";
import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { useWallet } from "./WalletProvider";
import type { RewardCycle } from "@/lib/rewards";
import type { GovernanceDraftPlan } from "@/lib/governance-draft";
import { download } from "@/lib/treasury";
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
}: {
  cycle: RewardCycle;
  ready: boolean;
}) {
  const { account, signTransaction } = useWallet();
  const [url, setUrl] = useState(""),
    [governance, setGovernance] = useState(""),
    [source, setSource] = useState("treasury");
  const [prepared, setPrepared] = useState<{
    plan: GovernanceDraftPlan;
    ticket: string;
  } | null>(null);
  const [pending, setPending] = useState(false),
    [consent, setConsent] = useState(false),
    [message, setMessage] = useState("");
  const [progress, setProgress] = useState(0),
    [lastProposal, setLastProposal] = useState("");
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
    setPrepared(null);
    setConsent(false);
    setProgress(0);
  }, [cycle, url, governance, source, account?.address]);
  async function request(body: unknown) {
    const response = await fetch("/api/rewards/governance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok)
      throw Error(data.error ?? "Unable to prepare governance draft.");
    return data;
  }
  async function prepare() {
    const attempt = generation.current;
    setPending(true);
    setMessage("");
    try {
      const data = await request({
        action: "prepare",
        cycle,
        descriptionUrl: url,
        governance,
        source,
      });
      if (!active.current || attempt !== generation.current) return;
      setPrepared(data);
      setMessage(
        "Instructions prepared for review. GRAPE grants governance power; USDC and SOL transfer from the governance treasury. No transaction has been sent.",
      );
    } catch (error) {
      if (active.current)
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to prepare instructions.",
        );
    } finally {
      if (active.current) setPending(false);
    }
  }
  async function create() {
    if (!prepared || !consent || !prepared.plan.canCreate || !account) return;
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
      for (let index = 0; index < prepared.plan.batches.length; index++) {
        if (!active.current || attempt !== generation.current) return;
        setProgress(index);
        setMessage(
          `Preparing draft step ${index + 1} of ${prepared.plan.batches.length}. Each wallet approval only creates the proposal or stores its instructions.`,
        );
        const step = await request({ action: "build", ...prepared, index });
        if (!active.current || attempt !== generation.current) return;
        if (step.skip) {
          persist();
          continue;
        }
        setMessage(
          `Review wallet approval ${index + 1} of ${prepared.plan.batches.length}. Estimated wallet debit from simulation: ${step.estimatedPayerDebitLamports ?? "unknown"} lamports; network fee quote: ${step.feeLamports ?? "unknown"} lamports. Account rent and any required proposal deposit apply.`,
        );
        const signed = await signTransaction(fromBase64(step.transaction));
        if (!active.current || attempt !== generation.current) return;
        const sent = await request({
          action: "send",
          ticket: step.ticket,
          transaction: toBase64(signed),
        });
        signatures.push(sent.signature);
        persist();
        if (!sent.confirmed)
          throw Error(
            sent.error ??
              "Confirmation pending. Check governance.so before resuming.",
          );
      }
      if (!active.current || attempt !== generation.current) return;
      await request({ action: "verify", ...prepared });
      setProgress(prepared.plan.batches.length);
      setConsent(false);
      setMessage(
        "Draft and reward instructions created. Voting has not started and no reward payments or grants have executed. Open governance.so to review and sign off when the DAO is ready.",
      );
    } catch (error) {
      if (active.current)
        setMessage(
          `${error instanceof Error ? error.message : "Draft creation stopped."} Confirmed steps are retained. You can resume this prepared draft or open it in governance.so. Preparation expires after 30 minutes.`,
        );
    } finally {
      if (active.current) setPending(false);
    }
  }
  const proposal = lastProposal;
  return (
    <details className="rewards-guide-source">
      <summary>Create proposal draft here (optional)</summary>
      <p>
        Prepare governance.so-compatible instructions: GRAPE → grant governance
        power to each recipient’s DAO deposit; USDC/SOL → treasury transfers.
        The reward actions execute only after governance approval.
      </p>
      <label>
        Published proposal description URL
        <input
          type="url"
          value={url}
          disabled={pending}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="Public proposal Markdown URL from Arweave or Gist"
        />
      </label>
      <small>
        Use the readable, reviewed proposal document URL, not an encrypted
        backup. Keep member/Discord mappings in encrypted records; instruction
        recipient addresses are public on-chain.
      </small>
      <details>
        <summary>Governance source settings</summary>
        <label>
          Governance account (optional)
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
            </option>
          </select>
        </label>
      </details>
      <button
        className="button"
        disabled={pending || !ready || !account || !url.trim()}
        onClick={() => void prepare()}
      >
        Prepare draft & instructions
      </button>
      {!ready && (
        <p>
          Complete proposal review first to prepare exact instruction amounts.
        </p>
      )}
      {prepared && (
        <>
          <p>
            <strong>{prepared.plan.title}</strong>
            <br />
            Governance: <code>{prepared.plan.governance}</code>
            <br />
            Treasury source: <code>{prepared.plan.treasury}</code>
            <br />
            {prepared.plan.groups.length} recipient actions ·{" "}
            {prepared.plan.batches.length} draft transactions to approve ·
            execution delay {prepared.plan.holdUpSeconds} seconds.
          </p>
          <details open>
            <summary>Recipient instruction preview</summary>
            <div className="rewards-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Recipient</th>
                    <th>Amount</th>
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
                      <td>{group.amount}</td>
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
          <button
            className="button primary"
            disabled={
              pending ||
              !consent ||
              !prepared.plan.canCreate ||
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
      {message && <p role="status">{message}</p>}
    </details>
  );
}
