"use client";
import { useMemo, useRef, useState } from "react";
import { Plus, Trash2, RotateCcw, ArrowLeft, ArrowRight } from "lucide-react";
import {
  calculateRewards,
  type Amounts,
  type RewardCycle,
  type Track,
} from "@/lib/rewards";
import {
  editContribution,
  REWARD_LEVELS,
  scoringRowHasAward,
} from "@/lib/reward-scoring";
import {
  rewardFormulaProfile,
} from "@/lib/reward-source";
import { download } from "@/lib/treasury";
const format = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 9 });
export default function RewardLevelReview({
  cycle,
  track,
  tokens,
  onChange,
  onManageMembers,
}: {
  cycle: RewardCycle;
  track: Track;
  tokens: readonly (keyof Amounts)[];
  onChange: (cycle: RewardCycle) => void;
  onManageMembers: () => void;
}) {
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
  const markable = visible.filter((r) => !r.reviewed);
  const memberSelect = useRef<HTMLSelectElement>(null);
  const [worksheetOpen, setWorksheetOpen] = useState(false);
  const [activeMemberId, setActiveMemberId] = useState("");
  const trackTasks = new Map(categories.map((task) => [task.id, task]));
  const trackRows = cycle.contributions.filter((row) => trackTasks.has(row.category));
  const membersWithTasks = new Set(trackRows.map((row) => row.member));
  const recipients = new Set(result.members.filter((member) =>
    tokens.some((token) => Number(member[track][token].toFixed(token === "sol" ? 9 : 6)) > 0),
  ).map((member) => member.id));
  const pendingRows = trackRows.filter((row) => !row.reviewed && recipients.has(row.member) &&
    tokens.some((token) => (awardById.get(row.id)?.[token] ?? 0) > 0));
  const [firstMemberId] = useState(() => pendingRows[0]?.member ?? trackRows[0]?.member);
  const activeMember = cycle.members.find((member) => member.id === activeMemberId)
    ?? cycle.members.find((member) => member.id === firstMemberId)
    ?? cycle.members.find((member) => membersWithTasks.has(member.id))
    ?? cycle.members[0];
  const callRows = trackRows.filter((row) => row.member === activeMember?.id);
  const roster = cycle.members.filter((member) => membersWithTasks.has(member.id));
  const memberIndex = roster.findIndex((member) => member.id === activeMember?.id);
  const memberPending = pendingRows.filter((row) => row.member === activeMember?.id);
  const selectedMember = newMember || memberFilter || activeMember?.id || "";
  const nextMember = roster[memberIndex + 1] ?? roster.find((member) =>
    member.id !== activeMember?.id && pendingRows.some((row) => row.member === member.id),
  );
  function navigateMember(id: string) {
    setActiveMemberId(id);
    memberSelect.current?.focus({ preventScroll: true });
    memberSelect.current?.scrollIntoView({ block: "center" });
  }
  function finishMember() {
    if (memberPending.length) {
      const rowIds = new Set(memberPending.map((row) => row.id));
      save({
        ...cycle,
        policyConfirmed: false,
        contributions: cycle.contributions.map((row) => rowIds.has(row.id) ? { ...row, reviewed: true } : row),
      });
    }
    if (nextMember) navigateMember(nextMember.id);
  }
  return (
    <section className="panel rewards-panel rewards-level-review">
      <div className="rewards-section-title">
        <h2>{track === "merit" ? "Merit" : "Performance"} level review</h2>
        <button className="button" onClick={onManageMembers}>Manage members</button>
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
      {activeMember && <>
        <div className="call-member-bar">
          <label>Member to review
            <select ref={memberSelect} value={activeMember.id} onChange={(event) => setActiveMemberId(event.target.value)}>
              {cycle.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </label>
          <span>{pendingRows.length} {pendingRows.length === 1 ? "task" : "tasks"} left to review for this proposal</span>
        </div>
        <div className="call-task-list">
          {callRows.map((row) => {
            const task = trackTasks.get(row.category)!;
            const guidance = task.levelGuidance?.[row.level as 0 | 33 | 66 | 100];
            return <div key={row.id} className="call-task">
              <div><strong>{task.name}</strong>
                {row.evidence && <p>{row.evidence}</p>}
                {guidance && <small>{guidance}</small>}
                {row.reviewed && <small>Reviewed</small>}
              </div>
              <div className="call-levels" role="group" aria-label={`Contribution level for ${task.name}`}>
                {REWARD_LEVELS.map((level, index) => <button key={level.value} type="button"
                  className="button" disabled={!editing} aria-pressed={row.level === level.value}
                  title={level.label} onClick={() => { if (row.level !== level.value) edit(row.id, { level: level.value }); }}>
                  Level {index}
                </button>)}
              </div>
            </div>;
          })}
          {!callRows.length && <p>This member has no {track} tasks. Add one in the full worksheet below.</p>}
        </div>
        <div className="rewards-actions call-review-actions">
          <button className="button" disabled={memberIndex < 1} onClick={() => navigateMember(roster[memberIndex - 1].id)}>
            <ArrowLeft size={16}/> Previous member
          </button>
          <button className="button primary" disabled={!memberPending.length && !nextMember} onClick={finishMember}>
            {memberPending.length ? (nextMember ? "Mark reviewed & next member" : "Mark member reviewed") : "Next member"} <ArrowRight size={16}/>
          </button>
        </div>
      </>}
      <details className="reward-secondary-tools" onToggle={(event) => setWorksheetOpen(event.currentTarget.open)}>
        <summary>Full worksheet · edit assignments, notes and individual reviews</summary>
      {worksheetOpen && <>
      <div className="rewards-totals">
        {(["grape", "usdc", "sol"] as const).map((token) => (
          <div key={token}>
            <small>{token.toUpperCase()} · ALL MEMBERS, AFTER CAPS</small>
            <strong>{format(result.allocated[token])}</strong>
          </div>
        ))}
      </div>
      <details className="reward-secondary-tools">
        <summary>Add a task for a member</summary>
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
      </details>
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
      <p className="muted">Zero rewards do not need review. Show them only if you want to change a level.</p>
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
                      aria-label={`${label} ${cat.name} contribution level`}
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
      <small>
        Row amounts are calculated task rewards before member caps. Totals above
        include caps across all rows. In imported-payout mode, task amounts are
        hidden because the original workbook’s final member payouts are
        authoritative.
      </small>
      </>}
      </details>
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

    </section>
  );
}
