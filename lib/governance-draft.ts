import type { Amounts } from "./rewards";
import type { ProposalConflictTarget } from "./governance-conflicts";
export const GOVERNANCE_REFERENCE_COMMIT =
  "f671ed0d9e2a4a81f11847e807db7469e13a5c16";
export type DraftInstruction = {
  programId: string;
  keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: string;
};
export type DraftGroup = {
  token: keyof Amounts;
  recipient: string;
  amount: string;
  delivery: "governance-power-grant" | "transfer";
  instructions: DraftInstruction[];
};
// Confirm proposal creation first, then batch-sign independent insertions.
export const MAX_DRAFT_SIGN_BATCH = 20;
export function draftSigningWindow(start: number, count: number, proposalExists: boolean) {
  return !proposalExists ? Math.min(1, count) : Math.min(Math.max(1, start) + MAX_DRAFT_SIGN_BATCH, count);
}
export type GovernanceDraftPlan = {
  schema: 1;
  createdAt: string;
  proposer: string;
  governance: string;
  treasury: string;
  realm: string;
  proposal: string;
  title: string;
  descriptionUrl: string;
  proposalText: string;
  program: string;
  groups: DraftGroup[];
  batches: DraftInstruction[][];
  batchGroupIndices?: number[][];
  proposerRecord: string;
  holdUpSeconds: number;
  canCreate: boolean;
  blockers: string[];
  referenceCommit: string;
  conflictTarget?: ProposalConflictTarget;
  reviewedConflicts?: string[];
};
export function atomicRewardAmount(value: string, decimals: number): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match || (match[2]?.length ?? 0) > decimals)
    throw Error("Invalid token amount precision.");
  const raw =
    BigInt(match[1]) * 10n ** BigInt(decimals) +
    BigInt((match[2] ?? "").padEnd(decimals, "0") || "0");
  if (raw <= 0n || raw > 18446744073709551615n)
    throw Error("Token amount is outside the supported range.");
  return raw;
}
