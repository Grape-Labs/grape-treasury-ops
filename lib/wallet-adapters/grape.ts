// Adapted from Grape Labs' MIT wallet adapter and mobile Discover provider.
// Reference: 0e092e999b4db46e1df1ab52724e2e9429ecccbd. See GRAPE-LICENSE.
import { BaseMessageSignerWalletAdapter, WalletReadyState, WalletNotConnectedError, WalletNotReadyError, WalletConnectionError, WalletDisconnectionError, WalletSignMessageError, WalletSignTransactionError, type WalletName, type SupportedTransactionVersions } from "@solana/wallet-adapter-base";
import type { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { findInjectedGrapeProvider, normalizeProviderPublicKey, type InjectedProvider, type ProviderPublicKey, type WalletWindow } from "../injected-wallet";
import { GRAPE_WALLET_ICON } from "./grape-icon";

export class GrapeWalletAdapter extends BaseMessageSignerWalletAdapter<"Grape"> {
  name = "Grape" as WalletName<"Grape">;
  url = "https://github.com/Grape-Labs/grape-wallet-extension";
  icon = GRAPE_WALLET_ICON;
  supportedTransactionVersions: SupportedTransactionVersions = new Set(["legacy", 0]);
  private provider: InjectedProvider | null = null;
  private key: PublicKey | null = null;
  private pending = false;
  private removeListeners: (() => void) | null = null;
  constructor(private readonly scope: () => WalletWindow | undefined = () => typeof window === "undefined" ? undefined : window as Window & WalletWindow) { super(); }
  get publicKey() { return this.key; }
  get connecting() { return this.pending; }
  get readyState() { const scope = this.scope(); return !scope ? WalletReadyState.Unsupported : findInjectedGrapeProvider(scope) ? WalletReadyState.Installed : WalletReadyState.NotDetected; }
  async connect() {
    if (this.connected) return;
    if (this.pending) throw new WalletConnectionError("A Grape connection is already in progress.");
    const scope = this.scope(), provider = scope && findInjectedGrapeProvider(scope);
    if (!provider || this.readyState !== WalletReadyState.Installed) throw new WalletNotReadyError("Open this page in Grape Discover and unlock the wallet.");
    this.pending = true;
    try {
      const response = await provider.connect();
      const key = normalizeProviderPublicKey(response.publicKey ?? provider.publicKey);
      if (!key) throw Error("Grape did not return a Solana public key.");
      this.dispose(); this.provider = provider; this.key = key;
      const changed = (value?: ProviderPublicKey | null) => {
        try {
          const next = normalizeProviderPublicKey(value);
          if (!next) { disconnected(); return; }
          this.key = next; this.emit("connect", next);
        } catch { disconnected(); }
      };
      const disconnected = () => { this.dispose(); this.provider = null; this.key = null; this.emit("disconnect"); };
      provider.on?.("accountChanged", changed); provider.on?.("disconnect", disconnected);
      this.removeListeners = () => { const off = provider.off ?? provider.removeListener; off?.call(provider, "accountChanged", changed); off?.call(provider, "disconnect", disconnected); };
      this.emit("connect", key);
    } catch (error) { throw new WalletConnectionError(error instanceof Error ? error.message : "Grape connection was cancelled.", error); }
    finally { this.pending = false; }
  }
  async disconnect() {
    const provider = this.provider;
    this.dispose();
    try { await provider?.disconnect(); }
    catch (error) { throw new WalletDisconnectionError("Grape could not disconnect. Retry in your wallet.", error); }
    finally { this.provider = null; this.key = null; this.pending = false; this.emit("disconnect"); }
  }
  private requireProvider() {
    if (!this.provider || !this.key) throw new WalletNotConnectedError();
    return this.provider;
  }
  async signMessage(message: Uint8Array): Promise<Uint8Array> {
    const provider = this.requireProvider();
    if (!provider.signMessage) throw new WalletSignMessageError("Grape message signing is unavailable. Update Grape Wallet and retry.");
    try {
      const result = await provider.signMessage(message);
      if (!(result.signature instanceof Uint8Array) || result.signature.length !== 64) throw Error("Grape returned an invalid message signature.");
      return result.signature;
    } catch (error) { throw new WalletSignMessageError(error instanceof Error ? error.message : "Message signing was cancelled.", error); }
  }
  async signTransaction<T extends Transaction | VersionedTransaction>(transaction: T): Promise<T> {
    const provider = this.requireProvider();
    if (!provider.signTransaction) throw new WalletSignTransactionError("Grape transaction signing is unavailable.");
    try { return await provider.signTransaction(transaction) as T; }
    catch (error) { throw new WalletSignTransactionError(error instanceof Error ? error.message : "Transaction signing was cancelled.", error); }
  }
  async signAllTransactions<T extends Transaction | VersionedTransaction>(transactions: T[]): Promise<T[]> {
    const provider = this.requireProvider();
    if (transactions.length === 1) return [await this.signTransaction(transactions[0])];
    if (!provider.signAllTransactions) throw new WalletSignTransactionError("This Grape Wallet version cannot approve a batch. Update it before signing these proposal transactions.");
    try {
      const result = await provider.signAllTransactions(transactions);
      if (result.length !== transactions.length) throw Error("Grape returned an incomplete signed batch.");
      return result as T[];
    } catch (error) { throw new WalletSignTransactionError(error instanceof Error ? error.message : "Batch signing was cancelled.", error); }
  }
  dispose() { this.removeListeners?.(); this.removeListeners = null; }
}
