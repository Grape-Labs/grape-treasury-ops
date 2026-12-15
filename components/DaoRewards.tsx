"use client";
import {
  REWARD_TEMPLATES,
  proposalAllocation,
  proposalPeriod,
  streamProposalIssues,
  type RewardTemplate,
} from "@/lib/reward-proposals";
import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Download,
  Upload,
  Trash2,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
} from "lucide-react";
import {
  calculateRewards,
  freshCycle,
  parseCycle,
  proposalIssues,
  rewardProposal,
  type RewardCycle,
  type RewardStep,
  type Amounts,
} from "@/lib/rewards";
import { rewardRuleDescription } from "@/lib/reward-scoring";
import { migrateImportedEvidence } from "@/lib/reward-evidence";
import ManagerBackupImport from "./ManagerBackupImport";
import {
  isGrapeManagerBackup,
  managerPeriods,
} from "@/lib/grape-manager-import";
import VineAttendance from "./VineAttendance";
import RewardWorkspace, { type RewardWorkspaceHandle } from "./RewardWorkspace";
import RewardLevelReview from "./RewardLevelReview";
import RewardTemplateSetup from "./RewardTemplateSetup";
import RewardBatchTransfers from "./RewardBatchTransfers";
import RewardSheetImport from "./RewardSheetImport";
import {
  importedSnapshotActive,
  rewardFormulaProfile,
} from "@/lib/reward-source";
import { csvCell, download } from "@/lib/treasury";
const WORKFLOW: {
  id: RewardStep;
  title: string;
  description: string;
  next: string;
}[] = [
  {
    id: "template",
    title: "Choose program & period",
    description:
      "Choose the rewards program and confirm its month or quarter. Import a backup here if you already have your worksheets.",
    next: "Start task review",
  },
  {
    id: "review",
    title: "Review contributions by task",
    description:
      "Choose a task, verify who contributed, and agree on each member’s level during the call. Check recipient wallets and the budget before moving on to the proposal.",
    next: "Continue to proposal",
  },
  {
    id: "proposal",
    title: "Prepare the proposal draft",
    description:
      "Confirm the allocation, then copy the proposal and recipient batches or prepare an on-chain draft. Publishing a personal Gist is optional.",
    next: "Review proposal text",
  },
];
const STORAGE = "grape-treasury-ops:rewards:v1";
const uid = () => crypto.randomUUID();
const fmt = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 6 });
export default function DaoRewards({
  initialStep = "template",
}: {
  initialStep?: RewardStep;
}) {
  const [cycle, setCycle] = useState<RewardCycle>(freshCycle);
  const currentCycle = useRef(cycle); currentCycle.current = cycle;
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const workspace = useRef<RewardWorkspaceHandle>(null);
  const [setupSource, setSetupSource] = useState<"proposal" | "excel" | "json" | "checkpoint" | "blank" | null>(null);
  const [managerBackup, setManagerBackup] = useState<unknown>(null);
  const [step, setStep] = useState<RewardStep>(initialStep === "policy" ? "review" : initialStep);
  const [periodEditRequest, setPeriodEditRequest] = useState(0);
  const [name, setName] = useState("");
  const [wallet, setWallet] = useState("");
  const workflowPanel = useRef<HTMLElement>(null);
  function goToStep(next: RewardStep) {
    setStep(next === "policy" ? "review" : next);
    requestAnimationFrame(() => {
      workflowPanel.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      workflowPanel.current?.focus({ preventScroll: true });
    });
  }
  const stageIndex = WORKFLOW.findIndex((stage) => stage.id === (step === "call" ? "review" : step));
  const stage = WORKFLOW[stageIndex];
  function workflowButtons() {
    return (
      <div className="reward-workflow-buttons">
        {stageIndex > 0 && (
          <button
            className="button"
            onClick={() => goToStep(WORKFLOW[stageIndex - 1].id)}
          >
            <ArrowLeft size={16} />
            {stageIndex === 1 ? "Back to setup" : "Back to review"}
          </button>
        )}
        {stageIndex < WORKFLOW.length - 1 && <button
          className="button primary"
          onClick={() => goToStep(WORKFLOW[stageIndex + 1].id)}
        >
          {stage.next}
          <ArrowRight size={16} />
        </button>}
      </div>
    );
  }
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE);
      if (saved) {
        const restored = parseCycle(JSON.parse(saved));
        const migrated = migrateImportedEvidence(restored);
        setCycle(migrated);
        if (migrated !== restored) {
          try {
            localStorage.setItem(STORAGE, JSON.stringify(migrated));
          } catch {
            setMessage(
              "Imported sheet citations were moved out of work notes. Download a backup to preserve this draft; browser storage is unavailable.",
            );
          }
        }
      }
    } catch {
      setMessage(
        "Saved rewards could not be loaded. Import a backup or start a new draft; existing storage is preserved until you edit.",
      );
    }
    setReady(true);
  }, []);
  function update(next: RewardCycle, preservePolicy = false) {
    next = { ...migrateImportedEvidence(next), policyConfirmed: preservePolicy ? next.policyConfirmed : false };
    currentCycle.current = next;
    setCycle(next);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(next));
      setMessage("Draft saved in this browser.");
    } catch {
      setMessage(
        "Browser storage is unavailable or full. Download a JSON backup to keep this draft.",
      );
    }
  }
  function confirmPolicy(checked: boolean) {
    const next = { ...cycle, policyConfirmed: checked };
    setCycle(next);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(next));
    } catch {
      setMessage("Download a backup; browser storage is unavailable.");
    }
  }
  const proposalProgram = cycle.proposalProgram ?? "grip";
  const rewardProgram = REWARD_TEMPLATES[proposalProgram];
  const proposalReview = proposalAllocation(
    cycle,
    cycle.proposalProgram ?? "grip",
  );
  const reviewIssues = streamProposalIssues(
    cycle,
    cycle.proposalProgram ?? "grip",
  );
  const result = calculateRewards(cycle),
    issues = proposalIssues(cycle);
  const patch = (p: Partial<RewardCycle>) => update({ ...currentCycle.current, ...p }, Object.keys(p).every((key) => key === "proposalDocuments" || key === "proposalRecords" || key === "proposalSnapshots"));
  const addCall = () =>
    patch({
      calls: [
        ...cycle.calls,
        {
          id: uid(),
          date: new Date().toLocaleDateString("en-CA", {
            timeZone: "Europe/Athens",
          }),
          title: "DAO call",
          attendees: [],
          notes: "",
        },
      ],
    });
  const number = (
    label: string,
    value: number,
    change: (n: number) => void,
    max = 1e15,
    stepSize = "any",
  ) => (
    <label>
      {label}
      <input
        type="number"
        min="0"
        max={max}
        step={stepSize}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n >= 0 && n <= max) change(n);
        }}
      />
    </label>
  );
  function pools(
    key: "performance" | "merit",
    selectedTokens?: readonly (keyof Amounts)[],
  ) {
    return (
      <div className="rewards-fields">
        {(
          selectedTokens ??
          ([
            "grape",
            "usdc",
            ...(key === "performance" ? ["sol" as const] : []),
          ] as readonly (keyof Amounts)[])
        ).map((t) => (
          <div key={t}>
            {number(t.toUpperCase(), cycle[key][t], (n) =>
              patch({ [key]: { ...cycle[key], [t]: n } }),
            )}
          </div>
        ))}
      </div>
    );
  }
  async function importFile(selected?: File) {
    if (!selected) return;
    try {
      if (selected.size > 2_000_000) throw Error("Backup exceeds 2 MB.");
      const raw = JSON.parse(await selected.text());
      if (isGrapeManagerBackup(raw)) {
        managerPeriods(raw);
        setManagerBackup(raw);
        return;
      }
      const next = parseCycle(raw);
      if (!workspace.current?.openImported(next)) return;

      setMessage("Backup imported. Review policy before creating a proposal.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to import backup.");
    } finally {
      if (file.current) file.current.value = "";
    }
  }
  const sheetImporter = (
    <RewardSheetImport
      key={setupSource === "excel" ? "excel-start" : "worksheet-import"}
      current={cycle}
      initiallyOpen={setupSource === "excel" || ((step === "call" || step === "review") && !cycle.members.length)}
      onImport={(next) => {
        if (!workspace.current?.openImported({
          ...next,
          proposalProgram: cycle.proposalProgram,
          proposalGuides: cycle.proposalGuides,
          proposalGistGuides: cycle.proposalGistGuides,
        })) return;
        setMessage(
          `${next.members.length} members imported with their names and available wallets. Review them below; no manual re-entry is needed.`,
        );
      }}
    />
  );
  const hasCurrentDraft = Boolean(
    cycle.members.length ||
    cycle.contributions.length ||
    cycle.calls.length ||
    cycle.period.trim() ||
    Object.values(cycle.performance).some((value) => value > 0) ||
    Object.values(cycle.merit).some((value) => value > 0) ||
    Object.keys(cycle.proposalTextEdits ?? {}).length ||
    cycle.title !== freshCycle().title,
  );
  if (!ready) return <p>Loading rewards draft…</p>;
  return (
    <section className="dao-rewards">
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => void importFile(e.target.files?.[0])}
          />
      <RewardWorkspace ref={workspace} onImportJson={() => file.current?.click()} cycle={cycle} step={step} editPeriodRequest={periodEditRequest}
        onOpen={(next, position) => {
          setManagerBackup(null);
          setSetupSource(null);
          setName("");
          setWallet("");
          update(next, true);
          goToStep(position);
        }}
        onCheckpoint={(next) => update(next, true)} />
      {step === "template" && managerBackup === null && <section className="panel rewards-panel reward-start">
        <h2>Reward periods</h2>
        <div className="rewards-actions">
          {hasCurrentDraft && <button className="button primary" onClick={() => goToStep("review")}>Continue level review</button>}
          <button className={hasCurrentDraft ? "button" : "button primary"} onClick={() => workspace.current?.startPeriod()}>Start a period</button>
          <button className="button" onClick={() => workspace.current?.showPeriods()}>Browse periods</button>
        </div>
        <details className="reward-secondary-tools">
        <summary>Import a worksheet · Excel, JSON, checkpoint or previous proposal</summary>
        <div className="reward-start-options">
          {([
            ["excel", "Excel / Google Sheet", "Import your reward workbook."],
            ["json", "JSON backup", "Restore a worksheet or Grape Manager export."],
            ["checkpoint", "Checkpoint link", "Continue a shared worksheet."],
            ["proposal", "Previous proposal", "Use an earlier proposal as a reference."],
          ] as const).map(([source, label, description]) => <button key={source} className="reward-start-option" aria-pressed={setupSource === source} onClick={() => {
            setSetupSource(source);
            if (source === "json") file.current?.click();
            if (source === "checkpoint") workspace.current?.showLoad();
          }}><strong>{label}</strong><span>{description}</span></button>)}
        </div>
        <button className="text-button" onClick={() => setSetupSource("blank")}>Set up manually</button>
        </details>
        {setupSource === "json" && <p>Select your JSON file. <button className="text-button" onClick={() => file.current?.click()}>Choose file</button></p>}
      </section>}
      {(hasCurrentDraft || step !== "template" || setupSource === "blank" || setupSource === "proposal") && (
        <header className="reward-active-period" aria-label="Proposal reward type and period">
          <label className="reward-program-picker">
            <strong>Proposal reward type</strong>
            <span className="reward-program-select">
              <select
                value={proposalProgram}
                onChange={(event) => patch({ proposalProgram: event.target.value as RewardTemplate })}
              >
                {(Object.keys(REWARD_TEMPLATES) as RewardTemplate[]).map((program) => {
                  const { label, tokens } = REWARD_TEMPLATES[program];
                  return (
                    <option key={program} value={program}>
                      {label} · {tokens.map((token) => token.toUpperCase()).join(" + ")}
                    </option>
                  );
                })}
              </select>
              <ChevronDown size={18} aria-hidden="true" />
            </span>
          </label>
          <div>
            <h2>{proposalPeriod(cycle, proposalProgram) || "Choose a reward period"}</h2>
            <p>Performance: {cycle.proposalPeriods?.performance || cycle.period || "Not set"} · Merit: {cycle.proposalPeriods?.merit || cycle.period || "Not set"}</p>
            <small>Edits save to this working draft{cycle.versionLineage ? ` · Continuing revision ${cycle.versionLineage.revision}` : ""}</small>
          </div>
          <button className="button" onClick={() => { setPeriodEditRequest((request) => request + 1); }}>Change period</button>
        </header>
      )}
      {(hasCurrentDraft || step !== "template" || setupSource === "blank" || setupSource === "proposal") && <div className="rewards-toolbar">
        <div className="filter-tabs">
          {[
            ["template", "1. Setup"],
            ["review", "2. Review rewards"],
            ["proposal", "3. Proposal & batches"],
          ].map(([key, text]) => (
            <button
              key={key}
              className={(step === "call" ? "review" : step) === key ? "selected" : ""}
              aria-current={step === key ? "step" : undefined}
              onClick={() => goToStep(key as RewardStep)}
            >
              {text}
            </button>
          ))}
        </div>
      </div>}
      <p role="status" className="rewards-status">
        {message}
      </p>
      {managerBackup === null && step !== "template" && (
        <section
          className="panel reward-workflow-panel"
          ref={workflowPanel}
          tabIndex={-1}
          aria-labelledby="reward-workflow-heading"
        >
          <div className="reward-workflow-heading">
            <span className="reward-workflow-number">{stageIndex + 1}</span>
            <div>
              <span className="eyebrow">
                STEP {stageIndex + 1} OF {WORKFLOW.length}
              </span>
              <h2 id="reward-workflow-heading">{stage.title}</h2>
            </div>
          </div>
          <p>{stage.description}</p>
        </section>
      )}
      {managerBackup !== null && (
        <ManagerBackupImport
          input={managerBackup}
          onBackup={hasCurrentDraft ? () => download(
            "grape-rewards-backup.json",
            JSON.stringify(cycle, null, 2),
          ) : undefined}
          onCancel={() => setManagerBackup(null)}
          onApply={(next) => {
            if (!workspace.current?.openImported(next)) return;
            setManagerBackup(null);
            setMessage(
              "Performance and Merit worksheets imported together. Choose the proposal reward type above, then review scores, wallets and budgets.",
            );
          }}
        />
      )}
      {step === "template" && managerBackup === null && (
        <>
          {(setupSource === "proposal" || setupSource === "blank") && <RewardTemplateSetup
            cycle={cycle}
            showGuide={setupSource === "proposal"}
            onChange={patch}
          />}
          {setupSource === "excel" && sheetImporter}
          {cycle.sheetImport && (
            <div className="panel rewards-panel">
              <h3>
                {cycle.sheetImport.profile} workbook ·{" "}
                {cycle.sheetImport.mode === "snapshot"
                  ? "Original sheet payouts"
                  : "App calculation rules"}
              </h3>
              <p>{cycle.sheetImport.source}</p>
              {cycle.sheetImport.mode === "snapshot" ? (
                <>
                  <p>
                    {importedSnapshotActive(cycle)
                      ? "Member payouts match the imported workbook. Evidence and wallet corrections can be edited without changing allocations."
                      : "Calculation inputs have changed. Source payouts are no longer active and proposal export is blocked. Reimport to restore them, or enable level editing with the appropriate calculation profile."}
                  </p>
                  <button className="button" onClick={() => goToStep("review")}>
                    Review and edit imported levels
                  </button>
                </>
              ) : (
                <p>
                  Allocations now recalculate using the{" "}
                  {rewardFormulaProfile(cycle).toUpperCase()} rules. Reimport
                  the workbook to restore its original payouts.
                </p>
              )}
            </div>
          )}
        </>
      )}
      {step === "review" && (
        <>
          <RewardLevelReview
            key={proposalProgram}
            track={rewardProgram.track}
            tokens={rewardProgram.tokens}
            cycle={cycle}
            onChange={update}
            onManageMembers={() => goToStep("call")}
          />
        </>
      )}
      {(step === "call" || step === "review") && (
        <>
          <details className="panel rewards-panel" open={!cycle.members.length || step === "call" || reviewIssues.some((issue) => issue.toLowerCase().includes("wallet"))}>
            <summary>{cycle.members.length ? `Recipient wallets · ${proposalReview.recipients.length} receiving rewards` : "Add your first member"}</summary>
            <p>
              {cycle.members.length
                ? `${cycle.members.length} members are already loaded${cycle.sheetImport ? " from your workbook" : " in this draft"}. Only members receiving rewards in this proposal are shown; zero-reward wallets need no check.`
                : "Enter a member name to begin assigning task levels. You can add their wallet later."}
            </p>
            {cycle.members.filter((m) => proposalReview.recipients.some((recipient) => recipient.member.id === m.id)).map((m) => (
              <div className="rewards-member" key={m.id}>
                <strong>{m.name}</strong>
                <input
                  aria-label={`${m.name} wallet`}
                  value={m.wallet}
                  placeholder="Solana wallet"
                  onChange={(e) =>
                    patch({
                      members: cycle.members.map((x) =>
                        x.id === m.id
                          ? { ...x, wallet: e.target.value.trim() }
                          : x,
                      ),
                    })
                  }
                />
                <span>
                  {cycle.contributions.filter((r) => r.member === m.id).length}{" "}
                  contributions
                </span>
              </div>
            ))}
            <details open={!cycle.members.length || undefined}>
              <summary>Add a member</summary>
              <form
                className="rewards-add"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!name.trim()) return;
                  if (
                    cycle.members.some(
                      (m) =>
                        m.name.trim().toLowerCase() ===
                        name.trim().toLowerCase(),
                    )
                  ) {
                    setMessage("That member name already exists.");
                    return;
                  }
                  patch({
                    members: [
                      ...cycle.members,
                      { id: uid(), name: name.trim(), wallet: wallet.trim() },
                    ],
                  });
                  setName("");
                  setWallet("");
                }}
              >
                <label>
                  Member / Discord name
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  Solana wallet
                  <input
                    value={wallet}
                    onChange={(e) => setWallet(e.target.value)}
                    placeholder="Can be completed later"
                  />
                </label>
                <button className="button primary">
                  <Plus size={16} /> Add member
                </button>
              </form>
            </details>
          </details>
          <details className="panel rewards-panel">
            <summary>Optional: attendance & call notes</summary>
          <VineAttendance
            members={cycle.members}
            onSave={(calls) =>
              patch({
                calls: [
                  ...cycle.calls.filter(
                    (call) =>
                      !calls.some((incoming) => incoming.id === call.id),
                  ),
                  ...calls.map((call) => {
                    const existing = cycle.calls.find(
                      (saved) => saved.id === call.id,
                    );
                    return existing
                      ? {
                          ...call,
                          attendees: [
                            ...new Set([
                              ...existing.attendees,
                              ...call.attendees,
                            ]),
                          ],
                          title: existing.title,
                          notes: existing.notes,
                        }
                      : call;
                  }),
                ],
              })
            }
          />
          <div className="rewards-section-title">
            <h2>Call notes (optional)</h2>
            <button className="button" onClick={addCall}>
              <Plus size={16} /> Add call notes
            </button>
          </div>

          {cycle.calls.map((call) => (
            <div className="panel rewards-panel" key={call.id}>
              <div className="rewards-fields">
                <label>
                  Call title
                  <input
                    value={call.title}
                    onChange={(e) =>
                      patch({
                        calls: cycle.calls.map((x) =>
                          x.id === call.id
                            ? { ...x, title: e.target.value }
                            : x,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  Date
                  <input
                    type="date"
                    value={call.date}
                    onChange={(e) =>
                      patch({
                        calls: cycle.calls.map((x) =>
                          x.id === call.id ? { ...x, date: e.target.value } : x,
                        ),
                      })
                    }
                  />
                </label>
              </div>
              {call.attendees.length > 0 && (
                <p>
                  Recorded attendance:{" "}
                  {call.attendees
                    .map(
                      (id) =>
                        cycle.members.find((member) => member.id === id)
                          ?.name ?? "Unknown member",
                    )
                    .join(", ")}
                </p>
              )}
              <label>
                Contribution review notes (optional)
                <textarea
                  value={call.notes}
                  onChange={(e) =>
                    patch({
                      calls: cycle.calls.map((x) =>
                        x.id === call.id ? { ...x, notes: e.target.value } : x,
                      ),
                    })
                  }
                />
              </label>
              <small>
                Record decisions about tasks and levels if useful. These notes
                are optional and do not change reward amounts.
              </small>
            </div>
          ))}
          {!cycle.calls.length && (
            <p className="rewards-empty">
              Add call notes only if you want to keep a recap of
              contribution-review decisions.
            </p>
          )}
          </details>
        </>
      )}
      {step === "review" && (
        <>
          <div className="panel rewards-panel">
            <h2>Reward budget</h2>
            <h3>
              {rewardProgram.track === "merit"
                ? "Budget per month"
                : "Budget for the whole reward period"}
            </h3>
            {pools(rewardProgram.track, rewardProgram.tokens)}
            {rewardProgram.track === "merit" && (
              <>
                {number(
                  "Months covered",
                  cycle.months,
                  (n) => {
                    if (Number.isInteger(n) && n >= 1) patch({ months: n });
                  },
                  12,
                  "1",
                )}
                <p>
                  Period budget:{" "}
                  {rewardProgram.tokens
                    .map(
                      (token) =>
                        `${(cycle.merit[token] * cycle.months).toLocaleString()} ${token.toUpperCase()}`,
                    )
                    .join(" · ")}
                  .
                </p>
              </>
            )}
          </div>
          <details className="panel rewards-panel">
            <summary>
              Advanced: all budgets, member limits and formula settings
            </summary>
            <div className="panel rewards-panel">
              <h2>All reward budgets & rules</h2>
              <label>
                Calculation profile
                <select
                  value={rewardFormulaProfile(cycle)}
                  onChange={(e) =>
                    patch({
                      calculationProfile: e.target.value as "gripv2" | "gripv3",
                    })
                  }
                >
                  <option value="gripv3">
                    GRIPv3 — current performance caps and weighting
                  </option>
                  <option value="gripv2">
                    GRIPv2 — legacy whole-unit GRAPE/USDC rounding
                  </option>
                </select>
              </label>
              <p>
                {cycle.sheetImport
                  ? "Budgets, weights and caps below came from your workbook. Editing them changes calculation inputs; original payouts are retained only while those inputs remain unchanged."
                  : "Enter approved budgets for this cycle. Preset category weights come from the October sheet; no historic member scores or budgets are assumed."}
              </p>
              <h3>Performance / GUBA · total period budget</h3>
              {pools("performance")}
              <h3>Merit / GUBA Merit · monthly budget</h3>
              {pools("merit")}
              {number(
                "Merit months (1–12)",
                cycle.months,
                (n) => {
                  if (Number.isInteger(n) && n >= 1) patch({ months: n });
                },
                12,
                "1",
              )}
              <h3>Member caps · final token amounts for the period</h3>
              <button
                className="button"
                onClick={() =>
                  patch({
                    performanceGrapeCap: cycle.performance.grape * 0.25,
                    performanceUsdcCap: cycle.performance.usdc * 0.25,
                    performanceSolCap: cycle.performance.sol * 0.25,
                    meritGrapeCap: ((cycle.merit.grape * 0.5) / 3) * 5,
                    meritUsdcCap: ((cycle.merit.usdc * 0.5) / 3) * 5,
                  })
                }
              >
                Apply October proposal cap policy
              </button>
              <p>
                Blank means no cap. The October preset caps GRIP GRAPE, GUBA
                USDC and GUBA SOL separately at 25% of their period pools, and
                each Merit asset at its monthly pool × 0.5 ÷ 3 × 5. Caps are
                fixed amounts: reapply after changing budgets, or enter your
                approved caps.
              </p>
              <div className="rewards-fields">
                {(
                  [
                    ["performanceGrapeCap", "GRIP Performance GRAPE"],
                    ["performanceUsdcCap", "GUBA Performance USDC"],
                    ["performanceSolCap", "GUBA SOL incentive"],
                    ["meritGrapeCap", "GRAPE Merit"],
                    ["meritUsdcCap", "GUBA Merit USDC"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      min="0"
                      placeholder="No cap"
                      value={cycle[key] ?? ""}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 0)
                          patch({ [key]: e.target.value === "" ? null : n });
                      }}
                    />
                  </label>
                ))}
              </div>
              <details>
                <summary>
                  How the formulas work (
                  {rewardFormulaProfile(cycle).toUpperCase()})
                </summary>
                <p>{rewardRuleDescription(cycle, "performance")}</p>
                <p>{rewardRuleDescription(cycle, "merit")}</p>
              </details>
            </div>
          </details>
          <details className="panel rewards-panel">
            <summary>Advanced: task budget shares and limits</summary>
            <div className="rewards-panel">
              <h2>Task budget shares</h2>
              <p>
                Each percentage is the share of the reward budget assigned to a
                task. Contributor limits apply to GRIPv3; GRIPv2 keeps its
                legacy rules. These settings replace the imported GUS POOLS
                table and are saved in this tool.
              </p>
              <div className="rewards-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Track</th>
                      <th>GRAPE share (%)</th>
                      <th>USDC share (%)</th>
                      <th>SOL share (%)</th>
                      <th>One contributor limit (%)</th>
                      <th>Shared contributors limit (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cycle.categories.map((cat) => (
                      <tr key={cat.id}>
                        <td>{cat.name}</td>
                        <td>{cat.track}</td>
                        <td>
                          <input
                            aria-label={`${cat.name} grape weight`}
                            type="number"
                            min="0"
                            max="100"
                            step="0.000001"
                            value={Number((cat.ratio * 100).toFixed(6))}
                            onChange={(e) => {
                              const n = Number(e.target.value) / 100;
                              if (Number.isFinite(n) && n >= 0 && n <= 1)
                                patch({
                                  categories: cycle.categories.map((x) =>
                                    x.id === cat.id ? { ...x, ratio: n } : x,
                                  ),
                                });
                            }}
                          />
                        </td>
                        {(["usdc", "sol"] as const).map((token) => (
                          <td key={token}>
                            {token === "sol" && cat.track === "merit" ? (
                              "—"
                            ) : (
                              <input
                                aria-label={`${cat.name} ${token} weight`}
                                type="number"
                                min="0"
                                max="100"
                                step="0.000001"
                                value={Number(
                                  (
                                    (cat.tokenRatios?.[token] ?? cat.ratio) *
                                    100
                                  ).toFixed(6),
                                )}
                                onChange={(e) => {
                                  const n = Number(e.target.value) / 100;
                                  if (Number.isFinite(n) && n >= 0 && n <= 1)
                                    patch({
                                      categories: cycle.categories.map((x) =>
                                        x.id === cat.id
                                          ? {
                                              ...x,
                                              tokenRatios: {
                                                ...x.tokenRatios,
                                                [token]: n,
                                              },
                                            }
                                          : x,
                                      ),
                                    });
                                }}
                              />
                            )}
                          </td>
                        ))}
                        {(["singleCap", "multiCap"] as const).map((key) => (
                          <td key={key}>
                            <input
                              aria-label={`${cat.name} ${key}`}
                              type="number"
                              min="0"
                              max="100"
                              step="0.000001"
                              value={Number((cat[key] * 100).toFixed(6))}
                              onChange={(e) => {
                                const n = Number(e.target.value) / 100;
                                if (Number.isFinite(n) && n >= 0 && n <= 1)
                                  patch({
                                    categories: cycle.categories.map((x) =>
                                      x.id === cat.id ? { ...x, [key]: n } : x,
                                    ),
                                  });
                              }}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </>
      )}
      {step === "proposal" && (
        <>
          <RewardBatchTransfers
            reviewSummary={
<div className="panel rewards-panel">
            <h3>Allocation summary</h3>
            <p>
              <strong>{rewardProgram.label}</strong> ·{" "}
              {proposalPeriod(cycle, cycle.proposalProgram ?? "grip")} ·{" "}
              {proposalReview.recipients.length} recipient wallets
            </p>
            <p>
              These amounts cover this proposal only and use the same rounded
              recipient amounts as the proposal text and batch instructions.
            </p>
            <div className="rewards-totals proposal-review-totals">
              {proposalReview.selectedTokens.map((t) => (
                <div key={t}>
                  <small>{t.toUpperCase()} REQUESTED</small>
                  <strong>
                    {proposalReview.total(t).toLocaleString("en-US", {
                      maximumFractionDigits: t === "sol" ? 9 : 6,
                    })}
                  </strong>
                  <small>
                    {(
                      proposalReview.budget(t) - proposalReview.total(t)
                    ).toLocaleString("en-US", {
                      maximumFractionDigits: t === "sol" ? 9 : 6,
                    })}{" "}
                    unallocated /{" "}
                    {proposalReview.budget(t).toLocaleString("en-US", {
                      maximumFractionDigits: t === "sol" ? 9 : 6,
                    })}{" "}
                    budget
                  </small>
                </div>
              ))}
            </div>
            <details className="rewards-allocation-details">
              <summary>
                Review proposal recipients · {proposalReview.recipients.length}{" "}
                wallets
              </summary>
              <div className="rewards-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Member</th>
                      {proposalReview.selectedTokens.map((token) => (
                        <th key={token}>{token.toUpperCase()}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {proposalReview.recipients.map(({ member, amounts }) => (
                      <tr key={member.id}>
                        <td>{member.name}</td>
                        {proposalReview.selectedTokens.map((token) => (
                          <td key={token}>
                            {Number(amounts[token]).toLocaleString("en-US", {
                              maximumFractionDigits: token === "sol" ? 9 : 6,
                            })}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            {reviewIssues.length ? (
              <div className="rewards-issues">
                <strong>Draft needs review</strong>
                <ul>
                  {reviewIssues.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
                <button className="button" onClick={() => goToStep("review")}>
                  Review scores for this proposal
                </button>
              </div>
            ) : (
              <p className="rewards-ready">
                Ready to export for DAO proposal review.
              </p>
            )}
            <details className="reward-secondary-tools">
              <summary>Optional: full-cycle reports</summary>
            <p className="muted">
              The summary downloads below combine all Performance and Merit
              programs for internal reporting. They are separate from the
              selected proposal.
            </p>
            <div className="rewards-actions">
              <button
                className="button"
                onClick={() =>
                  download(
                    "grape-rewards-allocation-summary-draft.md",
                    rewardProposal(cycle),
                    "text/markdown",
                  )
                }
              >
                Download full-cycle summary draft
              </button>
              <button
                className="button primary"
                disabled={!!issues.length}
                onClick={() =>
                  download(
                    "grape-rewards-allocation-summary.md",
                    rewardProposal(cycle),
                    "text/markdown",
                  )
                }
              >
                <Download size={16} /> Export full-cycle summary
              </button>
              <button
                className="button"
                disabled={!!issues.length}
                onClick={() => {
                  const rows = result.members
                    .filter(
                      (m) => m.total.grape + m.total.usdc + m.total.sol > 0,
                    )
                    .map((m) => [
                      m.name,
                      m.wallet,
                      m.total.grape.toFixed(6),
                      m.total.usdc.toFixed(6),
                      m.total.sol.toFixed(9),
                    ]);
                  download(
                    "grape-rewards-allocations.csv",
                    [["Member", "Wallet", "GRAPE", "USDC", "SOL"], ...rows]
                      .map((r) => r.map(csvCell).join(","))
                      .join("\n"),
                    "text/csv",
                  );
                }}
              >
                Full-cycle allocation CSV
              </button>
            </div>
            </details>
          </div>
            }
            onConfirm={confirmPolicy}
            cycle={cycle}
            onChange={patch}
            onStep={goToStep}
          />
        </>
      )}
      {managerBackup === null && (hasCurrentDraft || step !== "template" || setupSource === "blank" || setupSource === "proposal") && (
        <footer className="reward-workflow-footer">
          <span>
            Step {stageIndex + 1} of {WORKFLOW.length} · {stage.title}
          </span>
          {workflowButtons()}
        </footer>
      )}
    </section>
  );
}
