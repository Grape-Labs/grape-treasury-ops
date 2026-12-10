import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, PublicKey, type Connection } from "@solana/web3.js";
import { existingUsdcDestination, transferInstructions, draftStep } from "../lib/server/governance-draft";
import type { GovernanceDraftPlan } from "../lib/governance-draft";
const token = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ata = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const usdc = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const owner = Keypair.generate().publicKey;
function account(wallet = owner, state = 1, mint = usdc) {
  const data = Buffer.alloc(165);
  mint.toBuffer().copy(data, 0); wallet.toBuffer().copy(data, 32); data[108] = state;
  return { owner: token, data, executable: false, lamports: 1, rentEpoch: 0 };
}

test("existing recipient ATA produces only a transfer and no creation instruction", async () => {
  const connection = { getAccountInfo: async () => account(), getTokenAccountsByOwner: async () => { throw Error("No fallback needed"); } } as unknown as Connection;
  const destination = await existingUsdcDestination(connection, owner);
  const expected = PublicKey.findProgramAddressSync([owner.toBuffer(), token.toBuffer(), usdc.toBuffer()], ata)[0];
  assert.ok(destination.equals(expected));
  const instructions = transferInstructions("usdc", Keypair.generate().publicKey, owner, "3.5", destination);
  assert.equal(instructions.length, 1);
  assert.ok(instructions[0].programId.equals(token));
  assert.ok(instructions[0].keys[1].pubkey.equals(destination));
});

test("existing non-ATA account is supported, while wrong owner, mint and frozen accounts are excluded", async () => {
  const destination = Keypair.generate().publicKey;
  const rows = [
    { pubkey: Keypair.generate().publicKey, account: account(Keypair.generate().publicKey) },
    { pubkey: Keypair.generate().publicKey, account: account(owner, 2) },
    { pubkey: Keypair.generate().publicKey, account: account(owner, 1, Keypair.generate().publicKey) },
    { pubkey: destination, account: account() },
  ];
  const connection = { getAccountInfo: async () => null, getTokenAccountsByOwner: async () => ({ value: rows }) } as unknown as Connection;
  assert.ok((await existingUsdcDestination(connection, owner)).equals(destination));
  rows.pop();
  await assert.rejects(existingUsdcDestination(connection, owner), /no usable existing USDC token account/);
});

test("older prepared drafts cannot resume inserting ATA creation", async () => {
  const plan = { groups: [{ instructions: [{ programId: ata.toBase58() }] }] } as unknown as GovernanceDraftPlan;
  await assert.rejects(draftStep({} as Connection, plan, 0), /older version/);
});
