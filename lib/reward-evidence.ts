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

// Apply only to editable drafts, never while validating signed archives.
// Preserve the original import trail separately from the DAO's work notes.
export function migrateImportedEvidence(cycle: RewardCycle): RewardCycle {
  let changed = false;
  const contributions = cycle.contributions.map((row) => {
    const notes = proposalEvidence(cycle, row);
    if (notes === row.evidence) return row;
    changed = true;
    const provenance = row.evidence
      .slice(0, row.evidence.length - notes.length)
      .trim();
    return {
      ...row,
      evidence: notes,
      importProvenance: row.importProvenance ?? provenance,
    };
  });
  return changed ? { ...cycle, contributions } : cycle;
}
