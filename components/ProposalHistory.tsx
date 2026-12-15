"use client";
import { useEffect, useState, type ReactNode } from "react";
import { governanceProposalUrl, type RecentProposalCheck, type RecentGrapeProposal } from "@/lib/governance-conflicts";
import HistoryWorksheets, { CheckpointEntry, type WorksheetActions } from "./HistoryWorksheets";
import HistoricalAwards from "./HistoricalAwards";
import { ProposalMarkdown } from "./GovernanceProposalPreview";
import RewardSheetImport from "./RewardSheetImport";
import { linkedWorkbooks } from "@/lib/reward-workbook-links";
import { filterHistory, historyDocument, historyProgram, withHistoryGuide } from "@/lib/proposal-history";
import { redactCheckpointLinks, GUIDE_PROGRAMS, validateProposalGuide, type GuideProgram, type ProposalGuide } from "@/lib/proposal-guides";
import { REWARD_TEMPLATES, proposalPeriod } from "@/lib/reward-proposals";
import type { LocalRewardDraft } from "@/lib/reward-collaboration";
import type { RewardCycle } from "@/lib/rewards";

type Props = WorksheetActions & {
  cycle: RewardCycle;
  drafts: LocalRewardDraft[];
  onImport: (cycle: RewardCycle) => boolean;
  onContinue: (draft: LocalRewardDraft, program: GuideProgram) => void;
  disabled: boolean;
  onUse: (program: GuideProgram, guide: ProposalGuide, newPeriod: boolean) => void;
};
const programs = GUIDE_PROGRAMS.map(key => <option key={key} value={key}>{REWARD_TEMPLATES[key].label}</option>);

export function HistoricalRewards({ cycle, guide, program, programField, disabled, onImport, recent, onStart, onVerify }: WorksheetActions & Pick<Props, "cycle" | "disabled" | "onImport"> & {
  guide: ProposalGuide;
  program: GuideProgram;
  programField?: ReactNode;
}) {
  const safe = redactCheckpointLinks(guide);
  const links = linkedWorkbooks(safe.body, safe.descriptionUrl);
  const importer = <RewardSheetImport programField={links.length ? programField : undefined} key={guide.id} current={cycle} program={program} linked={links} disabled={disabled}
    onImport={imported => onImport(withHistoryGuide(imported, program, safe))} />;
  return <>
    <HistoryWorksheets guide={guide} program={program} disabled={disabled} recent={recent} onVerify={onVerify} onStart={onStart} />
    <details className="reward-secondary-tools">
      <summary>{links.length ? "Load a workbook" : "Upload an Excel workbook"}{programField && " or change reward program"}</summary>
      {!links.length && programField}
      {!links.length &&
      <p>No Google Sheets link found. Use the complete GRIPv2 or GRIPv3 workbook.</p>}
      {importer}
    </details>
    <CheckpointEntry guide={guide} program={program} disabled={disabled} onVerify={onVerify} />
  </>;
}

function Reference({ row, cycle, disabled, onUse, onImport, recent, onVerify, onStart }: Props & { row: RecentGrapeProposal }) {
  const [guide, setGuide] = useState<ProposalGuide>();
  const [program, setProgram] = useState(historyProgram(row.title) ?? cycle.proposalProgram ?? "grip");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch("/api/rewards/proposal-guide", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: governanceProposalUrl(row.id) }), signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const value = validateProposalGuide((await response.json()).guide);
        if (!value.verified || value.id !== row.id || value.title !== row.title) throw Error();
        if (!controller.signal.aborted) setGuide(value);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    }
    void read();
    return () => controller.abort();
  }, [row, attempt]);
  if (failed) return <>
    <HistoryWorksheets guide={{ ...row, url: governanceProposalUrl(row.id), verified: false, loadedAt: "" }}
      program={program} disabled={disabled} recent={recent} onVerify={onVerify} onStart={onStart} />
    <p role="alert">Couldn’t verify this reference. <button className="button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Retry</button></p></>;
  if (!guide) return <p role="status">Reading proposal instructions and description…</p>;
  const period = proposalPeriod(cycle, program);
  return <div className="proposal-reference">
    <HistoricalAwards key={program} guide={guide} program={program} disabled={disabled} onStart={onStart} />
    <HistoricalRewards programField={
      <label className="history-program">Reward program<select value={program} onChange={event => setProgram(event.target.value as GuideProgram)}>{programs}</select></label>
    } recent={recent} onVerify={onVerify} onStart={onStart} cycle={cycle} guide={guide} program={program} disabled={disabled} onImport={onImport} />
    {guide.note && <p>{guide.note}</p>}
    {guide.body && <details className="reward-secondary-tools"><summary>Read proposal description</summary><ProposalMarkdown markdown={redactCheckpointLinks(guide).body ?? ""} /></details>}
    <details className="reward-secondary-tools">
    <summary>Use as a reference only</summary>
    <div className="rewards-actions">
      {period && <button className="button primary" disabled={disabled} onClick={() => onUse(program, guide, false)}>Use for {period}</button>}
      <button className={period ? "button" : "button primary"} disabled={disabled} onClick={() => onUse(program, guide, true)}>Start another period</button>
    </div>
    </details>
  </div>;
}

export default function ProposalHistory(props: Props) {
  const [history, setHistory] = useState<RecentProposalCheck>();
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [program, setProgram] = useState("");
  const [state, setState] = useState("");
  const [limit, setLimit] = useState(12);
  const [selected, setSelected] = useState("");
  function reset() { setSelected(""); setLimit(12); }
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch("/api/rewards/governance", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "history", refresh: refresh > 0 }), signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const result: RecentProposalCheck = await response.json();
        if (!Array.isArray(result.proposals)) throw Error();
        if (!controller.signal.aborted) setHistory(result);
      } catch { if (!controller.signal.aborted) setFailed(true); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void read();
    return () => controller.abort();
  }, [refresh]);
  const rows = history?.proposals ?? [];
  const matches = filterHistory(rows, query, program, state);
  return <div className="dao-history">
    <div className="rewards-section-title">
      <small role="status">{loading ? "Checking Grape DAO proposals…" : failed ? "History unavailable. Any displayed results are from the previous check." :
        history && `${matches.length} of ${rows.length} proposals · Checked ${new Date(history.checkedAt).toLocaleString()}`}</small>
      <button className="text-button" disabled={loading} onClick={() => { reset(); setLoading(true); setFailed(false); setRefresh(refresh + 1); }}>{failed ? "Retry" : "Refresh history"}</button>
    </div>
    {history && <>
      <div className="rewards-fields history-filters">
        <label>Search proposals<input type="search" placeholder="Title, period, address or Gist" value={query} onChange={e => { reset(); setQuery(e.target.value); }} /></label>
        <label>Program from title<select value={program} onChange={e => { reset(); setProgram(e.target.value); }}><option value="">All programs</option>{programs}</select></label>
        <label>On-chain status<select value={state} onChange={e => { reset(); setState(e.target.value); }}><option value="">All statuses</option>
          {[...new Set(rows.map(row => row.state))].sort().map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      <small>Newest first across Grape DAO governances. Proposal status alone doesn’t confirm payment.</small>
      {!matches.length && <p>No matching proposals.</p>}
      {matches.slice(0, limit).map(row => {
        const doc = historyDocument(row.descriptionUrl);
        const open = selected === row.id;
        return <article key={row.id}>
          <div className="rewards-section-title">
            <div><small>{row.state} · {row.createdAt ? new Date(row.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Date unavailable"} · <span title={row.id}>{row.id.slice(0, 5)}…{row.id.slice(-4)}</span></small>
              <a href={governanceProposalUrl(row.id)} target="_blank" rel="noopener noreferrer">{row.title} ↗</a></div>
            <div className="rewards-actions history-row-actions">
              {doc && <a href={doc.href} target="_blank" rel="noopener noreferrer">{doc.label} ↗</a>}
              <button className="button" aria-expanded={open} onClick={() => setSelected(open ? "" : row.id)}>{open ? "Close" : "View rewards"}</button>
            </div>
          </div>
          {props.drafts.map(draft => {
            const key = GUIDE_PROGRAMS.find(program => draft.cycle.proposalRecords?.[program]?.address === row.id);
            return key && <button className="text-button" key={draft.id} disabled={props.disabled} onClick={() => props.onContinue(draft, key)}>
              Open linked local draft · {proposalPeriod(draft.cycle, key)} · {new Date(draft.updatedAt).toLocaleString()}
            </button>;
          })}
          {open && <Reference {...props} row={row} />}
        </article>;
      })}
      {matches.length > limit && <button className="button" onClick={() => setLimit(limit + 12)}>Show older proposals</button>}
    </>}
  </div>;
}
