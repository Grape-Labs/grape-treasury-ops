"use client";
import { useMemo, useState } from "react";
import {
  managerPeriods,
  importManagerPeriod,
} from "@/lib/grape-manager-import";
import {
  currentRewardMonth,
  startRewardMonth,
} from "@/lib/reward-period";
import type { RewardCycle } from "@/lib/rewards";
export default function ManagerBackupImport({
  input,
  onApply,
  onCancel,
  onBackup,
}: {
  input: unknown;
  onBackup?: () => void;
  onApply: (cycle: RewardCycle) => void;
  onCancel: () => void;
}) {
  const periods = useMemo(() => managerPeriods(input), [input]);
  const [selected, setSelected] = useState(
    periods.find((p) => p.active)?.id ?? periods[0].id,
  );
  const [mode, setMode] = useState<"new" | "restore">("restore");
  const [month, setMonth] = useState(() => currentRewardMonth());
  const [resolve, setResolve] = useState(false),
    [accepted, setAccepted] = useState(false);
  const preview = useMemo(() => {
    try {
      return { ...importManagerPeriod(input, selected, resolve), error: "" };
    } catch (e) {
      return {
        cycle: null,
        warnings: [],
        error: e instanceof Error ? e.message : "Unable to preview backup.",
      };
    }
  }, [input, selected, resolve]);
  return (
    <section
      className="panel rewards-panel"
      aria-label="Grape Manager backup preview"
    >
      <h2>Import rewards backup</h2>
      <p>Import Performance and Merit into a separate draft to review the scores.</p>
      <label>
        Saved period to load
        <select
          value={selected}
          onChange={(event) => {
            setSelected(event.target.value);
            setAccepted(false);
          }}
        >
          {periods.map((period) => (
            <option key={period.id} value={period.id}>
              {period.name}
              {period.active ? " (active in backup)" : ""}
            </option>
          ))}
        </select>
      </label>
      {preview.error && <p role="alert">{preview.error}</p>}
      <details open={preview.error.startsWith("Multiple positive scores") || undefined}>
        <summary>Import options</summary>
        <label className="rewards-check">
          <input
            type="checkbox"
            checked={mode === "new"}
            onChange={(event) => {
              setMode(event.target.checked ? "new" : "restore");
              setAccepted(false);
            }}
          />
          Use this backup for a different reward month
        </label>
        {mode === "new" && (
          <>
            <label>
              Reward month
              <input
                type="month"
                value={month}
                onChange={(event) => {
                  setMonth(event.target.value);
                  setAccepted(false);
                }}
              />
            </label>
            <p>Members, tasks, budgets and levels carry forward. Review the new month and Merit quarter before proposing.</p>
          </>
        )}
        <label className="rewards-check">
          <input
            type="checkbox"
            checked={resolve}
            onChange={(event) => {
              setResolve(event.target.checked);
              setAccepted(false);
            }}
          />
          Use the highest level for duplicate member and task rows. This can change rewards.
        </label>
        {onBackup && <button className="button" onClick={onBackup}>Download current draft</button>}
      </details>
      {preview.cycle && (
        <>
          <p>
            <strong>
              {preview.cycle.members.length} members ·{" "}
              {preview.cycle.categories.length} tasks ·{" "}
              {preview.cycle.contributions.length} scoring rows
            </strong>
          </p>
          <details>
            <summary>Import details and warnings</summary>
            <ul>
              {preview.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </details>
          <label className="rewards-check">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(event) => setAccepted(event.target.checked)}
            />
            I’ll review the recalculated rewards before proposing.
          </label>
          <div className="rewards-actions">
            <button
              className="button primary"
              disabled={
                !accepted ||
                (mode === "new" && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
              }
              onClick={() =>
                onApply(
                  mode === "new"
                    ? startRewardMonth(preview.cycle!, month)
                    : preview.cycle!,
                )
              }
            >
              Import and review
            </button>
            <button className="button" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </>
      )}
      {!preview.cycle && (
        <button className="button" onClick={onCancel}>
          Cancel import
        </button>
      )}
    </section>
  );
}
