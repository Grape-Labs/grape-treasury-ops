import { rewardPeriodIdentity } from "./reward-period";
import { canonical, workingCycle } from "./reward-versions";
import { parseCycle, type RewardCycle, type RewardStep } from "./rewards";

export const WORKSPACE_STORAGE = "grape:reward-workspaces:v1";
export const CHECKPOINT_STORAGE = "grape:reward-checkpoint-links:v1";
export type SharedCheckpoint = { id: string; key: string; hash: string };
export type LocalRewardDraft = { id: string; cycle: RewardCycle; step: RewardStep; updatedAt: string };
const idPattern = /^[A-Za-z0-9_-]{43}$/;
export function hasCheckpointLink(hash: string) { return hash.startsWith("#checkpoint="); }
export function parseCheckpointLink(input: string): SharedCheckpoint {
  let hash = input;
  if (!input.startsWith("#")) {
    const url = new URL(input);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw Error("Invalid workspace link URL.");
    hash = url.hash;
  }
  if (hash.length > 1000 || !hasCheckpointLink(hash)) throw Error("Invalid checkpoint link.");
  const values = new URLSearchParams(hash.slice(1));
  const id = values.get("checkpoint") ?? "", key = values.get("key") ?? "", digest = values.get("hash") ?? "";
  if (Array.from(values.keys()).length !== 3 || !idPattern.test(id) || !/^grape-recovery-v1\.[A-Za-z0-9_-]{43}$/.test(key) || !/^[a-f0-9]{64}$/.test(digest)) throw Error("Invalid or incomplete checkpoint link.");
  return { id, key, hash: digest };
}
export function checkpointLink(base: string, value: SharedCheckpoint) {
  const url = new URL(base);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw Error("Invalid workspace URL.");
  url.search = "";
  url.hash = new URLSearchParams({ checkpoint: value.id, key: value.key, hash: value.hash }).toString();
  parseCheckpointLink(url.href);
  return url.href;
}
export function draftFingerprint(cycle: RewardCycle) { return canonical(cycle); }
export function checkpointBasis(cycle: RewardCycle) { return canonical(workingCycle(cycle)); }
export function readLocalDrafts(text: string | null): LocalRewardDraft[] {
  if (!text) return [];
  if (text.length > 6_000_000) throw Error("Local draft storage exceeds its limit.");
  const drafts = JSON.parse(text);
  if (!Array.isArray(drafts) || drafts.length > 20) throw Error("Invalid local draft collection.");
  const ids = new Set<string>();
  return drafts.map((draft) => {
    if (!draft || typeof draft.id !== "string" || !/^[a-zA-Z0-9-]{8,100}$/.test(draft.id) || ids.has(draft.id) || !["template", "call", "review", "policy", "proposal"].includes(draft.step) || !Number.isFinite(Date.parse(draft.updatedAt))) throw Error("Invalid saved working draft.");
    ids.add(draft.id);
    return { ...draft, cycle: parseCycle(draft.cycle) };
  });
}
// Detect another tab's edits rather than silently replacing them.
export function retainWorkingDraft(drafts: LocalRewardDraft[], id: string, cycle: RewardCycle, step: RewardStep, expected?: string) {
  const existing = drafts.find((draft) => draft.id === id);
  const conflict = !!existing && expected !== undefined && draftFingerprint(existing.cycle) !== expected && draftFingerprint(existing.cycle) !== draftFingerprint(cycle);
  const periodChanged = !!existing && rewardPeriodIdentity(existing.cycle) !== rewardPeriodIdentity(cycle);
  const nextId = conflict || periodChanged ? crypto.randomUUID() : id;
  if (!drafts.some((draft) => draft.id === nextId) && drafts.length >= 20) throw Error("You have 20 local working drafts. Download a backup and remove an unused draft before adding another.");
  const entry: LocalRewardDraft = { id: nextId, cycle: parseCycle(JSON.parse(JSON.stringify(cycle))), step, updatedAt: new Date().toISOString() };
  return { drafts: [entry, ...drafts.filter((draft) => draft.id !== nextId)], id: nextId, conflict, periodChanged };
}

export type CheckpointVerificationStage = "Archive retrieval" | "Decryption & author signature" | "Shared-link hash" | "Worksheet restoration";
export async function fetchSharedCheckpoint(link: SharedCheckpoint, request: typeof fetch = fetch, onVerified?: (stage: CheckpointVerificationStage) => void) {
  const { decryptRewardVersion } = await import("./reward-encryption");
  const { restoreRewardVersion } = await import("./reward-versions");
  let stage: CheckpointVerificationStage = "Archive retrieval";
  try {
  const response = await request("/api/rewards/versions", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: link.id }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(response.status === 401 || response.status === 403 ? "Verify your wallet session, then retry." : "The encrypted file could not be retrieved. Retry shortly or check the archive ID.");
  if (!data.envelope) throw Error("This share link must reference an encrypted checkpoint.");
  onVerified?.(stage);
  stage = "Decryption & author signature";
  const version = await decryptRewardVersion(data.envelope, link.key);
  onVerified?.(stage);
  stage = "Shared-link hash";
  if (version.hash !== link.hash) throw Error("Checkpoint hash differs from the shared link.");
  onVerified?.(stage);
  stage = "Worksheet restoration";
  const cycle = await restoreRewardVersion(version, link.id);
  onVerified?.(stage);
  return { version, cycle, id: link.id };
  } catch {
    const reasons = {
      "Archive retrieval": "The file could not be retrieved. Verify your wallet session and retry; the archive may still be propagating.",
      "Decryption & author signature": "The key, encrypted contents, file hashes or author signature could not be verified. Check the original full link.",
      "Shared-link hash": "The file does not match the hash in this link. Check the original full link.",
      "Worksheet restoration": "The verified file could not be restored as a worksheet. Keep the original file for recovery.",
    };
    throw Error(`${stage} failed. ${reasons[stage]} Your current draft has not changed.`);
  }
}
