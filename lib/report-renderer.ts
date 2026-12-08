import type { ExecutiveReport } from "./executive-report";
import { TYPE_LABELS, money, quantity, short } from "./treasury";
const esc = (v: string) =>
  v.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const date = (n: number | null) =>
  n === null
    ? "Not available"
    : new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(n);
const stamp = (n: number | null) =>
  n === null
    ? "No observations"
    : new Date(n).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const units = (n: number, digits = 2) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
const compact = (v: number) =>
  Math.abs(v) >= 1e6
    ? `${(v / 1e6).toFixed(1)}m`
    : Math.abs(v) >= 1000
      ? `${(v / 1000).toFixed(Math.abs(v) < 10000 ? 1 : 0)}k`
      : v.toFixed(0);
const signed = (v: number | null, usd = true) =>
  v === null
    ? "Unavailable"
    : `${v > 0 ? "+" : v < 0 ? "−" : ""}${usd ? money(Math.abs(v)) : quantity(Math.abs(v))}`;
const duration = (v: number | null, burn: number | null) =>
  v === null
    ? burn !== null && burn <= 0
      ? "Not depleting"
      : "Unavailable"
    : `${v < 0.1 ? "<0.1" : v.toFixed(1)} months`;
type Series = { name: string; color: string; values: (number | null)[] };
function lineChart(labels: string[], series: Series[], unit: string) {
  const values = series.flatMap((s) =>
    s.values.filter((n): n is number => n !== null && Number.isFinite(n)),
  );
  if (!values.length)
    return '<div class="chart-empty">No eligible observations yet. Save or import matching captures to build this view.</div>';
  const w = 780,
    h = 225,
    l = 64,
    r = 20,
    t = 20,
    b = 40;
  const min = Math.min(0, ...values),
    max = Math.max(...values, 1);
  const range = max - min || 1;
  const x = (i: number) =>
    l +
    (labels.length <= 1
      ? (w - l - r) / 2
      : (i / (labels.length - 1)) * (w - l - r));
  const y = (v: number) => t + ((max - v) / range) * (h - t - b);
  let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(series.map((s) => s.name).join(", "))} (${esc(unit)})">`;
  for (let i = 0; i < 5; i++) {
    const value = min + ((max - min) * i) / 4;
    const yy = y(value);
    svg += `<line x1="${l}" x2="${w - r}" y1="${yy}" y2="${yy}" stroke="#e9e9ef"/><text x="${l - 10}" y="${yy + 4}" text-anchor="end">${compact(value)}</text>`;
  }
  series.forEach((s) => {
    let segment = "";
    s.values.forEach((v, i) => {
      if (v === null) {
        segment = "";
        return;
      }
      const px = x(i),
        py = y(v);
      if (segment)
        svg += `<line x1="${segment.split(",")[0]}" y1="${segment.split(",")[1]}" x2="${px}" y2="${py}" stroke="${s.color}" stroke-width="2.5"/>`;
      svg += `<circle cx="${px}" cy="${py}" r="3.5" fill="white" stroke="${s.color}" stroke-width="2"><title>${esc(labels[i] || "")}: ${quantity(v)}</title></circle>`;
      segment = `${px},${py}`;
    });
  });
  const stride = Math.max(1, Math.ceil(labels.length / 7));
  labels.forEach((label, i) => {
    if (i % stride === 0 || i === labels.length - 1)
      svg += `<text x="${x(i)}" y="${h - 12}" text-anchor="middle">${esc(label)}</text>`;
  });
  svg += "</svg>";
  return `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}<span class="axis-unit">${esc(unit)}</span></div>${svg}`;
}
function spendingChart(intervals: ExecutiveReport["analytics"]["intervals"]) {
  const rows = intervals.slice(-12);
  if (!rows.length)
    return '<div class="chart-empty">At least two comparable captures are needed to measure net reserve drawdown.</div>';
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.cashMonthly)));
  return `<div class="drawdown-list">${rows.map((r) => `<div><span>${date(r.to)}</span><div class="drawdown-track"><i style="width:${(Math.abs(r.cashMonthly) / max) * 100}%;background:${r.cashMonthly >= 0 ? "#ab6035" : "#138b80"}"></i></div><strong>${r.cashMonthly > 0 ? "+" : r.cashMonthly < 0 ? "−" : ""}${units(Math.abs(r.cashMonthly))}</strong></div>`).join("")}</div>`;
}
export function executiveReportHtml(
  report: ExecutiveReport,
  logoDataUrl: string,
  standalone = false,
) {
  const a = report.analytics;
  const runwayText = (value: number | null, burn: number | null) =>
    (a.mode === "legacy" && value !== null ? "≈" : "") + duration(value, burn);
  const logo = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(logoDataUrl)
    ? `<img src="${logoDataUrl}" width="42" height="42" alt="Grape">`
    : "";
  const current = a.current;
  const points = a.timeline.filter((m) => m.comparableToCurrent && m.complete);
  const label = (n: number) =>
    new Intl.DateTimeFormat("en-GB", {
      month: "short",
      day: "2-digit",
      timeZone: "UTC",
    }).format(n);
  const labels = points.map((m) => label(m.capture.capturedAt));
  const useOriginal = !!a.legacy && points.length < 2;
  const chartLabels = useOriginal
    ? a.legacy!.records.map((p) => label(Date.parse(p.utcDay)))
    : labels;
  const originalIntervals = a.legacy
    ? a.legacy.records.slice(1).flatMap((b, i) => {
        const first = a.legacy!.records[i];
        const months =
          (Date.parse(b.utcDay) - Date.parse(first.utcDay)) /
          ((86400000 * 365.2425) / 12);
        return first.liquidUsdc !== null && b.liquidUsdc !== null && months > 0
          ? [
              {
                from: Date.parse(first.utcDay),
                to: Date.parse(b.utcDay),
                months,
                usdc: first.liquidUsdc - b.liquidUsdc,
                sol: 0,
                cashMonthly: (first.liquidUsdc - b.liquidUsdc) / months,
                solMonthly: 0,
              },
            ]
          : [];
      })
    : [];
  const topAccounts = report.rows
    .filter((r) => r.reading)
    .sort((a, b) => b.reading!.value - a.reading!.value)
    .slice(0, 5);
  const top = report.pricedHoldings.slice(0, 6);
  const otherAssetValue = report.pricedHoldings.slice(6).reduce((sum, h) => sum + (h.value ?? 0), 0);
  const changes = [
    ["Priced treasury value", a.previous?.value, current?.value, true],
    ["Liquid USDC (units)", a.previous?.usdc, current?.usdc, false],
    ["Liquid / scenario SOL (units)", a.previous?.sol, current?.sol, false],
    ["GRAPE (units)", a.previous?.grape, current?.grape, false],
  ] as const;
  const notes = [...report.notices];
  if (!a.previous)
    notes.push(
      "No prior complete capture with the same account scope and reference/RPC basis. Period changes are unavailable.",
    );
  if (a.scopeMismatch)
    notes.push(
      `${a.scopeMismatch} historical capture(s) have a different account scope or observation basis. They are listed in the history appendix but excluded from comparisons and charts.`,
    );
  if(a.partialReserves)notes.push(`Known reserves cover ${a.current!.readCount} of ${report.rows.length} tracked accounts. Unread accounts are excluded, not valued at zero: ${a.unreadAccounts.map(account=>`${account.label} (${account.address})`).join(", ")}. Runway uses only the known reserve subtotal and is not a complete treasury estimate.`);
  if(a.current && (a.current.cashUsd===null||a.current.solUsd===null))notes.push("Reserve valuation is unavailable where positive USDC or SOL holdings lack a valid quote. Missing prices are not treated as zero.");
  if (a.mode === "history" && !a.enoughHistory)
    notes.push(
      "Historical runway requires comparable complete captures spanning at least 28 days. Import matching history or select a monthly budget scenario.",
    );
  if (a.mode === "legacy")
    notes.push(
      "This scenario uses approximate liquid-USDC balance drawdown from the original report, not like-for-like Treasury OPS captures. Both reserve pools use that cash drawdown rate; separate historical SOL spending is not included. Different account coverage, rounding, internal transfers and inflows may affect the estimate.",
    );
  if (a.legacy)
    notes.push(
      "Original history is preserved at displayed precision from its authorized trend table as observed on " +
        a.legacy.observedOn +
        ". Historical source valuations and LP adjustments have not been independently revalued under Treasury OPS asset-safety rules, and never enter current treasury totals.",
    );
  if (a.includeStakedSol)
    notes.push(
      "The combined scenario includes recorded SOL from wallet, token and stake accounts, including Stake #4, valued at starting quotes. Staked SOL may require unstaking before it can be spent.",
    );
  if (a.timeline.some((m) => m.capture.origin === "imported"))
    notes.push(
      "Imported captures are user-supplied records. Their source and historical quotes have not been independently audited.",
    );
  const projectionHorizon = Math.max(
    12,
    Math.min(
      120,
      Math.ceil(Math.max(a.cashRunway ?? 0, a.combinedRunway ?? 0)),
    ),
  );
  const months = Array.from(
    { length: 7 },
    (_, i) => (projectionHorizon * i) / 6,
  );
  const projection = lineChart(
    months.map((m) => `+${m.toFixed(0)} mo`),
    [
      {
        name: "USDC reserve",
        color: "#11897f",
        values: months.map((m) =>
          a.cashReserve !== null && a.cashBurn !== null && a.cashBurn > 0
            ? Math.max(0, a.cashReserve - a.cashBurn * m)
            : null,
        ),
      },
      {
        name: a.includeStakedSol
          ? "USDC + SOL scenario (incl. stake)"
          : "USDC + liquid SOL",
        color: "#7851b0",
        values: months.map((m) =>
          a.combinedReserve !== null &&
          a.combinedBurn !== null &&
          a.combinedBurn > 0
            ? Math.max(0, a.combinedReserve - a.combinedBurn * m)
            : null,
        ),
      },
    ],
    "USD at starting quotes",
  );
  const modeLabel =
    a.mode === "legacy"
      ? "Original USDC drawdown scenario (approx.)"
      : a.mode === "budget"
        ? a.monthlyBudgetBasis ? "Planned rewards + recurring payments" : "Monthly budget scenario"
        : "Observed net reserve drawdown";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><title>Grape — Treasury Executive Report</title><style>
*{box-sizing:border-box}body{margin:0;color:#292333;background:#eae8ee;font:13px/1.65 Arial,Helvetica,sans-serif}.document{max-width:1080px;margin:25px auto;background:#fff;box-shadow:0 12px 50px #27143a14}.page{padding:42px 48px}.page+.page{border-top:12px solid #eeecf2}header{display:flex;justify-content:space-between;align-items:center;gap:15px;border-bottom:1px solid #e6e1ec;padding-bottom:22px}.brand{display:flex;align-items:center;gap:11px;font-size:23px;font-weight:700;color:#68429b}.brand img{border-radius:50%}.brand span{display:block;color:#9989ac;font-size:9px;letter-spacing:2.4px;margin-top:1px}.report-meta{text-align:right;font-size:10px;color:#8b8198}.report-meta strong{font-size:12px;display:block;color:#463651}.eyebrow{font-size:9px;letter-spacing:2px;color:#897099;font-weight:700;margin:26px 0 8px}h1{font-size:34px;line-height:1.2;letter-spacing:-1px;margin:0;font-weight:700}h2{font-size:19px;letter-spacing:-.4px;margin:0 0 5px}h3{font-size:13px;margin:0 0 7px}.intro{font-size:12px;color:#897d92;margin:10px 0 22px}.hero{background:#2b1d3d;color:#fff;border-radius:12px;padding:27px 30px;display:flex;justify-content:space-between;align-items:center;gap:20px;margin-top:24px}.hero-label{font-size:10px;letter-spacing:1px;color:#c5b4d8}.hero-value{font-size:43px;line-height:1.3;font-weight:700;letter-spacing:-1.3px}.hero-sub{font-size:10px;color:#b9a8cd;margin-top:5px}.hero-side{border-left:1px solid #615071;padding-left:28px;max-width:250px;font-size:12px;color:#d4c9df}.hero-side strong{color:#c4eb9d;font-size:24px;display:block}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:15px 0 24px}.metric{border:1px solid #e6dfed;background:#faf8fc;border-radius:8px;padding:15px 14px}.metric-label{font-size:10px;color:#82728f;display:block;min-height:17px}.metric strong{display:block;font-size:20px;letter-spacing:-.6px;line-height:1.4;margin:5px 0}.metric small{font-size:9px;line-height:1.6;color:#96899f;display:block}.negative{color:#ae4960}.positive{color:#14887d}.brief{display:flex;gap:15px;padding:15px 18px;border-left:3px solid #9d7fc2;background:#f6f2fa;margin-bottom:26px}.brief strong{font-size:11px;min-width:100px;color:#755196}.brief p{font-size:11px;color:#74677e;margin:0}.section-title{display:flex;justify-content:space-between;align-items:flex-end;gap:15px;margin-top:24px;margin-bottom:12px}.section-title p{font-size:10px;color:#93869c;margin:0}.pill{font-size:9px;color:#8b729e;background:#f3eef8;border:1px solid #e5daef;padding:4px 8px;border-radius:20px;white-space:nowrap}.chart-card{border:1px solid #e9e4ef;border-radius:9px;padding:16px 18px;background:#fff}.legend{display:flex;gap:17px;flex-wrap:wrap;font-size:9px;color:#83758f;align-items:center;margin-bottom:5px}.legend>span{display:flex;align-items:center;gap:5px}.legend i{width:7px;height:7px;border-radius:50%;display:inline-block}.legend .axis-unit{margin-left:auto;font-size:8px;color:#a396ad}svg{display:block;width:100%;height:auto}svg text{font:10px Arial,sans-serif;fill:#9d90a6}.chart-empty{min-height:180px;display:grid;place-items:center;text-align:center;padding:30px;font-size:12px;line-height:1.8;color:#9c8da7;background:#faf8fc;border-radius:6px}.caption{font-size:9px;line-height:1.8;color:#96899e;margin:9px 0 0}.two-col{display:grid;grid-template-columns:1fr 1fr;gap:22px}.asset-bars>div,.account-bars>div{display:grid;grid-template-columns:95px 1fr 94px;gap:12px;align-items:center;font-size:10px;padding:9px 0}.account-bars>div{grid-template-columns:135px 1fr 92px}.track{height:6px;background:#eee7f5;border-radius:4px;overflow:hidden}.track i{display:block;height:100%;border-radius:4px;background:#9674bc}.asset-bars strong,.account-bars strong{text-align:right;font-size:10px}.asset-bars span,.account-bars span{color:#7d6a8b;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px}th{text-align:left;font-size:9px;font-weight:600;background:#f8f5fb;color:#8b769b;padding:10px 8px;border-bottom:1px solid #dcd0e6}td{padding:11px 8px;border-bottom:1px solid #ede7f2;vertical-align:top;overflow-wrap:anywhere}.right{text-align:right}td small{font-size:8px;line-height:1.7;color:#9d8fa8}code{display:block;font:8px/1.8 monospace;color:#9a8ca5;overflow-wrap:anywhere;margin-top:3px}.account-col{width:39%}.source-col{width:25%}.note-box{border:1px solid #e6dbba;background:#fffaf0;border-radius:8px;padding:15px 18px;font-size:10px;color:#95835a;margin-top:20px}.note-box ul{margin:0;padding-left:15px}.note-box li{margin:6px 0}.methodology{font-size:10px;color:#93839e;line-height:1.9;margin-top:18px}.methodology p{margin:8px 0}.page-foot{border-top:1px solid #e9e1ef;margin-top:26px;padding-top:12px;display:flex;justify-content:space-between;gap:12px;font-size:9px;color:#ad9db8}.section-kicker{font-size:9px;color:#a08aac;letter-spacing:1.5px;margin:25px 0 5px}.drawdown-list{padding:12px 0}.drawdown-list>div{display:grid;grid-template-columns:85px 1fr 75px;gap:12px;align-items:center;font-size:9px;padding:7px 0;color:#93829f}.drawdown-track{height:7px;background:#f4eee8;border-radius:3px;overflow:hidden}.drawdown-track i{height:100%;display:block;border-radius:3px}.drawdown-list strong{text-align:right}.assumptions{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}.assumptions>div{padding:13px;background:#f8f5fb;border-radius:7px;font-size:10px;color:#96869f}.assumptions strong{display:block;color:#644b79;font-size:12px;margin:4px 0}.print-controls{max-width:1080px;margin:20px auto -10px;padding:10px 20px;font-size:12px;color:#756583;text-align:center}thead{display:table-header-group}tr,.hero,.metric,.chart-card,.note-box,.brief{break-inside:avoid}h2,h3{break-after:avoid}@page{size:A4;margin:13mm}@media print{body{background:white;font-size:11px}.document{margin:0;max-width:none;box-shadow:none}.page{padding:0}.page+.page{border:0;break-before:page}.print-controls{display:none}.hero{padding:23px}.hero-value{font-size:35px}.metrics{gap:7px}.metric{padding:12px 10px}.metric strong{font-size:17px}h1{font-size:30px}h2{font-size:17px}.page-foot{margin-top:20px}.two-col{gap:16px}.page{min-height:0}.capital-mix{display:none}.comparison-note{font-size:10px;color:#92819c;line-height:1.8;margin:14px 0}.section-title{margin-top:16px;margin-bottom:8px}.chart-card{padding:12px}.drawdown-list>div{padding:4px 0}.drawdown-list{padding:7px 0}.assumptions{margin:12px 0}.assumptions>div{padding:10px}td{padding:6px 7px}.page-foot{margin-top:14px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}@media screen and (max-width:700px){.document{margin:0}.page{padding:26px 21px}.hero{padding:22px;align-items:flex-start;flex-direction:column}.hero-side{border-left:0;border-top:1px solid #615071;padding:13px 0 0;max-width:none}.hero-value{font-size:35px}.metrics{grid-template-columns:1fr 1fr}.two-col{grid-template-columns:1fr}h1{font-size:28px}.brief{flex-direction:column;gap:6px}.assumptions{grid-template-columns:1fr}.account-bars>div{grid-template-columns:115px 1fr 85px}.report-meta{font-size:9px}.brand{font-size:20px}.asset-bars>div{grid-template-columns:80px 1fr 80px}}

/* White financial statement layout. */
body{background:#eceef1;color:#202936;font:12px/1.6 Arial,Helvetica,sans-serif}.document{box-shadow:0 6px 24px #17263812}.page{padding:36px 40px}.page+.page{border-top:1px solid #dce1e8}header{border-bottom:2px solid #243b55;padding-bottom:16px}.brand{font-size:19px;color:#243b55}.brand img{border-radius:0;width:32px;height:32px}.brand span{color:#707d8d;font-size:8px}.report-meta{color:#617084}.report-meta strong{color:#243b55}h1{font-size:26px;letter-spacing:-.6px}h2{font-size:16px;color:#243b55}h3{color:#243b55}.chapter-num,.section-kicker{font:10px/1.4 monospace;color:#617084;letter-spacing:1px;margin:22px 0 7px}.intro{font-size:10px;color:#617084;margin-bottom:25px}.statement-layout{display:grid;grid-template-columns:215px minmax(0,1fr);gap:30px}.summary-rail{border-right:1px solid #dce1e8;padding-right:24px}.rail-label{font-size:9px;font-weight:700;letter-spacing:1px;color:#697b91}.statement-value{display:block;font-size:28px;line-height:1.3;letter-spacing:-1px;margin:10px 0;color:#243b55}.summary-rail p{font-size:10px;color:#697b91}.summary-rail dl{margin:26px 0 15px}.summary-rail dt{font-size:10px;color:#617084;border-top:1px solid #dce1e8;padding-top:13px;margin-top:13px}.summary-rail dd{margin:4px 0 0;font-size:20px;font-variant-numeric:tabular-nums;color:#243b55}.summary-rail .rail-note{font-size:9px;line-height:1.8;margin:14px 0 24px}.statement-body .section-title:first-child{margin-top:0}table{font-variant-numeric:tabular-nums}th{font-size:9px;background:#f1f4f7;color:#52657b;border-color:#ccd5df}td{border-color:#e1e6ec;padding:11px 8px}td small,.ranked-accounts small{display:block;color:#697b91;font-size:9px}tfoot td{font-weight:700;border-top:2px solid #243b55;border-bottom:0}.asset-statement th:first-child{width:44%}.ranked-accounts>div{display:grid;grid-template-columns:24px 1fr auto;gap:12px;padding:10px 0;border-bottom:1px solid #e1e6ec;align-items:center;font-size:10px}.ranked-accounts strong{text-align:right;font-size:11px;font-variant-numeric:tabular-nums}.rank{color:#8999aa;font:11px monospace}.chart-card{border:0;border-top:1px solid #dce1e8;border-radius:0;padding:16px 0}.caption,.section-title p,.comparison-note{color:#617084}.pill{border-radius:2px;background:#f1f4f7;border-color:#dce1e8;color:#52657b}.assumptions{grid-template-columns:2fr 1fr 1fr;border-bottom:1px solid #dce1e8;gap:20px}.assumptions>div{background:white;border-radius:0;padding:12px 0;color:#617084}.assumptions strong{color:#243b55}.scenario-table td{padding:15px 8px}.scenario-table th:first-child{width:32%}.scenario-table tbody tr:last-child{background:#f5f7fa}.page-foot{color:#697b91;border-color:#dce1e8}.note-box{border-radius:0}.methodology{color:#617084}.legend{color:#52657b}svg text{fill:#63748a}.two-col{gap:28px}.drawdown-list>div{color:#52657b}@media print{body{font-size:11px}.page{padding:0}.statement-layout{grid-template-columns:170px minmax(0,1fr);gap:22px}.summary-rail{padding-right:18px}.statement-value{font-size:24px}.statement-body td{padding:8px 6px}.ranked-accounts>div{padding:8px 0}h1{font-size:24px}.assumptions{gap:14px}.chart-card{padding:12px 0}}@media screen and (max-width:700px){.page{padding:24px 20px}.statement-layout{grid-template-columns:1fr}.summary-rail{border-right:0;border-bottom:1px solid #dce1e8;padding:0 0 18px}.summary-rail dl{display:grid;grid-template-columns:1fr 1fr;gap:8px}.summary-rail dt{margin:0}.summary-rail dd{font-size:18px}.assumptions{grid-template-columns:1fr}.two-col{grid-template-columns:1fr}}

/* Grape blue section accents. */
header{border-bottom-color:#6170cf}.chapter-num,.section-kicker{color:#5363b8}.summary-rail{background:#edf0fc;border:1px solid #dce1f6;border-top:4px solid #6574d5;padding:20px 18px;align-self:start;border-radius:4px}.rail-label{color:#5664aa}.statement-value,.summary-rail dd{color:#35458f}.summary-rail p,.summary-rail dt{color:#58658a}.summary-rail dt{border-top-color:#d0d7ef}.section-title{background:#eef1fc;border-left:3px solid #6978d8;padding:10px 12px;align-items:center;margin-top:22px}.section-title h2{color:#3f4f9a}.section-title p{color:#65709a}.statement-body .section-title:first-child{margin-top:0}th{background:#5969bd;color:#fff;border-bottom-color:#5969bd}.asset-statement tbody tr:nth-child(even),.scenario-table tbody tr:nth-child(even){background:#f5f7fd}tfoot td{background:#e9edfb;color:#35458f;border-top-color:#6878cc}.ranked-accounts>div:nth-child(odd){background:#f5f7fd}.ranked-accounts>div{padding-left:10px;padding-right:10px}.rank{color:#6b79c2}.assumptions>div{background:#f0f3fc;border-top:2px solid #7d89d1;padding:12px}.pill{background:#eef1fc;color:#5261a7;border-color:#d7ddf4}.page-foot{border-top-color:#d5dcf4}@media print{.summary-rail{padding:16px 13px}.section-title{padding:8px 10px}.assumptions>div{padding:10px}}@media screen and (max-width:700px){.summary-rail{padding:18px;border:1px solid #dce1f6;border-top:4px solid #6574d5}}
</style></head><body>${standalone ? '<div class="print-controls">Use your browser’s Print menu (Ctrl+P / Cmd+P), then choose “Save as PDF”.</div>' : ""}<main class="document">
<section class="page"><header><div class="brand">${logo}<div>Grape<span>TREASURY OPS</span></div></div><div class="report-meta">REPORT DATE<strong>${date(report.generatedAt)}</strong>${report.live && report.snapshot ? "Mixed observation sources" : report.live ? "On-chain balance reads" : report.snapshot ? "Reference snapshot" : "NO BALANCE DATA"}</div></header><div class="chapter-num">01 / SUMMARY</div><h1>Treasury executive report</h1><p class="intro">Account balances, liquidity, historical changes and runway estimates.<br>Latest observation: ${stamp(report.newest)} · Prepared: ${stamp(report.generatedAt)}</p>
<div class="statement-layout"><aside class="summary-rail"><div class="rail-label">PRICED POSITION / USD</div><strong class="statement-value">${report.readCount ? money(report.accountTotal) : "Unavailable"}</strong><p>${report.readCount} / ${report.rows.length} accounts read</p><dl><dt>Liquid USDC · units</dt><dd>${current ? units(current.usdc) : "Unavailable"}</dd><dt>SOL in reserve scenario · units</dt><dd>${current ? units(current.sol,4) : "Unavailable"}</dd>${a.valueChange !== null && Number.isFinite(a.valueChange) ? `<dt>Comparable value change</dt><dd>${signed(a.valueChange)}</dd>` : ""}</dl>${a.valueChange !== null && Number.isFinite(a.valueChange) && a.previous ? `<p class="rail-note">Compared with ${date(a.previous.capture.capturedAt)}</p>` : ""}<div class="rail-label">VALUATION BASIS</div><p class="rail-note">Configured mint balances × available quotes. Unreviewed assets and NFT appraisals are excluded.</p></aside><div class="statement-body"><div class="section-title"><h2>Asset statement</h2><p>Six largest positions; remaining assets grouped</p></div><table class="asset-statement"><thead><tr><th>Asset / quantity</th><th class="right">Value · USD</th><th class="right">Weight</th></tr></thead><tbody>${top.map(h=>`<tr><td><strong>${esc(h.symbol)}</strong><small>${quantity(h.amount)} units</small></td><td class="right">${money(h.value ?? 0)}</td><td class="right">${report.allocationTotal>0 ? (((h.value ?? 0)/report.allocationTotal)*100).toFixed(1)+"%" : "—"}</td></tr>`).join("") || '<tr><td colspan="3">No priced holdings available.</td></tr>'}${report.pricedHoldings.length > 6 ? `<tr><td><strong>Other priced assets</strong><small>${report.pricedHoldings.length - 6} assets · see holdings CSV for detail</small></td><td class="right">${money(otherAssetValue)}</td><td class="right">${report.allocationTotal > 0 ? ((otherAssetValue / report.allocationTotal)*100).toFixed(1)+"%" : "—"}</td></tr>` : ""}</tbody><tfoot><tr><td>Total priced holdings</td><td class="right">${money(report.allocationTotal)}</td><td class="right">${report.allocationTotal>0 ? "100%" : "—"}</td></tr></tfoot></table><p class="caption">Weights use priced holdings only. Unpriced balances are excluded, not treated as having no value.</p><div class="section-title"><h2>Account concentration</h2><p>Five largest priced accounts</p></div><div class="ranked-accounts">${topAccounts.map((r,i)=>`<div><span class="rank">${String(i+1).padStart(2,"0")}</span><span>${esc(r.label)}<small>${esc(TYPE_LABELS[r.accountType])}</small></span><strong>${money(r.reading!.value)}<small>${report.accountTotal>0 ? ((r.reading!.value/report.accountTotal)*100).toFixed(1)+"%" : "—"}</small></strong></div>`).join("")}</div></div></div>
<footer class="page-foot"><span>Grape Treasury OPS · Executive position</span><span>Observation range: ${date(report.oldest)} – ${date(report.newest)}</span></footer></section>
<section class="page"><header><div><div class="section-kicker">02 / RESERVE ANALYSIS</div><h2>Reserve movements and runway</h2></div><span class="pill">${esc(modeLabel)}</span></header>${
    a.previous
      ? `<div class="section-title"><h2>Change since prior comparable capture</h2><p>${a.previous ? date(a.previous.capture.capturedAt) + " → " + date(report.newest) : "Awaiting a comparable earlier capture"}</p></div><table><thead><tr><th>Metric</th><th class="right">Previous</th><th class="right">Latest</th><th class="right">Movement</th></tr></thead><tbody>${changes.map(([name, prev, latest, usd], i) => `<tr><td>${name}</td><td class="right">${prev === undefined ? "Unavailable" : usd ? money(prev) : quantity(prev)}</td><td class="right">${latest === undefined ? "Unavailable" : usd ? money(latest) : quantity(latest)}</td><td class="right">${prev === undefined || latest === undefined || (i === 0 && a.valueChange === null) ? "Unavailable" : signed(latest - prev, usd)}</td></tr>`).join("")}</tbody></table><p class="caption">Valuation movement includes market prices and balance changes; it is not profit or operating spend. Comparisons require matching accounts, account types and observation basis.</p>
`
      : '<p class="comparison-note">No comparable prior Treasury OPS capture is available. Original adjusted history is shown separately; it is not a like-for-like current valuation change.</p>'
  }
<div class="assumptions"><div>Runway model<strong>${esc(modeLabel)}</strong>${a.mode === "budget" ? "Entered budget: " + (a.budget !== null ? money(a.budget) + "/month" : "not provided") : a.mode === "legacy" ? `${a.legacyMonths.toFixed(1)} months of original reported cash balances` : a.enoughHistory ? `${a.spanMonths.toFixed(1)} months across ${a.intervals.length} comparable intervals` : "At least 28 days of comparable observations required"}</div><div>${a.mode === "budget" ? "Planned monthly spending" : "USDC + SOL monthly drawdown"}<strong>${a.combinedBurn === null ? "Unavailable" : money(a.combinedBurn)}</strong>USD equivalent at starting quotes</div><div>${a.partialReserves ? "Known combined starting reserve" : "Combined starting reserve"}<strong>${a.combinedReserve === null ? "Unavailable" : money(a.combinedReserve)}</strong>${a.includeStakedSol ? "Includes recorded staked SOL" : "Excludes staked SOL and LP reserves"}</div></div>
${a.mode === "budget" && a.monthlyBudgetBasis ? `<p class="caption">${esc(a.monthlyBudgetBasis)}</p>` : ""}${a.partialReserves ? `<p class="caption"><strong>Partial reserve coverage: ${a.current!.readCount} / ${report.rows.length} accounts read.</strong> Estimates below use known holdings only. Unread accounts are excluded, not treated as zero. Missing: ${esc(a.unreadAccounts.map(account=>account.label).join(", "))}.</p>` : ""}<div class="section-title"><h2>Reserve scenario comparison</h2><p>Same model basis; different reserve coverage</p></div><table class="scenario-table"><thead><tr><th>Reserve pool</th><th class="right">${a.partialReserves ? "Known starting value" : "Starting value"}</th><th class="right">${a.mode === "budget" ? "Planned monthly spending" : "Monthly drawdown"}</th><th class="right">${a.partialReserves ? "Runway from known reserves" : "Estimated runway"}</th></tr></thead><tbody><tr><td>USDC only</td><td class="right">${a.cashReserve === null ? "Unavailable" : money(a.cashReserve)}</td><td class="right">${a.cashBurn === null ? "Unavailable" : money(a.cashBurn)}</td><td class="right"><strong>${runwayText(a.cashRunway,a.cashBurn)}</strong></td></tr><tr><td>${a.includeStakedSol ? "USDC + SOL including stake" : "USDC + liquid SOL"}</td><td class="right">${a.combinedReserve === null ? "Unavailable" : money(a.combinedReserve)}</td><td class="right">${a.combinedBurn === null ? "Unavailable" : money(a.combinedBurn)}</td><td class="right"><strong>${runwayText(a.combinedRunway,a.combinedBurn)}</strong></td></tr></tbody></table>
<div class="section-title"><h2>Reserve projection</h2><p>Fixed quotes · Constant drawdown · No new funding</p></div><div class="chart-card">${projection}<p class="caption">Both lines stop at zero. Non-positive historical drawdown is labelled “Not depleting”, not infinite runway. Projections exclude slippage, fees, price changes and withdrawal delays. Horizons longer than 120 months are clipped in the chart.</p></div>

<p class="caption">${report.live ? "Includes on-chain balance reads." : "Reference balances: refresh before a current review."} Unreviewed assets and NFT appraisals are excluded. Recorded stake-account SOL is included in the combined runway. Source-reported history is approximate and follows a different valuation basis. ${report.includeAppendix ? "See the evidence appendix for the complete account ledger, dates and methodology." : "Enable the detailed appendix for the full account ledger, source register and methodology."}</p><footer class="page-foot"><span>Grape Treasury OPS · Reserve analysis</span><span>Scenario assumptions are not funding commitments</span></footer></section><section class="page"><header><div><div class="section-kicker">03 / HISTORICAL REVIEW</div><h2>Balance history and reserve drawdown</h2></div><span class="pill">${useOriginal ? "Source-reported context" : "Comparable captures"}</span></header><div class="section-title"><div><h2>${useOriginal ? "Original reported treasury history" : "Treasury & liquid reserve trend"}</h2><p>${useOriginal ? date(Date.parse(a.legacy!.records[0].utcDay)) + " – " + date(Date.parse(a.legacy!.records.at(-1)!.utcDay)) + " · Adjusted source basis" : "Comparable complete captures · USD at each capture’s quotes"}</p></div><span class="pill">${useOriginal ? a.legacy!.records.length : points.length} observations</span></div><div class="chart-card">${
    useOriginal
      ? lineChart(
          chartLabels,
          [
            {
              name: "≈ Original reported treasury",
              color: "#7950ae",
              values: a.legacy!.records.map((p) => p.reportedValue),
            },
            {
              name: "Original liquid USDC",
              color: "#11897f",
              values: a.legacy!.records.map((p) => p.liquidUsdc),
            },
          ],
          "Source-reported USDC equivalent",
        )
      : lineChart(
          labels,
          [
            {
              name: "Priced treasury",
              color: "#7950ae",
              values: points.map((p) => (p.allPriced ? p.value : null)),
            },
            {
              name: "Liquid USDC value",
              color: "#11897f",
              values: points.map((p) => p.cashUsd),
            },
          ],
          "USD",
        )
  }<p class="caption">${useOriginal ? "Original monthly values are approximate/adjusted; gaps remain where the source had no complete value. They are historical context, not comparable current valuations. The detailed appendix contains the source register, dates and precision." : "Gaps indicate unavailable prices. A single observation is a point, not a trend. Different account scopes or reference/RPC bases are excluded."}</p></div>
<div class="two-col"><div><div class="section-title"><h2>${a.mode === "legacy" ? "Original reported USDC drawdown" : "Net USDC drawdown"}</h2></div><div class="chart-card">${spendingChart(a.mode === "legacy" ? originalIntervals : a.intervals)}<p class="caption">Monthly-equivalent units. Brown = net reserve reduction; teal = net increase. Transfers, swaps, rewards and funding affect balances. These bars do not identify operating expenses.</p></div></div><div><div class="section-title"><h2>SOL & GRAPE balances</h2></div><div class="chart-card">${lineChart(chartLabels, [{ name: useOriginal ? "Original reported total SOL" : "Total SOL (all tracked accounts)", color: "#3979b0", values: useOriginal ? a.legacy!.records.map((p) => p.totalSol) : points.map((p) => p.totalSol) }], "SOL units")}<p class="caption">Total SOL includes recorded stake-account balances, including Stake #4.</p></div><div class="section-title"><h2>GRAPE balance over time</h2></div><div class="chart-card">${lineChart(chartLabels, [{ name: useOriginal ? "≈ Original reported GRAPE (incl. legacy LP adjustments)" : "Configured GRAPE mint", color: "#7950ae", values: useOriginal ? a.legacy!.records.map((p) => p.grape) : points.map((p) => p.grape) }], "GRAPE units")}</div></div></div><footer class="page-foot"><span>Grape Treasury OPS · Historical review</span><span>Balance changes do not identify operating expenses</span></footer></section>${
    report.includeAppendix
      ? `
<section class="page"><header><div><div class="section-kicker">EVIDENCE & SCOPE</div><h2>Account ledger and report notes</h2></div><span class="pill">${report.rows.length} tracked accounts</span></header><div class="section-title"><h2>Account breakdown</h2></div><table><thead><tr><th class="account-col">Account / address</th><th>Type</th><th class="right">Priced value</th><th class="source-col">Source / observed</th></tr></thead><tbody>${report.rows.map((r) => `<tr><td><strong>${esc(r.label)}</strong><code>${esc(r.address)}</code></td><td>${esc(TYPE_LABELS[r.accountType])}</td><td class="right">${r.reading ? money(r.reading.value) : "Not read"}</td><td>${r.reading ? (r.reading.source === "rpc" ? "RPC read" : "Reference snapshot") : "Excluded"}<br><small>${r.reading ? stamp(r.reading.observedAt) : "No observation"}</small></td></tr>`).join("")}</tbody></table>
<div class="section-title"><h2>Capture register</h2><p>Latest 12 records · Complete archive available as JSON</p></div><table><thead><tr><th>Observation (UTC)</th><th>Coverage</th><th>Record</th><th class="right">Priced value</th><th>Comparable</th></tr></thead><tbody>${
          a.timeline
            .slice(-12)
            .map(
              (m) =>
                `<tr><td>${stamp(m.capture.capturedAt)}</td><td>${m.readCount}/${m.capture.accounts.length}</td><td>${m.capture.origin === "current" ? "Current report" : m.capture.origin === "imported" ? "User import" : "Browser capture"}</td><td class="right">${money(m.value)}</td><td>${m.comparableToCurrent && m.complete ? "Yes" : "No"}</td></tr>`,
            )
            .join("") ||
          '<tr><td colspan="5">No observations available.</td></tr>'
        }</tbody></table>
${a.legacy ? `<div class="section-title"><h2>Original report history register</h2><p>Source-reported context · UTC dates · ≈ = adjusted / approximate</p></div><table><thead><tr><th>Date</th><th class="right">Reported value</th><th class="right">Liquid USDC</th><th class="right">Total SOL</th><th>Basis</th></tr></thead><tbody>${a.legacy.records.map((p) => `<tr><td>${p.utcDay}</td><td class="right">${p.reportedValue === null ? "Unavailable" : (p.approximate ? "≈" : "") + money(p.reportedValue)}</td><td class="right">${p.liquidUsdc === null ? "Unavailable" : (p.approximate ? "≈" : "") + quantity(p.liquidUsdc)}</td><td class="right">${p.totalSol === null ? "Unavailable" : quantity(p.totalSol)}</td><td>${p.approximate ? "Adjusted legacy report" : "Daily source capture"}</td></tr>`).join("")}</tbody></table><p class="caption">Source: ${esc(a.legacy.sourceUrl)}. ${esc(a.legacy.provenance)} ${a.legacy.notes.map(esc).join(" ")}</p>` : ""}
<div class="note-box"><h3>Review before circulation</h3><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join("") || "<li>Review observation times, custody, pricing and scenario assumptions before circulation.</li>"}</ul></div><div class="methodology"><h3>Methodology & limitations</h3><p>Current treasury value is recalculated from available holdings of configured mint addresses. Unreviewed assets, NFT appraisals and supplied account-total overrides are excluded. Rows are observed sequentially at confirmed commitment, not at one atomic Solana slot. Missing or unread balances are not zero balances.</p><p>USDC reserves use wallet/token-labelled accounts. The combined scenario includes their native/wrapped SOL and recorded SOL in all stake-labelled accounts, including Stake #4. LP reserves are excluded. Staked SOL may require unstaking before use. Account labels do not establish custody.</p><p>Historical drawdown is (starting reserve units − ending reserve units) divided by elapsed days / 30.436875, including net inflows and outflows. At least 28 days of comparable complete captures are required. USDC and SOL drawdown are converted using the current capture’s respective quotes. Budget mode applies the entered USD budget to both reserve pools. The original-report scenario instead uses the source’s approximate first-to-last USDC balance drawdown, normalized by elapsed time and the current USDC quote, for both pools. It does not estimate historical SOL spending. Original source coverage and valuation adjustments differ from current policy. Runway is starting USD reserve / positive monthly USD drawdown. It is an estimate, not audited operating burn.</p><p>Live prices use the most liquid available Dexscreener base-token pair at refresh. No separate quote timestamp is retained in this report. Reference snapshot balances and prices come from the original tracker; historical imports are user-supplied. Legacy account-total overrides, NFT appraisals and LP adjustments are discarded. Configured status does not establish asset legitimacy or accurate pricing.</p><p>All times in this report are UTC. Generated ${esc(new Date(report.generatedAt).toISOString())}. No RPC credentials, wallet session or private keys are included. Imported text is escaped; scripts and external resources are blocked. Use the dashboard CSV export for all loaded token holdings.</p></div><footer class="page-foot"><span>Grape Treasury OPS · Evidence appendix</span><span>Member workspace · Database-free reporting</span></footer></section>`
      : ""
  }</main></body></html>`;
}
