"use client";
import { useMemo, useState } from "react";
import {
  managerPeriods,
  importManagerPeriod,
} from "@/lib/grape-manager-import";
import {
  currentRewardMonth,
  rewardMonthLabel,
  startRewardMonth,
} from "@/lib/reward-period";
import type { RewardCycle } from "@/lib/rewards";
export default function ManagerBackupImport({
  input,
  onApply,
  onCancel,
  backsUpCurrentDraft = false,
}: {
  input: unknown;
  backsUpCurrentDraft?: boolean;
  onApply: (cycle: RewardCycle) => void;
  onCancel: () => void;
}) {
  const periods = useMemo(() => managerPeriods(input), [input]);
  const [selected, setSelected] = useState(
    periods.find((p) => p.name === rewardMonthLabel(currentRewardMonth()))
      ?.id ??
      periods.find((p) => p.active)?.id ??
      periods[0].id,
  );
  const [mode, setMode] = useState<"new" | "restore">("new");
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
      <h2>Import Performance & Merit worksheets</h2>
      <p>
        {periods.length} saved periods detected. Choose one to import as a draft
        with both worksheets. Your file stays in this browser and is not
        uploaded.
      </p>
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
      <div className="panel rewards-panel">
        <h3>Import → review rewards → prepare Gist & proposal</h3>
        <label className="rewards-check">
          <input
            type="radio"
            name="manager-import-mode"
            checked={mode === "new"}
            onChange={() => {
              setMode("new");
              setAccepted(false);
            }}
          />
          Start {rewardMonthLabel(currentRewardMonth())} from these saved
          worksheets (recommended)
        </label>
        {mode === "new" && (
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
        )}
        <label className="rewards-check">
          <input
            type="radio"
            name="manager-import-mode"
            checked={mode === "restore"}
            onChange={() => {
              setMode("restore");
              setAccepted(false);
            }}
          />
          Keep the saved reward period
        </label>
        <p>
          {mode === "new"
            ? "Members, tasks, budgets and levels carry forward as starting values with live recalculation. Review them for the new month. Proposal edits, published document links and call records are not carried forward. Merit uses the selected month’s quarter; confirm that quarter and its duration before proposing."
            : "The saved period stays unchanged. Imported scores still need review before a new proposal."}
        </p>
      </div>
      <details>
        <summary>Duplicate-row conversion</summary>
        <label className="rewards-check">
          <input
            type="checkbox"
            checked={resolve}
            onChange={(event) => {
              setResolve(event.target.checked);
              setAccepted(false);
            }}
          />
          Use the highest level when multiple positive rows exist for the same
          member/task. This changes row structure and may change rewards;
          compare against the original app.
        </label>
      </details>
      {preview.error && <p role="alert">{preview.error}</p>}
      {preview.cycle && (
        <>
          <p>
            <strong>
              {preview.cycle.members.length} members ·{" "}
              {preview.cycle.categories.length} tasks ·{" "}
              {preview.cycle.contributions.length} scoring rows
            </strong>
          </p>
          <p>
            Performance budgets:{" "}
            {preview.cycle.performance.grape.toLocaleString("en-US")} GRAPE ·{" "}
            {preview.cycle.performance.usdc.toLocaleString("en-US", {
              maximumFractionDigits: 6,
            })}{" "}
            USDC ·{" "}
            {preview.cycle.performance.sol.toLocaleString("en-US", {
              maximumFractionDigits: 9,
            })}{" "}
            SOL. Merit duration: {preview.cycle.months} months.
          </p>
          <div className="rewards-totals">
            {(["performance", "merit"] as const).map((track) => (
              <div key={track}>
                <strong>
                  {track === "performance"
                    ? "Performance worksheet"
                    : "Merit worksheet"}
                </strong>
                <p>
                  {
                    preview.cycle!.categories.filter(
                      (category) => category.track === track,
                    ).length
                  }{" "}
                  tasks ·{" "}
                  {
                    preview.cycle!.contributions.filter((row) =>
                      preview.cycle!.categories.some(
                        (category) =>
                          category.id === row.category &&
                          category.track === track,
                      ),
                    ).length
                  }{" "}
                  scoring rows
                </p>
                <small>
                  {track === "performance"
                    ? "GRIP GRAPE · GUBA USDC · SOL"
                    : "GRAPE Merit · GUBA Merit USDC"}
                </small>
              </div>
            ))}
          </div>
          <p>
            Both worksheets use the same member directory. After import, switch
            between Performance and Merit in Set levels to edit their separate
            scores. Merit budgets cover {preview.cycle.months} months:{" "}
            {(preview.cycle.merit.grape * preview.cycle.months).toLocaleString(
              "en-US",
            )}{" "}
            GRAPE and{" "}
            {(preview.cycle.merit.usdc * preview.cycle.months).toLocaleString(
              "en-US",
            )}{" "}
            USDC.
          </p>
          <ul>
            {preview.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <label className="rewards-check">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(event) => setAccepted(event.target.checked)}
            />
            I understand the conversion warnings. Import unreviewed scores and
            recalculate with this tool; do not certify source payouts.
          </label>
          <p className="muted">
            {backsUpCurrentDraft
              ? "Importing replaces your current draft. First, we’ll download a safety backup of that existing draft so you can recover it. Your incoming file stays unchanged."
              : "Your current draft is empty. The worksheets will import directly; no extra backup file will download."}
          </p>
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
              Import both worksheets & review rewards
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
