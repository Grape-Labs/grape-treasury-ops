import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  VersionedTransaction,
  TransactionMessage,
  Keypair,
  TransactionInstruction,
} from "@solana/web3.js";
import { NextRequest } from "next/server";
import {
  withCreateProposal,
  withInsertTransaction,
  createInstructionData,
  withAddSignatory,
  VoteType,
} from "@solana/spl-governance";
import {
  atomicRewardAmount,
  type GovernanceDraftPlan,
} from "../lib/governance-draft";
import {
  grantInstructions,
  transferInstructions,
  encodeDraftInstruction,
  decodeDraftInstruction,
  signDraftTicket,
  readDraftTicket,
  draftStep,
  packDraftInsertions,
  draftComputeBudget,
  compileDraftTransaction,
  buildDraftSigningBatch,
} from "../lib/server/governance-draft";
import { POST } from "../app/api/rewards/governance/route";
import { GOVERNANCE_PROGRAM, GRAPE_REALM, GRAPE_MINT } from "../lib/membership";
const gov = new PublicKey(GOVERNANCE_PROGRAM),
  realm = new PublicKey(GRAPE_REALM),
  mint = new PublicKey(GRAPE_MINT);
const treasury = new PublicKey("6jEQpEnoSRPP8A2w6DWDQDpqrQTJvG4HinaugiBGtQKD"),
  recipient = new PublicKey("GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL");
process.env.TREASURY_AUTH_SECRET =
  "governance-draft-test-secret-at-least-32-characters";
test("GRAPE uses a governance deposit without the recipient signing, not an SPL transfer", async () => {
  const instructions = await grantInstructions(
    3,
    treasury,
    recipient,
    "123.456789",
    false,
  );
  assert.equal(instructions.length, 2);
  assert.ok(instructions.every((ix) => ix.programId.equals(gov)));
  const deposit = instructions.at(-1)!;
  assert.equal(deposit.data[0], 1);
  assert.equal(deposit.data.readBigUInt64LE(1), 123456789n);
  assert.equal(deposit.keys[3].pubkey.toBase58(), recipient.toBase58());
  assert.equal(deposit.keys[3].isSigner, false);
  assert.equal(deposit.keys[4].pubkey.toBase58(), treasury.toBase58());
  assert.equal(deposit.keys[4].isSigner, true);
  assert.equal(deposit.keys.at(-1)!.isWritable, false);
  assert.equal(
    (await grantInstructions(3, treasury, recipient, "1", true)).length,
    1,
  );
  assert.deepEqual(
    encodeDraftInstruction(
      decodeDraftInstruction(encodeDraftInstruction(deposit)),
    ),
    encodeDraftInstruction(deposit),
  );
});
test("USDC prepares only a token transfer; SOL is a native transfer", () => {
  const [transfer] = transferInstructions(
    "usdc",
    treasury,
    recipient,
    "12.000001",
  );
  assert.equal(transferInstructions("usdc", treasury, recipient, "1").length, 1);
  assert.equal(transferInstructions("sol", treasury, recipient, "1").length, 1);
  assert.equal(
    transfer.programId.toBase58(),
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  );
  assert.equal(transfer.data[0], 3);
  assert.equal(transfer.data.readBigUInt64LE(1), 12000001n);
  const [sol] = transferInstructions("sol", treasury, recipient, "0.123456789");
  assert.ok(sol.programId.equals(SystemProgram.programId));
  assert.equal(sol.data.readUInt32LE(0), 2);
  assert.equal(sol.data.readBigUInt64LE(4), 123456789n);
  assert.equal(atomicRewardAmount("9007199254.740993", 6), 9007199254740993n);
  for (const amount of ["1e3", "-1", "0", "1.0000001"])
    assert.throws(() => atomicRewardAmount(amount, 6));
});
test("draft creation uses CreateProposal and AddSignatory only; no sign-off or reward execution", async () => {
  const instructions: import("@solana/web3.js").TransactionInstruction[] = [];
  const governance = new PublicKey(
    "oyznFCoGLEr8mWWfroGRbhtPE7wUVMMy1X9Rhv3RvqD",
  );
  const proposal = await withCreateProposal(
    instructions,
    gov,
    3,
    realm,
    governance,
    recipient,
    "Reward proposal",
    "https://arweave.net/" + "a".repeat(43),
    mint,
    recipient,
    0,
    VoteType.SINGLE_CHOICE,
    ["Approve"],
    true,
    recipient,
  );
  await withAddSignatory(
    instructions,
    gov,
    3,
    proposal,
    recipient,
    recipient,
    recipient,
    recipient,
  );
  assert.deepEqual(
    instructions.map((ix) => ix.data[0]),
    [6, 7],
  );
  assert.ok(instructions.every((ix) => ix.programId.equals(gov)));
  const connection = {
    getAccountInfo: async () => null,
    getLatestBlockhash: async () => ({
      blockhash: PublicKey.default.toBase58(),
      lastValidBlockHeight: 20,
    }),
    getBalance: async () => 10000,
    simulateTransaction: async (transaction: import("@solana/web3.js").VersionedTransaction, config: { sigVerify: boolean; replaceRecentBlockhash: boolean }) => {
      assert.equal(transaction.message.recentBlockhash, PublicKey.default.toBase58());
      assert.equal(config.sigVerify, false);
      assert.equal(config.replaceRecentBlockhash, false);
      return { value: { err: null, accounts: [{ lamports: 4000 }] } };
    },
    getFeeForMessage: async () => ({ value: 5000 }),
  } as unknown as Connection;
  const plan = {
    proposal: proposal.toBase58(),
    proposer: recipient.toBase58(),
    canCreate: true,
    batches: [instructions.map(encodeDraftInstruction)],
  } as unknown as GovernanceDraftPlan;
  const step = await draftStep(connection, plan, 0);
  assert.equal(step.skip, false);
  if (!step.skip) {
    const tx = VersionedTransaction.deserialize(Buffer.from(step.transaction, "base64"));
    assert.equal(tx.version, 0);
    assert.deepEqual(
      TransactionMessage.decompile(tx.message).instructions.filter((ix) => ix.programId.equals(gov)).map((ix) => ix.data[0]),
      [6, 7],
    );
    assert.equal(step.feeLamports, 5000);
    assert.equal(step.estimatedPayerDebitLamports, 6000);
  }
  const batch = await buildDraftSigningBatch(connection, {...plan,batches:Array.from({length:20},()=>plan.batches[0])},0);
  assert.equal(batch.steps.length,1);
  assert.equal(batch.nextIndex,1);
  assert.equal(batch.steps.filter(step=>!step.skip && step.simulated).length,1);
  assert.ok(batch.steps.every(step=>!step.skip && VersionedTransaction.deserialize(Buffer.from(step.transaction,"base64")).message.recentBlockhash===PublicKey.default.toBase58()));
  await assert.rejects(draftStep(connection, plan, 1), /Invalid/);
  await assert.rejects(
    draftStep(connection, { ...plan, canCreate: false }, 0),
    /Invalid/,
  );
});
test("prepared draft tickets are scoped to wallet, origin, expiry and unchanged content", () => {
  const value = {
    wallet: recipient.toBase58(),
    origin: "https://treasury.example",
    expires: Date.now() + 10000,
    planHash: "abc",
  };
  const ticket = signDraftTicket(value);
  assert.equal(
    readDraftTicket(ticket, value.wallet, value.origin).planHash,
    "abc",
  );
  assert.throws(() => readDraftTicket(ticket, "different", value.origin));
  assert.throws(() =>
    readDraftTicket(ticket, value.wallet, "https://evil.example"),
  );
  assert.throws(() =>
    readDraftTicket(ticket + "tampered", value.wallet, value.origin),
  );
  assert.throws(() =>
    readDraftTicket(
      signDraftTicket({ ...value, expires: Date.now() - 1 }),
      value.wallet,
      value.origin,
    ),
  );
});
test("governance API rejects unauthorized and cross-origin requests before accessing chain or signing", async () => {
  const original = global.fetch;
  global.fetch = (async () => {
    throw Error("No network allowed");
  }) as typeof fetch;
  try {
    const origin = "https://treasury.example";
    assert.equal(
      (
        await POST(
          new NextRequest(`${origin}/api/rewards/governance`, {
            method: "POST",
            headers: { origin: "https://evil.example" },
          }),
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await POST(
          new NextRequest(`${origin}/api/rewards/governance`, {
            method: "POST",
            headers: { origin },
          }),
        )
      ).status,
      401,
    );
  } finally {
    global.fetch = original;
  }
});

test("draft preview shows title and Gist description and links back to the existing preparation area", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: GovernanceDraftBuilder } =
    await import("../components/GovernanceDraftBuilder");
  const { WalletProvider } = await import("../components/WalletProvider");
  const { freshCycle } = await import("../lib/rewards");
  const { streamProposal } = await import("../lib/reward-proposals");
  const cycle = freshCycle();
  cycle.period = "December 2026";
  const render = (document?: { url: string; text: string }) =>
    renderToStaticMarkup(
      createElement(WalletProvider, {
        children: createElement(GovernanceDraftBuilder, {
          cycle,
          ready: false,
          publishedDocument: document,
          history: { check: { checkedAt: new Date().toISOString(), proposals: [] }, pending: false, error: "", refresh: async () => {}, accept: () => {} },
        }),
      }),
    );
  const empty = render();
  assert.match(empty, /Proposal preview/);
  assert.match(empty, /Add the proposal description link/);
  assert.match(empty, /GRIP Graperator Performance Emission/);
  assert.match(empty, /#reward-proposal-gist-grip/);
  assert.match(empty, /#reward-proposal-document-grip/);
  const url = "https://gist.github.com/octocat/abcdef012345";
  const uploaded = render({ url, text: streamProposal(cycle, "grip") });
  assert.ok(uploaded.includes(url));
  assert.ok(!uploaded.includes("No description link yet"));
  const stale = render({ url, text: "Old proposal text" });
  assert.match(stale, /proposal text changed after this Gist was uploaded/i);
});

test("packs 20 real governance grant insertions within wire limits without losing recipient slots", async () => {
  const payer = Keypair.generate().publicKey,
    proposal = Keypair.generate().publicKey,
    record = Keypair.generate().publicKey;
  const insertions = [];
  for (let index = 0; index < 20; index++) {
    const actions = await grantInstructions(
      3,
      treasury,
      Keypair.generate().publicKey,
      "123.456789",
      true,
    );
    const outer: TransactionInstruction[] = [];
    await withInsertTransaction(
      outer,
      gov,
      3,
      treasury,
      proposal,
      record,
      payer,
      index,
      0,
      0,
      actions.map(createInstructionData),
      payer,
    );
    insertions.push(outer.map(encodeDraftInstruction));
  }
  const packed = packDraftInsertions(payer, insertions);
  assert.ok(packed.batches.length <= 20);
  assert.deepEqual(
    packed.groupIndices.flat(),
    Array.from({ length: 20 }, (_, i) => i),
  );
  assert.deepEqual(packed.batches.flat(), insertions.flat());
  for (const batch of packed.batches)
    assert.ok(
      compileDraftTransaction(payer, batch.map(decodeDraftInstruction), PublicKey.default.toBase58()).serialize().length <= 1232,
    );
  assert.throws(
    () =>
      packDraftInsertions(payer, [
        [
          encodeDraftInstruction(
            new TransactionInstruction({
              programId: gov,
              keys: [],
              data: Buffer.alloc(1400),
            }),
          ),
        ],
      ]),
    /size limit/,
  );
});

test("proposal creation is isolated, then 18 insertions fit in one bounded signing window", async () => {
  const { draftSigningWindow } = await import("../lib/governance-draft");
  assert.equal(draftSigningWindow(0, 19, false), 1);
  assert.equal(draftSigningWindow(1, 19, true), 19);
  assert.equal(draftSigningWindow(0, 19, true), 19);
  assert.equal(draftSigningWindow(1, 50, true), 21);
  assert.equal(draftSigningWindow(21, 50, true), 41);
  assert.equal(draftSigningWindow(41, 50, true), 50);
});
