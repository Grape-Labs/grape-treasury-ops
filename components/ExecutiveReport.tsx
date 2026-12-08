"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Download, Printer, X, Upload, Save } from "lucide-react";
import { Account, Reading, download } from "@/lib/treasury";
import {
  buildExecutiveReport,
  executiveReportHtml,
  ExecutiveReport as Report,
} from "@/lib/executive-report";
import {
  Capture,
  HISTORY_KEY,
  makeCapture,
  mergeCaptures,
  parseCaptureArchive,
  saveBrowserCapture,
} from "@/lib/report-history";
import { parseLegacyHistory, type LegacyHistory } from "@/lib/legacy-history";
import { parseCycle } from "@/lib/rewards";
import {
  monthlyRewardSpending,
  plannedMonthlySpend,
} from "@/lib/reward-spending";
import { useDialogFocus } from "@/lib/useDialogFocus";
export default function ExecutiveReport({
  accounts,
  readings,
  busy,
}: {
  accounts: Account[];
  readings: Record<string, Reading>;
  busy: boolean;
}) {
  const [base, setBase] = useState<Report | null>(null);
  const [logo, setLogo] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadedHtml, setLoadedHtml] = useState("");
  const [history, setHistory] = useState<Capture[]>([]);
  const [burnMode, setBurnMode] = useState<
    "history" | "budget" | "legacy" | "rewards"
  >("rewards");
  const [budget, setBudget] = useState("");
  const [rewardUsdc, setRewardUsdc] = useState("");
  const [rewardSol, setRewardSol] = useState("");
  const [recurring, setRecurring] = useState("1000");
  const [rewardBasis, setRewardBasis] = useState(
    "No reward draft loaded. Enter monthly reward payments below.",
  );
  const [includeAppendix, setIncludeAppendix] = useState(false);
  const [legacyHistory, setLegacyHistory] = useState<LegacyHistory | null>(
    null,
  );
  const frame = useRef<HTMLIFrameElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useDialogFocus(!!base);
  useEffect(() => {
    if (!base) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBase(null);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [base]);
  const frozenAccounts = useMemo(
    () => base?.rows.map(({ reading, ...account }) => account) ?? [],
    [base],
  );
  const frozenReadings = useMemo(
    () =>
      Object.fromEntries(
        base?.rows.flatMap((r) =>
          r.reading ? [[r.address, r.reading]] : [],
        ) ?? [],
      ),
    [base],
  );
  const quote = (mint: string) =>
    Object.values(frozenReadings)
      .flatMap((reading) => reading.holdings)
      .find(
        (holding) =>
          holding.mint === mint && holding.usd !== null && holding.usd > 0,
      )?.usd ?? null;
  const planned =
    rewardUsdc.trim() && rewardSol.trim() && recurring.trim()
      ? plannedMonthlySpend(
          Number(rewardUsdc),
          Number(rewardSol),
          Number(recurring),
          quote("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
          quote("So11111111111111111111111111111111111111112"),
        )
      : null;
  const spendingBasis = `Planned monthly rewards: ${rewardUsdc || "not entered"} USDC and ${rewardSol || "not entered"} SOL, plus ${recurring || "not entered"} USDC recurring payments. ${rewardBasis} Merit is averaged over its configured month count; GRAPE governance-power grants are excluded from cash spending. Amounts are editable assumptions, not confirmed executed payments. This model does not require historical captures. Other expenses and transaction costs are not automatically included.`;
  const report = useMemo(
    () =>
      base
        ? buildExecutiveReport(
            frozenAccounts,
            frozenReadings,
            base.generatedAt,
            {
              history,
              includeAppendix,
              burnMode: burnMode === "rewards" ? "budget" : burnMode,
              monthlyBudgetBasis:
                burnMode === "rewards" ? spendingBasis : undefined,
              legacyHistory: legacyHistory ?? undefined,
              monthlyBudgetUsd:
                burnMode === "rewards"
                  ? planned
                  : budget.trim()
                    ? Number(budget)
                    : null,
            },
          )
        : null,
    [
      base,
      frozenAccounts,
      frozenReadings,
      history,
      burnMode,
      budget,
      includeAppendix,
      legacyHistory,
      planned,
      spendingBasis,
    ],
  );
  const html = useMemo(
    () => (report ? executiveReportHtml(report, logo) : ""),
    [report, logo],
  );
  const printReady = !!html && loadedHtml === html;
  async function open() {
    setLoading(true);
    setError("");
    setStatus("");
    const frozen = buildExecutiveReport(accounts, readings);
    try {
      const raw = localStorage.getItem("grape-treasury-ops:rewards:v1");
      if (raw) {
        const source = monthlyRewardSpending(parseCycle(JSON.parse(raw)));
        setRewardUsdc(String(source.usdc));
        setRewardSol(String(source.sol));
        setRewardBasis(
          `Starting reward inputs from local cycle ${source.period || "without a period"}${source.reviewed ? " (reviewed)" : " (unreviewed draft)"}. Performance is assumed to recur monthly; confirm that assumption.`,
        );
      } else {
        setRewardUsdc("");
        setRewardSol("");
        setRewardBasis(
          "No reward draft loaded. Enter monthly reward payments below.",
        );
      }
    } catch {
      setRewardUsdc("");
      setRewardSol("");
      setRewardBasis(
        "The local reward draft could not be read. Enter monthly reward payments below.",
      );
    }

    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      setHistory(
        raw ? parseCaptureArchive(JSON.parse(raw), Date.now(), "saved") : [],
      );
    } catch {
      setHistory([]);
      setError(
        "Saved history could not be loaded. This report uses current readings; import a valid history archive to restore comparisons.",
      );
    }
    try {
      const source = await fetch("/api/treasury-history", {
        cache: "no-store",
      });
      if (source.ok) {
        const data = await source.json();
        setLegacyHistory(parseLegacyHistory(data.legacyHistory));
      } else {
        setLegacyHistory(null);
        setError(
          "Original report history is unavailable. Use saved captures or a budget scenario.",
        );
      }
    } catch {
      setLegacyHistory(null);
      setError("Original report history could not be loaded.");
    }
    try {
      let image = logo;
      if (!image) {
        const response = await fetch("/grape-logo.png");
        if (!response.ok)
          throw new Error("Logo could not be loaded. Please try again.");
        const blob = await response.blob();
        image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () =>
            reject(new Error("Report asset could not be loaded."));
          reader.readAsDataURL(blob);
        });
        setLogo(image);
      }
      setLoadedHtml("");
      setBase(frozen);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not prepare report.");
    } finally {
      setLoading(false);
    }
  }
  function save() {
    try {
      setHistory(saveBrowserCapture(frozenAccounts, frozenReadings));
      setStatus(
        "Capture saved in this browser. Re-saving unchanged observations does not create a new date.",
      );
      setError("");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Browser history could not be saved. Export a history backup instead.",
      );
    }
  }
  function exportHistory() {
    try {
      const captures = mergeCaptures(history, [
        makeCapture(frozenAccounts, frozenReadings, Date.now(), "current"),
      ]);
      download(
        "grape-treasury-capture-history.json",
        JSON.stringify({ version: 1, captures }, null, 2),
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Load readings before exporting a capture.",
      );
    }
  }
  return (
    <>
      <button className="button" disabled={busy || loading} onClick={open}>
        <FileText size={16} />
        {loading ? "Preparing…" : "Executive report"}
      </button>
      {error && !base && (
        <span className="error-text" role="alert">
          {error}
        </span>
      )}
      {report && (
        <div className="modal-backdrop report-backdrop">
          <section
            className="executive-report-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="executive-title"
          >
            <header className="report-toolbar">
              <div>
                <h2 id="executive-title">Executive report</h2>
                <p>Position · Trends · Runway · Evidence</p>
              </div>
              <div className="report-toolbar-actions">
                <button
                  className="button"
                  onClick={() =>
                    download(
                      `grape-executive-report-${new Date(report.generatedAt).toISOString().slice(0, 10)}.html`,
                      executiveReportHtml(report, logo, true),
                      "text/html;charset=utf-8",
                    )
                  }
                >
                  <Download size={15} />
                  Download HTML
                </button>
                <button
                  className="button primary"
                  disabled={!printReady}
                  onClick={() => {
                    try {
                      const win = frame.current?.contentWindow;
                      if (!win) throw new Error();
                      win.focus();
                      win.print();
                    } catch {
                      setError(
                        "Printing is unavailable here. Download the HTML report and print it from your browser.",
                      );
                    }
                  }}
                >
                  <Printer size={15} />
                  Print / Save PDF
                </button>
                <button
                  className="icon-button"
                  aria-label="Close executive report"
                  onClick={() => setBase(null)}
                >
                  <X size={21} />
                </button>
              </div>
            </header>
            <div className="report-controls-panel">
              <div className="report-history-actions">
                <span>
                  {report.analytics.legacy?.records.length ?? 0} original
                  records · {report.analytics.timeline.length} captures ·{" "}
                  {report.analytics.intervals.length} comparable intervals
                </span>
                <button className="button" onClick={save}>
                  <Save size={14} />
                  Save capture
                </button>
                <button
                  className="button"
                  onClick={() => file.current?.click()}
                >
                  <Upload size={14} />
                  Import history
                </button>
                <button className="button" onClick={exportHistory}>
                  <Download size={14} />
                  Export history
                </button>
              </div>
              <div className="report-scenario-controls">
                <label>
                  Runway model
                  <select
                    value={burnMode}
                    onChange={(e) =>
                      setBurnMode(
                        e.target.value as
                          "history" | "budget" | "legacy" | "rewards",
                      )
                    }
                  >
                    <option value="rewards">
                      Rewards + recurring payments (planned)
                    </option>
                    <option value="legacy">
                      Original reported USDC drawdown (approx.)
                    </option>
                    <option value="history">
                      Historical net reserve drawdown
                    </option>
                    <option value="budget">Monthly budget scenario</option>
                  </select>
                </label>
                {burnMode === "rewards" && (
                  <>
                    <label>
                      Monthly rewards · USDC
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={rewardUsdc}
                        onChange={(event) => setRewardUsdc(event.target.value)}
                        placeholder="Enter reward payments"
                      />
                    </label>
                    <label>
                      Monthly rewards · SOL
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={rewardSol}
                        onChange={(event) => setRewardSol(event.target.value)}
                        placeholder="Enter 0 if none"
                      />
                    </label>
                    <label>
                      Recurring payments · USDC / month
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={recurring}
                        onChange={(event) => setRecurring(event.target.value)}
                      />
                    </label>
                  </>
                )}
                {burnMode === "budget" && (
                  <label>
                    Monthly net spend (USD)
                    <input
                      aria-label="Monthly net spend in USD"
                      type="number"
                      min="0.01"
                      max="1000000000"
                      step="0.01"
                      placeholder="Enter a budget"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                    />
                  </label>
                )}
                <label className="report-stake-option">
                  <input
                    type="checkbox"
                    checked={includeAppendix}
                    onChange={(e) => setIncludeAppendix(e.target.checked)}
                  />
                  Include detailed account and history appendix
                </label>
              </div>
              {burnMode === "rewards" && (
                <p className="muted">
                  {spendingBasis}{" "}
                  {planned === null
                    ? "Enter valid amounts and load current USDC/SOL quotes to calculate this scenario."
                    : `Estimated monthly spending: ${planned.toLocaleString("en-US", { style: "currency", currency: "USD" })}.`}
                </p>
              )}
              {burnMode === "rewards" &&
                report &&
                report.readCount < report.rows.length && (
                  <p className="error-text">
                    Runway uses the known reserve subtotal.{" "}
                    {report.rows.length - report.readCount} account(s) are
                    unread and excluded, not treated as zero. Retry them or remove
                    confirmed closed accounts for a complete estimate.
                  </p>
                )}
              <p>
                Snapshots are saved locally after balance loads and refreshes.
                Import Treasury OPS capture JSON for older history.
                Native-history runway needs 28 days of comparable observations.
                The original-report scenario uses source-reported USDC drawdown
                at displayed precision; both reserve pools use that cash rate,
                with no separate historical SOL spending estimate. Balance
                drawdown is not audited operating spend.
              </p>
            </div>
            <input
              className="sr-only"
              type="file"
              accept="application/json,.json"
              ref={file}
              onChange={async (e) => {
                const selected = e.target.files?.[0];
                e.target.value = "";
                if (!selected) return;
                try {
                  if (selected.size > 5 * 1024 * 1024)
                    throw new Error(
                      "History archive must be smaller than 5 MB.",
                    );
                  const imported = parseCaptureArchive(
                    JSON.parse(await selected.text()),
                  );
                  const merged = mergeCaptures(history, imported);
                  setHistory(merged);
                  try {
                    localStorage.setItem(
                      HISTORY_KEY,
                      JSON.stringify({ version: 1, captures: merged }),
                    );
                    setStatus(
                      `Imported ${imported.length} captures. Matching observations will be compared.`,
                    );
                  } catch {
                    setError(
                      "History imported for this report, but browser storage is full. Export a backup before closing.",
                    );
                  }
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Invalid history archive.",
                  );
                }
              }}
            />
            {error && (
              <p className="error-text report-export-help" role="alert">
                {error}
              </p>
            )}
            {status && (
              <p className="report-export-help" role="status">
                {status}
              </p>
            )}
            <iframe
              ref={frame}
              title="Grape treasury executive report preview"
              srcDoc={html}
              sandbox="allow-same-origin allow-modals"
              onLoad={() => setLoadedHtml(html)}
            />
          </section>
        </div>
      )}
    </>
  );
}
