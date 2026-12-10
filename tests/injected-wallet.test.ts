import { test } from "node:test";
import assert from "node:assert/strict";
import { PublicKey, Transaction, SystemProgram } from "@solana/web3.js";
import { discoverInjectedWallets, injectedWallet, type InjectedProvider } from "../lib/injected-wallet";

test("discovers legacy mobile providers without duplicating standard wallets", () => {
  const provider: InjectedProvider = { isPhantom: true, connect: async () => ({}), disconnect: async () => {} };
  const cache = new Map();
  const wallets = discoverInjectedWallets({ solana: provider }, [], cache);
  assert.equal(wallets[0].name, "Phantom");
  assert.equal(discoverInjectedWallets({ phantom: { solana: provider } }, [], cache)[0], wallets[0]);
  assert.equal(discoverInjectedWallets({ solana: provider }, wallets, cache).length, 1);
  assert.equal(discoverInjectedWallets({}, [], cache).length, 0);
});

test("fallback connects explicitly and signs the original message", async () => {
  const key = new PublicKey("11111111111111111111111111111111");
  let connections = 0;
  const wallet = injectedWallet("Phantom", {
    connect: async () => { connections++; return { publicKey: key }; },
    disconnect: async () => {},
    signMessage: async () => ({ signature: new Uint8Array(64) }),
  });
  assert.equal(connections, 0);
  const connect = wallet.features["standard:connect"] as { connect: () => Promise<{ accounts: { address: string }[] }> };
  assert.equal((await connect.connect()).accounts[0].address, key.toBase58());
  const signing = wallet.features["solana:signMessage"] as { signMessage: (input: { message: Uint8Array }) => Promise<{ signedMessage: Uint8Array }[]> };
  const message = new TextEncoder().encode("Verify membership");
  assert.deepEqual((await signing.signMessage({ message }))[0].signedMessage, message);
});

test("fallback refuses to turn a batch into individual signing prompts", async () => {
  const wallet = injectedWallet("Solflare", {
    connect: async () => ({}), disconnect: async () => {},
    signTransaction: async (transaction) => transaction,
  });
  const key = new PublicKey("11111111111111111111111111111111");
  const transaction = new Transaction({ feePayer: key, recentBlockhash: key.toBase58() }).add(SystemProgram.transfer({ fromPubkey: key, toPubkey: key, lamports: 1 }));
  const bytes = transaction.serialize({ requireAllSignatures: false, verifySignatures: false });
  const feature = wallet.features["solana:signTransaction"] as { signTransaction: (...inputs: { transaction: Uint8Array }[]) => Promise<unknown> };
  await assert.rejects(feature.signTransaction({ transaction: bytes }, { transaction: bytes }), /batch signing/);
  assert.equal(wallet.features["solana:signMessage"], undefined);
  assert.ok(wallet.features["solana:signTransaction"]);
});

test("18 v0 draft transactions use one signAllTransactions request, never 18 signing calls", async () => {
  const { Keypair, TransactionMessage, VersionedTransaction } = await import("@solana/web3.js");
  const signer = Keypair.generate();
  let batches = 0, singles = 0;
  const wallet = injectedWallet("Phantom", {
    publicKey: signer.publicKey, connect: async () => ({ publicKey: signer.publicKey }), disconnect: async () => {},
    signTransaction: async (transaction) => { singles++; return transaction; },
    signAllTransactions: async (transactions) => {
      batches++;
      for (const transaction of transactions) {
        assert.ok(transaction instanceof VersionedTransaction);
        transaction.sign([signer]);
      }
      return transactions;
    },
  });
  const inputs = Array.from({ length: 18 }, (_, i) => ({ transaction: new VersionedTransaction(new TransactionMessage({
    payerKey: signer.publicKey, recentBlockhash: PublicKey.default.toBase58(),
    instructions: [SystemProgram.transfer({ fromPubkey: signer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: i + 1 })],
  }).compileToV0Message()).serialize() }));
  const feature = wallet.features["solana:signTransaction"] as { signTransaction: (...inputs: { transaction: Uint8Array }[]) => Promise<{ signedTransaction: Uint8Array }[]> };
  const signed = await feature.signTransaction(...inputs);
  assert.equal(batches, 1);
  assert.equal(singles, 0);
  assert.equal(signed.length, 18);
  for (let i = 0; i < signed.length; i++) {
    const result = VersionedTransaction.deserialize(signed[i].signedTransaction);
    assert.deepEqual(result.message.serialize(), VersionedTransaction.deserialize(inputs[i].transaction).message.serialize());
    assert.ok(result.signatures[0].some((byte) => byte !== 0));
  }
});
