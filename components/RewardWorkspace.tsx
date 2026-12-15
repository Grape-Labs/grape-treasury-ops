"use client";
import { captureIncomingCheckpoint, clearIncomingCheckpoint } from "@/lib/incoming-checkpoint";
import { useEffect, useRef, useState } from "react";
import { Share2, Copy, Download, FolderOpen, Plus, ChevronDown, History, FileSpreadsheet, FileJson, Link2, X } from "lucide-react";
import { useWallet } from "./WalletProvider";
import { freshCycle, type RewardCycle, type RewardStep } from "@/lib/rewards";
import { createRewardVersion, compareVersionCycles, CALCULATION_VERSION, type RewardVersion } from "@/lib/reward-versions";
import { encryptRewardVersion, type EncryptedRewardVersion } from "@/lib/reward-encryption";
import { encryptedArchiveQuote, publishEncryptedArchive, archiveErrorMessage, type EncryptedArchiveQuote } from "@/lib/reward-archive-upload";
import { CHECKPOINT_STORAGE, WORKSPACE_STORAGE, fetchSharedCheckpoint, checkpointLink, parseCheckpointLink, hasCheckpointLink, checkpointBasis, draftFingerprint, readLocalDrafts, retainWorkingDraft, type LocalRewardDraft, type CheckpointVerificationStage } from "@/lib/reward-collaboration";
import { compareRewards } from "@/lib/reward-comparison";
import { proposalSnapshotData } from "@/lib/proposal-snapshot";
import HistoricalAwards from "./HistoricalAwards";
import { ProposalMarkdown } from "./GovernanceProposalPreview";
import RewardBackupImport from "./RewardBackupImport";
import RewardSheetImport from "./RewardSheetImport";
import ProposalHistory from "./ProposalHistory";
import { sameHistoryPeriod, type SharedEntry } from "@/lib/history-sources";
import { withHistoryGuide } from "@/lib/proposal-history";
import { redactCheckpointLinks, type GuideProgram, type ProposalGuide } from "@/lib/proposal-guides";
import { importedSnapshotActive, rewardFormulaProfile } from "@/lib/reward-source";
import RewardPeriods from "./RewardPeriods";
import { changedTracks, currentRewardMonth, newPeriodWorksheet, rewardMonthValue, rewardMonthLabel, startRewardMonth } from "@/lib/reward-period";
import { download } from "@/lib/treasury";
import RewardPeriodHints from "./RewardPeriodHints";
import RewardVersions from "./RewardVersions";
import { shouldShowPeriodHints } from "@/lib/reward-period-hints";
import { REWARD_TEMPLATES, proposalAllocation, streamProposalTitle } from "@/lib/reward-proposals";

type Prepared = { version: RewardVersion; envelope: EncryptedRewardVersion; recoveryKey: string; basis: string; quote: EncryptedArchiveQuote };

function checkpointMetadata(cycle: RewardCycle) {
  const proposals = Object.fromEntries(Object.entries(cycle.proposalRecords ?? {}).map(([program, record]) => [program, record?.address]));
  const snapshots = Object.fromEntries(Object.entries(cycle.proposalSnapshots ?? {}).map(([program, ref]) => [program, ref?.archiveId]));
  return { periods: cycle.proposalPeriods, proposals, snapshots };
}
const imports = [
  ["excel", "Excel / Google Sheet", FileSpreadsheet],
  ["json", "JSON backup / Grape Manager", FileJson],
  ["load", "Shared checkpoint", Link2],
] as const;
type Panel = typeof imports[number][0] | "period" | "history" | "save" | null;

export default function RewardWorkspace({ cycle, step, onOpen, onCheckpoint, onReview, editPeriodRequest = 0 }: {
  onReview: () => void;
  cycle: RewardCycle; step: RewardStep; editPeriodRequest?: number;
  onOpen: (cycle: RewardCycle, step: RewardStep) => void;
  onCheckpoint: (cycle: RewardCycle) => void;
}) {
  const { account, signMessage } = useWallet();
  const storage = `${WORKSPACE_STORAGE}:${account?.address}`;
  const [drafts, setDrafts] = useState<LocalRewardDraft[]>([]);
  const [draftId, setDraftId] = useState("");
  const [periodsOpen, setPeriodsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [reference, setReference] = useState<ProposalGuide>();
  const periods = useRef<HTMLDetailsElement>(null);
  useEffect(() => { setPrivateSummary(undefined); setPrivateStatus(""); setPrivateDiff([]); }, [cycle.proposalProgram, storage]);
  const [privateSummary, setPrivateSummary] = useState<ReturnType<typeof compareRewards>>();
  const [privateDiff, setPrivateDiff] = useState<ReturnType<typeof compareVersionCycles>>([]);
  const [privateStatus, setPrivateStatus] = useState("");
  const [recent, setRecent] = useState<SharedEntry[]>([]);
  const [panel, setPanel] = useState<Panel>(() => captureIncomingCheckpoint() ? "load" : null);
  const [pending, setPending] = useState(false);
  const workspace = useRef<HTMLElement>(null);
  function togglePanel(next: Panel) {
    if (next !== panel) requestAnimationFrame(() => {
      const section = workspace.current?.querySelector<HTMLElement>(".reward-source-panel:not([hidden]), .reward-share-panel:not([hidden])");
      if (section && section.getBoundingClientRect().top + 240 > window.innerHeight) {
        section.scrollIntoView({ block: "start" });
      }
    });
    if (next === "load") setHistoryTarget(undefined);
    setPanel(panel === next ? null : next);
    setGuideOpen(false);
    if (periods.current) periods.current.open = false;
  }
  useEffect(() => {
    setPanel(current => current === "load" ? current : null);
  }, [step]);
  const [message, setMessage] = useState("");
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [paymentRequired, setPaymentRequired] = useState(false);
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<SharedEntry | null>(null);
  const [publishedBasis, setPublishedBasis] = useState("");
  const draftShares = useRef(new Map<string, { entry: SharedEntry; basis: string }>());
  const [linkInput, setLinkInput] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(() => captureIncomingCheckpoint() ? 1 : 0);
  const [historyTarget, setHistoryTarget] = useState<{ attempt: number; title: string; program: GuideProgram }>();
  const [verifiedStages, setVerifiedStages] = useState<CheckpointVerificationStage[]>([]);
  const [verificationError, setVerificationError] = useState("");
  const sharedStorage = `${CHECKPOINT_STORAGE}:${account?.address}`;
  const [incoming, setIncoming] = useState(() => captureIncomingCheckpoint());
  const [linkedWork, setLinkedWork] = useState(() => /checkpoint=|reward.*(?:grip|guba|merit)|performance|merit/i.test(window.location.hash));
  const [loaded, setLoaded] = useState<{ version: RewardVersion; cycle: RewardCycle; id: string } | null>(null);
  const [month, setMonth] = useState(() => rewardMonthValue(cycle.proposalPeriods?.performance || cycle.period));
  const [meritPeriod, setMeritPeriod] = useState(cycle.proposalPeriods?.merit || cycle.period);
  const [periodSource, setPeriodSource] = useState<RewardCycle | null>(null);

  const [periodChosen, setPeriodChosen] = useState(false);
  const periodEditor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!editPeriodRequest) return;
    setReference(undefined);
    setPeriodSource(null);
    setMonth(rewardMonthValue(current.current.cycle.proposalPeriods?.performance || current.current.cycle.period));
    setMeritPeriod(current.current.cycle.proposalPeriods?.merit || current.current.cycle.period);
    setPanel("period");
    requestAnimationFrame(() => { periodEditor.current?.scrollIntoView({ behavior: "smooth", block: "center" }); periodEditor.current?.focus(); });
  }, [editPeriodRequest]);
  const expected = useRef<string | undefined>(undefined);
  const mounted = useRef(true);
  const activeDraft = useRef(draftId); activeDraft.current = draftId;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const basis = checkpointBasis(cycle);
  const current = useRef({ cycle, step }); current.current = { cycle, step };

  useEffect(() => {
    try {
      setRecent([]);
      const saved = readLocalDrafts(localStorage.getItem(storage));
      const activeId = sessionStorage.getItem(`${storage}:active`);
      const active = saved.find((draft) => draft.id === activeId && draftFingerprint(draft.cycle) === draftFingerprint(current.current.cycle));
      setDrafts(saved);
      expected.current = active ? draftFingerprint(active.cycle) : undefined;
      setDraftId(active?.id ?? crypto.randomUUID());
      const links = JSON.parse(localStorage.getItem(sharedStorage) ?? "[]");
      if (Array.isArray(links)) setRecent(links.slice(0, 20).filter((entry) => {
        try { return parseCheckpointLink(entry.url).hash === entry.hash; } catch { return false; }
      }));
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to read local drafts. Existing storage was not replaced."); }
  }, [storage]);
  function persist(id = draftId, value = current.current.cycle, position = current.current.step) {
    if (!id) throw Error("Working drafts are not ready yet.");
    const next = retainWorkingDraft(readLocalDrafts(localStorage.getItem(storage)), id, value, position, expected.current);
    // Write first: failure must never replace a current draft during a handoff.
    localStorage.setItem(storage, JSON.stringify(next.drafts));
    sessionStorage.setItem(`${storage}:active`, next.id);
    expected.current = draftFingerprint(value);
    setDrafts(next.drafts);
    if (next.id !== draftId) setDraftId(next.id);
    if (next.periodChanged) setMessage(`Opened a separate ${value.proposalPeriods?.performance || value.period} working draft. The previous period's draft is unchanged.`);
    else if (next.conflict) setMessage("Another tab changed this draft. Your edits were kept as a separate working draft.");
    return next;
  }
  useEffect(() => {
    if (!draftId) return;
    const timer = setTimeout(() => {
      try { persist(); }
      catch (error) { setMessage(error instanceof Error ? error.message : "Local draft could not be saved. Download a backup."); }
    }, 300);
    // Local save only; no background publishing or network refresh.
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycle, step, draftId]);
  useEffect(() => { setPrepared(null); setConsent(false); }, [basis]);

  useEffect(() => {
    const receive = () => { const link = captureIncomingCheckpoint(); if (link) { setIncoming(link); setLoadAttempt((value) => value + 1); setPanel("load"); } };
    window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);
  useEffect(() => {
    if (!incoming || !loadAttempt) return;
    let cancelled = false;
    setPanel("load"); setPending(true); setLoaded(null); setMessage(""); setVerifiedStages([]); setVerificationError("");
    // Remove the bearer key from the address bar/history before any API request.
    if (hasCheckpointLink(window.location.hash)) history.replaceState(null, "", window.location.pathname + window.location.search);
    (async () => {
      try {
        const link = parseCheckpointLink(incoming);
        const checkpoint = await fetchSharedCheckpoint(link, fetch, (stage) => { if (!cancelled) setVerifiedStages((stages) => [...stages, stage]); });
        if (!cancelled) { setLoaded(checkpoint); setLinkInput(""); }
      } catch (error) { if (!cancelled) setVerificationError(error instanceof Error ? error.message : "Checkpoint could not be verified."); }
      finally { if (!cancelled) setPending(false); }
    })();
    return () => { cancelled = true; };
  }, [incoming, loadAttempt]);

  function openDraft(next: RewardCycle, position: RewardStep, id = crypto.randomUUID()) {
    try {
      const kept = persist();
      if (!kept.drafts.some((draft) => draft.id === id) && kept.drafts.length >= 20) throw Error("Remove an unused local draft before opening another. Your current draft is preserved.");
      const saved = retainWorkingDraft(kept.drafts, id, next, position);
      localStorage.setItem(storage, JSON.stringify(saved.drafts));
      sessionStorage.setItem(`${storage}:active`, saved.id);
      expected.current = draftFingerprint(next);
      const share = draftShares.current.get(saved.id);
      setDrafts(saved.drafts); setDraftId(saved.id); setLoaded(null); setPrepared(null); setConsent(false); setResult(share?.entry ?? null); setPublishedBasis(share?.basis ?? "");
      onOpen(next, position);
      setPeriodChosen(true);
      setPanel(null);
      setGuideOpen(false);
      setPeriodsOpen(false);
      if (periods.current) periods.current.open = false;
      setMessage(`Working on ${next.proposalPeriods?.performance || next.period || "the selected period"}.`);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Draft could not be opened safely.");
      return false;
    }
  }
  function verifyHistoryCheckpoint(link: string, title: string, program: GuideProgram) {
    setHistoryTarget({ attempt: loadAttempt + 1, title, program });
    setLinkInput("");
    setLoaded(null);
    setPanel("load");
    setVerifiedStages([]);
    setVerificationError("");
    if (link) {
      setIncoming(link);
      setLoadAttempt(value => value + 1);
    }
    requestAnimationFrame(() => document.getElementById("reward-file-panel")?.scrollIntoView({ block: "start" }));
  }
  function openHistoricalRewards(next: RewardCycle) {
    return openDraft(next, "review");
  }
  function continueDraft(draft: LocalRewardDraft, program: GuideProgram) {
    const value = draft.id === draftId ? cycle : draft.cycle;
    const switching = (value.proposalProgram ?? "grip") !== program;
    openDraft(switching ? { ...value, proposalProgram: program, policyConfirmed: false } : value, "review", switching ? undefined : draft.id);
  }
  function openVerifiedCheckpoint() {
    if (!loaded) return false;
    const id = crypto.randomUUID();
    const link = parseCheckpointLink(incoming);
    if (link.id !== loaded.id || link.hash !== loaded.version.hash) return false;
    if (!openDraft(loaded.cycle, loaded.version.manifest.resumeStep ?? "review", id)) return false;
    const entry: SharedEntry = {
      ...checkpointMetadata(loaded.cycle),
      url: checkpointLink(window.location.origin + window.location.pathname, link),
      period: loaded.cycle.proposalPeriods?.performance || loaded.cycle.period,
      revision: loaded.version.manifest.revision,
      hash: loaded.version.hash,
      cycleId: loaded.version.manifest.cycleId,
      createdAt: loaded.version.manifest.createdAt,
    };
    const basis = checkpointBasis(loaded.cycle);
    clearIncomingCheckpoint(incoming);
    draftShares.current.set(id, { entry, basis });
    setResult(entry); setPublishedBasis(basis);
    return true;
  }
  function newCycle() {
    const blank = freshCycle();
    const hasData = draftFingerprint(cycle) !== draftFingerprint(blank) || !!loaded;
    if (hasData && !window.confirm("Start a new worksheet? This clears the current data from your active worksheet and starts blank. Your previous worksheet will remain saved under Working draft. Choose Cancel to keep working here.")) return;
    if (!openDraft(blank, "template")) return;
    clearIncomingCheckpoint(incoming);
    setIncoming("");
    setLoadAttempt(0);
    setVerifiedStages([]);
    setVerificationError("");
    setPaymentRequired(false);
    setPublishedBasis("");
    setMonth("");
    setMeritPeriod("");
    setPanel(null);
    setLinkInput("");
    setLinkedWork(false);
    setPeriodChosen(false);
    setMessage("New blank worksheet started. Your previous work is saved under Working draft.");
  }
  function startPeriod(base = cycle, guide?: ProposalGuide) {
    setReference(guide && redactCheckpointLinks(guide));
    const source = rewardMonthValue(base.proposalPeriods?.performance || base.period);
    const date = new Date((source || currentRewardMonth()) + "-01T12:00:00Z");
    const quarter = /Q([1-4])\s+(\d{4})/i.exec(base.proposalPeriods?.merit || base.period);
    if (quarter && (base.proposalProgram === "grapeMerit" || base.proposalProgram === "gubaMerit")) {
      date.setUTCFullYear(Number(quarter[2]), Number(quarter[1]) * 3, 1);
    } else if (source) date.setUTCMonth(date.getUTCMonth() + 1);
    const suggested = date.toISOString().slice(0, 7);
    setMonth(suggested);
    setMeritPeriod(`Q${Math.ceil(Number(suggested.slice(5)) / 3)} ${suggested.slice(0, 4)}`);
    if (periods.current) periods.current.open = false;
    setPeriodSource(base);
    setPanel("period");
    requestAnimationFrame(() => { periodEditor.current?.focus(); periodEditor.current?.scrollIntoView({ block: "center" }); });
  }
  function openImported(next: RewardCycle) {
    return openDraft({ ...next, policyConfirmed: false }, "review");
  }
  async function prepareShare() {
    if (!account || (result && basis === publishedBasis)) return;
    setPending(true); setMessage(""); setResult(null); setConsent(false); setPaymentRequired(false);
    try {
      persist();
      const version = await createRewardVersion(cycle, account.address, "draft", signMessage, new Date().toISOString(), { working: true, step });
      const encrypted = await encryptRewardVersion(version, { compress: true });
      const quote = await encryptedArchiveQuote(encrypted.envelope, account.address, signMessage);
      setPrepared({ version, ...encrypted, basis, quote });
      setMessage("Worksheet prepared. Review the cost, then approve saving one encrypted file to Arweave.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Checkpoint could not be prepared."); }
    finally { setPending(false); }
  }
  async function publish() {
    if (!prepared || !account || !consent || (result && basis === publishedBasis) || prepared.basis !== basis || prepared.quote.canUpload === false || paymentRequired) return;
    setPending(true); setMessage("");
    try {
      // Keep a recoverable encrypted package/key before a possibly ambiguous upload.
      localStorage.setItem(`${storage}:pending-share:${draftId}`, JSON.stringify(prepared));
      const id = await publishEncryptedArchive(prepared.envelope, account.address, signMessage, prepared.quote.winc);
      const url = checkpointLink(window.location.origin + window.location.pathname, { id, key: prepared.recoveryKey, hash: prepared.version.hash });
      const manifest = prepared.version.manifest;
      const entry: SharedEntry = { ...checkpointMetadata(cycle), url, period: cycle.period || "Untitled period", revision: manifest.revision, cycleId: manifest.cycleId, hash: prepared.version.hash, createdAt: manifest.createdAt };
      setResult(entry);
      setPublishedBasis(prepared.basis);
      draftShares.current.set(draftId, { entry, basis: prepared.basis });
      const links = [entry, ...recent.filter((item) => item.hash !== entry.hash)].slice(0, 20);
      setRecent(links);
      let persisted = true;
      try { localStorage.setItem(sharedStorage, JSON.stringify(links)); localStorage.removeItem(`${storage}:pending-share:${draftId}`); } catch { persisted = false; }
      const unchanged = mounted.current && activeDraft.current === draftId && checkpointBasis(current.current.cycle) === prepared.basis;
      if (unchanged) {
        const savedCycle = { ...current.current.cycle, forkedFrom: JSON.parse(prepared.version.files["cycle.json"]).forkedFrom, versionLineage: { cycleId: manifest.cycleId, revision: manifest.revision, hash: prepared.version.hash, arweaveId: id, periodKey: manifest.periodKey } };
        const savedBasis = checkpointBasis(savedCycle);
        setPublishedBasis(savedBasis);
        draftShares.current.set(draftId, { entry, basis: savedBasis });
        onCheckpoint(savedCycle);
        setPrepared(null);
      }
      setConsent(false);
      setMessage(`Upload accepted. Copy the full link; gateway availability and permanent settlement can still be pending.${unchanged ? "" : " You edited the sheet while uploading; those newer edits are preserved and are not in this checkpoint."}${persisted ? "" : " Link could not be saved locally—copy it now."}`);
    } catch (error) { setConsent(false); setPaymentRequired((error as { status?: number; code?: string })?.status === 402 || (error as { code?: string })?.code === "ARCHIVE_PAYMENT_REQUIRED"); setMessage(archiveErrorMessage(error)); }
    finally { setPending(false); }
  }
  const monthLabel = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? rewardMonthLabel(month) : "";
  const reset = changedTracks(periodSource ?? cycle, month, meritPeriod);
  const fromAwards = reference?.awardSource !== undefined && periodSource !== null;
  const sourceTemplate = REWARD_TEMPLATES[periodSource?.proposalProgram ?? "grip"];
  const targetDrafts = drafts.filter(draft => !changedTracks(draft.cycle, month, meritPeriod).length &&
    (!periodSource || (draft.cycle.proposalProgram ?? "grip") === (periodSource.proposalProgram ?? "grip")));
  const savedGuide = cycle.proposalGuides?.[cycle.proposalProgram ?? "grip"];
  const activeGuide = savedGuide && redactCheckpointLinks(savedGuide);
  // Include handoffs explicitly opened this session without persisting received keys.
  const available = new Map(recent.map(entry => [entry.hash, entry]));
  for (const draft of drafts) {
    const share = draftShares.current.get(draft.id);
    if (share) available.set(share.entry.hash, share.entry);
  }
  const setup = step === "template";
  const invalidSnapshot = cycle.sheetImport?.mode === "snapshot" && !importedSnapshotActive(cycle);
  const disabled = pending || !draftId;
  const stagingFromHistory = panel === "period" && !!reference;
  const historyActions = { recent: [...available.values()], onVerify: verifyHistoryCheckpoint, onStart: startPeriod };
  const differences = loaded ? compareVersionCycles(cycle, loaded.cycle, { working: true }) : [];
  const sharedProgram = loaded?.cycle.proposalProgram ?? "grip";
  const sharedAllocation = loaded ? proposalAllocation(loaded.cycle, sharedProgram) : null;
  return (
    <section ref={workspace} className="panel rewards-panel reward-workspace" aria-label="Working drafts and sharing">
      <div className="rewards-section-title reward-workspace-toolbar">
        <label className="reward-draft-picker"><span className="reward-draft-label"><FolderOpen size={16} aria-hidden="true" /> Working draft</span>
          <span className="reward-draft-select">
          <select value={draftId} disabled={pending || !draftId} onChange={(event) => { const selected = drafts.find((draft) => draft.id === event.target.value); if (selected) openDraft(selected.cycle, selected.step, selected.id); }}>
            {draftId && !drafts.some((draft) => draft.id === draftId) && <option value={draftId}>{cycle.period || "Untitled period"} · current draft</option>}
            {drafts.map((draft) => <option key={draft.id} value={draft.id}>{draft.cycle.proposalPeriods?.[REWARD_TEMPLATES[draft.cycle.proposalProgram ?? "grip"].track] || draft.cycle.period || "Untitled period"} · {REWARD_TEMPLATES[draft.cycle.proposalProgram ?? "grip"].label} · {draft.cycle.versionLineage ? `r${draft.cycle.versionLineage.revision} base` : "local"} · {new Date(draft.updatedAt).toLocaleString()}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
          </span>
        </label>
        <div className="reward-workspace-actions" role="group" aria-label="Draft actions">
          <button className="button" disabled={disabled} aria-expanded={panel === "save"} onClick={() => togglePanel("save")}><Share2 size={16}/> Save &amp; share</button>
          {setup && cycle.period && !panel && <button className="button primary" disabled={disabled} onClick={onReview}>Review rewards</button>}
        </div>
      </div>
      {setup && <button type="button" className="dao-history-toggle" disabled={disabled}
        aria-expanded={panel === "history"} aria-controls="dao-proposals" onClick={() => togglePanel("history")}>
        <History size={22} aria-hidden="true" />
        <span><strong>Grape DAO proposal history</strong>
          <small>Review past rewards, load a worksheet or start a new period.</small>
        </span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>}
      {setup && (panel === "history" || stagingFromHistory) && <section id="dao-proposals" className="reward-source-panel" hidden={stagingFromHistory}>
        <ProposalHistory {...historyActions} onImport={openHistoricalRewards} cycle={cycle} drafts={drafts} onContinue={continueDraft} disabled={!draftId || pending} onUse={(program, guide, newPeriod) => {
          if (newPeriod) startPeriod({ ...cycle, proposalProgram: program }, guide);
          else try {
            const next = withHistoryGuide(cycle, program, guide);
            persist(draftId, next);
            onCheckpoint(next);
            setPanel(null);
            setMessage(`Saved a reference for ${REWARD_TEMPLATES[program].label}. Review the policy again before publishing.`);
          } catch { setMessage("Could not save this reference. Check local draft storage and try again."); }
        }} />
      </section>}
      {setup && <div className="reward-import-row" role="group" aria-label="Import rewards">
        <strong>Import</strong>
        {imports.map(([id, label, Icon]) => <button key={id} className="button" disabled={disabled}
          aria-expanded={panel === id} onClick={() => togglePanel(id)}><Icon size={16} aria-hidden="true"/>{label}</button>)}
      </div>}
      {setup && (panel === "excel" || panel === "json") && <section className="reward-source-panel">
        <div className="rewards-section-title">
          <h3>{panel === "excel" ? "Import a workbook" : "Restore a backup"}</h3>
          <button className="text-button" aria-label="Close panel" onClick={() => setPanel(null)}><X size={18}/></button>
        </div>
        {panel === "excel" && <RewardSheetImport current={cycle} disabled={disabled} onImport={next => openImported({
          ...next, proposalProgram: cycle.proposalProgram, proposalGuides: cycle.proposalGuides, proposalGistGuides: cycle.proposalGistGuides,
        })} />}
        {panel === "json" && <RewardBackupImport current={cycle} onImport={openImported} onCancel={() => setPanel(null)} />}
      </section>}
      {setup && !panel && cycle.sheetImport && <details className="reward-secondary-tools" open={invalidSnapshot}>
        <summary>Workbook details · {cycle.sheetImport.profile}</summary>
        <p>{cycle.sheetImport.source}</p>
        {invalidSnapshot ? <p role="alert">Calculation inputs changed. Export is blocked. Reimport the workbook to restore its payouts or enable level editing.</p>
          : <p>{cycle.sheetImport.mode === "snapshot"
            ? "Member payouts match the imported workbook. Correcting wallets or editing evidence keeps the allocations."
            : `Allocations use ${rewardFormulaProfile(cycle).toUpperCase()} rules. Reimport the workbook to restore original payouts.`}</p>}
      </details>}
      {!panel && activeGuide && <details className="reward-secondary-tools proposal-reference" onToggle={event => setGuideOpen(event.currentTarget.open)}>
          <summary>Worksheet reference · {activeGuide.title}</summary>
          <a href={activeGuide.url} target="_blank" rel="noopener noreferrer">Open proposal ↗</a>
          {activeGuide.descriptionUrl && <a href={activeGuide.descriptionUrl} target="_blank" rel="noopener noreferrer"> Open description ↗</a>}
          {guideOpen && <HistoricalAwards key={activeGuide.id + cycle.proposalProgram} guide={activeGuide} program={cycle.proposalProgram ?? "grip"} disabled={pending || !draftId} />}
          {guideOpen && activeGuide.body && <details><summary>Read proposal description</summary><ProposalMarkdown markdown={activeGuide.body} /></details>}
        </details>}
      {setup && !periodChosen && shouldShowPeriodHints(cycle, linkedWork || !!incoming) && <div hidden={!!panel}><RewardPeriodHints onChoose={(hint) => {
        const track = hint.program === "grip" || hint.program === "guba" ? "performance" : "merit";
        const saved = drafts.filter((draft) => (draft.cycle.proposalPeriods?.[track] || draft.cycle.period) === hint.period && (draft.cycle.proposalProgram ?? "grip") === hint.program);
        if (saved.length > 1) { setMessage(`Several ${hint.period} drafts exist. Choose the revision in Working draft.`); return; }
        if (saved[0]) { openDraft(saved[0].cycle, saved[0].step, saved[0].id); return; }
        const targetMonth = track === "performance" ? hint.month : rewardMonthValue(cycle.proposalPeriods?.performance || cycle.period) || hint.month;
        const next = newPeriodWorksheet(cycle, targetMonth, track === "merit" ? hint.period : cycle.proposalPeriods?.merit || `Q${Math.ceil(Number(targetMonth.slice(5)) / 3)} ${targetMonth.slice(0,4)}`);
        next.proposalProgram = hint.program;
        next.proposalPeriods = { performance: next.proposalPeriods!.performance, merit: track === "merit" ? hint.period : cycle.proposalPeriods?.merit || next.proposalPeriods!.merit };
        openDraft(next, "template");
      }} /></div>}
      {setup && !panel && <details ref={periods} onToggle={event => setPeriodsOpen(event.currentTarget.open)} className="reward-secondary-tools">
        <summary>Manage drafts &amp; compare revisions</summary>
        <p>Proposal title · {streamProposalTitle(cycle, cycle.proposalProgram ?? "grip")}</p>
        <div className="rewards-actions">
          <button className="button" disabled={disabled} onClick={newCycle}><Plus size={16}/> New blank worksheet</button>
          <button className="button" disabled={disabled} onClick={() => startPeriod()}>Start next period</button>
          <a href="/rewards/history" target="_blank" rel="noopener noreferrer">Public snapshot archive ↗</a>
        </div>
        {periodsOpen && <RewardPeriods drafts={drafts} disabled={!draftId || pending}
          onContinue={continueDraft}
          onStart={startPeriod} />}
      {recent.length > 1 && <details className="reward-secondary-tools">
        <summary>Compare private checkpoints</summary>
        <form onSubmit={async event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const [from, to] = ["From", "To"].map(name => recent.find(item => item.hash === form.get(name)));
          if (!from || !to || from === to) return setPrivateStatus("Choose two different checkpoints.");
          setPending(true);
          setPrivateStatus("Verifying both checkpoints…");
          setPrivateDiff([]);
          setPrivateSummary(undefined);
          try {
            const [before, after] = await Promise.all([from, to].map(item => fetchSharedCheckpoint(parseCheckpointLink(item.url))));
            const diff = compareVersionCycles(before.cycle, after.cycle, { working: true });
            const program = cycle.proposalProgram ?? "grip";
            const left = proposalSnapshotData(before.cycle, program);
            const right = proposalSnapshotData(after.cycle, program);
            if (left.period === right.period) setPrivateSummary(compareRewards(left, right));
            setPrivateDiff(diff);
            setPrivateStatus(`${diff.length} changes in private worksheets`);
          } catch { setPrivateStatus("Could not verify both checkpoints. Retry comparison."); }
          finally { setPending(false); }
        }}>
          <div className="rewards-fields">{["From", "To"].map((name, i) => <label key={name}>{name}
            <select disabled={pending} name={name} defaultValue={recent[1-i].hash} onChange={() => {setPrivateDiff([]); setPrivateSummary(undefined); setPrivateStatus("");}}>
              {recent.map(item => <option value={item.hash} key={item.hash}>{item.period} · r{item.revision} · {item.hash.slice(0,8)}</option>)}
            </select>
          </label>)}</div>
          <button disabled={pending} className="button">Compare privately</button>
          <p role="status">{privateStatus}</p>
          {privateSummary && <p>{privateSummary.affected.length} recipient wallets changed · {privateSummary.totals.map(({token, delta}) => `${delta > 0 ? "+" : ""}${delta} ${token.toUpperCase()}`).join(" · ")}</p>}
          <div className="reward-share-diff">{privateDiff.map(change => <div key={change.path}><strong>{change.path}</strong><pre>{change.before} → {change.after}</pre></div>)}</div>
        </form>
      </details>}
      {drafts.length > 1 && <details className="reward-secondary-tools"><summary>Remove saved drafts</summary>
        {drafts.filter((draft) => draft.id !== draftId).map((draft) => <div className="reward-local-draft" key={draft.id}><span>{draft.cycle.period || "Untitled period"} · {new Date(draft.updatedAt).toLocaleString()}</span><button className="text-button" onClick={() => { if (!window.confirm("Remove this local copy? Shared Arweave checkpoints are unaffected.")) return; try { const kept = readLocalDrafts(localStorage.getItem(storage)).filter((item) => item.id !== draft.id); localStorage.setItem(storage, JSON.stringify(kept)); setDrafts(kept); } catch { setMessage("Could not remove local draft."); } }}>Remove local copy</button></div>)}
      </details>}
      </details>}
      <div ref={periodEditor} tabIndex={-1} className="reward-period-editor">
      {panel === "period" && <form onSubmit={(event) => {
        event.preventDefault();
        try {
          const period = rewardMonthLabel(month);
          const matches = fromAwards ? [] : targetDrafts;
          const saved = matches.find((draft) => draft.id === draftId) ?? matches[0];
          if (matches.length > 1 && !matches.some((draft) => draft.id === draftId)) { setMessage(`There are ${matches.length} drafts for ${period}. Choose the revision you want in Working draft.`); return; }
          if (saved) openDraft(saved.id === draftId ? cycle : saved.cycle, saved.step, saved.id);
          else {
            const next = periodSource ? newPeriodWorksheet(periodSource, month, meritPeriod.trim()) : startRewardMonth(cycle, month);
            next.proposalPeriods = { performance: period, merit: meritPeriod.trim() };
            openDraft(reference ? withHistoryGuide(next, next.proposalProgram ?? "grip", reference) : next, fromAwards ? "review" : "template");
          }
        } catch (error) { setMessage(error instanceof Error ? error.message : "Choose a valid period."); }
      }}>
        <h3>{periodSource ? "Start a reward period" : "Choose the period to work on"}</h3>
        {fromAwards && <p>
          {periodSource.members.length} wallets from {reference.awardSource === "description" ? "the description" : "proposal instructions"} · {reference.title}.
          {" "}Suggested {sourceTemplate.track === "merit" ? "monthly" : "period"} budget · {sourceTemplate.tokens.map(token =>
            periodSource[sourceTemplate.track][token].toLocaleString(undefined, { maximumFractionDigits: 9 }) + " " + token.toUpperCase()).join(" · ")}.
          {" "}Review the budget and assign tasks before scoring.
          {targetDrafts.length > 0 && " A draft already exists for these dates. This creates a separate copy."}
        </p>}
        {!fromAwards && reference && periodSource && <p>{targetDrafts.length ? "Opening an existing draft keeps its references unchanged. Choose other dates to create a draft with this reference." : `Reference for ${REWARD_TEMPLATES[periodSource.proposalProgram ?? "grip"].label} · ${reference.title}`}</p>}
        {fromAwards ? null : targetDrafts.length ? <p>An existing worksheet matches these dates. Open it to continue.</p> : periodSource ? <>
          <p>Copy members, assignments and budgets from {periodSource.period || "the current setup"}. Review the budgets again before publishing.</p>
          <p>Performance · {reset.includes("performance") ? "Reset levels and notes" : "Keep levels and notes"} · Merit · {reset.includes("merit") ? "Reset levels and notes" : "Keep levels and notes"}</p>
          {periodSource.sheetImport?.mode === "snapshot" && <p>New worksheets recalculate payouts from levels using the workbook’s rules.</p>}
        </> : <p>Create a separate copy with existing levels for another period.</p>}
        <div className="rewards-fields">
          <label>Performance month<input type="month" required value={month} onChange={(event) => { setMonth(event.target.value); if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) { const matching = drafts.filter((draft) => (draft.cycle.proposalPeriods?.performance || draft.cycle.period) === rewardMonthLabel(event.target.value)); setMeritPeriod(matching.length === 1 ? (matching[0].cycle.proposalPeriods?.merit || matching[0].cycle.period) : `Q${Math.ceil(Number(event.target.value.slice(5)) / 3)} ${event.target.value.slice(0, 4)}`); } }} /></label>
          <label>Merit period<input required maxLength={100} value={meritPeriod} onChange={(event) => setMeritPeriod(event.target.value)} /></label>
        </div>
        <button className="button primary" disabled={pending || !draftId || !monthLabel || !meritPeriod.trim()}>{fromAwards ? "Create separate draft" : (targetDrafts.length ? "Open " : "Create ") + (monthLabel || "selected period")}</button>
        <button type="button" className="button" onClick={() => {
          if (!stagingFromHistory) return setPanel(null);
          setPanel("history");
          requestAnimationFrame(() => {
            const proposal = workspace.current?.querySelector<HTMLElement>("#dao-proposals .proposal-reference");
            proposal?.scrollIntoView({ block: "start" });
          });
        }}>{stagingFromHistory ? "Back to proposal" : "Cancel"}</button>
      </form>}
      </div>
      <div id="reward-file-panel" className="reward-share-panel" hidden={panel !== "save" && panel !== "load"}>
        <div className="rewards-section-title">
          <h3>{panel === "load" ? "Open a shared checkpoint" : `Save & share · ${cycle.proposalPeriods?.[REWARD_TEMPLATES[cycle.proposalProgram ?? "grip"].track] || cycle.period || "current draft"}`}</h3>
          <button className="text-button" aria-label="Close file panel" disabled={pending} onClick={() => setPanel(null)}><X size={18} /></button>
        </div>
        {panel === "save" && <>
        <button className="button" onClick={() => download("grape-current-draft.json", JSON.stringify(cycle, null, 2))}><Download size={16} /> Download JSON backup</button>
        <p>To share with another reviewer, save an encrypted checkpoint to Arweave. Your local draft saves automatically.</p>
        {!(result && basis === publishedBasis) && !prepared && <button className="button primary" disabled={pending || !account || !draftId} onClick={() => void prepareShare()}>{pending ? "Preparing…" : "Check cost to share"}</button>}
        {prepared && !(result && basis === publishedBasis) && <div>
          <p>Revision {prepared.version.manifest.revision} · {cycle.period || "Untitled period"} · {(prepared.quote.bytes / 1024).toFixed(1)} KiB {prepared.envelope.schema === 2 ? "(compressed & encrypted)" : ""} · {prepared.quote.freeEligible || BigInt(prepared.quote.winc) === 0n ? "Estimated upload: free" : prepared.quote.freeEligible === undefined ? "Free upload allowance not verified" : "Paid upload — Turbo credits required"}</p>
          {!prepared.quote.freeEligible && <details><summary>Upload credit details</summary><p>Quoted price: {BigInt(prepared.quote.winc).toLocaleString()} winc. Available: {prepared.quote.balanceWinc === undefined ? "Could not check" : `${BigInt(prepared.quote.balanceWinc).toLocaleString()} winc`}. {prepared.quote.freeEligible === undefined ? "Free allowance could not be verified; the service determines eligibility." : "This item exceeds the current free size or remaining allowance."}</p></details>}
          {(prepared.quote.canUpload === false || paymentRequired) && <p role="alert">Upload payment is required. Add credits to <code>{account?.address}</code>, then recheck below. Local edits and the prepared checkpoint are preserved.</p>}
          <div className="rewards-actions">{(!prepared.quote.freeEligible || paymentRequired) && <a className="button" href="https://console.ar.io/topup" target="_blank" rel="noopener noreferrer">Manage Turbo credits ↗</a>}<button className="button" disabled={pending} onClick={async () => { if (!account) return; setPending(true); try { const quote = await encryptedArchiveQuote(prepared.envelope, account.address, signMessage); setPrepared({ ...prepared, quote }); setPaymentRequired(false); setConsent(false); setMessage("Upload quote refreshed. Review it before publishing."); } catch { setMessage("Could not recheck upload price and allowance. Your checkpoint is unchanged."); } finally { setPending(false); } }}>Recheck price & allowance</button></div>
          <label className="rewards-check"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />Store this encrypted checkpoint permanently. Anyone with the full link can read it; the link cannot be revoked. Uploads may require Turbo credits. This is not a public proposal description.</label>
          <button className="button primary" disabled={pending || !consent || prepared.basis !== basis || !!result || prepared.quote.canUpload === false || paymentRequired} onClick={() => void publish()}>Approve cost & save to Arweave</button>
          <button className="button" onClick={() => download("grape-checkpoint-recovery.json", JSON.stringify(prepared, null, 2))}>Download checkpoint recovery</button>
        </div>}
        {result && basis === publishedBasis && <div className="reward-share-result"><p>{result.period} · revision {result.revision} · {new Date(result.createdAt).toLocaleString()}{basis !== publishedBasis ? " · The working sheet has newer changes—create another checkpoint to share them." : ""}</p><label>Share link<input readOnly value={result.url} onFocus={(event) => event.currentTarget.select()} /></label><button className="button primary" onClick={() => void navigator.clipboard.writeText(result.url).then(() => setMessage("Checkpoint link copied."), () => setMessage("Select the link and copy it manually."))}><Copy size={16} /> {basis === publishedBasis ? "Copy existing share link" : "Copy earlier checkpoint link"}</button></div>}
        {result && basis === publishedBasis && <button className="button" disabled={pending} onClick={() => { setIncoming(result.url); setLoadAttempt((value) => value + 1); }}>Verify saved worksheet</button>}
        </>}
        {panel === "load" && <>
        {historyTarget?.attempt === loadAttempt + 1 && <p>Compare with {historyTarget.title}</p>}
        <form className="reward-link-form" onSubmit={(event) => {
          event.preventDefault();
          setIncoming(linkInput.trim());
          setLoadAttempt(value => value + 1);
        }}>
          <label>Full private link<input type="password" autoComplete="off" disabled={pending} value={linkInput} onChange={(event) => { setLinkInput(event.target.value); setLoaded(null); setVerifiedStages([]); setVerificationError(""); }} placeholder="Paste the link from your reviewer" required /></label>
          <button className={loaded ? "button" : "button primary"} disabled={pending || !linkInput.trim()}>{pending ? "Verifying…" : "Verify checkpoint"}</button>
        </form>
        {verificationError && incoming && !linkInput && <button className="button" disabled={pending} onClick={() => setLoadAttempt(value => value + 1)}>Retry verification</button>}
        {!loaded && (verifiedStages.length > 0 || verificationError) && <div className="reward-checkpoint-preview" role="status">
          <strong>{pending ? "Verifying checkpoint…" : "Verification stopped"}</strong>
          {verifiedStages.length > 0 && <ul>{verifiedStages.map((stage) => <li key={stage}>{stage}: passed</li>)}</ul>}
          {verificationError && <p role="alert">{verificationError}</p>}

        </div>}
        {loaded && <div className="reward-checkpoint-preview">
          <h3>Verified checkpoint · revision {loaded.version.manifest.revision}</h3>
          <h4>{streamProposalTitle(loaded.cycle, sharedProgram)}</h4>
          {historyTarget?.attempt === loadAttempt && <p>
            Comparing with {historyTarget.title}. {historyTarget.program !== sharedProgram ||
              !sameHistoryPeriod(historyTarget.title, loaded.cycle.proposalPeriods?.[REWARD_TEMPLATES[historyTarget.program].track] || loaded.cycle.period, historyTarget.program)
              ? <strong role="alert">Program or period differs or couldn’t be confirmed. Check the worksheet before opening.</strong>
              : "The program and period match. Check the author and revision before opening."}
          </p>}
          <p>Performance: {loaded.cycle.proposalPeriods?.performance || loaded.cycle.period} · Merit: {loaded.cycle.proposalPeriods?.merit || loaded.cycle.period} · {loaded.cycle.members.length} members · {loaded.cycle.contributions.length} contribution rows</p>
          <p>Signed by <code>{loaded.version.manifest.author}</code> · Author-declared time: {new Date(loaded.version.manifest.createdAt).toLocaleString()}</p>
          {sharedAllocation && <details><summary>Recipient wallets & rewards · {sharedAllocation.recipients.length}</summary>
            <div className="reward-share-diff"><table><thead><tr><th>Wallet</th>{sharedAllocation.selectedTokens.map((token) => <th key={token}>{token.toUpperCase()}</th>)}</tr></thead><tbody>
              {sharedAllocation.recipients.map((recipient) => <tr key={recipient.member.id}><td><code>{recipient.member.wallet}</code></td>{sharedAllocation.selectedTokens.map((token) => <td key={token}>{recipient.amounts[token]}</td>)}</tr>)}
            </tbody></table></div>
          </details>}
          {Object.entries(loaded.cycle.proposalRecords ?? {}).map(([program, record]) => record && <p key={program}>{program}: <a href={`https://www.governance.so/proposal/By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip/${record.address}`} target="_blank" rel="noopener noreferrer">Open recorded proposal ↗</a> · {record.status} at recording (verify live status in governance.so)</p>)}
          <details><summary>Verification &amp; revision history</summary>
          <p>Decrypted locally. Signature and hashes verified. This does not confirm permanent settlement or DAO approval.</p>
          {loaded.version.manifest.parent && <p>Continues revision {loaded.version.manifest.parent.revision} · parent hash <code>{loaded.version.manifest.parent.hash}</code>. Other revisions with this same parent are parallel branches.</p>}
          {loaded.cycle.forkedFrom && <p>Started from another period/cycle: <code>{loaded.cycle.forkedFrom.cycleId}</code> revision {loaded.cycle.forkedFrom.revision}.</p>}
          <p>Cycle <code>{loaded.version.manifest.cycleId}</code> · SHA-256 <code>{loaded.version.hash}</code></p></details>
          {loaded.version.manifest.calculationVersion !== CALCULATION_VERSION && <p role="alert">This checkpoint uses another calculation release. It remains verifiable, but review recalculated figures before proposing.</p>}
          <p>{differences.length} changed fields compared with this working draft. Opening preserves the current draft and resets proposal confirmation for review.</p>
          <details><summary>Compare changes</summary><div className="reward-share-diff">{differences.map((change) => <div key={change.path}><strong>{change.path}</strong><pre>{change.before} → {change.after}</pre></div>)}</div></details>
          <button className="button primary" disabled={pending} onClick={openVerifiedCheckpoint}>Open as new working draft · {loaded.cycle.proposalPeriods?.performance || loaded.cycle.period || "this period"}</button>
        </div>}
        {recent.length > 0 && <details className="reward-secondary-tools"><summary>Recent shared checkpoints (this browser)</summary>{recent.map((entry) => <div className="reward-local-draft" key={entry.hash}><span>{entry.period} · r{entry.revision} · {new Date(entry.createdAt).toLocaleString()} · {entry.hash.slice(0, 10)}</span><button className="text-button" onClick={() => { setIncoming(entry.url); setLoadAttempt((value) => value + 1); }}>Verify checkpoint</button><button className="text-button" onClick={() => void navigator.clipboard.writeText(entry.url).then(() => setMessage("Link copied."), () => setMessage("Clipboard unavailable; open the checkpoint to continue."))}>Copy link</button></div>)}</details>}
        </>}
        <div hidden={panel !== "save"}>
          <RewardVersions
            cycle={cycle}
            onRestore={(next) => {
              if (!mounted.current || activeDraft.current !== draftId) return false;
              if (!openDraft(next, "review")) return false;
              setPanel(null);
              return true;
            }}
            onLineage={(versionLineage) => {
              if (mounted.current && activeDraft.current === draftId && current.current.cycle === cycle) {
                onCheckpoint({ ...cycle, versionLineage });
              }
            }}
          >
            <button className="button" onClick={() => {
              const saved = localStorage.getItem(`${storage}:pending-share:${draftId}`);
              if (saved) download("grape-pending-checkpoint.json", saved);
              else setMessage("No pending save recovery package in this browser.");
            }}>Download interrupted save</button>
          </RewardVersions>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
