"use client";
import { useEffect, useState } from "react";
import type { LocalRewardDraft } from "@/lib/reward-collaboration";
import { GUIDE_PROGRAMS, GUIDE_REALM } from "@/lib/proposal-guides";
import { REWARD_TEMPLATES, proposalPeriod, type RewardTemplate } from "@/lib/reward-proposals";
import { proposalSnapshotData, type ProposalSnapshotData } from "@/lib/proposal-snapshot";
import { compareRewards, publicPeriodSetup } from "@/lib/reward-comparison";
import type { proposalSnapshotHistory } from "@/lib/server/proposal-snapshot-history";
import type { RewardCycle } from "@/lib/rewards";

type Page = Awaited<ReturnType<typeof proposalSnapshotHistory>>;
type Revision = { id: string; label: string; draft?: LocalRewardDraft };
type Period = { program: RewardTemplate; period: string; revisions: Revision[] };

async function readRevision(item: Revision, program: RewardTemplate): Promise<ProposalSnapshotData> {
  if (item.draft) return proposalSnapshotData(item.draft.cycle, program);
  const response = await fetch("/api/rewards/history?id=" + encodeURIComponent(item.id));
  if (!response.ok) throw Error("Verification failed");
  return response.json();
}

function Compare({ record }: { record: Period }) {
  const [comparison, setComparison] = useState<ReturnType<typeof compareRewards>>();
  const [status, setStatus] = useState("");
  const busy = status === "Comparing…";
  return <form onSubmit={async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const [from, to] = ["From", "To"].map(name => record.revisions.find(item => item.id === form.get(name)));
    if (!from || !to || from === to) return setStatus("Choose two different versions.");
    setComparison(undefined);
    setStatus("Comparing…");
    try {
      const [before, after] = await Promise.all([readRevision(from, record.program), readRevision(to, record.program)]);
      setComparison(compareRewards(before, after));
      setStatus("");
    } catch { setStatus("Could not verify both versions. Retry comparison."); }
  }}>
    <div className="rewards-fields">
      {["From", "To"].map((name, i) => <label key={name}>{name}
        <select name={name} disabled={busy} defaultValue={record.revisions[1-i].id}
          onChange={() => { setComparison(undefined); setStatus(""); }}>
          {record.revisions.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>)}
    </div>
    <button className="button" disabled={busy}>Compare revisions</button>
    <span role="status">{status}</span>
    {comparison && <div>
      <p>{comparison.affected.length} recipient wallets with changed payouts</p>
      {comparison.totals.map(({token, distribution, current, delta}) =>
        <p key={token}>{token.toUpperCase()} · {distribution} → {current} ({delta > 0 ? "+" : ""}{delta})</p>)}
      {comparison.affected.length > 0 && <details><summary>Changed wallets</summary>
        {comparison.affected.map(wallet => <p key={wallet}>{wallet}</p>)}
      </details>}
      <details><summary>Scoring changes ({comparison.changes.length})</summary>
        {comparison.changes.map(({task,wallet,from,to}, index) =>
          <p key={index}>{task} · {wallet || "Anonymous scores"} · {from} → {to}</p>)}
      </details>
    </div>}
  </form>;
}

export default function RewardPeriods({ drafts, onContinue, onStart, disabled }: {
  drafts: LocalRewardDraft[];
  onContinue: (draft: LocalRewardDraft, program: RewardTemplate) => void;
  onStart: (cycle: RewardCycle) => void;
  disabled: boolean;
}) {
  const [starting, setStarting] = useState("");
  const [startError, setStartError] = useState("");
  const [entries, setEntries] = useState<Page["entries"]>([]);
  const [after, setAfter] = useState<string | null | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    setLoading(true);
    setError(false);
    try {
      const response = await fetch("/api/rewards/history" + (after ? "?after=" + encodeURIComponent(after) : ""));
      if (!response.ok) throw Error();
      const page: Page = await response.json();
      setEntries(old => [...old, ...page.entries.filter(item => !old.some(entry => entry.id === item.id))]);
      setAfter(page.next);
    } catch { setError(true); }
    finally { setLoading(false); }
  }
  const groups = new Map<string, Period>();
  function add(program: RewardTemplate, period: string, revision: Revision) {
    if (!period.trim()) return;
    const key = JSON.stringify([program, period]);
    const record = groups.get(key) ?? { program, period, revisions: [] as Revision[] };
    if (!record.revisions.some(item => item.id === revision.id)) record.revisions.push(revision);
    groups.set(key, record);
  }
  for (const draft of drafts) {
    const cycle = draft.cycle;
    for (const program of GUIDE_PROGRAMS) {
      const ref = cycle.proposalSnapshots?.[program];
      if ((cycle.proposalProgram ?? "grip") !== program && !ref && !cycle.proposalDocuments?.[program] && !cycle.proposalRecords?.[program]) continue;
      add(program, proposalPeriod(cycle, program), { id: "local:" + draft.id, draft, label: "Draft · " + new Date(draft.updatedAt).toLocaleString() + " · " + draft.id.slice(0,6) });
      if (ref) add(program, ref.period, { id: ref.archiveId, label: "Revision " + ref.revision + " · " + ref.archiveId.slice(0,8) });
    }
  }
  for (const { id, snapshot } of entries) {
    if (snapshot) add(snapshot.program, snapshot.period, { id, label: "Revision " + snapshot.revision + " · " + id.slice(0,8) });
  }
  useEffect(() => {
    void load();
    // Load only the first page when history opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div>
    {Array.from(groups, ([key, record]) => {
      const { period, program, revisions } = record;
      const local = revisions.filter(item => item.draft);
      const single = local.length === 1 ? local[0].draft : undefined;
      return <details key={key} className="reward-secondary-tools">
        <summary>{period} · {REWARD_TEMPLATES[program].label} · {local.length ? "Working draft" : "Published worksheet"}</summary>
        {!local.length && <p>Public copies carry only this program’s budgets, tasks, anonymous assignments and public wallets. Use a checkpoint for private names and notes.</p>}
        {revisions.map(item => {
          const draft = item.draft;
          if (!draft) return <p key={item.id}><a href={"/rewards/snapshot/" + item.id} target="_blank" rel="noopener noreferrer">View worksheet · {item.label} ↗</a>
            {!local.length && <button className="text-button" disabled={disabled || !!starting} onClick={async () => {
              setStarting(item.id);
              setStartError("");
              try {
                const data = await readRevision(item, program);
                if (data.program !== program || data.period !== period) throw Error();
                onStart(publicPeriodSetup(data));
              } catch { setStartError(item.id); }
              finally { setStarting(""); }
            }}>{starting === item.id ? "Checking snapshot…" : "Start next period"}</button>}
            {startError === item.id && <span role="alert">Could not load this setup. Retry or open a checkpoint.</span>}
          </p>;
          const doc = draft.cycle.proposalDocuments?.[program];
          const proposal = draft.cycle.proposalRecords?.[program];
          return <div key={item.id} className="reward-local-draft">
            <span>{item.label}</span>
            <button disabled={disabled} className={single ? "button primary" : "button"} onClick={() => onContinue(draft, program)}>Continue review</button>
            <button disabled={disabled} className="button" onClick={() => onStart({...draft.cycle, proposalProgram: program})}>Start next period</button>
            {doc && <a href={doc.url} target="_blank" rel="noopener noreferrer">{doc.url.startsWith("https://gist.github.com/") ? "Gist" : "Proposal document"} ↗</a>}
            {proposal && <a href={`https://www.governance.so/proposal/${GUIDE_REALM}/${proposal.address}`} target="_blank" rel="noopener noreferrer">Check governance status ↗</a>}
          </div>;
        })}
        {revisions.length > 1 && <Compare record={record} />}
      </details>;
    })}
    {loading && <p role="status">Checking signed snapshots…</p>}
    {error && <button className="button" onClick={load}>Retry public history</button>}
    {after && !loading && !error && <button className="button" onClick={load}>Older snapshots</button>}
    {entries.filter(item => !item.snapshot).map(item => <p key={item.id}><a href={"/rewards/snapshot/" + item.id}>Retry verification · {item.id.slice(0,8)}</a></p>)}
    {!groups.size && after === null && <p>No periods found. Start a period below.</p>}
  </div>;
}
