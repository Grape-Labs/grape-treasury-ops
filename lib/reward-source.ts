import type { Amounts, RewardCycle } from "./rewards";
export type ImportedAllocation = {
  member: string;
  performance: Amounts;
  merit: Amounts;
};
export type SheetImport = {
  source: string;
  importedAt: string;
  profile: string;
  mode: "snapshot" | "recalculate";
  fingerprint: string;
  allocations: ImportedAllocation[];
  totals: { performance: Amounts; merit: Amounts };
  warnings: string[];
  blockers: string[];
  sheets: string[];
};
export const inputFingerprint = (c: RewardCycle) =>
  JSON.stringify({
    ...(c.calculationProfile
      ? { calculationProfile: c.calculationProfile }
      : {}),
    months: c.months,
    performance: c.performance,
    merit: c.merit,
    caps: [c.performanceGrapeCap, c.meritGrapeCap, c.meritUsdcCap],
    ...(c.performanceUsdcCap != null || c.performanceSolCap != null
      ? {
          performanceExtraCaps: [
            c.performanceUsdcCap ?? null,
            c.performanceSolCap ?? null,
          ],
        }
      : {}),
    categories: c.categories.map(({ levelGuidance, ...cat }) => cat),
    members: c.members.map((m) => m.id),
    contributions: c.contributions.map((r) => [
      r.id,
      r.member,
      r.category,
      r.level,
    ]),
  });
export const importedSnapshotActive = (c: RewardCycle) =>
  !!c.sheetImport &&
  c.sheetImport.mode === "snapshot" &&
  c.sheetImport.fingerprint === inputFingerprint(c);

export const rewardFormulaProfile = (c: RewardCycle): "gripv2" | "gripv3" =>
  c.calculationProfile ??
  (c.sheetImport?.profile === "GRIPv2" ? "gripv2" : "gripv3");
