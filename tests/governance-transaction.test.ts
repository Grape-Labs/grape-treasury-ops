import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, PublicKey, Transaction, SystemProgram, ComputeBudgetProgram, SendTransactionError } from "@solana/web3.js";
import { validateSignedDraftTransaction } from "../lib/server/governance-transaction";
import { draftComputeBudget } from "../lib/server/governance-draft";
import { sha256 } from "../lib/reward-versions";
import { governanceFailure } from "../lib/server/governance-rpc";

test("explicit compute budget keeps the prepared message intact through Phantom-style signing", async () => {
  const signer = Keypair.generate();
  const tx = new Transaction({ feePayer: signer.publicKey, recentBlockhash: PublicKey.default.toBase58() })
    .add(...draftComputeBudget(), SystemProgram.transfer({ fromPubkey: signer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 }));
  const unsigned = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  const ticket = { messageHash: await sha256(tx.serializeMessage().toString("base64")), blockhash: tx.recentBlockhash };
  const returned = Transaction.from(unsigned);
  assert.equal(returned.instructions.filter((ix) => ix.programId.equals(ComputeBudgetProgram.programId)).length, 2);
  returned.sign(signer);
  const signed = returned.serialize();
  const validated = await validateSignedDraftTransaction(signed, ticket, signer.publicKey.toBase58());
  assert.deepEqual(Buffer.from(validated.serialize()), signed);
  const damaged = Uint8Array.from(signed);
  damaged[1] ^= 1;
  await assert.rejects(validateSignedDraftTransaction(damaged, ticket, signer.publicKey.toBase58()), /signature is invalid/);
  await assert.rejects(validateSignedDraftTransaction(signed, ticket, Keypair.generate().publicKey.toBase58()), /fee payer/);
  returned.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 9999 }));
  returned.sign(signer);
  await assert.rejects(validateSignedDraftTransaction(returned.serialize(), ticket, signer.publicKey.toBase58()), /changed the prepared transaction message/);
});

test("preflight errors expose signature and instruction failures rather than an unexplained RPC rejection", async () => {
  for (const [message, expected] of [
    ["Transaction signature verification failure", /rejected the transaction signature/],
    ["Transaction simulation failed: Error processing Instruction 2: custom program error: 0x1", /Instruction 2: custom program error: 0x1/],
    ["Transaction simulation failed: Blockhash not found", /blockhash expired/],
  ] as const) {
    const response = governanceFailure(new SendTransactionError({ action: "simulate", signature: "", transactionMessage: message, logs: [] }), "Submitting transaction");
    assert.match((await response.json()).error, expected);
  }
});

test("draft compiler matches governance.so's v0 message construction and preserves signed wire bytes", async () => {
  const { TransactionMessage, VersionedTransaction } = await import("@solana/web3.js");
  const { compileDraftTransaction } = await import("../lib/server/governance-draft");
  const signer = Keypair.generate();
  const instructions = [SystemProgram.transfer({ fromPubkey: signer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 })];
  const blockhash = PublicKey.default.toBase58();
  // Reference: modifiedMangolana.ts at f671ed0d, compileToV0Message -> VersionedTransaction.
  const reference = new VersionedTransaction(new TransactionMessage({
    payerKey: signer.publicKey, recentBlockhash: blockhash,
    instructions: [...draftComputeBudget(), ...instructions],
  }).compileToV0Message());
  const prepared = compileDraftTransaction(signer.publicKey, instructions, blockhash);
  assert.equal(prepared.version, 0);
  assert.deepEqual(prepared.serialize(), reference.serialize());
  const ticket = { blockhash, messageHash: await sha256(Buffer.from(prepared.message.serialize()).toString("base64")) };
  const walletReturned = VersionedTransaction.deserialize(prepared.serialize());
  walletReturned.sign([signer]);
  const returnedBytes = walletReturned.serialize();
  const verified = await validateSignedDraftTransaction(returnedBytes, ticket, signer.publicKey.toBase58());
  assert.deepEqual(verified.serialize(), returnedBytes);
  assert.ok(returnedBytes.length <= 1232);
});
