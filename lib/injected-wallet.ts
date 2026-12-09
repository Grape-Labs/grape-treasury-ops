import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { Transaction, VersionedTransaction, type PublicKey } from "@solana/web3.js";

export type InjectedProvider = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  publicKey?: PublicKey | null;
  connect: () => Promise<{ publicKey?: PublicKey }>;
  disconnect: () => Promise<void>;
  signMessage?: (message: Uint8Array, encoding?: string) => Promise<{ signature: Uint8Array }>;
  signTransaction?: (transaction: Transaction | VersionedTransaction) => Promise<Transaction | VersionedTransaction>;
  signAllTransactions?: (transactions: (Transaction | VersionedTransaction)[]) => Promise<(Transaction | VersionedTransaction)[]>;
  on?: (event: string, listener: (key?: PublicKey | null) => void) => void;
  removeListener?: (event: string, listener: (key?: PublicKey | null) => void) => void;
};
export type WalletWindow = {
  phantom?: { solana?: InjectedProvider };
  solana?: InjectedProvider;
  solflare?: InjectedProvider;
  backpack?: { solana?: InjectedProvider };
};
const chains = ["solana:mainnet", "solana:devnet", "solana:testnet"] as const;

// Older mobile wallet browsers inject a provider without registering Wallet Standard.
export function injectedWallet(name: string, provider: InjectedProvider): Wallet {
  const features: Record<string, unknown> = {};
  const account = (key = provider.publicKey): WalletAccount[] => key ? [{
    address: key.toBase58(), publicKey: key.toBytes(), chains,
    features: Object.keys(features).filter((feature): feature is `solana:${string}` => feature.startsWith("solana:")),
  }] : [];
  Object.assign(features, {
    "standard:connect": { version: "1.0.0", connect: async () => {
      const result = await provider.connect();
      return { accounts: account(result.publicKey ?? provider.publicKey) };
    } },
    "standard:disconnect": { version: "1.0.0", disconnect: () => provider.disconnect() },
    "standard:events": { version: "1.0.0", on: (_event: string, listener: (event: { accounts: WalletAccount[] }) => void) => {
      const changed = (key?: PublicKey | null) => listener({ accounts: account(key) });
      const disconnected = () => listener({ accounts: [] });
      provider.on?.("accountChanged", changed);
      provider.on?.("disconnect", disconnected);
      return () => {
        provider.removeListener?.("accountChanged", changed);
        provider.removeListener?.("disconnect", disconnected);
      };
    } },
  });
  if (provider.signMessage) features["solana:signMessage"] = {
    version: "1.0.0", signMessage: async (...inputs: { message: Uint8Array }[]) => {
      const results = [];
      for (const { message } of inputs) {
        const { signature } = await provider.signMessage!(message, "utf8");
        results.push({ signature, signedMessage: message });
      }
      return results;
    },
  };
  if (provider.signTransaction) features["solana:signTransaction"] = {
    version: "1.0.0", supportedTransactionVersions: ["legacy", 0],
    signTransaction: async (...inputs: { transaction: Uint8Array }[]) => {
      const transactions = inputs.map(({ transaction }) => {
        try { return Transaction.from(transaction); }
        catch { return VersionedTransaction.deserialize(transaction); }
      });
      if (transactions.length > 1 && !provider.signAllTransactions)
        throw new Error("This wallet does not support batch signing. Use a wallet with batch signing support.");
      const signed = transactions.length > 1
        ? await provider.signAllTransactions!(transactions)
        : [await provider.signTransaction!(transactions[0])];
      return signed.map((transaction) => ({ signedTransaction: new Uint8Array(transaction.serialize()) }));
    },
  };
  return {
    version: "1.0.0", name,
    icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3QgeD0iMyIgeT0iNiIgd2lkdGg9IjI2IiBoZWlnaHQ9IjIwIiByeD0iNCIgZmlsbD0iI2I0ZTQ3NiIvPjwvc3ZnPg==",
    chains, features, get accounts() { return account(); },
  };
}

export function discoverInjectedWallets(scope: WalletWindow, standard: readonly Wallet[], cache: Map<InjectedProvider, Wallet>): Wallet[] {
  const candidates: [string, InjectedProvider | undefined][] = [
    ["Phantom", scope.phantom?.solana ?? (scope.solana?.isPhantom ? scope.solana : undefined)],
    ["Solflare", scope.solflare ?? (scope.solana?.isSolflare ? scope.solana : undefined)],
    ["Backpack", scope.backpack?.solana ?? (scope.solana?.isBackpack ? scope.solana : undefined)],
  ];
  const result = [...standard];
  for (const [name, provider] of candidates) {
    if (!provider?.connect || result.some((wallet) => wallet.name.toLowerCase() === name.toLowerCase())) continue;
    let wallet = cache.get(provider);
    if (!wallet) { wallet = injectedWallet(name, provider); cache.set(provider, wallet); }
    result.push(wallet);
  }
  return result;
}
