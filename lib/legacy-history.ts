export type LegacyPoint = {
  utcDay: string;
  reportedValue: number | null;
  liquidUsdc: number | null;
  totalSol: number | null;
  grape: number | null;
  approximate: boolean;
};
export type LegacyHistory = {
  version: 1;
  sourceUrl: string;
  observedOn: string;
  provenance: string;
  notes: string[];
  records: LegacyPoint[];
};
export function parseLegacyHistory(input: unknown): LegacyHistory {
  const v = input as LegacyHistory;
  if (
    v?.version !== 1 ||
    !Array.isArray(v.records) ||
    v.records.length > 120 ||
    !v.records.length
  )
    throw new Error("Invalid original report history.");
  const clean = (n: unknown) =>
    n === null
      ? null
      : typeof n === "number" && Number.isFinite(n) && n >= 0
        ? n
        : (() => {
            throw new Error("Invalid historical metric.");
          })();
  const records = v.records
    .map((p) => {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(p.utcDay) ||
        !Number.isFinite(Date.parse(p.utcDay)) ||
        new Date(p.utcDay).toISOString().slice(0, 10) !== p.utcDay
      )
        throw new Error("Invalid historical date.");
      return {
        utcDay: p.utcDay,
        reportedValue: clean(p.reportedValue),
        liquidUsdc: clean(p.liquidUsdc),
        totalSol: clean(p.totalSol),
        grape: clean(p.grape),
        approximate: !!p.approximate,
      };
    })
    .sort((a, b) => a.utcDay.localeCompare(b.utcDay));
  if (new Set(records.map((r) => r.utcDay)).size !== records.length)
    throw new Error("Duplicate historical dates.");
  return {
    version: 1,
    sourceUrl:
      "https://grape-treasury.starhorizonsofficial.workers.dev/treasury-report.html",
    observedOn: String(v.observedOn).slice(0, 10),
    provenance:
      typeof v.provenance === "string"
        ? v.provenance.slice(0, 1000)
        : "Original reported history",
    notes: Array.isArray(v.notes)
      ? v.notes
          .filter((n): n is string => typeof n === "string")
          .slice(0, 10)
          .map((n) => n.slice(0, 1000))
      : [],
    records,
  };
}
