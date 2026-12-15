"use client";
import { useEffect, useState } from "react";
import { checkpointMatches, historySources, sameHistoryPeriod, type SharedEntry, type SnapshotLink } from "@/lib/history-sources";
import type { ProposalGuide, GuideProgram } from "@/lib/proposal-guides";
import { REWARD_TEMPLATES } from "@/lib/reward-proposals";
import type { ProposalSnapshotData } from "@/lib/proposal-snapshot";
import { publicPeriodSetup } from "@/lib/reward-comparison";
import type { RewardCycle } from "@/lib/rewards";

export type WorksheetActions = {
  recent: SharedEntry[];
  onVerify: (link: string, title: string, program: GuideProgram) => void;
  onStart: (cycle: RewardCycle, guide: ProposalGuide) => void;
};
type Props = WorksheetActions & { guide: ProposalGuide; program: GuideProgram; disabled: boolean };

function SignedWorksheet({ link, guide, program, disabled, onStart }: Props & { link: SnapshotLink }) {
  const [snapshot, setSnapshot] = useState<{ data: ProposalSnapshotData; revision: string }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch("/api/rewards/history?id=" + link.id, { signal: controller.signal });
        if (!response.ok) throw Error();
        const hash = response.headers.get("X-Worksheet-Hash");
        const revision = response.headers.get("X-Worksheet-Revision");
        if (!hash || !revision) throw Error();
        if (link.hash && link.hash !== hash) {
          if (!controller.signal.aborted) setError("Worksheet hash differs from the proposal description.");
          return;
        }
        const data: ProposalSnapshotData = await response.json();
        if (!controller.signal.aborted) setSnapshot({ data, revision });
      } catch {
        if (!controller.signal.aborted) setError("Couldn’t verify this public worksheet. Other sources are still available.");
      }
    }
    void read();
    return () => controller.abort();
  }, [link.id, link.hash, attempt]);
  if (error) return <p role="alert">{error} <button className="button" onClick={() => { setError(""); setSnapshot(undefined); setAttempt(attempt + 1); }}>Retry</button></p>;
  if (!snapshot) return <p role="status">Verifying linked worksheet…</p>;
  const { data, revision } = snapshot;
  const matches = data.program === program && sameHistoryPeriod(guide.title, data.period, program);
  return <section>
    <strong>Signed public worksheet · {REWARD_TEMPLATES[data.program].label} · {data.period} · r{revision}</strong>
    <p>{data.rows.filter(row => row.wallet).length} wallets · {data.tokens.map(t => t.distribution + " " + t.token.toUpperCase()).join(" · ")}</p>
    {!matches && <p role="alert">The program or period couldn’t be matched to the proposal. Check the original worksheet.</p>}
    <div className="rewards-actions">
      <a className="button" href={"/rewards/snapshot/" + link.id} target="_blank" rel="noopener noreferrer">View scores &amp; payouts ↗</a>
      {matches && <button className="button" disabled={disabled} onClick={() => {
        try { onStart(publicPeriodSetup(data), guide); }
        catch { setError("This worksheet can’t be reused as a setup. Review the public copy instead."); }
      }}>Start next period</button>}
    </div>
    <small>Public copies omit names and private notes. Starting another period resets scores.</small>
  </section>;
}

export default function HistoryWorksheets(props: Props) {
  const { guide, recent, program, onVerify, disabled } = props;
  const { snapshots, checkpoints } = historySources(guide, window.location.origin);
  const local = checkpointMatches(recent, guide, program, snapshots);
  const [index, setIndex] = useState(0);
  const link = snapshots[index] ?? snapshots[0];
  return <>
    {snapshots.length > 1 && <label>Linked public worksheet<select value={index} onChange={event => setIndex(Number(event.target.value))}>
      {snapshots.map(({ id }, i) => <option key={id} value={i}>{i + 1} · {id.slice(0, 10)}…</option>)}
    </select></label>}
    {link && <SignedWorksheet key={link.id + (link.hash ?? "")} {...props} link={link} />}
    {checkpoints.length > 0 && <div>
      <p role="alert">A private checkpoint link appears in this public description. Anyone with the full link can decrypt it. Permanent shares can’t be revoked.</p>
      {checkpoints.map((fragment, i) => <button key={i} className="button" disabled={disabled} onClick={() => onVerify(fragment, guide.title, program)}>Verify linked checkpoint {i + 1}</button>)}
    </div>}
    {local.length > 0 && <details className="reward-secondary-tools" open>
      <summary>Shared checkpoints in this browser ({local.length})</summary>
      {local.map(({entry, reason}) => <div key={entry.hash} className="reward-local-draft">
        <span>{reason} · {entry.periods?.[REWARD_TEMPLATES[program].track] || entry.period} · r{entry.revision} · {new Date(entry.createdAt).toLocaleDateString()} · {entry.hash.slice(0,8)}</span>
        <button className="button" disabled={disabled} onClick={() => onVerify(entry.url, guide.title, program)}>Verify checkpoint</button>
      </div>)}
    </details>}
  </>;
}

export function CheckpointEntry({ guide, program, disabled, onVerify }: Pick<Props, "guide" | "program" | "disabled" | "onVerify">) {
  return <details className="reward-secondary-tools history-checkpoint">
      <summary>Load a private checkpoint</summary>
      <form onSubmit={event => {
        event.preventDefault();
        const input = event.currentTarget.querySelector("input")!;
        const value = input.value.trim();
        if (!value) return;
        input.value = "";
        onVerify(value, guide.title, program);
      }}>
        <label>Full private link<input required type="password" autoComplete="off" placeholder="Paste the shared link" /></label>
        <button className="button" disabled={disabled}>Verify checkpoint</button>
      </form>
    </details>;
}
