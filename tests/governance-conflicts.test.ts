import { test } from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { Keypair, PublicKey, type Connection } from "@solana/web3.js";
import { freshCycle } from "../lib/rewards";
import { proposalConflictTarget, assessProposalConflicts, conflictBlockers, type RecentProposalCheck, type ProposalConflictTarget } from "../lib/governance-conflicts";
import { collectRecentGrapeProposals, recentGrapeProposals, guardNewProposal, ProposalConflictError } from "../lib/server/governance-conflicts";
import type { GovernanceDraftPlan } from "../lib/governance-draft";
import { GOVERNANCE_PROGRAM, GRAPE_REALM, GRAPE_MINT } from "../lib/membership";

const target = (program = "guba", period = "November 2026") => {
  const cycle = freshCycle(); cycle.proposalProgram = program as "guba"; cycle.period = period;
  return proposalConflictTarget(cycle);
};
const check = (title: string, state = "Draft"): RecentProposalCheck => ({ checkedAt: new Date().toISOString(), proposals: [{ id: Keypair.generate().publicKey.toBase58(), title, state, createdAt: null, descriptionUrl: "https://example.com" }] });
test("titles flag duplicate programs and periods across punctuation, case, month abbreviations and ISO months", () => {
  for (const title of ["GUBA Graperator Performance Emission | November 2026", "guba rewards — NOV 2026", "GUBA November2026", "GUBA 2026-11", "GUBA Performance November 2026 · corrected figures"]) assert.equal(assessProposalConflicts(check(title), target())[0]?.severity, "blocking", title);
  assert.equal(assessProposalConflicts(check("GRIPv3 Performance | November 2026"), target("grip"))[0]?.severity, "blocking");
  assert.equal(assessProposalConflicts(check("Approve GRAPE Merit Rewards · Q4 2026"), target("grapeMerit", "Q4 2026"))[0]?.severity, "blocking");
  assert.equal(assessProposalConflicts(check("GRAPE Merit October–December 2026"), target("grapeMerit", "Q4 2026"))[0]?.severity, "blocking");
});
test("separate periods and programs remain separate; cancelled/rejected attempts do not block replacements", () => {
  for (const title of ["GUBA Performance | September 2026", "GUBA Merit | November 2026", "GRIP Performance | November 2026", "Treasury operations | November 2026"]) assert.equal(assessProposalConflicts(check(title), target()).length, 0, title);
  for (const state of ["Draft", "Signing off", "Voting", "Succeeded", "Executing", "Completed", "Executing with errors"]) assert.equal(conflictBlockers(check("GUBA November 2026", state), target()).length, 1);
  for (const state of ["Cancelled", "Defeated", "Vetoed"]) { const result = check("GUBA November 2026", state); assert.equal(assessProposalConflicts(result, target())[0].severity, "history"); assert.equal(conflictBlockers(result, target()).length, 0); }
});
test("unclear or overlapping title periods require review, and acknowledgement cannot bypass a definite duplicate", () => {
  const unclear = check("GUBA Performance reward proposal");
  assert.equal(assessProposalConflicts(unclear, target())[0].severity, "review");
  assert.equal(conflictBlockers(unclear, target()).length, 1);
  assert.equal(conflictBlockers(unclear, target(), [unclear.proposals[0].id]).length, 0);
  const duplicate = check("GUBA November 2026");
  assert.equal(conflictBlockers(duplicate, target(), [duplicate.proposals[0].id]).length, 1);
  const quarter = check("GRAPE Merit December 2026");
  assert.equal(assessProposalConflicts(quarter, target("grapeMerit", "Q4 2026"))[0].severity, "review");
  assert.equal(assessProposalConflicts(duplicate, target(), duplicate.proposals[0].id).length, 0);
});
function u32(n: number) { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }
function str(s: string) { return Buffer.concat([u32(Buffer.byteLength(s)), Buffer.from(s)]); }
function proposal(type: number, governance: PublicKey, title: string, time: number) {
  const parts = [Buffer.from([type]), governance.toBuffer(), new PublicKey(GRAPE_MINT).toBuffer(), Buffer.from([0]), Buffer.alloc(34)];
  if (type === 14) { const counts = Buffer.alloc(6); counts.writeUInt16LE(25, 4); parts.push(Buffer.from([0]), u32(1), str("Approve"), Buffer.alloc(8), Buffer.from([0]), counts, Buffer.alloc(4)); }
  else { const counts = Buffer.alloc(22); counts.writeUInt16LE(25, 20); parts.push(counts); }
  const draft = Buffer.alloc(8); draft.writeBigInt64LE(BigInt(time)); parts.push(draft, Buffer.alloc(6), Buffer.alloc(2));
  if (type === 14) parts.push(Buffer.from([0]));
  parts.push(Buffer.from([0])); if (type === 14) parts.push(Buffer.alloc(64));
  parts.push(str(title), str("https://example.com/proposal")); if (type === 14) parts.push(Buffer.alloc(8));
  return Buffer.concat(parts);
}
function fixture() {
  const owner = new PublicKey(GOVERNANCE_PROGRAM), realm = new PublicKey(GRAPE_REALM);
  const first = Keypair.generate().publicKey, second = Keypair.generate().publicKey;
  const account = (data: Buffer) => ({ owner, data, executable: false, lamports: 1, rentEpoch: 0 });
  const governance = (type: number) => account(Buffer.concat([Buffer.from([type]), realm.toBuffer(), Buffer.alloc(32)]));
  const realmData = Buffer.concat([Buffer.from([1]), new PublicKey(GRAPE_MINT).toBuffer(), Buffer.alloc(108)]);
  const rows = Array.from({ length: 12 }, (_, i) => ({ pubkey: Keypair.generate().publicKey, governance: i % 2 ? first : second, type: i % 2 ? 14 : 5, index: i }));
  let queries = 0, multiple = 0, duplicate = false, fail = false, corrupt = false, existing = false;
  const connection = {
    rpcEndpoint: `https://rpc.example/${Keypair.generate().publicKey}`, commitment: "confirmed",
    getAccountInfo: async (key: PublicKey) => key.equals(realm) ? account(realmData) : existing ? governance(18) : null,
    getProgramAccounts: async (program: PublicKey, options: { filters: { memcmp: { offset: number; bytes: string } }[]; dataSlice?: { length: number } }) => {
      queries++; assert.ok(program.equals(owner)); if (fail) throw Error("RPC unavailable");
      const type = bs58.decode(options.filters[0].memcmp.bytes)[0], scope = options.filters[1].memcmp.bytes;
      if (scope === GRAPE_REALM) { assert.equal(options.dataSlice?.length, 65); return type === 18 ? [{ pubkey: first, account: governance(18) }] : type === 3 ? [{ pubkey: second, account: governance(3) }] : []; }
      assert.equal(options.dataSlice, undefined);
      return rows.filter((row) => row.type === type && row.governance.toBase58() === scope).map((row) => ({ pubkey: row.pubkey, account: corrupt ? account(Buffer.from([type])) : account(proposal(type, row.governance, duplicate && row.index === 11 ? "GUBA November 2026" : `Infrastructure request ${row.index} | December 2026`, 1796083200 + row.index)) }));
    },
    getMultipleAccountsInfo: async () => { multiple++; throw Error("Instruction fetching is forbidden in a title-only check"); },
  } as unknown as Connection;
  return { connection, rows, queries: () => queries, multiple: () => multiple, duplicate: () => { duplicate = true; }, fail: () => { fail = true; }, corrupt: () => { corrupt = true; }, existing: () => { existing = true; } };
}
test("collects exactly the newest ten verified titles across all realm governances without fetching instructions", async () => {
  const f = fixture(); const result = await collectRecentGrapeProposals(f.connection);
  assert.equal(result.proposals.length, 10); assert.equal(result.proposals[0].id, f.rows[11].pubkey.toBase58()); assert.equal(result.proposals[9].id, f.rows[2].pubkey.toBase58());
  assert.equal(new Set(result.proposals.map((p) => p.id)).size, 10);
  assert.equal(f.multiple(), 0); assert.ok(f.queries() >= 12);
});
test("RPC failures or malformed proposal metadata cannot masquerade as an empty successful check", async () => {
  const unavailable = fixture(); unavailable.fail(); await assert.rejects(collectRecentGrapeProposals(unavailable.connection), /could not be fully verified/);
  const corrupt = fixture(); corrupt.corrupt(); await assert.rejects(collectRecentGrapeProposals(corrupt.connection), /could not be fully verified/);
});
test("rate-limit failures identify the lookup stage without exposing RPC credentials", async () => {
  const f = fixture();
  f.connection.getProgramAccounts = async () => { throw Error("429 Too Many Requests https://rpc.example/?api-key=private-credential"); };
  await assert.rejects(collectRecentGrapeProposals(f.connection), (error: Error) => {
    assert.match(error.message, /governance lookup/);
    assert.match(error.message, /rate-limited/);
    assert.ok(!error.message.includes("private-credential"));
    assert.ok(!error.message.includes("https://"));
    return true;
  });
});
test("fresh creation guards catch a proposal added after an earlier cached check", async () => {
  const f = fixture(); const prior = await recentGrapeProposals(f.connection); assert.equal(conflictBlockers(prior, target()).length, 0);
  const count = f.queries(); f.duplicate();
  const plan = { proposal: Keypair.generate().publicKey.toBase58(), conflictTarget: target(), reviewedConflicts: [] } as unknown as GovernanceDraftPlan;
  await assert.rejects(guardNewProposal(f.connection, plan), ProposalConflictError);
  assert.ok(f.queries() > count); assert.equal(f.multiple(), 0);
});
test("existing drafts can resume through a failed history service; creation cannot be submitted twice", async () => {
  const f = fixture(); f.existing(); f.fail();
  const plan = { proposal: Keypair.generate().publicKey.toBase58() } as GovernanceDraftPlan;
  assert.equal(await guardNewProposal(f.connection, plan), null); assert.equal(f.queries(), 0);
  await assert.rejects(guardNewProposal(f.connection, plan, true), /already exists on-chain/);
  const fresh = fixture(); await assert.rejects(guardNewProposal(fresh.connection, plan), /before duplicate checks/);
});

test("DAO history includes older records without widening cached duplicate checks or reading instructions", async () => {
  const { grapeProposalHistory } = await import("../lib/server/governance-conflicts");
  const f = fixture();
  const recent = await recentGrapeProposals(f.connection);
  const count = f.queries();
  const history = await grapeProposalHistory(f.connection);
  assert.equal(f.queries(), count);
  assert.deepEqual(history.proposals.slice(0, 10), recent.proposals);
  assert.equal(history.proposals.length, 12);
  assert.equal(history.proposals[11].id, f.rows[0].pubkey.toBase58());
  assert.equal(history.proposals[11].descriptionUrl, "https://example.com/proposal");
  assert.equal((await recentGrapeProposals(f.connection)).proposals.length, 10);
  assert.equal(f.multiple(), 0);
});
