"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2, RotateCcw } from "lucide-react";
import {
  calculateRewards,
  type Contribution,
  type RewardCycle,
} from "@/lib/rewards";
import {
  editContribution,
  REWARD_LEVELS,
  scoringRowHasAward,
} from "@/lib/reward-scoring";
import {
  importedSnapshotActive,
  rewardFormulaProfile,
} from "@/lib/reward-source";
import { download } from "@/lib/treasury";
const format = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 9 });
export default function RewardLevelReview({
  cycle,
  onChange,
  onManageMembers,
}: {
  cycle: RewardCycle;
  onChange: (cycle: RewardCycle) => void;
  onManageMembers: () => void;
}) {
  const [track, setTrack] = useState<"performance" | "merit">(
    cycle.proposalProgram?.toLowerCase().includes("merit")
      ? "merit"
      : "performance",
  );
  const [showZeroAwards, setShowZeroAwards] = useState(false);
  const [memberFilter, setMemberFilter] = useState("");
  const [taskFilter, setTaskFilter] = useState("");
  const [newMember, setNewMember] = useState("");
  const [newTask, setNewTask] = useState("");
  const [guidanceTask, setGuidanceTask] = useState("");
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<RewardCycle | null>(null);
  const categories = cycle.categories.filter((c) => c.track === track);
  const filtered = cycle.contributions.filter(
    (row) =>
      categories.some((cat) => cat.id === row.category) &&
      (!memberFilter || row.member === memberFilter) &&
      (!taskFilter || row.category === taskFilter),
  );
  const result = useMemo(() => calculateRewards(cycle), [cycle]);
  const editing =
    !cycle.sheetImport || cycle.sheetImport.mode === "recalculate";
  const awardById = new Map(result.rows.map((row) => [row.id, row.amount]));
  const zeroRows = filtered.filter(
    (row) => !scoringRowHasAward(row.level, awardById.get(row.id), editing),
  );
  const zeroPending = zeroRows.filter((row) => !row.reviewed);
  const visible = showZeroAwards
    ? filtered
    : filtered.filter((row) =>
        scoringRowHasAward(row.level, awardById.get(row.id), editing),
      );
  const profile = rewardFormulaProfile(cycle).toUpperCase();
  const rubric = categories.find((c) => c.id === guidanceTask) ?? categories[0];
  const duplicates = new Set(
    cycle.contributions
      .filter((r, i, all) =>
        all.some(
          (other, j) =>
            i !== j &&
            r.member === other.member &&
            r.category === other.category,
        ),
      )
      .map((r) => r.id),
  );
  function save(next: RewardCycle) {
    setUndo(cycle);
    setError("");
    onChange(next);
  }
  function edit(id: string, patch: Parameters<typeof editContribution>[2]) {
    try {
      save(editContribution(cycle, id, patch));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update row.");
    }
  }
  const selectedMember =
    newMember || memberFilter || cycle.members[0]?.id || "";
  const markable = visible.filter((r) => !r.reviewed);
  return (
    <section className="panel rewards-panel rewards-level-review">
      <div className="rewards-section-title">
        <div>
          <h2>Set levels during the DAO call</h2>
          <p>
            Select a loaded member to review their tasks and change levels. One
            Performance score drives GRIP GRAPE, GUBA USDC and SOL; Merit is
            reviewed separately. Record work notes here when useful; no external
            sheet or link is required.
          </p>
        </div>
        <button className="button" onClick={onManageMembers}>
          Manage members
        </button>
      </div>
      <div className="filter-tabs">
        {(["performance", "merit"] as const).map((t) => (
          <button
            key={t}
            className={track === t ? "selected" : ""}
            onClick={() => {
              setTrack(t);
              setTaskFilter("");
              setNewTask("");
              setGuidanceTask("");
            }}
          >
            {t === "performance"
              ? "Performance worksheet (GRIP + GUBA)"
              : "Merit worksheet (GRAPE + GUBA Merit)"}
            {" · "}
            {
              cycle.contributions.filter((row) =>
                cycle.categories.some(
                  (category) =>
                    category.id === row.category && category.track === t,
                ),
              ).length
            }{" "}
            rows
          </button>
        ))}
      </div>
      <div className="rewards-section-title">
        <h3>Members · {cycle.members.length} loaded</h3>
        <button
          className="button"
          onClick={() => {
            setMemberFilter("");
            setNewMember("");
          }}
        >
          Show all members
        </button>
      </div>
      {!cycle.members.length && (
        <p className="rewards-empty">
          Import your workbook to load members and their existing task levels.
          They will appear here automatically.
        </p>
      )}
      <div className="rewards-member-roster" aria-label="Members to review">
        {cycle.members.map((member) => {
          const rows = cycle.contributions.filter(
            (row) =>
              row.member === member.id &&
              categories.some((cat) => cat.id === row.category),
          );
          const amounts = result.members.find((m) => m.id === member.id)![
            track
          ];
          return (
            <button
              key={member.id}
              className={`rewards-member-choice ${memberFilter === member.id ? "selected" : ""}`}
              aria-pressed={memberFilter === member.id}
              onClick={() => {
                setMemberFilter(member.id);
                setNewMember(member.id);
              }}
            >
              <strong>{member.name}</strong>
              <small>
                {rows.length} tasks ·{" "}
                {rows.filter((row) => !row.reviewed).length} pending
              </small>
              <span>
                {format(amounts.grape)} GRAPE · {format(amounts.usdc)} USDC
                {track === "performance" ? ` · ${format(amounts.sol)} SOL` : ""}
              </span>
            </button>
          );
        })}
      </div>
      {!editing ? (
        <div className="rewards-issues">
          <strong>Imported levels · original member payouts preserved</strong>
          <p>
            Levels are visible below. To change member/task assignments or
            scores, start a level review using this workbook’s {profile} rules.
            Existing source payouts remain in the backup; changed rows need
            review again.
          </p>
          <button
            className="button primary"
            onClick={() => {
              download(
                "grape-rewards-before-level-review.json",
                JSON.stringify(cycle, null, 2),
              );
              save({
                ...cycle,
                calculationProfile: rewardFormulaProfile(cycle),
                sheetImport: { ...cycle.sheetImport!, mode: "recalculate" },
                policyConfirmed: false,
              });
            }}
          >
            Back up & enable level editing ({profile})
          </button>
        </div>
      ) : (
        <p className="rewards-ready">
          Live {profile} calculation · changing a level recalculates the task’s
          shared rewards and member totals.
        </p>
      )}
      <div className="rewards-totals">
        {(["grape", "usdc", "sol"] as const).map((token) => (
          <div key={token}>
            <small>{token.toUpperCase()} · ALL MEMBERS, AFTER CAPS</small>
            <strong>{format(result.allocated[token])}</strong>
          </div>
        ))}
      </div>
      <form
        className="rewards-add"
        onSubmit={(e) => {
          e.preventDefault();
          const task = newTask || categories[0]?.id;
          const newMember = selectedMember;
          if (!newMember || !task) return;
          if (
            cycle.contributions.some(
              (r) => r.member === newMember && r.category === task,
            )
          ) {
            setError(
              "This member already has that task. Edit the existing row.",
            );
            return;
          }
          setShowZeroAwards(true);
          save({
            ...cycle,
            contributions: [
              ...cycle.contributions,
              {
                id: crypto.randomUUID(),
                member: newMember,
                category: task,
                level: 0,
                evidence: "",
                reviewed: false,
              },
            ],
            policyConfirmed: false,
          });
        }}
      >
        <label>
          Member
          <select
            required
            disabled={!editing}
            value={selectedMember}
            onChange={(e) => setNewMember(e.target.value)}
          >
            <option value="">Select member</option>
            {cycle.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Task
          <select
            disabled={!editing}
            value={newTask || categories[0]?.id || ""}
            onChange={(e) => setNewTask(e.target.value)}
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button primary"
          disabled={!editing || !selectedMember}
        >
          <Plus size={16} /> Add scoring row
        </button>
      </form>
      <div className="rewards-fields">
        <label>
          Filter by member
          <select
            value={memberFilter}
            onChange={(e) => {
              setMemberFilter(e.target.value);
              setNewMember(e.target.value);
            }}
          >
            <option value="">All members</option>
            {cycle.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Filter by task
          <select
            value={taskFilter}
            onChange={(e) => setTaskFilter(e.target.value)}
          >
            <option value="">All tasks</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="scoring-view-toolbar">
        <label className="rewards-check">
          <input
            type="checkbox"
            checked={showZeroAwards}
            onChange={(event) => setShowZeroAwards(event.target.checked)}
          />
          {editing ? "Show zero awards" : "Show zero-level rows"} (
          {zeroRows.length})
        </label>
        <span>
          {visible.length} of {filtered.length} matching rows shown
          {!showZeroAwards ? ` · ${zeroRows.length} zero rows hidden` : ""}
        </span>
      </div>
      {!showZeroAwards && zeroPending.length > 0 && (
        <details className="scoring-zero-review">
          <summary>
            {zeroPending.length} hidden zero rows still need review
          </summary>
          <p>
            Hidden rows stay in calculations. Showing or hiding them does not
            approve them. Show zero awards to inspect them, or explicitly
            confirm that these rows should receive no task award.
          </p>
          <button
            className="button"
            onClick={() =>
              save({
                ...cycle,
                policyConfirmed: false,
                contributions: cycle.contributions.map((row) =>
                  zeroPending.some((zero) => zero.id === row.id)
                    ? { ...row, reviewed: true }
                    : row,
                ),
              })
            }
          >
            Confirm {zeroPending.length} zero rows reviewed
          </button>
        </details>
      )}
      <div className="rewards-section-title">
        <p>
          {visible.length} scoring rows ·{" "}
          {visible.filter((r) => r.reviewed).length} reviewed ·{" "}
          {visible.filter((r) => !r.reviewed).length} pending
        </p>
        <div className="rewards-actions">
          <button
            className="button"
            disabled={!markable.length}
            onClick={() =>
              save({
                ...cycle,
                contributions: cycle.contributions.map((row) =>
                  markable.some((r) => r.id === row.id)
                    ? { ...row, reviewed: true }
                    : row,
                ),
                policyConfirmed: false,
              })
            }
          >
            Mark shown rows reviewed ({markable.length})
          </button>
          <button
            className="button"
            disabled={!undo}
            onClick={() => {
              if (undo) {
                onChange(undo);
                setUndo(null);
                setError("");
              }
            }}
          >
            <RotateCcw size={15} /> Undo last edit
          </button>
        </div>
      </div>
      {error && (
        <p className="rewards-issues" role="alert">
          {error}
        </p>
      )}
      <div className="rewards-table-wrap rewards-scoring-scroll">
        <table className="rewards-scoring-table scoring-compact">
          <thead>
            <tr>
              <th>Member</th>
              <th>Task / category</th>
              <th>Set level</th>
              <th>GRAPE</th>
              <th>USDC</th>
              {track === "performance" && <th>SOL</th>}
              <th>Notes</th>
              <th>Reviewed</th>
              <th>Remove</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const cat = cycle.categories.find((c) => c.id === row.category)!;
              const label = cycle.members.find(
                (m) => m.id === row.member,
              )!.name;
              const amount = result.rows.find((r) => r.id === row.id)!.amount;
              return (
                <tr
                  key={row.id}
                  className={!row.reviewed ? "rewards-scoring-pending" : ""}
                >
                  <td>
                    <select
                      disabled={!editing}
                      aria-label={`${label} member assignment`}
                      value={row.member}
                      onChange={(e) => edit(row.id, { member: e.target.value })}
                    >
                      {cycle.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    {duplicates.has(row.id) && (
                      <small className="rewards-duplicate">
                        Repeated member/task in source; review separately.
                      </small>
                    )}
                  </td>
                  <td>
                    <select
                      disabled={!editing}
                      aria-label={`${label} task assignment`}
                      title={cat.id}
                      value={row.category}
                      onChange={(e) =>
                        edit(row.id, { category: e.target.value })
                      }
                    >
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className={`rewards-level-select level-${row.level}`}
                      disabled={!editing}
                      aria-label={`${label} ${cat.name} performance level`}
                      value={row.level}
                      onChange={(e) =>
                        edit(row.id, { level: Number(e.target.value) })
                      }
                    >
                      {REWARD_LEVELS.map((l) => (
                        <option key={l.value} value={l.value}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                    {row.importedLevel !== undefined &&
                      row.importedLevel !== row.level && (
                        <small>
                          Source:{" "}
                          {
                            REWARD_LEVELS.find(
                              (l) => l.value === row.importedLevel,
                            )?.label
                          }
                        </small>
                      )}
                    {cat.levelGuidance?.[row.level as 0 | 33 | 66 | 100] && (
                      <small>
                        {cat.levelGuidance[row.level as 0 | 33 | 66 | 100]}
                      </small>
                    )}
                  </td>
                  <td className="scoring-numeric">
                    {editing ? format(amount.grape) : "—"}
                  </td>
                  <td className="scoring-numeric">
                    {editing ? format(amount.usdc) : "—"}
                  </td>
                  {track === "performance" && (
                    <td className="scoring-numeric">
                      {editing ? format(amount.sol) : "—"}
                    </td>
                  )}
                  <td>
                    <details className="scoring-row-notes">
                      <summary>
                        {row.evidence ? "Edit notes" : "Add notes"}
                      </summary>
                      <textarea
                        rows={3}
                        aria-label={`${label} ${cat.name} work notes`}
                        placeholder="Optional work notes"
                        value={row.evidence}
                        onChange={(event) =>
                          edit(row.id, { evidence: event.target.value })
                        }
                      />
                    </details>
                  </td>
                  <td>
                    <label className="rewards-check">
                      <input
                        type="checkbox"
                        aria-label={`Review ${label} ${cat.name}`}
                        checked={row.reviewed}
                        onChange={(e) =>
                          edit(row.id, { reviewed: e.target.checked })
                        }
                      />{" "}
                      <span className="sr-only">
                        {row.reviewed ? "Reviewed" : "Needs DAO review"}
                      </span>
                    </label>
                  </td>
                  <td>
                    <button
                      className="icon-button"
                      disabled={!editing}
                      aria-label={`Remove ${label} ${cat.name} scoring row`}
                      onClick={() =>
                        save({
                          ...cycle,
                          contributions: cycle.contributions.filter(
                            (r) => r.id !== row.id,
                          ),
                          policyConfirmed: false,
                        })
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!visible.length && (
        <p className="rewards-empty">
          {filtered.length
            ? "All matching rows have zero awards. Enable Show zero awards to view or adjust them."
            : "No tasks match these filters. Choose another member or task, or add a scoring row."}
        </p>
      )}
      <details className="rewards-task-guidance">
        <summary>Level 0–3 reference and scoring guidance</summary>
        <div className="rewards-level-key">
          {REWARD_LEVELS.map((l) => (
            <div
              key={l.value}
              className={`rewards-level-pill level-${l.value}`}
            >
              <strong>{l.label}</strong>
              <span>{l.cue}</span>
            </div>
          ))}
        </div>
        <p>
          These are starter review cues, not adopted DAO criteria. Agree on the
          task expectations and evidence, then assign the level together. A 66%
          score is a weighting input; it is not always 66% of a member’s payout
          when a task is shared.
        </p>
      </details>
      <details className="rewards-task-guidance">
        <summary>Define level criteria for a task</summary>
        <p>
          Write what Level 0–3 means for this task. Saved criteria appear with
          its scoring rows and proposal evidence.
        </p>
        <label>
          Task
          <select
            value={rubric?.id ?? ""}
            onChange={(e) => setGuidanceTask(e.target.value)}
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </label>
        {rubric &&
          REWARD_LEVELS.map((l) => (
            <label key={l.value}>
              {l.label} — agreed criteria
              <textarea
                rows={2}
                placeholder={l.cue}
                value={rubric.levelGuidance?.[l.value] ?? ""}
                onChange={(e) =>
                  save({
                    ...cycle,
                    categories: cycle.categories.map((cat) =>
                      cat.id === rubric.id
                        ? {
                            ...cat,
                            levelGuidance: {
                              ...cat.levelGuidance,
                              [l.value]: e.target.value,
                            },
                          }
                        : cat,
                    ),
                    contributions: cycle.contributions.map((row) =>
                      row.category === rubric.id
                        ? { ...row, reviewed: false }
                        : row,
                    ),
                    policyConfirmed: false,
                  })
                }
              />
            </label>
          ))}
      </details>
      <small>
        Row amounts are calculated task rewards before member caps. Totals above
        include caps across all rows. In imported-payout mode, task amounts are
        hidden because the original workbook’s final member payouts are
        authoritative.
      </small>
    </section>
  );
}
