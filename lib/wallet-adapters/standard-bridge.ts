import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { Transaction, VersionedTransaction } from "@solana/web3.js";
import type { GrapeWalletAdapter } from "./grape";
const chains = ["solana:mainnet", "solana:devnet", "solana:testnet"] as const;
// Keep the app's Wallet Standard contract while using Grape's wallet-adapter
// path for lightweight mobile public keys, account events and native batches.
export function standardWalletFromGrapeAdapter(adapter: GrapeWalletAdapter): Wallet {
  const features: Record<string, unknown> = {};
  const accounts = (): WalletAccount[] => adapter.publicKey ? [{ address: adapter.publicKey.toBase58(), publicKey: adapter.publicKey.toBytes(), chains, features: ["solana:signMessage", "solana:signTransaction"] }] : [];
  Object.assign(features, {
    "standard:connect": { version: "1.0.0", connect: async () => { await adapter.connect(); return { accounts: accounts() }; } },
    "standard:disconnect": { version: "1.0.0", disconnect: () => adapter.disconnect() },
    "standard:events": { version: "1.0.0", on: (_event: string, listener: (event: { accounts: WalletAccount[] }) => void) => {
      const changed = () => listener({ accounts: accounts() });
      adapter.on("connect", changed); adapter.on("disconnect", changed);
      return () => { adapter.off("connect", changed); adapter.off("disconnect", changed); };
    } },
    "solana:signMessage": { version: "1.0.0", signMessage: async (...inputs: { message: Uint8Array }[]) => {
      const results = [];
      for (const { message } of inputs) results.push({ signedMessage: message, signature: await adapter.signMessage(message), signatureType: "ed25519" });
      return results;
    } },
    "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy", 0], signTransaction: async (...inputs: { transaction: Uint8Array }[]) => {
      if (!inputs.length) return [];
      const transactions = inputs.map(({ transaction }) => { try { return Transaction.from(transaction); } catch { return VersionedTransaction.deserialize(transaction); } });
      const result = transactions.length > 1 ? await adapter.signAllTransactions(transactions) : [await adapter.signTransaction(transactions[0])];
      return result.map((transaction) => ({ signedTransaction: Uint8Array.from(transaction.serialize()) }));
    } },
  });
  return { name: adapter.name, version: "1.0.0", icon: adapter.icon as Wallet["icon"], chains, features, get accounts() { return accounts(); } };
}
