import { periods } from "./governance-conflicts";
import type { GuideProgram, ProposalGuide } from "./proposal-guides";
import { parseCheckpointLink } from "./reward-collaboration";
import { REWARD_TEMPLATES } from "./reward-proposals";

export type SharedEntry = {
  url: string; period: string; revision: number; cycleId: string; hash: string; createdAt: string;
  periods?: { performance: string; merit: string };
  proposals?: Partial<Record<GuideProgram, string>>;
  snapshots?: Partial<Record<GuideProgram, string>>;
};
export type SnapshotLink = { id: string; hash?: string };

export function historySources(guide: ProposalGuide, origin: string) {
  const snapshots = new Map<string, SnapshotLink>();
  const checkpoints = new Map<string, string>();
  const trusted = new Set([origin, "https://treasuryops.governance.so", "https://grape-treasury-ops.vercel.app"]);
  const text = [guide.descriptionUrl, guide.body].join("\n");
  for (const line of text.split("\n")) {
    for (const [raw] of line.matchAll(/https?:\/\/[^\s<>"'\])]+/gi)) {
      try {
        const url = new URL(raw.replace(/[.,;]+$/, ""));
        if (!trusted.has(url.origin) || url.username || url.password) continue;
        if (url.hash.startsWith("#checkpoint=")) {
          const parsed = parseCheckpointLink(url.hash);
          checkpoints.set(parsed.id, url.hash);
          continue;
        }
        const id = /^\/rewards\/snapshot\/([\w-]{43})\/?$/.exec(url.pathname)?.[1];
        if (!id || url.hash || url.search) continue;
        const hash = /Worksheet SHA-256:\s*([a-f0-9]{64})\b/i.exec(line)?.[1]?.toLowerCase();
        if (!snapshots.has(id) || hash) snapshots.set(id, { id, hash });
      } catch { /* Ignore malformed or incomplete references. */ }
    }
  }
  return { snapshots: [...snapshots.values()], checkpoints: [...checkpoints.values()] };
}

// The history matcher also understands imported quarter labels such as Q3 (Jul-Sep) 2026.
export function sameHistoryPeriod(title: string, period: string, program: GuideProgram) {
  const track = REWARD_TEMPLATES[program].track;
  const keys = (value: string) => [...periods(value.replace(/(Q[1-4])\s*\([^)]*\)/gi, "$1 "))]
    .filter(key => key.includes(track === "merit" ? "-q" : "-m"));
  const expected = keys(title), candidate = keys(period);
  return expected.length === 1 && candidate.length === 1 && expected[0] === candidate[0];
}

export function checkpointMatches(entries: SharedEntry[], guide: ProposalGuide, program: GuideProgram, snapshots: SnapshotLink[] = []) {
  const track = REWARD_TEMPLATES[program].track;
  return entries.flatMap(entry => {
    const reason = entry.proposals?.[program] === guide.id ? "Saved proposal address matches"
      : snapshots.some(link => link.id === entry.snapshots?.[program]) ? "Saved worksheet link matches" : "Possible period match";
    const exact = reason !== "Possible period match";
    if (!exact && !sameHistoryPeriod(guide.title, entry.periods?.[track] || entry.period, program)) return [];
    return [{ entry, exact, reason }];
  }).sort((a, b) => Number(b.exact) - Number(a.exact));
}
