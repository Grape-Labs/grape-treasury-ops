"use client";
import { useState, type KeyboardEvent } from "react";
import {
  Activity,
  Wallet,
  Coins,
  SlidersHorizontal,
  X,
  Copy,
  Check,
  ExternalLink,
  Pencil,
  Trash2,
  ShieldCheck,
  ChevronDown,
  Clock3,
} from "lucide-react";
import {
  Account,
  Reading,
  TYPE_LABELS,
  isReviewedMint,
  money,
  quantity,
  short,
} from "@/lib/treasury";
import styles from "./AccountDrawer.module.css";
type Props = {
  account: Account;
  reading?: Reading;
  treasuryValue: number;
  busy: boolean;
  copied: boolean;
  onCopy: () => void;
  onClose: () => void;
  onEdit: () => void;
  onRemove: () => void;
};
export default function AccountDrawer({
  account,
  reading,
  treasuryValue,
  busy,
  copied,
  onCopy,
  onClose,
  onEdit,
  onRemove,
}: Props) {
  const [tab, setTab] = useState<"positions" | "details">("positions");
  const [showUnreviewed, setShowUnreviewed] = useState(false);
  const holdings = reading?.holdings ?? [];
  const reviewed = holdings
    .filter((h) => isReviewedMint(h.mint))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const unreviewed = holdings.filter((h) => !isReviewedMint(h.mint));
  const share =
    reading && treasuryValue > 0
      ? Math.min(100, (reading.value / treasuryValue) * 100)
      : null;
  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? "positions"
        : event.key === "End"
          ? "details"
          : tab === "positions"
            ? "details"
            : "positions";
    setTab(next);
    document
      .getElementById(
        next === "positions" ? "account-positions-tab" : "account-details-tab",
      )
      ?.focus();
  }
  const Icon =
    account.accountType === "S"
      ? Activity
      : account.accountType === "T"
        ? Coins
        : account.accountType === "W-LP"
          ? SlidersHorizontal
          : Wallet;
  const observed = reading
    ? new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Europe/Athens",
      }).format(reading.observedAt)
    : null;
  return (
    <div className={styles.veil} onClick={onClose}>
      <section
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-inspector-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.header}>
          <div className={styles.identity}>
            <img src="/grape-logo.png" alt="" width={23} height={23} />
            <span>
              GRAPE <b>/</b> ACCOUNT
            </span>
          </div>
          <button
            className={styles.close}
            aria-label="Close account details"
            onClick={onClose}
          >
            <X size={21} />
          </button>
          <div className={styles.accountType}>
            <Icon size={15} />
            {TYPE_LABELS[account.accountType]}
            <span>Solana mainnet</span>
          </div>
          <h2 id="account-inspector-title">{account.label}</h2>
          <div className={styles.address}>
            <code title={account.address}>{short(account.address)}</code>
            <button onClick={onCopy} aria-label="Copy account address">
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? "Copied" : "Copy address"}</span>
            </button>
          </div>
        </header>
        <div className={styles.body}>
          <section className={styles.balance} aria-label="Account valuation">
            <div className={styles.balanceTop}>
              <span>Priced account value</span>
              <span
                className={
                  reading?.source === "rpc" ? styles.live : styles.reference
                }
              >
                {reading
                  ? reading.source === "rpc"
                    ? "On-chain read"
                    : "Reference snapshot"
                  : "Not read"}
              </span>
            </div>
            <div className={styles.amount}>
              {reading ? money(reading.value) : "—"}
              <span>USD</span>
            </div>
            <div className={styles.balanceBottom}>
              <span>
                {reviewed.filter((h) => h.value !== null).length} priced
                positions
              </span>
              <span>
                {share === null
                  ? "Treasury share unavailable"
                  : `${share < 0.1 && share > 0 ? "<0.1" : share.toFixed(1)}% of tracked treasury`}
              </span>
            </div>
            <div className={styles.shareTrack} aria-hidden="true">
              <i style={{ width: `${share ?? 0}%` }} />
            </div>
          </section>
          <div className={styles.observed}>
            <Clock3 size={13} />
            <span>
              {observed
                ? `${observed} · Athens time`
                : "Refresh balances to read this account."}
            </span>
          </div>
          <div
            className={styles.tabs}
            role="tablist"
            aria-label="Account information"
            onKeyDown={navigateTabs}
          >
            <button
              role="tab"
              id="account-positions-tab"
              tabIndex={tab === "positions" ? 0 : -1}
              aria-selected={tab === "positions"}
              aria-controls="account-positions-panel"
              className={tab === "positions" ? styles.active : ""}
              onClick={() => setTab("positions")}
            >
              Assets<span>{reviewed.length}</span>
            </button>
            <button
              role="tab"
              id="account-details-tab"
              tabIndex={tab === "details" ? 0 : -1}
              aria-selected={tab === "details"}
              aria-controls="account-details-panel"
              className={tab === "details" ? styles.active : ""}
              onClick={() => {
                setTab("details");
                document.getElementById("account-details-tab")?.focus();
              }}
            >
              Account details
            </button>
          </div>
          {tab === "positions" ? (
            <section
              id="account-positions-panel"
              role="tabpanel"
              aria-labelledby="account-positions-tab"
              className={styles.positions}
            >
              <div className={styles.positionLabels}>
                <span>ASSET / BALANCE</span>
                <span>USD VALUE</span>
              </div>
              {reviewed.map((h, i) => (
                <div className={styles.position} key={`${h.mint}-${i}`}>
                  <span
                    className={`${styles.token} ${h.symbol === "SOL" ? styles.sol : h.symbol === "USDC" ? styles.usdc : styles.other}`}
                  >
                    {h.symbol === "SOL"
                      ? "◎"
                      : h.symbol === "USDC"
                        ? "$"
                        : h.symbol.slice(0, 1)}
                  </span>
                  <div className={styles.tokenName}>
                    <strong>{h.symbol}</strong>
                    <span>
                      {quantity(h.amount)} {h.symbol}
                    </span>
                  </div>
                  <div className={styles.tokenValue}>
                    <strong>
                      {h.value === null ? "No quote" : money(h.value)}
                    </strong>
                    <span>
                      {h.value === null
                        ? "Excluded from priced value"
                        : h.usd !== null
                          ? `Per token ${h.usd < 0.01 ? "$" + h.usd.toPrecision(4) : money(h.usd)}`
                          : "Price unavailable"}
                    </span>
                  </div>
                </div>
              ))}
              {!reviewed.length && (
                <div className={styles.empty}>
                  <Coins size={27} />
                  <h3>
                    {reading
                      ? "No reviewed positions"
                      : "Waiting for balance data"}
                  </h3>
                  <p>
                    {reading
                      ? "This account has no positions from the configured mint list."
                      : "Use Refresh balances in the workspace to load this account."}
                  </p>
                </div>
              )}
              {unreviewed.length > 0 && (
                <div className={styles.unreviewed}>
                  <button
                    className={styles.unreviewedToggle}
                    aria-expanded={showUnreviewed}
                    aria-controls="unreviewed-account-assets"
                    onClick={() => setShowUnreviewed(!showUnreviewed)}
                  >
                    <ShieldCheck size={15} />
                    <span>
                      {unreviewed.length} unreviewed{" "}
                      {unreviewed.length === 1 ? "asset" : "assets"} excluded
                    </span>
                    <ChevronDown
                      size={16}
                      className={showUnreviewed ? styles.rotated : ""}
                    />
                  </button>
                  {showUnreviewed && (
                    <div
                      id="unreviewed-account-assets"
                      className={styles.unreviewedList}
                    >
                      <p>
                        Mint addresses and quantities only. No artwork, metadata
                        links, or claim actions.
                      </p>
                      {unreviewed.map((h, i) => (
                        <div key={`${h.mint}-${i}`}>
                          <code>{h.mint}</code>
                          <span>{quantity(h.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <p className={styles.footnote}>
                Values include configured mints with available prices. Unpriced
                assets and NFT appraisals are excluded.
              </p>
            </section>
          ) : (
            <section
              id="account-details-panel"
              role="tabpanel"
              aria-labelledby="account-details-tab"
              className={styles.details}
            >
              <div className={styles.infoBlock}>
                <span className={styles.infoLabel}>PUBLIC ADDRESS</span>
                <code>{account.address}</code>
                <button className={styles.textAction} onClick={onCopy}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}{" "}
                  {copied ? "Copied" : "Copy full address"}
                </button>
              </div>
              <div className={styles.infoGrid}>
                <div>
                  <span className={styles.infoLabel}>DATA SOURCE</span>
                  <strong>
                    {reading
                      ? reading.source === "rpc"
                        ? "Confirmed RPC read"
                        : "Reference snapshot"
                      : "No balance reading"}
                  </strong>
                </div>
                <div>
                  <span className={styles.infoLabel}>ROLE</span>
                  <strong>{TYPE_LABELS[account.accountType]}</strong>
                </div>
              </div>
              <section className={styles.controlNote}>
                <h3><ShieldCheck size={17} />Read-only account tracking</h3>
                <p>This app displays balances. It does not check withdrawal authority or establish who controls an account.</p>
              </section>
              <details className={styles.method}>
                <summary>
                  How this value is calculated
                  <ChevronDown size={15} />
                </summary>
                <p>
                  Each configured mint’s quantity is multiplied by its available
                  quote. Unknown mints, NFT appraisals, and supplied
                  account-total overrides are excluded. Values are estimates.
                </p>
                {reading?.note && <p>{reading.note}</p>}
                <p>
                  Balance time:{" "}
                  {observed
                    ? `${observed} (Europe/Athens)`
                    : "No observation available"}
                  .
                </p>
              </details>
            </section>
          )}
        </div>
        <footer className={styles.footer}>
          <a
            className={styles.explorer}
            href={`https://solscan.io/account/${account.address}`}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={16} />
            View on Solscan
          </a>
          <button className={styles.edit} disabled={busy} onClick={onEdit}>
            <Pencil size={15} />
            Edit account
          </button>
          <button
            className={styles.remove}
            disabled={busy}
            aria-label={`Remove ${account.label} from watchlist`}
            title="Remove from watchlist"
            onClick={onRemove}
          >
            <Trash2 size={17} />
          </button>
        </footer>
      </section>
    </div>
  );
}
