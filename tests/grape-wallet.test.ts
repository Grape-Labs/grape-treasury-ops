import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, PublicKey, Transaction, TransactionMessage, VersionedTransaction, SystemProgram } from "@solana/web3.js";
import { BaseMessageSignerWalletAdapter, WalletReadyState } from "@solana/wallet-adapter-base";
import { GrapeWalletAdapter } from "../lib/wallet-adapters/grape";
import { standardWalletFromGrapeAdapter } from "../lib/wallet-adapters/standard-bridge";
import { discoverInjectedWallets, type InjectedProvider, type ProviderPublicKey, type WalletWindow } from "../lib/injected-wallet";

function mobileFixture() {
  const signer = Keypair.generate();
  // Exact key shape returned by mobile Discover's createPublicKeyLike().
  const lightKey = { toBase58: () => signer.publicKey.toBase58(), toString: () => signer.publicKey.toBase58(), toJSON: () => signer.publicKey.toBase58() };
  let connects = 0, batches = 0, singles = 0;
  const listeners = new Map<string, Set<(key?: ProviderPublicKey | null) => void>>();
  const emit = (event: string, key?: ProviderPublicKey | null) => { for (const listener of [...listeners.get(event) ?? []]) listener(key); };
  const provider: InjectedProvider = {
    isGrape: true, publicKey: null,
    connect: async () => { connects++; provider.publicKey = lightKey; emit("accountChanged", lightKey); return { publicKey: lightKey }; },
    disconnect: async () => { provider.publicKey = null; emit("disconnect"); },
    signMessage: async (message) => {
      const key = await crypto.subtle.importKey("pkcs8", Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), signer.secretKey.subarray(0, 32)]), { name: "Ed25519" }, false, ["sign"]);
      return { signature: new Uint8Array(await crypto.subtle.sign("Ed25519", key, Uint8Array.from(message))) };
    },
    signTransaction: async (transaction) => { singles++; if (transaction instanceof VersionedTransaction) transaction.sign([signer]); else transaction.partialSign(signer); return transaction; },
    signAllTransactions: async (transactions) => { batches++; for (const transaction of transactions) { if (transaction instanceof VersionedTransaction) transaction.sign([signer]); else transaction.partialSign(signer); } return transactions; },
    on: (event, listener) => { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event)!.add(listener); },
    off: (event, listener) => { listeners.get(event)?.delete(listener); },
  };
  return { signer, lightKey, provider, emit, listeners, counts: () => ({ connects, batches, singles }) };
}
test("Grape wallet-adapter discovers all supported mobile aliases and normalizes lightweight/string public keys", async () => {
  for (const alias of ["grape", "grapeSolana", "solana"] as const) {
    const f = mobileFixture(), scope: WalletWindow = { [alias]: f.provider };
    const adapter = new GrapeWalletAdapter(() => scope);
    assert.ok(adapter instanceof BaseMessageSignerWalletAdapter);
    assert.equal(adapter.readyState, WalletReadyState.Installed);
    assert.equal(f.counts().connects, 0);
    await adapter.connect(); assert.equal(adapter.publicKey?.toBase58(), f.signer.publicKey.toBase58()); assert.equal(adapter.publicKey?.toBytes().length, 32);
    await adapter.disconnect(); assert.equal(adapter.publicKey, null);
    f.provider.connect = async () => ({ publicKey: f.signer.publicKey.toBase58() });
    await adapter.connect(); assert.equal(standardWalletFromGrapeAdapter(adapter).accounts[0]?.address, f.signer.publicKey.toBase58()); adapter.dispose();
  }
});
test("late Grape injection is detected, and the adapter-backed wallet replaces duplicate Standard entries", async () => {
  const f = mobileFixture(), scope: WalletWindow = {};
  const adapter = new GrapeWalletAdapter(() => scope);
  assert.equal(adapter.readyState, WalletReadyState.NotDetected);
  scope.grapeSolana = f.provider;
  assert.equal(adapter.readyState, WalletReadyState.Installed);
  const wallet = standardWalletFromGrapeAdapter(adapter);
  const duplicates = [{ ...wallet, name: "Grape Wallet" }, { ...wallet, name: "Grape" }];
  const found = discoverInjectedWallets(scope, duplicates, new Map(), wallet);
  assert.equal(found.length, 1); assert.equal(found[0], wallet); assert.equal(f.counts().connects, 0);
  assert.equal(discoverInjectedWallets({ grape: f.provider }, [], new Map())[0].name, "Grape");
});
test("Grape mobile membership signatures use the original bytes and expose a proper Standard account", async () => {
  const f = mobileFixture(), adapter = new GrapeWalletAdapter(() => ({ grape: f.provider }));
  const wallet = standardWalletFromGrapeAdapter(adapter);
  await (wallet.features["standard:connect"] as { connect: () => Promise<unknown> }).connect();
  assert.equal(wallet.accounts[0].address, f.signer.publicKey.toBase58()); assert.deepEqual(wallet.accounts[0].publicKey, f.signer.publicKey.toBytes());
  const message = new TextEncoder().encode("Grape Treasury OPS membership verification\nExact challenge bytes.");
  const feature = wallet.features["solana:signMessage"] as { signMessage: (input: { message: Uint8Array }) => Promise<{ signedMessage: Uint8Array; signature: Uint8Array }[]> };
  const result = (await feature.signMessage({ message }))[0]; assert.deepEqual(result.signedMessage, message);
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(f.signer.publicKey.toBytes()), { name: "Ed25519" }, false, ["verify"]);
  assert.equal(await crypto.subtle.verify("Ed25519", key, Uint8Array.from(result.signature), message), true);
  adapter.dispose();
});
test("Grape mobile signs eighteen v0 proposal transactions in one native batch without changing messages", async () => {
  const f = mobileFixture(), adapter = new GrapeWalletAdapter(() => ({ grape: f.provider })); await adapter.connect();
  const wallet = standardWalletFromGrapeAdapter(adapter);
  const inputs = Array.from({ length: 18 }, (_, i) => ({ transaction: new VersionedTransaction(new TransactionMessage({ payerKey: f.signer.publicKey, recentBlockhash: PublicKey.default.toBase58(), instructions: [SystemProgram.transfer({ fromPubkey: f.signer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: i + 1 })] }).compileToV0Message()).serialize() }));
  const feature = wallet.features["solana:signTransaction"] as { signTransaction: (...inputs: { transaction: Uint8Array }[]) => Promise<{ signedTransaction: Uint8Array }[]> };
  const result = await feature.signTransaction(...inputs);
  assert.equal(result.length, 18); assert.deepEqual(f.counts(), { connects: 1, batches: 1, singles: 0 });
  for (let i = 0; i < result.length; i++) { const tx = VersionedTransaction.deserialize(result[i].signedTransaction); assert.deepEqual(tx.message.serialize(), VersionedTransaction.deserialize(inputs[i].transaction).message.serialize()); assert.ok(tx.signatures[0].some((byte) => byte !== 0)); }
  assert.deepEqual(await feature.signTransaction(), []); adapter.dispose();
});
test("Grape account changes and disconnects propagate, with native off() listeners removed on cleanup", async () => {
  const f = mobileFixture(), adapter = new GrapeWalletAdapter(() => ({ grape: f.provider })); await adapter.connect();
  const wallet = standardWalletFromGrapeAdapter(adapter), seen: string[] = [];
  const events = wallet.features["standard:events"] as { on: (event: string, listener: (event: { accounts: { address: string }[] }) => void) => () => void };
  const unsubscribe = events.on("change", ({ accounts }) => seen.push(accounts[0]?.address ?? "disconnected"));
  f.emit("accountChanged", f.lightKey); assert.equal(seen.at(-1), f.signer.publicKey.toBase58());
  const next = Keypair.generate().publicKey.toBase58(); f.emit("accountChanged", { toBase58: () => next }); assert.equal(seen.at(-1), next);
  f.emit("accountChanged", null); assert.equal(seen.at(-1), "disconnected"); assert.equal(adapter.publicKey, null);
  unsubscribe(); adapter.dispose(); assert.ok([...f.listeners.values()].every((set) => set.size === 0));
});
test("wallet rejection, invalid keys and absent native batch support fail without individual-prompt fallback", async () => {
  const f = mobileFixture(), adapter = new GrapeWalletAdapter(() => ({ grape: f.provider }));
  f.provider.connect = async () => { throw Error("User rejected connection"); };
  await assert.rejects(adapter.connect(), /User rejected/); assert.equal(adapter.publicKey, null); assert.equal(adapter.connecting, false);
  f.provider.connect = async () => ({ publicKey: "invalid" }); await assert.rejects(adapter.connect()); assert.equal(adapter.publicKey, null);
  f.provider.connect = async () => ({ publicKey: f.lightKey }); await adapter.connect();
  delete f.provider.signAllTransactions;
  const tx = new Transaction({ feePayer: f.signer.publicKey, recentBlockhash: PublicKey.default.toBase58() });
  await assert.rejects(adapter.signAllTransactions([tx, tx]), /cannot approve a batch/); assert.equal(f.counts().singles, 0); adapter.dispose();
});
