"use client";
import { useEffect, useState } from "react";
import { ExternalLink, Link as LinkIcon } from "lucide-react";
import {
  REWARD_TEMPLATES,
  reviewedProposalGuide,
  selectedProposalGuide,
  type RewardTemplate,
} from "@/lib/reward-proposals";
import {
  parseProposalGuideUrl,
  suggestedGuideProgram,
  validateProposalGuide,
  redactCheckpointLinks,
  type ProposalGuide,
} from "@/lib/proposal-guides";
import { ASSETS } from "@/lib/grape-config";
import type { RewardCycle } from "@/lib/rewards";
export default function ProposalGuidePicker({
  cycle,
  templateKey,
  onUse,
}: {
  cycle: RewardCycle;
  templateKey: RewardTemplate;
  onUse: (key: RewardTemplate, guide: ProposalGuide) => void;
}) {
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ProposalGuide | null>(null);
  const [applyTo, setApplyTo] = useState<RewardTemplate>(templateKey);
  const selected = selectedProposalGuide(cycle, templateKey);
  const options = new Map<
    string,
    { key: RewardTemplate; guide: ProposalGuide }
  >();
  for (const key of Object.keys(REWARD_TEMPLATES) as RewardTemplate[]) {
    const guide = reviewedProposalGuide(key);
    options.set(`${key}:${guide.id}`, { key, guide });
  }
  for (const [key, guide] of Object.entries(cycle.proposalGuides ?? {}))
    if (guide)
      options.set(`${key}:${guide.id}`, { key: key as RewardTemplate, guide });
  useEffect(() => {
    if (selected.recipients !== undefined) return;
    const controller = new AbortController();
    setPending(true);
    setError("");
    fetch("/api/rewards/proposal-guide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: selected.url }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok)
          throw Error(payload.error ?? "Unable to load recipients.");
        if (!controller.signal.aborted)
          onUse(templateKey, redactCheckpointLinks(validateProposalGuide(payload.guide)));
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setError(
            error instanceof Error
              ? error.message
              : "Unable to load recipients.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
  }, [selected.id]);
  function recipients(guide: ProposalGuide) {
    return (
      <section className="rewards-guide-source">
        <h4>Original proposal recipients</h4>
        <p>
          Historical transfer instructions for this proposal. Current draft
          rewards are calculated separately.
        </p>
        {guide.recipientNote && <p>{guide.recipientNote}</p>}
        {guide.recipients !== undefined ? (
          guide.recipients.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Recipient wallet</th>
                    <th>Amount</th>
                    <th>Token / mint</th>
                    <th>Delivery</th>
                    <th>Vote option index</th>
                  </tr>
                </thead>
                <tbody>
                  {guide.recipients.map((r, index) => (
                    <tr key={index}>
                      <td>
                        <code>{r.wallet}</code>
                      </td>
                      <td>{r.amount}</td>
                      <td title={r.mint}>
                        {ASSETS.find((a) => a.mint === r.mint)?.symbol ??
                          r.mint}
                      </td>
                      <td>{r.delivery ?? "Transfer"}</td>
                      <td>{r.option}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No supported recipient transfers were found.</p>
          )
        ) : (
          <p>
            {pending
              ? "Loading recipient wallets and amounts…"
              : "Recipient wallets have not been loaded. Use Load proposal guide to retry."}
          </p>
        )}
      </section>
    );
  }
  async function load() {
    setError("");
    setPreview(null);
    let canonical: string;
    try {
      canonical = parseProposalGuideUrl(url || selected.url).url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid proposal link.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/rewards/proposal-guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: canonical }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw Error(payload.error ?? "Unable to load proposal.");
      const guide = redactCheckpointLinks(validateProposalGuide(payload.guide));
      setPreview(guide);
      setApplyTo(suggestedGuideProgram(guide.title) ?? templateKey);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to load this proposal. Try the reviewed dropdown.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="rewards-guide-picker">
      <h3>Choose a proposal to use as a guide</h3>
      <label>
        Select a reviewed or saved proposal
        <select
          value={`${templateKey}:${selected.id}`}
          disabled={pending}
          onChange={(e) => {
            const choice = options.get(e.target.value);
            if (choice) {
              onUse(choice.key, choice.guide);
              setUrl(choice.guide.url);
              setPreview(null);
              setError("");
            }
          }}
        >
          <optgroup label="Reviewed proposals and saved guides">
            {[...options.values()].map(({ key, guide }) => (
              <option key={`${key}:${guide.id}`} value={`${key}:${guide.id}`}>
                {guide.title} — {REWARD_TEMPLATES[key].label}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <form
        className="rewards-proposal-link-form"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <label>
          Or paste a governance.so proposal link
          <input
            type="url"
            required
            value={url || selected.url}
            onChange={(e) => {
              setUrl(e.target.value);
              setPreview(null);
              setError("");
            }}
            placeholder="https://www.governance.so/proposal/DAO_ADDRESS/PROPOSAL_ADDRESS"
            disabled={pending}
          />
        </label>
        <button className="button" disabled={pending}>
          <LinkIcon size={16} />{" "}
          {pending ? "Loading proposal…" : "Load proposal guide"}
        </button>
      </form>
      <p>
        Links must identify a Grape DAO proposal. The title, status and DAO
        ownership are checked on Solana. Gist and Arweave text sources can be
        previewed; other source hosts remain links.
      </p>
      {error && (
        <p className="rewards-issues" role="alert">
          {error}
        </p>
      )}
      {preview && (
        <div className="rewards-guide-source">
          <strong>{preview.title}</strong>
          <p>{preview.state} · Verified as a Grape DAO proposal</p>
          <label>
            Use as a guide for
            <select
              value={applyTo}
              onChange={(e) => setApplyTo(e.target.value as RewardTemplate)}
            >
              {(Object.keys(REWARD_TEMPLATES) as RewardTemplate[]).map(
                (key) => (
                  <option value={key} key={key}>
                    {REWARD_TEMPLATES[key].label}
                  </option>
                ),
              )}
            </select>
          </label>
          {recipients(preview)}
          {preview.note && <p>{preview.note}</p>}
          {preview.body && (
            <details open>
              <summary>Original proposal text — guide only</summary>
              <textarea
                readOnly
                rows={10}
                value={preview.body}
                aria-label="Loaded proposal guide text"
              />
            </details>
          )}
          <p>
            The source is a guide to compare while preparing the new proposal.
            Its recipients, amounts, levels and policies do not replace the
            current draft. The new proposal keeps the selected reward program’s
            structure and calculation rules.
          </p>
          <button
            className="button primary"
            onClick={() => {
              onUse(applyTo, preview);
              setPreview(null);
              setUrl("");
            }}
          >
            Use this proposal as guide
          </button>
        </div>
      )}
      <div className="rewards-selected-guide">
        <span className="small-badge">SELECTED GUIDE</span>
        <p>
          <strong>{selected.title}</strong>
          <br />
          {selected.state}
        </p>
        <a href={selected.url} target="_blank" rel="noreferrer">
          View selected proposal <ExternalLink size={13} />
        </a>
        {recipients(selected)}
        {selected.note && <p>{selected.note}</p>}
        {selected.body && (
          <details>
            <summary>Compare original guide text</summary>
            <textarea
              readOnly
              rows={12}
              value={selected.body}
              aria-label="Selected proposal guide text"
            />
          </details>
        )}
      </div>
    </section>
  );
}
