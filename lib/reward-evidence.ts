import type { Contribution, RewardCycle } from "./rewards";
// Older imports put spreadsheet provenance in the evidence field. Keep it in
// backups, but omit that generated prefix from published proposals. Work notes
// appended by the DAO remain intact; explicitly entered links remain intact.
export function proposalEvidence(
  cycle: RewardCycle,
  row: Contribution,
): string {
  const source = cycle.sheetImport?.source;
  if (!source || !row.evidence.startsWith(source)) return row.evidence;
  const suffix = row.evidence.slice(source.length);
  const imported =
    /^ — [^\r\n]*?, row \d+: [^\r\n]*?, LEVEL \d+ \(\d+%\)\./.exec(suffix);
  return imported ? suffix.slice(imported[0].length).trim() : row.evidence;
}
