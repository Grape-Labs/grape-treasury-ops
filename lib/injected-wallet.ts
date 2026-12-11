import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { Transaction, VersionedTransaction, PublicKey } from "@solana/web3.js";

export type ProviderPublicKey = PublicKey | { toBase58(): string } | string;
export function normalizeProviderPublicKey(value?: ProviderPublicKey | null) {
  return value == null ? null : new PublicKey(typeof value === "string" ? value : value.toBase58());
}

export type InjectedProvider = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  isGrape?: boolean;
  publicKey?: ProviderPublicKey | null;
  connect: () => Promise<{ publicKey?: ProviderPublicKey }>;
  disconnect: () => Promise<void>;
  signMessage?: (message: Uint8Array, encoding?: string) => Promise<{ signature: Uint8Array }>;
  signTransaction?: (transaction: Transaction | VersionedTransaction) => Promise<Transaction | VersionedTransaction>;
  signAllTransactions?: (transactions: (Transaction | VersionedTransaction)[]) => Promise<(Transaction | VersionedTransaction)[]>;
  on?: (event: string, listener: (key?: ProviderPublicKey | null) => void) => void;
  off?: (event: string, listener: (key?: ProviderPublicKey | null) => void) => void;
  removeListener?: (event: string, listener: (key?: ProviderPublicKey | null) => void) => void;
};
export type WalletWindow = {
  phantom?: { solana?: InjectedProvider };
  solana?: InjectedProvider;
  solflare?: InjectedProvider;
  backpack?: { solana?: InjectedProvider };
  grape?: InjectedProvider;
  grapeSolana?: InjectedProvider;
};
export function findInjectedGrapeProvider(scope: WalletWindow): InjectedProvider | undefined {
  return [scope.grape, scope.grapeSolana, scope.solana].find((provider) => provider?.isGrape && typeof provider.connect === "function");
}
const chains = ["solana:mainnet", "solana:devnet", "solana:testnet"] as const;

// Older mobile wallet browsers inject a provider without registering Wallet Standard.
export function injectedWallet(name: string, provider: InjectedProvider): Wallet {
  const features: Record<string, unknown> = {};
  const account = (value = provider.publicKey): WalletAccount[] => { const key = normalizeProviderPublicKey(value); return key ? [{
    address: key.toBase58(), publicKey: key.toBytes(), chains,
    features: Object.keys(features).filter((feature): feature is `solana:${string}` => feature.startsWith("solana:")),
  }] : []; };
  Object.assign(features, {
    "standard:connect": { version: "1.0.0", connect: async () => {
      const result = await provider.connect();
      return { accounts: account(result.publicKey ?? provider.publicKey) };
    } },
    "standard:disconnect": { version: "1.0.0", disconnect: () => provider.disconnect() },
    "standard:events": { version: "1.0.0", on: (_event: string, listener: (event: { accounts: WalletAccount[] }) => void) => {
      const changed = (key?: ProviderPublicKey | null) => listener({ accounts: account(key) });
      const disconnected = () => listener({ accounts: [] });
      provider.on?.("accountChanged", changed);
      provider.on?.("disconnect", disconnected);
      return () => {
        const remove = provider.off ?? provider.removeListener;
        remove?.call(provider, "accountChanged", changed);
        remove?.call(provider, "disconnect", disconnected);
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
      if (!inputs.length) return [];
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

export function discoverInjectedWallets(scope: WalletWindow, standard: readonly Wallet[], cache: Map<InjectedProvider, Wallet>, grapeAdapterWallet?: Wallet): Wallet[] {
  const candidates: [string, InjectedProvider | undefined][] = [
    ["Grape", findInjectedGrapeProvider(scope)],
    ["Phantom", scope.phantom?.solana ?? (scope.solana?.isPhantom ? scope.solana : undefined)],
    ["Solflare", scope.solflare ?? (scope.solana?.isSolflare ? scope.solana : undefined)],
    ["Backpack", scope.backpack?.solana ?? (scope.solana?.isBackpack ? scope.solana : undefined)],
  ];
  const grapeName = (name: string) => ["grape", "grape wallet"].includes(name.toLowerCase());
  const result = grapeAdapterWallet ? [grapeAdapterWallet, ...standard.filter((wallet) => !grapeName(wallet.name))] : [...standard];
  for (const [name, provider] of candidates) {
    if (!provider?.connect || result.some((wallet) => name === "Grape" ? grapeName(wallet.name) : wallet.name.toLowerCase() === name.toLowerCase())) continue;
    let wallet = cache.get(provider);
    if (!wallet) { wallet = injectedWallet(name, provider); cache.set(provider, wallet); }
    result.push(wallet);
  }
  return result;
}
