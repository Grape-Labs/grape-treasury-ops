import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";
import type { Connection, AccountInfo } from "@solana/web3.js";
import { GOVERNANCE_PROGRAM, GRAPE_MINT, GRAPE_REALM, type ChainAccount } from "../membership";
import { RECENT_PROPOSAL_LIMIT, conflictBlockers, type RecentProposalCheck, type ProposalConflictTarget } from "../governance-conflicts";
import { decodeGuideProposal, assertGuideGovernance } from "./proposal-guides";
import { sha256 } from "../reward-versions";
import { AuthError } from "./auth";
import type { GovernanceDraftPlan } from "../governance-draft";

const GOV = new PublicKey(GOVERNANCE_PROGRAM), REALM = new PublicKey(GRAPE_REALM);
const chain = (account: AccountInfo<Buffer>): ChainAccount => ({ owner: account.owner.toBase58(), data: [account.data.toString("base64"), "base64"], executable: account.executable });
async function parallel<T, R>(values: T[], read: (value: T) => Promise<R>, width = 1) {
  const output: R[] = new Array(values.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, values.length) }, async () => { while (next < values.length) { const index = next++; output[index] = await read(values[index]); } }));
  return output;
}
export class ProposalConflictError extends AuthError {
  constructor(readonly check: RecentProposalCheck, readonly target: ProposalConflictTarget, readonly reviewed: string[] = []) {
    super("A recent Grape DAO proposal may already cover these rewards. Review the matching proposal before creating another draft.", 409);
  }
}
async function scanGrapeProposals(connection: Connection): Promise<RecentProposalCheck> {
  let stage = "realm verification";
  try {
    const realm = await connection.getAccountInfo(REALM, "confirmed");
    if (!realm || realm.executable || !realm.owner.equals(GOV) || realm.data.length < 33 || ![1, 16].includes(realm.data[0]) || !new PublicKey(realm.data.subarray(1, 33)).equals(new PublicKey(GRAPE_MINT))) throw Error("Unverified realm");
    // Same realm -> governances -> proposals path as governance.so's
    // GovernanceRealtimeInfo. Decode strictly: the SDK list helper silently
    // drops malformed accounts, which is unsafe for a duplicate check.
    const governanceTypes = [3, 4, 9, 10, 18, 19, 20, 21];
    stage = "governance lookup";
    const governanceRows = (await parallel(governanceTypes, async (type) => {
      const rows = await connection.getProgramAccounts(GOV, { commitment: "confirmed", dataSlice: { offset: 0, length: 65 }, filters: [{ memcmp: { offset: 0, bytes: bs58.encode([type]) } }, { memcmp: { offset: 1, bytes: GRAPE_REALM } }] });
      if (rows.length > 128) throw Error("Too many governance accounts");
      for (const row of rows) { assertGuideGovernance(chain(row.account)); if (row.account.data[0] !== type) throw Error("Incorrect account filter"); }
      return rows;
    })).flat();
    const governances = [...new Map(governanceRows.map((row) => [row.pubkey.toBase58(), row.pubkey])).values()];
    if (!governances.length || governances.length > 128) throw Error("Incomplete governance lookup");
    let bytes = 0, count = 0;
    stage = "proposal title verification";
    const proposals = (await parallel(governances.flatMap((governance) => [5, 14].map((type) => ({ governance, type }))), async ({ governance, type }) => {
      const rows = await connection.getProgramAccounts(GOV, { commitment: "confirmed", filters: [{ memcmp: { offset: 0, bytes: bs58.encode([type]) } }, { memcmp: { offset: 1, bytes: governance.toBase58() } }] });
      count += rows.length;
      if (count > 5000) throw Error("Proposal history exceeds the supported bound");
      return rows.map((row) => {
        bytes += row.account.data.length;
        if (bytes > 16 * 1024 * 1024 || row.account.data[0] !== type) throw Error("Invalid proposal history response");
        const data = decodeGuideProposal(chain(row.account));
        if (data.governance !== governance.toBase58()) throw Error("Wrong governance");
        return { id: row.pubkey.toBase58(), ...data };
      });
    })).flat();
    const sorted = [...new Map(proposals.map((p) => [p.id, p])).values()].sort((a, b) => Date.parse(b.createdAt ?? "1970-01-01") - Date.parse(a.createdAt ?? "1970-01-01") || a.id.localeCompare(b.id));
    return { checkedAt: new Date().toISOString(), proposals: sorted.map(({ id, title, state, createdAt, descriptionUrl }) => ({ id, title, state, createdAt, descriptionUrl })) };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    const reason = /429|too many requests|rate.limit/i.test(detail)
      ? "The Solana RPC is rate-limited. Wait briefly, then retry."
      : /401|403|unauthorized|forbidden|invalid api.key/i.test(detail)
        ? "The server RPC rejected access. The administrator must check its API key and allowlist."
        : /timeout|timed out|fetch failed|502|503|504/i.test(detail)
          ? "The Solana RPC is temporarily unavailable. Retry the proposal check."
          : "Retry the proposal check; if this persists, the administrator must check RPC support and proposal metadata.";
    throw new AuthError(`The latest Grape DAO proposals could not be fully verified during ${stage}. ${reason} New draft creation requires a verified check. Your worksheet and existing proposal progress are preserved.`, 503);
  }
}
let memo: { key: string; value?: RecentProposalCheck; until: number; pending?: Promise<RecentProposalCheck> } | undefined;
export async function grapeProposalHistory(connection: Connection, fresh = false) {
  const key = await sha256(connection.rpcEndpoint);
  if (memo?.key === key && memo.pending) return memo.pending;
  if (!fresh && memo?.key === key && memo.value && memo.until > Date.now()) return memo.value;
  const entry = { key, until: 0, pending: scanGrapeProposals(connection) } as NonNullable<typeof memo>;
  memo = entry;
  try { const result = await entry.pending!; entry.value = result; entry.until = Date.now() + 20000; return result; }
  finally { entry.pending = undefined; }
}
function latestTen(history: RecentProposalCheck): RecentProposalCheck {
  return { ...history, proposals: history.proposals.slice(0, RECENT_PROPOSAL_LIMIT) };
}
export async function collectRecentGrapeProposals(connection: Connection) {
  return latestTen(await scanGrapeProposals(connection));
}
export async function recentGrapeProposals(connection: Connection, fresh = false) {
  return latestTen(await grapeProposalHistory(connection, fresh));
}
export async function assertNoRecentProposalConflict(connection: Connection, target: ProposalConflictTarget, reviewed: string[] = []) {
  const check = await recentGrapeProposals(connection, true);
  if (conflictBlockers(check, target, reviewed).length) throw new ProposalConflictError(check, target, reviewed);
  return check;
}
export async function guardNewProposal(connection: Connection, plan: GovernanceDraftPlan, submitting = false) {
  if (await connection.getAccountInfo(new PublicKey(plan.proposal), "confirmed")) {
    if (submitting) throw new AuthError("This draft already exists on-chain. Resume it to retain its confirmed steps instead of submitting creation again.", 409);
    return null; // Existing drafts resume without another creation or history scan.
  }
  if (!plan.conflictTarget) throw new AuthError("This draft was prepared before duplicate checks were added. Prepare it again before creating a new proposal; existing on-chain drafts can still be resumed.", 409);
  return assertNoRecentProposalConflict(connection, plan.conflictTarget, plan.reviewedConflicts ?? []);
}
