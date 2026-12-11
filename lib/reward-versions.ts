import { type VersionLineage } from "./version-lineage";
export { validLineage, type VersionLineage } from "./version-lineage";
import { validLineage } from "./version-lineage";
import bs58 from "bs58";
import { parseCycle, type RewardCycle, type RewardStep } from "./rewards";
import {
  REWARD_TEMPLATES,
  streamProposal,
  streamProposalIssues,
  type RewardTemplate,
} from "./reward-proposals";
import { batchTransfers } from "./reward-transfers";
import { rewardFormulaProfile } from "./reward-source";
import { proposalEvidence } from "./reward-evidence";
import { GUIDE_PROGRAMS, GUIDE_REALM } from "./proposal-guides";
import { validAddress } from "./treasury";
export const CALCULATION_VERSION = "grape-rewards-2026-12-06.3";
export const VERSION_APP = "grape-treasury-reward-versions";
export const MAX_VERSION_BYTES = 2 * 1024 * 1024;
export type RewardVersion = {
  manifest: {
    schema: 1;
    realm: string;
    cycleId: string;
    revision: number;
    parent: VersionLineage | null;
    createdAt: string;
    author: string;
    program: RewardTemplate;
    stage: "draft" | "frozen";
    snapshot?: "working";
    resumeStep?: RewardStep;
    periodKey?: string;
    calculationVersion: string;
    profile: string;
    files: { path: string; sha256: string; bytes: number }[];
  };
  hash: string;
  signature: string;
  files: Record<string, string>;
};
export type VersionReceipt = {
  hash: string;
  archiveId: string;
  proposalId?: string;
  status: "uploaded" | "verified";
};
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
    .join(",")}}`;
}
const encoder = new TextEncoder();
export async function sha256(value: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    ),
  )
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export function versionMessage(hash: string) {
  return encoder.encode(
    `Grape DAO reward version\nRealm: ${GUIDE_REALM}\nSHA-256: ${hash}`,
  );
}
// Publication excludes import-only source citations, workbook warnings and
// downloaded guide bodies. Saved payouts and their calculation inputs remain.
export function versionCycle(cycle: RewardCycle): RewardCycle {
  const copy = JSON.parse(JSON.stringify(cycle)) as RewardCycle;
  delete copy.versionLineage;
  copy.contributions = copy.contributions.map(
    ({ importProvenance, ...row }) => ({
      ...row,
      evidence: proposalEvidence(cycle, row),
    }),
  );
  if (copy.sheetImport)
    copy.sheetImport = {
      ...copy.sheetImport,
      source: "Imported reward workbook",
      warnings: [],
      sheets: [],
    };
  for (const guide of Object.values(copy.proposalGuides ?? {}))
    if (guide) {
      delete guide.body;
      delete guide.note;
      delete guide.recipients;
      delete guide.recipientNote;
    }
  for (const guide of Object.values(copy.proposalGistGuides ?? {}))
    if (guide) delete guide.body;
  return copy;
}
export async function rewardPeriodKey(cycle: RewardCycle) {
  return sha256(canonical([
    (cycle.proposalPeriods?.performance || cycle.period).trim().toLowerCase(),
    (cycle.proposalPeriods?.merit || cycle.period).trim().toLowerCase(),
  ]));
}
// Checkpoints contain the app's worksheet data, never browser sessions, RPC
// settings, recovery keys or arbitrary unknown top-level fields from imports.
export function workingCycle(cycle: RewardCycle): RewardCycle {
  const keys: (keyof RewardCycle)[] = ["version", "calculationProfile", "sheetImport", "title", "period", "proposalPeriods", "proposalProgram", "proposalTextEdits", "proposalDocuments", "proposalRecords", "proposalSnapshots", "proposalGistGuides", "proposalGuides", "months", "performance", "merit", "performanceGrapeCap", "performanceUsdcCap", "performanceSolCap", "meritGrapeCap", "meritUsdcCap", "categories", "members", "calls", "contributions", "policyConfirmed", "forkedFrom"];
  return parseCycle(JSON.parse(JSON.stringify(Object.fromEntries(keys.filter((key) => cycle[key] !== undefined).map((key) => [key, cycle[key]])))));
}
export async function createRewardVersion(
  cycle: RewardCycle,
  author: string,
  stage: "draft" | "frozen",
  sign: (message: Uint8Array) => Promise<Uint8Array>,
  now = new Date().toISOString(),
  options?: { working: true; step: RewardStep },
): Promise<RewardVersion> {
  if (!validAddress(author))
    throw Error("Connect your wallet to sign a version.");
  const program = cycle.proposalProgram ?? "grip";
  if (stage === "frozen" && streamProposalIssues(cycle, program).length)
    throw Error("Complete the proposal review before freezing a version.");
  if (options && stage !== "draft") throw Error("Working checkpoints must be draft versions.");
  const periodKey = await rewardPeriodKey(cycle);
  const previous = cycle.versionLineage ?? null;
  if (previous && !validLineage(previous)) throw Error("Invalid checkpoint parent.");
  const parent = previous?.periodKey && previous.periodKey !== periodKey ? null : previous;
  const saved = options ? workingCycle(cycle) : versionCycle(cycle);
  if (previous && !parent) saved.forkedFrom = previous;
  const files: Record<string, string> = {
    "cycle.json": JSON.stringify(saved, null, 2),
    "proposal.md": streamProposal(saved, program),
  };
  if (stage === "frozen")
    for (const token of REWARD_TEMPLATES[program].tokens)
      files[`${token}-batch.csv`] = batchTransfers(
        saved,
        token,
        REWARD_TEMPLATES[program].track,
      );
  const manifest: RewardVersion["manifest"] = {
    schema: 1,
    realm: GUIDE_REALM,
    cycleId: parent?.cycleId ?? crypto.randomUUID(),
    revision: (parent?.revision ?? 0) + 1,
    parent,
    createdAt: now,
    author,
    program,
    stage,
    periodKey,
    ...(options ? { snapshot: "working" as const, resumeStep: options.step } : {}),
    calculationVersion: CALCULATION_VERSION,
    profile: rewardFormulaProfile(saved),
    files: await Promise.all(
      Object.entries(files)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(async ([path, text]) => ({
          path,
          sha256: await sha256(text),
          bytes: encoder.encode(text).length,
        })),
    ),
  };
  if (
    encoder.encode(canonical({ manifest, files })).length >
    MAX_VERSION_BYTES - 300
  )
    throw Error("Version package is too large.");
  const hash = await sha256(canonical(manifest));
  const version = {
    manifest,
    hash,
    signature: bs58.encode(await sign(versionMessage(hash))),
    files,
  };
  await verifyRewardVersion(version);
  return version;
}
export async function verifyRewardVersion(
  input: unknown,
): Promise<RewardVersion> {
  if (encoder.encode(JSON.stringify(input)).length > MAX_VERSION_BYTES)
    throw Error("Version package is too large.");
  const v = input as RewardVersion,
    m = v?.manifest;
  if (
    !m ||
    m.schema !== 1 ||
    m.realm !== GUIDE_REALM ||
    !GUIDE_PROGRAMS.includes(m.program) ||
    !["draft", "frozen"].includes(m.stage) ||
    (m.snapshot !== undefined && (m.snapshot !== "working" || m.stage !== "draft")) ||
    (m.resumeStep !== undefined && !["template", "call", "review", "policy", "proposal"].includes(m.resumeStep)) ||
    (m.periodKey !== undefined && !/^[a-f0-9]{64}$/.test(m.periodKey)) ||
    !validAddress(m.author) ||
    typeof m.createdAt !== "string" ||
    !Number.isFinite(Date.parse(m.createdAt)) ||
    typeof m.calculationVersion !== "string" ||
    m.calculationVersion.length > 100 ||
    !["gripv2", "gripv3"].includes(m.profile) ||
    !validLineage({ cycleId: m.cycleId, revision: m.revision, hash: v.hash }) ||
    (m.parent !== null &&
      (!validLineage(m.parent) ||
        m.parent.cycleId !== m.cycleId ||
        m.parent.revision + 1 !== m.revision ||
        (m.parent.periodKey !== undefined && m.periodKey !== undefined && m.parent.periodKey !== m.periodKey))) ||
    (!m.parent && m.revision !== 1)
  )
    throw Error("Invalid reward version manifest.");
  if (
    !v.files ||
    typeof v.files !== "object" ||
    Array.isArray(v.files) ||
    !Array.isArray(m.files) ||
    m.files.length < 2 ||
    m.files.length > 5 ||
    Object.keys(v.files).length !== m.files.length
  )
    throw Error("Invalid version files.");
  const allowed = [
    "cycle.json",
    "proposal.md",
    ...REWARD_TEMPLATES[m.program].tokens.map((t) => `${t}-batch.csv`),
  ];
  const seen = new Set<string>();
  for (const file of m.files) {
    if (
      !file ||
      !allowed.includes(file.path) ||
      seen.has(file.path) ||
      typeof v.files[file.path] !== "string" ||
      file.bytes !== encoder.encode(v.files[file.path]).length ||
      file.sha256 !== (await sha256(v.files[file.path]))
    )
      throw Error("Version file integrity check failed.");
    seen.add(file.path);
  }
  if (
    !seen.has("cycle.json") ||
    !seen.has("proposal.md") ||
    (m.stage === "frozen" && seen.size !== allowed.length)
  )
    throw Error("Missing version files.");
  if ((await sha256(canonical(m))) !== v.hash)
    throw Error("Version manifest hash does not match.");
  const cycle = parseCycle(JSON.parse(v.files["cycle.json"]));
  if (m.periodKey !== undefined && m.periodKey !== await rewardPeriodKey(cycle)) throw Error("Checkpoint period does not match manifest.");
  if (cycle.versionLineage || (cycle.proposalProgram ?? "grip") !== m.program)
    throw Error("Version cycle does not match manifest.");
  if (typeof v.signature !== "string" || v.signature.length > 100)
    throw Error("Missing version signature.");
  let verified = false;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      Uint8Array.from(bs58.decode(m.author)),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    verified = await crypto.subtle.verify(
      "Ed25519",
      key,
      Uint8Array.from(bs58.decode(v.signature)),
      versionMessage(v.hash),
    );
  } catch {}
  if (!verified) throw Error("Version wallet signature is invalid.");
  // Reproduce supported versions. Unknown calculation releases remain readable
  // as signed archives, but cannot be republished by this release.
  if (m.calculationVersion === CALCULATION_VERSION) {
    if (v.files["proposal.md"] !== streamProposal(cycle, m.program))
      throw Error("Version proposal does not match reward inputs.");
    if (m.stage === "frozen") {
      if (streamProposalIssues(cycle, m.program).length)
        throw Error("Frozen version has unresolved review items.");
      for (const token of REWARD_TEMPLATES[m.program].tokens)
        if (
          v.files[`${token}-batch.csv`] !==
          batchTransfers(cycle, token, REWARD_TEMPLATES[m.program].track)
        )
          throw Error("Version batch does not match allocations.");
    }
  }
  return v;
}
export async function restoreRewardVersion(
  version: RewardVersion,
  arweaveId?: string,
): Promise<RewardCycle> {
  const v = await verifyRewardVersion(version);
  if (arweaveId !== undefined && !/^[\w-]{43}$/.test(arweaveId))
    throw Error("Invalid archive ID.");
  return {
    ...parseCycle(JSON.parse(v.files["cycle.json"])),
    policyConfirmed: false,
    versionLineage: {
      cycleId: v.manifest.cycleId,
      revision: v.manifest.revision,
      hash: v.hash,
      periodKey: await rewardPeriodKey(parseCycle(JSON.parse(v.files["cycle.json"]))),
      ...(arweaveId ? { arweaveId } : {}),
    },
  };
}
export type VersionChange = { path: string; before: string; after: string };
export function compareVersionCycles(
  before: RewardCycle,
  after: RewardCycle,
  options?: { working: true },
): VersionChange[] {
  const changes: VersionChange[] = [];
  function walk(a: unknown, b: unknown, path: string) {
    if (canonical(a) === canonical(b)) return;
    if (a && b && typeof a === "object" && typeof b === "object") {
      if (
        Array.isArray(a) &&
        Array.isArray(b) &&
        [...a, ...b].every(
          (v) => v && typeof v === "object" && typeof v.id === "string",
        )
      ) {
        const left = Object.fromEntries(a.map((v) => [v.id, v])),
          right = Object.fromEntries(b.map((v) => [v.id, v]));
        walk(left, right, path);
        return;
      }
      if (!Array.isArray(a) && !Array.isArray(b)) {
        for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
          walk(
            (a as Record<string, unknown>)[key],
            (b as Record<string, unknown>)[key],
            path ? `${path}.${key}` : key,
          );
        return;
      }
    }
    changes.push({
      path,
      before: a === undefined ? "(absent)" : canonical(a),
      after: b === undefined ? "(absent)" : canonical(b),
    });
  }
  walk(options?.working ? workingCycle(before) : versionCycle(before), options?.working ? workingCycle(after) : versionCycle(after), "");
  return changes;
}
