import { test } from "node:test";
import assert from "node:assert/strict";
import { serialize } from "borsh";
import BN from "bn.js";
import { Keypair, PublicKey, SystemProgram, type Connection } from "@solana/web3.js";
import {
  Governance, GovernanceConfig, GovernanceAccountType, Realm, RealmConfig,
  MintMaxVoteWeightSource, TokenOwnerRecord, Proposal, ProposalState,
  VoteThreshold, VoteThresholdType, VoteTipping, VoteType, InstructionExecutionFlags,
  getGovernanceSchemaForAccount, getNativeTreasuryAddress, getTokenOwnerRecordAddress,
  getProgramMetadataAddress,
  getProposalDepositAddress,
} from "@solana/spl-governance";
import { prepareGovernanceDraft } from "../lib/server/governance-draft";
import { GOVERNANCE_PROGRAM, GRAPE_MINT, GRAPE_REALM } from "../lib/membership";
import { freshCycle } from "../lib/rewards";
import { REWARD_TEMPLATES } from "../lib/reward-proposals";

const program = new PublicKey(GOVERNANCE_PROGRAM);
const realmKey = new PublicKey(GRAPE_REALM);
const mint = new PublicKey(GRAPE_MINT);
const token = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ataProgram = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const zero = new BN(0);
function chainAccount(value: { accountType: GovernanceAccountType }, owner = program) {
  return { owner, data: Buffer.from(serialize(getGovernanceSchemaForAccount(value.accountType), value)), executable: false, lamports: 1, rentEpoch: 0 };
}
async function fixture() {
  const payer = Keypair.generate().publicKey;
  const governanceKey = Keypair.generate().publicKey;
  const native = await getNativeTreasuryAddress(program, governanceKey);
  const recordKey = await getTokenOwnerRecordAddress(program, realmKey, mint, payer);
  const metadataKey = await getProgramMetadataAddress(program);
  const threshold = new VoteThreshold({ type: VoteThresholdType.YesVotePercentage, value: 60 });
  const governance = new Governance({
    accountType: GovernanceAccountType.GovernanceV2, realm: realmKey, governedAccount: native,
    proposalCount: 0, activeProposalCount: zero, reserved: new Uint8Array(120),
    config: new GovernanceConfig({
      communityVoteThreshold: threshold, minCommunityTokensToCreateProposal: new BN(1),
      minInstructionHoldUpTime: 0, baseVotingTime: 86400, communityVoteTipping: VoteTipping.Strict,
      minCouncilTokensToCreateProposal: new BN(1), councilVoteThreshold: threshold,
      councilVetoVoteThreshold: threshold, communityVetoVoteThreshold: threshold,
      councilVoteTipping: VoteTipping.Strict, votingCoolOffTime: 0, depositExemptProposalCount: 10,
    }),
  });
  const realm = new Realm({
    communityMint: mint, reserved: new Uint8Array(6), votingProposalCount: 0, authority: payer, name: "Synthetic Grape",
    config: new RealmConfig({
      councilMint: payer, communityMintMaxVoteWeightSource: MintMaxVoteWeightSource.FULL_SUPPLY_FRACTION,
      minCommunityTokensToCreateGovernance: zero, reserved: new Uint8Array(6),
      useCommunityVoterWeightAddin: false, useMaxCommunityVoterWeightAddin: false,
    }),
  });
  const reference = new Proposal({
    accountType: GovernanceAccountType.ProposalV1, governance: governanceKey, governingTokenMint: mint,
    state: ProposalState.Completed, tokenOwnerRecord: recordKey, signatoriesCount: 0, signatoriesSignedOffCount: 0,
    yesVotesCount: zero, noVotesCount: zero, instructionsExecutedCount: 0, instructionsCount: 0, instructionsNextIndex: 0,
    voteType: VoteType.SINGLE_CHOICE, options: [], denyVoteWeight: undefined, reserved1: 0, abstainVoteWeight: undefined,
    startVotingAt: null, maxVotingTime: null, draftAt: zero, signingOffAt: null, votingAt: null,
    votingAtSlot: null, votingCompletedAt: null, executingAt: null, closedAt: null,
    executionFlags: InstructionExecutionFlags.None, maxVoteWeight: null, voteThreshold: null,
    name: "Synthetic reference", descriptionLink: "https://example.com/reference", vetoVoteWeight: zero,
  });
  const record = new TokenOwnerRecord({
    realm: realmKey, governingTokenMint: mint, governingTokenOwner: payer, governingTokenDepositAmount: new BN(1000000000),
    unrelinquishedVotesCount: 0, totalVotesCount: 0, outstandingProposalCount: 0, reserved: new Uint8Array(6),
    governanceDelegate: payer, version: 1,
  });
  const precedent = new PublicKey(REWARD_TEMPLATES.grip.precedent.split("/").at(-1)!);
  const sourceKey = PublicKey.findProgramAddressSync([native.toBuffer(), token.toBuffer(), mint.toBuffer()], ataProgram)[0];
  const sourceData = Buffer.alloc(165);
  mint.toBuffer().copy(sourceData, 0); native.toBuffer().copy(sourceData, 32);
  sourceData.writeBigUInt64LE(1000000000n, 64); sourceData[108] = 1;
  const mintData = Buffer.alloc(82); mintData[44] = 6;
  const accounts = new Map([
    [precedent.toBase58(), chainAccount(reference)],
    [governanceKey.toBase58(), chainAccount(governance)],
    [realmKey.toBase58(), chainAccount(realm)],
    [recordKey.toBase58(), chainAccount(record)],
    [sourceKey.toBase58(), { owner: token, data: sourceData, executable: false, lamports: 1, rentEpoch: 0 }],
    [mint.toBase58(), { owner: token, data: mintData, executable: false, lamports: 1, rentEpoch: 0 }],
  ]);
  let probes = 0, failGovernanceRead = false;
  const connection = { getAccountInfo: async (key: PublicKey) => {
    if (failGovernanceRead && key.equals(governanceKey)) throw Error("RPC read interrupted");
    if (key.equals(metadataKey)) { probes++; throw Error("Version metadata is unavailable"); }
    return accounts.get(key.toBase58()) ?? null;
  }, simulateTransaction: async () => { throw Error("Legacy version probe is unavailable"); } } as unknown as Connection;
  const cycle = freshCycle();
  cycle.period = "November 2026"; cycle.months = 1; cycle.policyConfirmed = true; cycle.proposalProgram = "grip";
  cycle.performance = { grape: 100, usdc: 0, sol: 0 };
  cycle.categories = [{ id: "task", name: "DAO work", track: "performance", ratio: 1, singleCap: 1, multiCap: 1 }];
  cycle.members = [{ id: "member", name: "Synthetic member", wallet: payer.toBase58() }];
  cycle.contributions = [{ id: "score", member: "member", category: "task", level: 100, evidence: "", reviewed: true }];
  const prepare = () => prepareGovernanceDraft(connection, cycle, payer.toBase58(), { descriptionUrl: "https://example.com/reviewed-proposal" });
  return { prepare, accounts, governanceKey, governance, realm, precedent, probes: () => probes, failGovernanceRead: () => { failGovernanceRead = true; } };
}

test("Grape proposal preparation matches governance.so v3 even when SDK version probes are unavailable", async () => {
  const f = await fixture();
  const plan = await f.prepare();
  assert.equal(plan.canCreate, true);
  assert.equal(plan.governance, f.governanceKey.toBase58());
  assert.equal(plan.groups.length, 1);
  assert.equal(plan.groups[0].delivery, "governance-power-grant");
  assert.equal(plan.groups[0].instructions[0].programId, GOVERNANCE_PROGRAM);
  assert.equal(plan.batches[0].length, 2);
  const deposit = await getProposalDepositAddress(program, new PublicKey(plan.proposal), new PublicKey(plan.proposer));
  assert.ok(plan.batches[0][0].keys.some((key) => key.pubkey === deposit.toBase58()), "CreateProposal must include the v3 proposal-deposit account");
  assert.equal(f.probes(), 0);
});

test("v3 compatibility retains ownership, DAO and GRAPE mint checks with specific errors", async () => {
  const f = await fixture();
  const valid = f.accounts.get(f.governanceKey.toBase58())!;
  f.accounts.set(f.governanceKey.toBase58(), { ...valid, owner: SystemProgram.programId });
  await assert.rejects(f.prepare(), /not owned by the Grape governance program/);
  f.governance.realm = Keypair.generate().publicKey;
  f.accounts.set(f.governanceKey.toBase58(), chainAccount(f.governance));
  await assert.rejects(f.prepare(), /belongs to another DAO/);
  f.accounts.set(f.governanceKey.toBase58(), valid);
  const validRealm = f.accounts.get(realmKey.toBase58())!;
  f.accounts.set(realmKey.toBase58(), { ...validRealm, owner: SystemProgram.programId });
  await assert.rejects(f.prepare(), /Grape DAO configuration could not be verified/);
  f.realm.communityMint = Keypair.generate().publicKey;
  f.accounts.set(realmKey.toBase58(), chainAccount(f.realm));
  await assert.rejects(f.prepare(), /Grape DAO configuration could not be verified/);
  const prior = f.accounts.get(f.precedent.toBase58())!;
  f.accounts.set(f.precedent.toBase58(), { ...prior, owner: SystemProgram.programId });
  await assert.rejects(f.prepare(), /reference proposal is not owned/);
});

test("a failed Grape account read remains a retryable RPC failure, not an unsupported version", async () => {
  const f = await fixture();
  f.failGovernanceRead();
  await assert.rejects(f.prepare(), /RPC read interrupted/);
});

test("Grape v3 compatibility still blocks a proposer below the current deposit threshold", async () => {
  const f = await fixture();
  f.governance.config.minCommunityTokensToCreateProposal = new BN("2000000000");
  f.accounts.set(f.governanceKey.toBase58(), chainAccount(f.governance));
  const plan = await f.prepare();
  assert.equal(plan.canCreate, false);
  assert.ok(plan.blockers.some((issue) => issue.includes("deposited GRAPE")));
});
