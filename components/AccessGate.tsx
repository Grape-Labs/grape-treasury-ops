"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ShieldCheck,
  LockKeyhole,
  Check,
  X,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import { WalletProvider, useWallet } from "./WalletProvider";
import WalletConnect from "./WalletConnect";
import { captureIncomingCheckpoint } from "@/lib/incoming-checkpoint";
import type { Membership } from "@/lib/membership";
const Treasury = dynamic(() => import("./Treasury"), {
  ssr: false,
  loading: () => (
    <div className="access-loading" role="status">
      Opening your treasury workspace…
    </div>
  ),
});
type Verified = {
  wallet: string;
  membership: Membership;
  checkedAt: number;
  expires: number;
};
function Gate() {
  useEffect(() => {
    captureIncomingCheckpoint();
    window.addEventListener("hashchange", captureIncomingCheckpoint);
    return () => window.removeEventListener("hashchange", captureIncomingCheckpoint);
  }, []);
  const { account, signMessage } = useWallet();
  const address = account?.address || "";
  const [verified, setVerified] = useState<Verified | null>(null);
  const [result, setResult] = useState<Membership | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState("");
  const identity = useRef(address);
  identity.current = address;
  const attempt = useRef(0);
  async function checkSession(wallet: string, signal: AbortSignal) {
    const response = await fetch("/api/auth/session", {
      cache: "no-store",
      signal,
    });
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(new Error(data.error || "Your session needs verification."), { status: response.status });
    if (data.membership.wallet !== wallet)
      throw new Error("Connected wallet differs from the verified session.");
    if (!Number.isFinite(data.expires) || data.expires <= Date.now())
      throw new Error("Your session expired. Please verify again.");
    return {
      membership: data.membership as Membership,
      expires: data.expires as number,
    };
  }
  useEffect(() => {
    const generation = ++attempt.current;
    setVerified(null);
    setResult(null);
    setError("");
    setBusy(false);
    if (!address) {
      setChecking(false);
      return;
    }
    const abort = new AbortController();
    setChecking(true);
    checkSession(address, abort.signal)
      .then((m) => {
        if (generation === attempt.current)
          setVerified({
            wallet: address,
            membership: m.membership,
            expires: m.expires,
            checkedAt: Date.now(),
          });
      })
      .catch(() => {})
      .finally(() => {
        if (generation === attempt.current) setChecking(false);
      });
    return () => abort.abort();
  }, [address]);
  const allowed =
    !!verified && verified.wallet === address && verified.expires > Date.now();
  useEffect(() => {
    if (!verified) return;
    const timer = setTimeout(
      () => {
        // Keep the workspace mounted while the same wallet renews its login.
        setError(
          "Your session needs verification. Your draft and proposal progress are preserved.",
        );
      },
      Math.max(0, verified.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [verified?.expires]);
  useEffect(() => {
    if (!allowed) return;
    const abort = new AbortController();
    let pending = false;
    const recheck = async () => {
      if (pending) return;
      pending = true;
      try {
        const m = await checkSession(address, abort.signal);
        if (identity.current === address) {
          setError("");
          setVerified({
            wallet: address,
            membership: m.membership,
            expires: m.expires,
            checkedAt: Date.now(),
          });
        }
      } catch (e) {
        if (!abort.signal.aborted && identity.current === address) {
          const status = (e as Error & { status?: number }).status;
          if (status === 403) setVerified(null);
          else if (status === 401) setVerified((current) => current ? { ...current, expires: 0 } : null);
          setError(
            status === 401 || status === 403
              ? (e instanceof Error ? e.message : "Membership must be reverified.")
              : "Membership check temporarily unavailable. Your session and proposal progress are preserved; we’ll retry automatically.",
          );
        }
      } finally {
        pending = false;
      }
    };
    const timer = setInterval(recheck, 60000);
    const visible = () => {
      if (document.visibilityState === "visible") void recheck();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", recheck);
    return () => {
      clearInterval(timer);
      abort.abort();
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", recheck);
    };
  }, [allowed, address]);
  async function verify() {
    const wallet = address;
    const generation = ++attempt.current;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setPhase("Preparing a secure login message…");
      const challengeResponse = await fetch("/api/auth/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet }),
      });
      const challenge = await challengeResponse.json();
      if (!challengeResponse.ok) throw new Error(challenge.error);
      if (identity.current !== wallet || generation !== attempt.current) return;
      setPhase("Approve the membership message in your wallet…");
      const signature = await signMessage(
        new TextEncoder().encode(challenge.message),
      );
      if (identity.current !== wallet || generation !== attempt.current) return;
      setPhase("Checking deposited GRAPE and Vine reputation…");
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallet,
          signature: btoa(String.fromCharCode(...signature)),
        }),
      });
      const data = await response.json();
      if (identity.current !== wallet || generation !== attempt.current) {
        await fetch("/api/auth/logout", { method: "POST" });
        return;
      }
      if (data.membership) setResult(data.membership);
      if (!response.ok)
        throw new Error(data.error || "Membership verification failed.");
      setVerified({
        wallet,
        membership: data.membership,
        expires: data.expires,
        checkedAt: Date.now(),
      });
    } catch (e) {
      if (identity.current === wallet && generation === attempt.current)
        setError(
          e instanceof Error ? e.message : "Verification was cancelled.",
        );
    } finally {
      if (generation === attempt.current) {
        setBusy(false);
        setPhase("");
      }
    }
  }
  const workspace = verified?.wallet === address ? (
    <div hidden={!allowed} inert={!allowed}>
      {allowed && error && <div className="alert" role="status">{error}</div>}
      <Treasury key={address} />
    </div>
  ) : null;
  if (allowed) return <>{workspace}</>;
  if (!address)
    return (
      <div className="welcome-page">
        <main className="welcome-main">
          <img
            className="welcome-logo"
            src="/grape-logo.png"
            alt="Grape logo"
            width={192}
            height={192}
          />
          <h1>Grape</h1>
          <p className="welcome-product">TREASURY OPS</p>
          <p className="welcome-description">
            Your treasury workspace for Grape DAO.
            <br />
            Track balances, manage accounts, and share clear reports.
          </p>
          <div className="welcome-connect">
            <WalletConnect label="Connect your wallet" />
          </div>
          <p className="welcome-hint">
            Connect your Solana wallet to get started.
          </p>
        </main>
      </div>
    );
  return (
    <>
    {workspace}
    <div className="membership-page">
      <header className="membership-top">
        <a
          className="brand"
          href="https://grapedao.org"
          target="_blank"
          rel="noreferrer"
        >
          <img src="/grape-logo.png" alt="Grape" />
          <span>
            Grape<span className="brand-sub">TREASURY OPS</span>
          </span>
        </a>
        <WalletConnect />
      </header>
      <main className="membership-main">
        <section className="membership-card">
          <span className="membership-lock">
            <LockKeyhole size={29} />
          </span>
          <div className="eyebrow">GRAPE DAO MEMBERS WORKSPACE</div>
          <h1>
            Your contribution.
            <br />
            Your treasury workspace.
          </h1>
          <p className="membership-intro">
            Treasury OPS is available to Grape DAO members who have both
            deposited GRAPE in governance and earned Vine reputation.
          </p>
          <div className="membership-requirements">
            <div>
              <span
                className={
                  result
                    ? BigInt(result.grapeDepositRaw) > 0n
                      ? "requirement-icon passed"
                      : "requirement-icon failed"
                    : "requirement-icon"
                }
              >
                {result ? (
                  BigInt(result.grapeDepositRaw) > 0n ? (
                    <Check size={18} />
                  ) : (
                    <X size={18} />
                  )
                ) : (
                  <ShieldCheck size={18} />
                )}
              </span>
              <div>
                <strong>GRAPE deposited in Grape governance</strong>
                <p>
                  A positive community-token deposit for your connected wallet.
                  Holding GRAPE in your wallet alone does not count.
                </p>
              </div>
            </div>
            <div>
              <span
                className={
                  result
                    ? BigInt(result.vinePointsRaw) > 0n
                      ? "requirement-icon passed"
                      : "requirement-icon failed"
                    : "requirement-icon"
                }
              >
                {result ? (
                  BigInt(result.vinePointsRaw) > 0n ? (
                    <Check size={18} />
                  ) : (
                    <X size={18} />
                  )
                ) : (
                  <ShieldCheck size={18} />
                )}
              </span>
              <div>
                <strong>Positive Vine reputation in any season</strong>
                <p>
                  Points in at least one season of the Grape DAO’s Vine space.
                  {result && result.vineSeasons.length > 0
                    ? ` Found in season${result.vineSeasons.length > 1 ? "s" : ""} ${result.vineSeasons.join(", ")}.`
                    : ""}
                </p>
              </div>
            </div>
          </div>
          {error && (
            <div className="alert error" role="alert">
              <AlertTriangle size={18} />
              <span>{error}</span>
            </div>
          )}
          {address ? (
            <button
              className="button primary wide membership-verify"
              disabled={busy || checking}
              onClick={verify}
            >
              {busy || checking ? (
                <RefreshCw size={17} className="spin" />
              ) : (
                <ShieldCheck size={17} />
              )}{" "}
              {checking
                ? "Checking your session…"
                : busy
                  ? phase
                  : "Verify DAO membership"}
            </button>
          ) : (
            <div className="membership-connect">
              <WalletConnect />
              <p>Connect your Solana wallet to begin.</p>
            </div>
          )}
          <p className="membership-signature">
            Verification asks you to sign a login message. No transaction, fee,
            or spending approval. Sessions renew after successful membership checks while you are active.
            Eligibility is rechecked every minute; inactive sessions expire after 15 minutes.
          </p>
          <div className="membership-links">
            <a
              href="https://governance.so/dao/By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip"
              target="_blank"
              rel="noreferrer"
            >
              Grape governance
              <ExternalLink size={13} />
            </a>
            <a
              href="https://reputation.governance.so/dao/By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip"
              target="_blank"
              rel="noreferrer"
            >
              Vine reputation
              <ExternalLink size={13} />
            </a>
          </div>
        </section>
        <div className="membership-explanation">
          <ShieldCheck size={17} />
          <p>
            Membership is verified on-chain. No database or email account.
            Public Solana balances remain public; this login protects access to
            this app and its reference report data.
          </p>
        </div>
        <details className="membership-help">
          <summary>Need help getting access?</summary>
          <p>
            Use the same wallet for your GRAPE governance deposit and Vine
            reputation. Either requirement alone is insufficient. A council
            token, delegated voting authority, or a Vine token in your wallet is
            not a substitute for these records.
          </p>
          <p>
            If you recently deposited or received reputation, wait for the
            transaction to confirm and select Verify DAO membership again. If
            verification is temporarily unavailable, access remains locked until
            the trusted server RPC can read the records.
          </p>
          <p>
            Changing or disconnecting your wallet locks the workspace. On
            reconnect, a still-valid verified session for the same wallet can
            reopen it. Exported reports and data already downloaded to your
            device are not revoked by logout.
          </p>
        </details>
      </main>
      <footer className="membership-footer">
        Grape Treasury OPS · On-chain membership. Community coordination.
      </footer>
    </div>
    </>
  );
}
export default function AccessGate() {
  return (
    <WalletProvider>
      <Gate />
    </WalletProvider>
  );
}
