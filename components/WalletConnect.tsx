"use client";
import { useEffect, useState } from "react";
import type { Wallet as StandardWallet } from "@wallet-standard/base";
import { useWallet } from "./WalletProvider";
import { Wallet, X, LogOut, Copy, ExternalLink } from "lucide-react";
import { short } from "@/lib/treasury";
import { useDialogFocus } from "@/lib/useDialogFocus";
export default function WalletConnect({
  onConnected,
  label = "Connect wallet",
}: {
  onConnected?: (address: string) => void;
  label?: string;
}) {
  const {
    wallets,
    account,
    connect: connectWallet,
    disconnect: disconnectWallet,
  } = useWallet();
  const address = account?.address || "";
  const [mobileUrl, setMobileUrl] = useState("");
  useEffect(() => {
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      setMobileUrl(`https://phantom.app/ul/browse/${encodeURIComponent(window.location.href)}?ref=${encodeURIComponent(window.location.origin)}`);
    }
  }, []);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useDialogFocus(open);
  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new Event("grape:detect-wallets"));
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  async function connect(w: StandardWallet) {
    setBusy(true);
    setError("");
    try {
      await connectWallet(w);
      setOpen(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Wallet connection was cancelled.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    try {
      await disconnectWallet();
      setOpen(false);
    } catch {
      setError("Could not disconnect. Try again in your wallet.");
    }
  }
  return (
    <>
      <button className="button connect" onClick={() => setOpen(true)}>
        <Wallet size={17} />
        {address ? short(address) : label}
      </button>
      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-title"
            className="modal wallet-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="icon-button modal-close"
              aria-label="Close wallet dialog"
              onClick={() => setOpen(false)}
            >
              <X size={20} />
            </button>
            <span className="modal-icon">
              <Wallet />
            </span>
            <h2 id="wallet-title">
              {address ? "Your wallet" : "Connect a wallet"}
            </h2>
            <p className="muted">
              {address
                ? onConnected
                  ? "Track this wallet alongside the treasury."
                  : "Verify your DAO membership to enter Treasury OPS."
                : "Use your Solana wallet. No account or password needed."}
            </p>
            {address ? (
              <>
                <code className="full-address">{address}</code>
                {onConnected && (
                  <button
                    className="button primary wide"
                    onClick={() => {
                      onConnected(address);
                      setOpen(false);
                    }}
                  >
                    Add to watchlist
                  </button>
                )}
                <button className="button wide" onClick={disconnect}>
                  <LogOut size={16} />
                  Disconnect
                </button>
              </>
            ) : wallets.length ? (
              wallets.map((w) => (
                <button
                  key={w.name}
                  disabled={busy}
                  className="wallet-option"
                  onClick={() => connect(w)}
                >
                  <img src={w.icon} alt="" width={30} height={30} />
                  {w.name}
                  <span>{busy ? "Connecting…" : "Connect"}</span>
                </button>
              ))
            ) : (
              <div className="empty-wallet">
                <p>No wallet is ready yet.</p>
                <p className="muted">
                  {mobileUrl
                    ? "Open this site in your wallet’s browser to connect. If you are already there, unlock your wallet and reload the page."
                    : "Install or enable a Solana wallet, then reload this page."}
                </p>
                <button className="button" onClick={() => window.dispatchEvent(new Event("grape:detect-wallets"))}>Detect wallets again</button>
                <a className="text-button" href="https://github.com/Grape-Labs/grape-wallet-extension" target="_blank" rel="noopener noreferrer">Get Grape Wallet <ExternalLink size={14} /></a>
                <a
                  className="text-button"
                  href={mobileUrl || "https://phantom.com/"}
                  target={mobileUrl ? "_self" : "_blank"}
                  rel="noreferrer"
                >
                  {mobileUrl ? "Open in Phantom" : "Get Phantom"} <ExternalLink size={14} />
                </a>
              </div>
            )}
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
            <p className="wallet-footnote">
              Connecting does not sign a message or transaction
            </p>
          </section>
        </div>
      )}
    </>
  );
}
