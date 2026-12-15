import { validateGistGuide, type PersonalGistGuide } from "./github-gists";
import { validProposalSnapshotRef, type ProposalSnapshotRef } from "./proposal-snapshot";
import { validLineage, type VersionLineage } from "./version-lineage";
import { proposalEvidence } from "./reward-evidence";
import {
  importedSnapshotActive,
  rewardFormulaProfile,
  type SheetImport,
} from "./reward-source";
import {
  GUIDE_PROGRAMS,
  validateProposalGuide,
  type ProposalGuide,
  type GuideProgram,
} from "./proposal-guides";
import { rewardRuleDescription } from "./reward-scoring";
import categories from "@/data/reward-categories.json";
import { validAddress } from "./treasury";
export type RewardStep = "template" | "call" | "review" | "policy" | "proposal";
export type Track = "performance" | "merit";
export type Amounts = { grape: number; usdc: number; sol: number };
export type Category = {
  id: string;
  name: string;
  track: Track;
  ratio: number;
  singleCap: number;
  multiCap: number;
  tokenRatios?: Partial<Amounts>;
  levelGuidance?: Partial<Record<0 | 33 | 66 | 100, string>>;
};
export type Member = { id: string; name: string; wallet: string };
export type Call = {
  id: string;
  date: string;
  title: string;
  attendees: string[];
  notes: string;
};
export type Contribution = {
  id: string;
  member: string;
  category: string;
  level: number;
  evidence: string;
  reviewed: boolean;
  importedLevel?: number;
  importProvenance?: string;
};
export type RewardCycle = {
  versionLineage?: VersionLineage;
  forkedFrom?: VersionLineage;
  version: 1;
  calculationProfile?: "gripv2" | "gripv3";
  sheetImport?: SheetImport;
  title: string;
  period: string;
  proposalPeriods?: { performance: string; merit: string };
  proposalProgram?: GuideProgram;
  proposalTextEdits?: Partial<
    Record<GuideProgram, { text: string; basis: string }>
  >;
  proposalRecords?: Partial<Record<GuideProgram, { address: string; status: "draft" | "unverified"; recordedAt: string }>>;
  proposalSnapshots?: Partial<Record<GuideProgram, ProposalSnapshotRef>>;
  proposalDocuments?: Partial<Record<GuideProgram, { url: string; text?: string; previewText?: string }>>;
  proposalGistGuides?: Partial<Record<GuideProgram, PersonalGistGuide>>;
  proposalGuides?: Partial<Record<GuideProgram, ProposalGuide>>;
  months: number;
  performance: Amounts;
  merit: Amounts;
  performanceGrapeCap: number | null;
  performanceUsdcCap?: number | null;
  performanceSolCap?: number | null;
  meritGrapeCap: number | null;
  meritUsdcCap: number | null;
  categories: Category[];
  members: Member[];
  calls: Call[];
  contributions: Contribution[];
  policyConfirmed: boolean;
};
export const SOURCE =
  "https://docs.google.com/spreadsheets/d/1f-MNR3Q7falz-rtZ9KzkTOcEbxUbknfQcije9b9QKH0/edit";
export const zero = (): Amounts => ({ grape: 0, usdc: 0, sol: 0 });
export const freshCycle = (): RewardCycle => ({
  version: 1,
  title: "Grape DAO rewards",
  period: "",
  months: 3,
  performance: zero(),
  merit: zero(),
  performanceGrapeCap: null,
  meritGrapeCap: null,
  meritUsdcCap: null,
  categories: categories as Category[],
  members: [],
  calls: [],
  contributions: [],
  policyConfirmed: false,
});
const tokens = ["grape", "usdc", "sol"] as const;
// Port of October GRIPv3 O/R/U (performance), O/X (merit), and REF member caps.
// Merit USDC rounds each contribution to whole units, as column X does.
export function calculateRewards(c: RewardCycle) {
  const useSourcePayouts = importedSnapshotActive(c);
  const legacy = rewardFormulaProfile(c) === "gripv2";
  const rows = c.contributions.map((row) => {
    const cat = c.categories.find((x) => x.id === row.category)!;
    const peers = c.contributions.filter((x) => x.category === row.category);
    const score = row.level / 100;
    const total = peers.reduce((n, x) => n + x.level / 100, 0);
    const active = peers.filter((x) => x.level > 0).length;
    const factor = !total
      ? 0
      : cat.track === "performance"
        ? active === 1
          ? cat.singleCap * score
          : (cat.multiCap * score) / total
        : score === total
          ? score / peers.length
          : score / total;
    const amount = zero();
    for (const token of tokens) {
      const pool =
        (cat.track === "performance" ? c.performance : c.merit)[token] *
        (cat.tokenRatios?.[token] ?? cat.ratio) *
        (cat.track === "merit" ? c.months : 1);
      if (legacy) {
        const count =
          cat.track === "performance" && token === "grape"
            ? active
            : peers.length;
        const legacyFactor = !total
          ? 0
          : score === total
            ? score / count
            : score / total;
        const raw = pool * legacyFactor;
        amount[token] =
          cat.track === "merit" && token === "sol"
            ? 0
            : token === "sol"
              ? raw
              : Math.round(raw);
        continue;
      }
      amount[token] =
        cat.track === "merit" && token === "sol"
          ? 0
          : cat.track === "merit" && token === "usdc"
            ? Math.round(pool * factor)
            : pool * factor;
    }
    return { ...row, amount };
  });
  const members = c.members.map((m) => {
    const performance = zero(),
      merit = zero();
    for (const row of rows.filter((x) => x.member === m.id)) {
      const target =
        c.categories.find((x) => x.id === row.category)!.track === "performance"
          ? performance
          : merit;
      for (const token of tokens) target[token] += row.amount[token];
    }
    if (useSourcePayouts) {
      const saved = c.sheetImport!.allocations.find((a) => a.member === m.id);
      Object.assign(performance, saved?.performance ?? zero());
      Object.assign(merit, saved?.merit ?? zero());
    }
    const uncapped = {
      grape: performance.grape + merit.grape,
      usdc: performance.usdc + merit.usdc,
      sol: performance.sol,
    };
    if (!useSourcePayouts) {
      performance.grape = Math.min(
        performance.grape,
        c.performanceGrapeCap ?? Infinity,
      );
      performance.usdc = Math.min(
        performance.usdc,
        c.performanceUsdcCap ?? Infinity,
      );
      performance.sol = Math.min(
        performance.sol,
        c.performanceSolCap ?? Infinity,
      );
      merit.grape = Math.min(merit.grape, c.meritGrapeCap ?? Infinity);
      merit.usdc = Math.min(merit.usdc, c.meritUsdcCap ?? Infinity);
    }
    return {
      ...m,
      performance,
      merit,
      uncapped,
      total: {
        grape: performance.grape + merit.grape,
        usdc: performance.usdc + merit.usdc,
        sol: performance.sol,
      },
    };
  });
  const allocated = zero(),
    budget = zero();
  for (const token of tokens) {
    allocated[token] = members.reduce((n, m) => n + m.total[token], 0);
    budget[token] =
      c.performance[token] + (token === "sol" ? 0 : c.merit[token] * c.months);
  }
  return {
    rows,
    members,
    allocated,
    budget,
    remaining: {
      grape: budget.grape - allocated.grape,
      usdc: budget.usdc - allocated.usdc,
      sol: budget.sol - allocated.sol,
    },
  };
}
export function proposalReviewRows(
  c: RewardCycle,
  scope?: { track: Track; tokens: readonly (keyof Amounts)[] },
  result = calculateRewards(c),
) {
  const contributions = scope
    ? c.contributions.filter((row) =>
        c.categories.some(
          (cat) => cat.id === row.category && cat.track === scope.track,
        ),
      )
    : c.contributions;
  const selectedTokens = scope?.tokens ?? tokens;
  const rewarded = result.members.filter((m) =>
    selectedTokens.some((t) => Number((scope ? m[scope.track] : m.total)[t].toFixed(t === "sol" ? 9 : 6)) > 0),
  );
  const pending = contributions.filter((row) =>
    !row.reviewed && rewarded.some((member) => member.id === row.member) &&
    result.rows.some((award) => award.id === row.id && selectedTokens.some((token) => award.amount[token] > 0)),
  );
  return { contributions, rewarded, pending, selectedTokens };
}
export function proposalIssues(
  c: RewardCycle,
  scope?: { track: Track; tokens: readonly (keyof Amounts)[]; period: string },
): string[] {
  const issues: string[] = [];
  if (c.sheetImport?.mode === "snapshot") {
    if (!importedSnapshotActive(c))
      issues.push(
        "Imported calculation inputs changed. Reimport the workbook to restore its payouts, or explicitly switch to app calculation rules.",
      );
    issues.push(...c.sheetImport.blockers);
  }
  if (!(scope?.period ?? c.period).trim())
    issues.push("Enter the reward period.");
  if (!c.policyConfirmed)
    issues.push("Confirm budgets, category weights, period and member caps.");
  const result = calculateRewards(c);
  const { contributions, rewarded, pending: rows, selectedTokens } = proposalReviewRows(c, scope, result);
  const pending = rows.length;
  if (!contributions.length && !(scope && importedSnapshotActive(c)))
    issues.push("Add contributions to review.");
  if (pending)
    issues.push(
      scope
        ? `Review ${pending} ${scope.track === "performance" ? "Performance" : "Merit"} contribution${pending === 1 ? "" : "s"} for this proposal.`
        : "Review every contribution in this reward cycle.",
    );
  if (
    !result.members.some((m) =>
      tokens.some((t) => (scope ? m[scope.track] : m.total)[t] > 0),
    )
  )
    issues.push("Configure a funded pool and a positive score.");
  if (rewarded.some((m) => !validAddress(m.wallet)))
    issues.push("Every rewarded member needs a valid Solana wallet.");
  if (new Set(rewarded.map((m) => m.wallet)).size !== rewarded.length)
    issues.push("Rewarded members must have distinct wallets.");
  if (
    selectedTokens.some((t) => {
      const budget = scope
        ? c[scope.track][t] * (scope.track === "merit" ? c.months : 1)
        : result.budget[t];
      const allocated = scope
        ? result.members.reduce((sum, m) => sum + m[scope.track][t], 0)
        : result.allocated[t];
      return budget - allocated < -Math.max(1e-7, budget * 1e-8);
    })
  )
    issues.push(
      "Allocations exceed the budget; adjust category weights or pools.",
    );
  return issues;
}
const clean = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/[|`<>\[\]#*_\\]/g, " ")
    .trim();
export function rewardProposal(c: RewardCycle) {
  const result = calculateRewards(c),
    issues = proposalIssues(c);
  const fmt = (a: Amounts) =>
    `${a.grape.toFixed(6)} GRAPE / ${a.usdc.toFixed(6)} USDC / ${a.sol.toFixed(9)} SOL`;
  return [
    `# ${clean(c.title)} — ${clean(c.period)}`,
    `Status: ${issues.length ? "DRAFT — " + issues.join(" ") : "Ready for DAO proposal review"}`,
    "",
    "## Decision requested",
    `Approve the following member allocations for ${clean(c.period)}. Execution requires a separate governance proposal and treasury transaction.`,
    "",
    `Total requested: ${fmt(result.allocated)}`,
    `Budget: ${fmt(result.budget)}`,
    `Unallocated (retained; no redistribution): ${fmt(result.remaining)}`,
    "",
    "## Member allocations",
    "Member | Wallet | GRIP Performance GRAPE | GUBA Performance USDC | GUBA SOL incentive | GRAPE Merit | GUBA Merit USDC",
    "--- | --- | ---: | ---: | ---: | ---: | ---:",
    ...result.members
      .filter((m) => tokens.some((t) => m.total[t] > 0))
      .map(
        (m) =>
          `${clean(m.name)} | ${clean(m.wallet)} | ${m.performance.grape.toFixed(6)} | ${m.performance.usdc.toFixed(6)} | ${m.performance.sol.toFixed(9)} | ${m.merit.grape.toFixed(6)} | ${m.merit.usdc.toFixed(6)}`,
      ),
    "",
    "## Contribution assessments",
    ...c.contributions.map(
      (r) =>
        `- ${clean(c.members.find((m) => m.id === r.member)?.name ?? "Unknown")}: ${clean(c.categories.find((x) => x.id === r.category)?.name ?? "Unknown")} — ${r.level}% — ${r.reviewed ? "reviewed" : "pending"}. ${clean(proposalEvidence(c, r))}${c.categories.find((cat) => cat.id === r.category)?.levelGuidance?.[r.level as 0 | 33 | 66 | 100] ? " Task criteria: " + clean(c.categories.find((cat) => cat.id === r.category)!.levelGuidance![r.level as 0 | 33 | 66 | 100]!) : ""}`,
    ),
    "",
    "## DAO calls",
    ...c.calls.map(
      (call) =>
        `- ${clean(call.date)} ${clean(call.title)}. Attendees: ${call.attendees.map((id) => clean(c.members.find((m) => m.id === id)?.name ?? "Unknown")).join(", ")}. ${clean(call.notes)}`,
    ),
    "",
    "## Calculation policy",
    (importedSnapshotActive(c)
      ? "Allocations are the saved final member rewards from the imported workbook, reconciled against EMISSIONS RESULTS. The source workbook determines rounding, caps and formula behavior. The following app calculation description applies only after explicitly switching calculation modes. "
      : "") +
      rewardRuleDescription(c, "performance") +
      " " +
      rewardRuleDescription(c, "merit") +
      " Attendance is evidence only and does not automatically award tokens.",
    `Performance pools: ${fmt(c.performance)}. Merit monthly pools: ${fmt(c.merit)} × ${c.months} months.`,
    `Member caps: GRIP Performance GRAPE ${c.performanceGrapeCap ?? "none"}; GUBA USDC ${c.performanceUsdcCap ?? "none"}; GUBA SOL ${c.performanceSolCap ?? "none"}; Merit GRAPE ${c.meritGrapeCap ?? "none"}; Merit USDC ${c.meritUsdcCap ?? "none"}.`,
    ...c.categories.map(
      (cat) =>
        `- ${cat.id} ${clean(cat.name)}: ${(cat.ratio * 100).toFixed(6)}%; single cap ${cat.singleCap}; multi cap ${cat.multiCap}.`,
    ),
    "Review record: current task levels, DAO review notes, applied policy and recipient amounts are recorded in this reward cycle.",
    `Allocation mode: ${importedSnapshotActive(c) ? "original workbook payouts preserved" : "app calculation rules"}.`,
    ...Object.values(c.proposalGuides ?? {})
      .filter(Boolean)
      .map((guide) => `Proposal reference: ${guide!.url}`),
    "",
    "Wallet addresses, evidence, scoring and policy require DAO review. This document does not submit a proposal or execute payments.",
  ].join("\n");
}
export function parseCycle(input: unknown): RewardCycle {
  const c = input as RewardCycle;
  const num = (n: unknown) =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1e15;
  const str = (s: unknown) => typeof s === "string" && s.length <= 20000;
  if (
    !c ||
    c.version !== 1 ||
    !str(c.title) ||
    !str(c.period) ||
    !num(c.months) ||
    c.months < 1 ||
    c.months > 12 ||
    !Number.isInteger(c.months) ||
    typeof c.policyConfirmed !== "boolean"
  )
    throw Error("Invalid reward cycle.");
  if ((c.versionLineage !== undefined && !validLineage(c.versionLineage)) || (c.forkedFrom !== undefined && !validLineage(c.forkedFrom)))
    throw Error("Invalid reward version lineage.");
  for (const pool of [c.performance, c.merit])
    if (!pool || tokens.some((t) => !num(pool[t])))
      throw Error("Invalid pools.");
  if (c.merit.sol !== 0)
    throw Error("Merit SOL is not supported by this profile.");
  for (const cap of [c.performanceGrapeCap, c.meritGrapeCap, c.meritUsdcCap])
    if (cap !== null && !num(cap)) throw Error("Invalid member cap.");
  for (const cap of [c.performanceUsdcCap, c.performanceSolCap])
    if (cap !== undefined && cap !== null && !num(cap))
      throw Error("Invalid GUBA member cap.");
  if (
    c.proposalPeriods &&
    (!str(c.proposalPeriods.performance) || !str(c.proposalPeriods.merit))
  )
    throw Error("Invalid proposal periods.");
  for (const list of [c.members, c.calls, c.categories, c.contributions])
    if (
      !Array.isArray(list) ||
      list.length > 2000 ||
      list.some((x) => !x || !str(x.id) || !x.id) ||
      new Set(list.map((x) => x.id)).size !== list.length
    )
      throw Error("Invalid or duplicate records.");
  if (
    !c.categories.length ||
    c.categories.some(
      (x) =>
        !str(x.name) ||
        !["performance", "merit"].includes(x.track) ||
        !num(x.ratio) ||
        x.ratio > 1 ||
        !num(x.singleCap) ||
        x.singleCap > 1 ||
        !num(x.multiCap) ||
        x.multiCap > 1,
    )
  )
    throw Error("Invalid categories.");
  if (c.members.some((x) => !str(x.name) || !x.name.trim() || !str(x.wallet)))
    throw Error("Invalid members.");
  if (
    c.calls.some(
      (x) =>
        !str(x.date) ||
        !str(x.title) ||
        !str(x.notes) ||
        !Array.isArray(x.attendees) ||
        x.attendees.some((id) => !c.members.some((m) => m.id === id)),
    )
  )
    throw Error("Invalid calls.");
  if (
    c.calculationProfile !== undefined &&
    !["gripv2", "gripv3"].includes(c.calculationProfile)
  )
    throw Error("Invalid calculation profile.");
  for (const cat of c.categories) {
    if (
      cat.tokenRatios &&
      Object.entries(cat.tokenRatios).some(
        ([t, v]) => !tokens.includes(t as keyof Amounts) || !num(v) || v > 1,
      )
    )
      throw Error("Invalid token pool weights.");
    if (
      cat.levelGuidance &&
      Object.entries(cat.levelGuidance).some(
        ([level, value]) =>
          !["0", "33", "66", "100"].includes(level) || !str(value),
      )
    )
      throw Error("Invalid level guidance.");
  }
  if (
    c.proposalProgram !== undefined &&
    !GUIDE_PROGRAMS.includes(c.proposalProgram)
  )
    throw Error("Invalid proposal program.");
  if (c.proposalTextEdits !== undefined) {
    if (
      !c.proposalTextEdits ||
      typeof c.proposalTextEdits !== "object" ||
      Array.isArray(c.proposalTextEdits)
    )
      throw Error("Invalid saved proposal edits.");
    for (const [key, edit] of Object.entries(c.proposalTextEdits)) {
      if (
        !GUIDE_PROGRAMS.includes(key as GuideProgram) ||
        !edit ||
        typeof edit.text !== "string" ||
        edit.text.length > 200000 ||
        typeof edit.basis !== "string" ||
        edit.basis.length > 1000000
      )
        throw Error("Invalid saved proposal text.");
    }
  }
  if (c.proposalRecords !== undefined) {
    if (!c.proposalRecords || typeof c.proposalRecords !== "object" || Array.isArray(c.proposalRecords)) throw Error("Invalid proposal records.");
    for (const [program, record] of Object.entries(c.proposalRecords)) {
      if (!GUIDE_PROGRAMS.includes(program as GuideProgram) || !record || !validAddress(record.address) || !["draft", "unverified"].includes(record.status) || typeof record.recordedAt !== "string" || !Number.isFinite(Date.parse(record.recordedAt))) throw Error("Invalid recorded proposal.");
    }
  }
  if (c.proposalSnapshots !== undefined) {
    if (!c.proposalSnapshots || typeof c.proposalSnapshots !== "object" || Array.isArray(c.proposalSnapshots)) throw Error("Invalid proposal worksheet snapshots.");
    for (const [program, ref] of Object.entries(c.proposalSnapshots))
      if (!GUIDE_PROGRAMS.includes(program as GuideProgram) || !validProposalSnapshotRef(ref)) throw Error("Invalid proposal worksheet snapshot.");
  }
  if (c.proposalDocuments !== undefined) {
    if (!c.proposalDocuments || typeof c.proposalDocuments !== "object" || Array.isArray(c.proposalDocuments))
      throw Error("Invalid proposal documents.");
    for (const [key, document] of Object.entries(c.proposalDocuments)) {
      if (!GUIDE_PROGRAMS.includes(key as GuideProgram) || !document || typeof document.url !== "string" || document.url.length > 2000 || (document.text !== undefined && (typeof document.text !== "string" || document.text.length > 200000)) || (document.previewText !== undefined && (typeof document.previewText !== "string" || document.previewText.length > 60000)))
        throw Error("Invalid proposal document.");
      const url = new URL(document.url);
      if (url.protocol !== "https:" || url.username || url.password) throw Error("Invalid proposal document URL.");
    }
  }
  if (c.proposalGistGuides !== undefined) {
    if (
      !c.proposalGistGuides ||
      typeof c.proposalGistGuides !== "object" ||
      Array.isArray(c.proposalGistGuides)
    )
      throw Error("Invalid saved Gist guides.");
    for (const [key, guide] of Object.entries(c.proposalGistGuides)) {
      if (!GUIDE_PROGRAMS.includes(key as GuideProgram))
        throw Error("Invalid Gist guide program.");
      validateGistGuide(guide);
    }
  }
  if (c.proposalGuides !== undefined) {
    if (
      !c.proposalGuides ||
      typeof c.proposalGuides !== "object" ||
      Array.isArray(c.proposalGuides)
    )
      throw Error("Invalid saved proposal guides.");
    for (const [key, guide] of Object.entries(c.proposalGuides)) {
      if (!GUIDE_PROGRAMS.includes(key as GuideProgram))
        throw Error("Invalid proposal guide program.");
      validateProposalGuide(guide);
    }
  }
  const pairs = new Set<string>();
  for (const r of c.contributions) {
    const pair = JSON.stringify([r.member, r.category]);
    if (
      !c.members.some((m) => m.id === r.member) ||
      !c.categories.some((x) => x.id === r.category) ||
      ![0, 33, 66, 100].includes(r.level) ||
      (r.importedLevel !== undefined &&
        ![0, 33, 66, 100].includes(r.importedLevel)) ||
      !str(r.evidence) ||
      (r.importProvenance !== undefined && !str(r.importProvenance)) ||
      typeof r.reviewed !== "boolean" ||
      (pairs.has(pair) && !c.sheetImport)
    )
      throw Error("Invalid or duplicate member/category contribution.");
    pairs.add(pair);
  }
  if (c.sheetImport) {
    const s = c.sheetImport;
    if (
      !str(s.source) ||
      !str(s.importedAt) ||
      !str(s.profile) ||
      !["snapshot", "recalculate"].includes(s.mode) ||
      typeof s.fingerprint !== "string" ||
      s.fingerprint.length > 2000000
    )
      throw Error("Invalid sheet provenance.");
    for (const list of [s.warnings, s.blockers, s.sheets])
      if (
        !Array.isArray(list) ||
        list.length > 5000 ||
        list.some((x) => !str(x))
      )
        throw Error("Invalid import notes.");
    if (
      !Array.isArray(s.allocations) ||
      s.allocations.length > 2000 ||
      new Set(s.allocations.map((a) => a.member)).size !== s.allocations.length
    )
      throw Error("Invalid imported allocations.");
    for (const a of s.allocations)
      if (
        !c.members.some((m) => m.id === a.member) ||
        [a.performance, a.merit].some(
          (v) => !v || tokens.some((t) => !num(v[t])),
        )
      )
        throw Error("Invalid imported allocation amounts.");
    if (
      !s.totals ||
      [s.totals.performance, s.totals.merit].some(
        (v) => !v || tokens.some((t) => !num(v[t])),
      )
    )
      throw Error("Invalid source totals.");
    if (s.allocations.some((a) => a.merit.sol !== 0))
      throw Error("Imported Merit SOL is unsupported.");
  }
  return c;
}
