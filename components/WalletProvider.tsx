"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { GrapeWalletAdapter } from "@/lib/wallet-adapters/grape";
import { standardWalletFromGrapeAdapter } from "@/lib/wallet-adapters/standard-bridge";
import { discoverInjectedWallets, type InjectedProvider, type WalletWindow } from "@/lib/injected-wallet";
import type {
  Wallet as StandardWallet,
  WalletAccount,
} from "@wallet-standard/base";
type WalletState = {
  wallets: readonly StandardWallet[];
  account: WalletAccount | null;
  wallet: StandardWallet | null;
  connect: (wallet: StandardWallet) => Promise<void>;
  disconnect: () => Promise<void>;
  signMessage: (message: Uint8Array) => Promise<Uint8Array>;
  signTransaction: (transaction: Uint8Array) => Promise<Uint8Array>;
  signTransactions: (transactions: Uint8Array[]) => Promise<Uint8Array[]>;
};
const Context = createContext<WalletState | null>(null);
export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [wallets, setWallets] = useState<readonly StandardWallet[]>([]);
  const [wallet, setWallet] = useState<StandardWallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const generation = useRef(0);
  const activeAddress = useRef<string | null>(null);
  useEffect(() => {
    const registry = getWallets();
    const grapeAdapter = new GrapeWalletAdapter();
    const grapeWallet = standardWalletFromGrapeAdapter(grapeAdapter);
    const cache = new Map<InjectedProvider, StandardWallet>();
    const update = () =>
      setWallets(
        discoverInjectedWallets(window as Window & WalletWindow, registry
          .get()
          .filter(
            (w) =>
              w.chains.includes("solana:mainnet") &&
              w.features["standard:connect"],
          ), cache, grapeAdapter.readyState === WalletReadyState.Installed ? grapeWallet : undefined),
      );
    update();
    const a = registry.on("register", update);
    const b = registry.on("unregister", update);
    const timer = window.setInterval(update, 1000);
    window.addEventListener("focus", update);
    window.addEventListener("grape:detect-wallets", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      window.removeEventListener("grape:detect-wallets", update);
      document.removeEventListener("visibilitychange", update);
      a();
      b();
      grapeAdapter.dispose();
    };
  }, []);
  useEffect(() => {
    if (!wallet) return;
    const events = wallet.features["standard:events"] as
      | {
          on: (
            event: "change",
            listener: (event: { accounts?: readonly WalletAccount[] }) => void,
          ) => () => void;
        }
      | undefined;
    return events?.on("change", ({ accounts }) => {
      if (accounts) {
        const next =
          accounts.find((a) => a.chains.includes("solana:mainnet")) ?? null;
        // Wallets can emit account metadata changes while signing. Only an identity change revokes login.
        if ((next?.address ?? null) !== activeAddress.current) {
          generation.current++;
          activeAddress.current = next?.address ?? null;
          void fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
        }
        setAccount(next);
      }
    });
  }, [wallet]);
  async function connect(selected: StandardWallet) {
    const attempt = ++generation.current;
    const feature = selected.features["standard:connect"] as {
      connect: () => Promise<{ accounts: readonly WalletAccount[] }>;
    };
    const result = await feature.connect();
    if (attempt !== generation.current) return;
    const next = result.accounts.find((a) =>
      a.chains.includes("solana:mainnet"),
    );
    if (!next) throw new Error("No Solana mainnet account was returned.");
    activeAddress.current = next.address;
    setWallet(selected);
    setAccount(next);
  }
  async function disconnect() {
    generation.current++;
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok)
      throw new Error("Could not end the server session. Please retry.");
    activeAddress.current = null;
    setWallet(null);
    setAccount(null);
    const feature = wallet?.features["standard:disconnect"] as
      { disconnect: () => Promise<void> } | undefined;
    await feature?.disconnect();
  }
  async function signMessage(message: Uint8Array) {
    if (!wallet || !account) throw new Error("Connect a wallet first.");
    const attempt = generation.current;
    const feature = wallet.features["solana:signMessage"] as
      | {
          signMessage: (
            ...inputs: { account: WalletAccount; message: Uint8Array }[]
          ) => Promise<
            readonly { signature: Uint8Array; signedMessage: Uint8Array }[]
          >;
        }
      | undefined;
    if (!feature)
      throw new Error(
        "This wallet does not support message signing. Use a compatible Solana wallet.",
      );
    const [result] = await feature.signMessage({ account, message });
    if (attempt !== generation.current)
      throw new Error("Wallet changed during verification. Please try again.");
    if (
      !result ||
      result.signedMessage.length !== message.length ||
      !message.every((b, i) => b === result.signedMessage[i])
    )
      throw new Error("The wallet returned a different signed message.");
    return result.signature;
  }
  async function signTransaction(transaction: Uint8Array) {
    return (await signTransactions([transaction]))[0];
  }
  async function signTransactions(transactions: Uint8Array[]) {
    if (!wallet || !account) throw Error("Connect a wallet first.");
    const attempt = generation.current;
    const feature = wallet.features["solana:signTransaction"] as
      | {
          signTransaction: (
            ...inputs: {
              account: WalletAccount;
              transaction: Uint8Array;
              chain: "solana:mainnet";
            }[]
          ) => Promise<readonly { signedTransaction: Uint8Array }[]>;
        }
      | undefined;
    if (!feature)
      throw Error(
        "This wallet cannot sign draft transactions here. Use governance.so with a compatible wallet.",
      );
    const results = await feature.signTransaction(
      ...transactions.map((transaction) => ({
        account,
        transaction,
        chain: "solana:mainnet" as const,
      })),
    );
    if (
      attempt !== generation.current ||
      results.length !== transactions.length ||
      results.some((result) => !result?.signedTransaction)
    )
      throw Error(
        "Wallet changed or did not return the complete signed batch. No transactions were submitted.",
      );
    return results.map((result) => result.signedTransaction);
  }
  return (
    <Context.Provider
      value={{
        wallets,
        wallet,
        account,
        connect,
        disconnect,
        signMessage,
        signTransaction,
        signTransactions,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useWallet() {
  const context = useContext(Context);
  if (!context) throw new Error("WalletProvider is required.");
  return context;
}
