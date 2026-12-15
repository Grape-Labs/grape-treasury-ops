"use client";
import { useRef, useState } from "react";
import { Upload, Download, X } from "lucide-react";
import { calculateRewards, parseCycle, type RewardCycle } from "@/lib/rewards";
import { proposalAllocation, REWARD_TEMPLATES, type RewardTemplate } from "@/lib/reward-proposals";
import type { WorkbookLink } from "@/lib/reward-workbook-links";
import { download } from "@/lib/treasury";
const EXAMPLES = [
  ["October 2026 · GRIPv3", "1f-MNR3Q7falz-rtZ9KzkTOcEbxUbknfQcije9b9QKH0"],
  ["September 2026 · GRIPv3", "1NvTk05JrrIcpKxCOqRH9yvHC2PQ6Hkh83iO-xrRVZRA"],
  ["December 2025 · GRIPv2", "18CtVPtTAYeBvwC_JhMYQIRwvpuInjHQsvSLwjkj8ipo"],
];
export default function RewardSheetImport({
  current,
  onImport,
  initiallyOpen = false,
  linked,
  program,
  disabled = false,
}: {
  initiallyOpen?: boolean;
  linked?: WorkbookLink[];
  program?: RewardTemplate;
  disabled?: boolean;
  current: RewardCycle;
  onImport: (cycle: RewardCycle) => boolean | void;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [url, setUrl] = useState(
    linked ? linked[0]?.url ?? "" : `https://docs.google.com/spreadsheets/d/${EXAMPLES[0][1]}/edit`,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<RewardCycle | null>(null);
  const [accepted, setAccepted] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  async function inspect(upload?: File) {
    if (pending || disabled || (!upload && !url)) return;
    setError("");
    setPreview(null);
    setAccepted(false);
    if (
      upload &&
      (upload.size > 12 * 1024 * 1024 ||
        !upload.name.toLowerCase().endsWith(".xlsx"))
    ) {
      setError("Choose the unchanged .xlsx workbook, up to 12 MB.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch(
        "/api/rewards/import",
        upload
          ? {
              method: "POST",
              headers: {
                "Content-Type":
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "X-Workbook-Name": encodeURIComponent(upload.name),
              },
              body: upload,
            }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ url }),
            },
      );
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Unable to import workbook.");
      setPreview(parseCycle(data.cycle));
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to import workbook. Please retry.",
      );
    } finally {
      setPending(false);
      if (file.current) file.current.value = "";
    }
  }
  const result = preview ? calculateRewards(preview) : null;
  const info = preview?.sheetImport;
  const allocation = preview && program ? proposalAllocation(preview, program) : null;
  return (
    <div className={linked ? "rewards-sheet-import" : "panel rewards-panel rewards-sheet-import"}>
      {!linked && <div className="rewards-section-title">
        <div>
          <h2>Import your existing reward sheets</h2>
          <p>
            Use the complete GRIPv2 or GRIPv3 workbook as it is. Members,
            wallets, scores, pools, caps and original member payouts come with
            it.
          </p>
        </div>
        <button
          className="button primary"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          {open ? <X size={16} /> : <Upload size={16} />}
          {open ? "Close importer" : "Import Google Sheet / Excel"}
        </button>
      </div>}
      {(linked || open) && (
        <>
          <form
            className="rewards-add"
            onSubmit={(e) => {
              e.preventDefault();
              void inspect();
            }}
          >
            {linked ? <div className="rewards-sheet-url">
              {linked.length > 1 && <label>Choose the emissions workbook
                <select disabled={pending} value={url} onChange={event => {
                  setUrl(event.target.value);
                  setPreview(null);
                  setAccepted(false);
                  setError("");
                }}>
                  {linked.map((link, index) => <option key={link.url} value={link.url}>{index + 1}. {link.label}</option>)}
                </select>
              </label>}
              {linked.length > 0 && <a href={url} target="_blank" rel="noopener noreferrer">{linked.length === 1 ? linked[0].label : "Open selected sheet"} ↗</a>}
            </div> : <label className="rewards-sheet-url">
              Google Sheets link
              <input
                type="url"
                required
                value={url}
                placeholder="https://docs.google.com/spreadsheets/d/…/edit"
                disabled={pending}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setPreview(null);
                  setAccepted(false);
                }}
              />
            </label>}
            {(!linked || linked.length > 0) && <button className={preview ? "button" : "button primary"} disabled={pending || !url || disabled}>
              {pending ? "Reading workbook…" : linked ? "Load rewards" : "Preview sheet"}
            </button>}
            <button
              type="button"
              className="button"
              disabled={pending || disabled}
              onClick={() => file.current?.click()}
            >
              <Upload size={16} /> Upload .xlsx
            </button>
          </form>
          <input
            hidden
            ref={file}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => { const upload = e.target.files?.[0]; if (upload) void inspect(upload); }}
          />
          {!linked && <>
          <div className="rewards-actions">
            {EXAMPLES.map(([label, id]) => (
              <button
                key={id}
                className="text-button"
                disabled={pending}
                onClick={() => {
                  setUrl(`https://docs.google.com/spreadsheets/d/${id}/edit`);
                  setPreview(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p>
            Private sheet? In Google Sheets choose{" "}
            <strong>File → Download → Microsoft Excel (.xlsx)</strong>, then
            upload that file here. No rearranging columns or copying rows.
          </p>
          </>}
          {error && (
            <div role="alert" className="rewards-issues">
              {error}
            </div>
          )}
          {preview && info && result && (
            <div className="rewards-import-preview">
              <h3>Import preview · {info.profile}</h3>
              {linked ? <>
                <p>Performance · {preview.proposalPeriods?.performance || "Unknown"} · Merit · {preview.proposalPeriods?.merit || "Unknown"}</p>
                <p>Check these dates against the proposal. This workbook may have changed since the vote.</p>
                <small>{info.source}</small>
              </> : <p>{preview.period}</p>}
              <div className="rewards-totals">
                <div>
                  <small>MEMBERS</small>
                  <strong>{preview.members.length}</strong>
                </div>
                <div>
                  <small>CONTRIBUTIONS</small>
                  <strong>{preview.contributions.length}</strong>
                </div>
                <div>
                  <small>CATEGORIES</small>
                  <strong>{preview.categories.length}</strong>
                </div>
              </div>
              {allocation && program && <p>
                <strong>{REWARD_TEMPLATES[program].label} · {allocation.recipients.length} recipients</strong>
                {" · "}{allocation.selectedTokens.map(token => `${allocation.total(token).toLocaleString(undefined, { maximumFractionDigits: 9 })} ${token.toUpperCase()}`).join(" · ")}
              </p>}
              <p>
                Full workbook totals ·{" "}
                <strong>
                  {result.allocated.grape.toLocaleString(undefined, {
                    maximumFractionDigits: 6,
                  })}{" "}
                  GRAPE ·{" "}
                  {result.allocated.usdc.toLocaleString(undefined, {
                    maximumFractionDigits: 6,
                  })}{" "}
                  USDC ·{" "}
                  {result.allocated.sol.toLocaleString(undefined, {
                    maximumFractionDigits: 9,
                  })}{" "}
                  SOL
                </strong>
              </p>
              {info.blockers.length ? (
                <div className="rewards-issues">
                  <strong>Source issues need resolution</strong>
                  <ul>
                    {info.blockers.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                  <p>
                    You can import this as a draft. Proposal export stays
                    blocked until the source issues are resolved.
                  </p>
                </div>
              ) : (
                <p className="rewards-ready">
                  Member payouts reconcile to all five source reward totals.
                </p>
              )}
              <details>
                <summary>Inspect imported members and payouts</summary>
                <div className="rewards-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Wallet</th>
                        <th>GRAPE</th>
                        <th>USDC</th>
                        <th>SOL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.members.map((m) => (
                        <tr key={m.id}>
                          <td>{m.name}</td>
                          <td>{m.wallet || "Missing"}</td>
                          <td>{m.total.grape.toLocaleString()}</td>
                          <td>{m.total.usdc.toLocaleString()}</td>
                          <td>{m.total.sol.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <ul>
                {info.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
              <label className="rewards-check">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />{" "}
                Accept the source scores, budgets and allocations for this
                draft. I can review them during the DAO call.
              </label>
              <p>
                This opens a separate draft and keeps your current worksheet.
              </p>
              <button
                className="button"
                onClick={() => download("grape-rewards-backup.json", JSON.stringify(current, null, 2))}
              >
                <Download size={16} /> Download current draft
              </button>
              <button
                className="button primary"
                disabled={!accepted || pending || disabled}
                onClick={() => {
                  const imported = onImport({
                    ...preview,
                    contributions: preview.contributions.map((r) => ({
                      ...r,
                      reviewed: true,
                    })),
                    policyConfirmed: false,
                  });
                  if (imported === false) return;
                  setOpen(false);
                  setPreview(null);
                }}
              >
                {linked ? "Open historical rewards" : "Import workbook"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
