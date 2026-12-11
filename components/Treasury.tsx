"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  BookOpen,
  Wallet,
  Coins,
  Settings2,
  ExternalLink,
  Plus,
  Search,
  Download,
  Upload,
  RefreshCw,
  ChevronRight,
  Copy,
  X,
  Check,
  MoreHorizontal,
  ShieldCheck,
  DatabaseZap,
  ArrowUpRight,
  CircleHelp,
  SlidersHorizontal,
  Trash2,
  Pencil,
  RotateCcw,
  Activity,
  Menu,
  AlertTriangle,
} from "lucide-react";
import { useWallet } from "./WalletProvider";
import {
  balanceCacheKey,
  decodeBalanceCache,
  encodeBalanceCache,
} from "@/lib/balance-cache";
import WalletConnect from "./WalletConnect";
import AccountDrawer from "./AccountDrawer";
import ExecutiveReport from "./ExecutiveReport";
import { saveBrowserCapture } from "@/lib/report-history";
import UserGuide, { type GuideTutorial } from "./UserGuide";
import type { RewardStep } from "@/lib/rewards";
import DaoRewards from "./DaoRewards";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { DEFAULT_ACCOUNTS, ASSETS } from "@/lib/grape-config";
import {
  AccountNotFoundError,
  applyAssetSafety,
  isReviewedMint,
  csvCell,
  Account,
  AccountType,
  Reading,
  Holding,
  TYPE_LABELS,
  short,
  money,
  quantity,
  parseWatchlist,
  validAddress,
  validateRpc,
  readAccount,
  priceHoldings,
  deduplicate,
  download,
} from "@/lib/treasury";
const STORAGE = "grape-treasury-ops:watchlist:v1";
const COLORS = [
  "#b2f36a",
  "#a992ef",
  "#70bcf5",
  "#f4c778",
  "#67d5b5",
  "#ec9fc9",
];
const DEFAULT_RPC = "https://api.mainnet-beta.solana.com";
type View =
  "overview" | "wallets" | "assets" | "settings" | "guide" | "rewards";
function defaults(): Account[] {
  return DEFAULT_ACCOUNTS.map((a) => ({
    ...a,
    accountType: a.accountType as AccountType,
  }));
}
export default function Treasury() {
  const { account: connectedAccount } = useWallet();
  const [cachedBalances, setCachedBalances] = useState(false);
  const cacheKey = useRef<string | null>(null);
  const [accounts, setAccounts] = useState<Account[]>(defaults);
  const [ready, setReady] = useState(false);
  const [readings, setReadings] = useState<Record<string, Reading>>({});
  const [view, setView] = useState<View>(() => typeof window !== "undefined" && window.location.hash.startsWith("#checkpoint=") ? "rewards" : "overview");
  useEffect(() => {
    const shared = () => { if (window.location.hash.startsWith("#checkpoint=")) setView("rewards"); };
    window.addEventListener("hashchange", shared);
    return () => window.removeEventListener("hashchange", shared);
  }, []);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [tutorialTrack, setTutorialTrack] = useState<GuideTutorial>("treasury");
  const [rewardGuideStep, setRewardGuideStep] =
    useState<RewardStep>("template");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [showUnreviewed, setShowUnreviewed] = useState(false);
  const [sort, setSort] = useState("default");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [accountFailures, setAccountFailures] = useState<
    { account: Account; missing: boolean; message: string }[]
  >([]);
  const [rpcUrl, setRpcUrl] = useState(DEFAULT_RPC);
  const [rpcDraft, setRpcDraft] = useState(DEFAULT_RPC);
  const [rememberRpc, setRememberRpc] = useState(false);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  const [type, setType] = useState<AccountType>("W");
  const [formError, setFormError] = useState("");
  const [selected, setSelected] = useState<Account | null>(null);
  const [remove, setRemove] = useState<Account | null>(null);
  const [imported, setImported] = useState<Account[] | null>(null);
  const [copied, setCopied] = useState("");
  const [mobile, setMobile] = useState(false);
  useDialogFocus(
    modal
      ? "account"
      : selected
        ? "details"
        : remove
          ? "remove"
          : imported
            ? "import"
            : false,
  );
  const file = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const loadedWallet = useRef<string | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE);
      if (saved) setAccounts(parseWatchlist(JSON.parse(saved)));
      const endpoint =
        localStorage.getItem("grape:rpc") ||
        process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
      if (endpoint) {
        setRpcUrl(validateRpc(endpoint));
        setRpcDraft(endpoint);
        setRememberRpc(!!localStorage.getItem("grape:rpc"));
      }
    } catch {
      setError(
        "Saved settings could not be loaded. Default accounts are available.",
      );
    }
    setReady(true);
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE, JSON.stringify(accounts));
    } catch {
      setError(
        "Browser storage is unavailable. Export your watchlist before leaving.",
      );
    }
  }, [accounts, ready]);
  useEffect(() => {
    if (!ready || !connectedAccount?.address) return;
    let stopped = false;
    controller.current?.abort();
    cacheKey.current = null;
    if (loadedWallet.current === connectedAccount.address) {
      setBusy(false);
      setProgress("");
      return () => controller.current?.abort();
    }
    setReadings({});
    setAccountFailures([]);
    setCachedBalances(false);
    async function loadInitialBalances() {
      if (
        stopped ||
        (controller.current && !controller.current.signal.aborted)
      )
        return;
      const key = await balanceCacheKey(
        connectedAccount!.address,
        accounts,
        rpcUrl,
      );
      if (stopped) return;
      loadedWallet.current = connectedAccount!.address;
      cacheKey.current = key;
      let cached: Record<string, Reading> | null = null;
      try {
        cached = decodeBalanceCache(localStorage.getItem(key), accounts);
      } catch {}
      if (cached) {
        setReadings(cached);
        setCachedBalances(true);
        return;
      }
      setCachedBalances(false);
      await refresh();
    }
    void loadInitialBalances();
    return () => {
      stopped = true;
      controller.current?.abort();
    };
    // Only the first load for this wallet is automatic. Scope/settings edits cancel
    // obsolete work; further balance reads require the Refresh balances button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, accounts, rpcUrl, connectedAccount?.address]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setModal(false);
        setSelected(null);
        setRemove(null);
        setImported(null);
      }
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);
  const current = accounts
    .map((a) => readings[a.address])
    .filter((r): r is Reading => !!r);
  const total = current.reduce((sum, r) => sum + r.value, 0);
  const liveCount = current.filter((r) => r.source === "rpc").length;
  const aggregate = useMemo(() => {
    const map = new Map<string, Holding>();
    accounts.forEach((a) =>
      readings[a.address]?.holdings.forEach((h) => {
        const existing = map.get(h.mint);
        if (existing) {
          existing.amount += h.amount;
          existing.value =
            existing.value === null && h.value === null
              ? null
              : (existing.value || 0) + (h.value || 0);
        } else map.set(h.mint, { ...h });
      }),
    );
    return [...map.values()].sort((a, b) => (b.value || 0) - (a.value || 0));
  }, [accounts, readings]);
  const allocationTotal = aggregate.reduce((s, h) => s + (h.value || 0), 0);
  const top = aggregate.filter((h) => (h.value || 0) > 0).slice(0, 5);
  const otherValue = Math.max(
    0,
    allocationTotal - top.reduce((s, h) => s + (h.value || 0), 0),
  );
  const allocation = [
    ...top.map((h) => ({ label: h.symbol, value: h.value || 0 })),
    ...(otherValue > 0 ? [{ label: "Other", value: otherValue }] : []),
  ];
  let angle = 0;
  const gradient = allocation
    .map((a, i) => {
      const start = angle;
      angle += (a.value / (allocationTotal || 1)) * 100;
      return `${COLORS[i]} ${start}% ${angle}%`;
    })
    .join(", ");
  const visible = accounts
    .filter(
      (a) =>
        (filter === "all" || a.accountType === filter) &&
        `${a.label} ${a.address}`.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "value"
        ? (readings[b.address]?.value ?? -1) -
          (readings[a.address]?.value ?? -1)
        : sort === "name"
          ? a.label.localeCompare(b.label)
          : 0,
    );
  async function refresh() {
    if (controller.current && !controller.current.signal.aborted) return;
    setBusy(true);
    setCachedBalances(false);
    const abort = new AbortController();
    controller.current = abort;
    try {
      cacheKey.current = connectedAccount?.address
        ? await balanceCacheKey(connectedAccount.address, accounts, rpcUrl)
        : null;
      if (abort.signal.aborted) return;
      if (cacheKey.current) localStorage.removeItem(cacheKey.current);
    } catch {}
    setError("");
    setAccountFailures([]);
    if (abort.signal.aborted) return;
    const completed: Reading[] = [];
    let failures = 0;
    for (let i = 0; i < accounts.length; i++) {
      if (abort.signal.aborted) break;
      setProgress(
        `Reading ${i + 1} of ${accounts.length} · ${accounts[i].label}`,
      );
      try {
        completed.push(await readAccount(accounts[i], rpcUrl, abort.signal));
      } catch (e) {
        if (!abort.signal.aborted) {
          failures++;
          const account = accounts[i];
          setAccountFailures((previous) => [
            ...previous,
            {
              account,
              missing: e instanceof AccountNotFoundError,
              message: e instanceof Error ? e.message : "Account read failed.",
            },
          ]);
        }
      }
    }
    if (!abort.signal.aborted) {
      setProgress("Fetching token prices…");
      let priced = completed;
      try {
        priced = await priceHoldings(completed, abort.signal);
      } catch (e) {
        if (!abort.signal.aborted)
          setError(e instanceof Error ? e.message : "Prices unavailable.");
      }
      const unique = deduplicate(priced);
      // A refresh replaces all active readings: failed rows cannot silently retain an old valuation.
      if (!abort.signal.aborted && controller.current === abort) {
        const nextReadings = Object.fromEntries(
          unique.map((r) => [r.address, r]),
        );
        setReadings(nextReadings);
        try {
          const cached = encodeBalanceCache(accounts, nextReadings);
          if (cached && cacheKey.current)
            localStorage.setItem(cacheKey.current, cached);
        } catch {
          setNotice("Balances loaded. Daily browser cache could not be saved.");
        }
        try {
          saveBrowserCapture(accounts, nextReadings);
        } catch {
          setError(
            "Balances loaded, but capture history could not be saved. Export a capture from Executive report to back it up.",
          );
        }
        setNotice(
          `Read ${completed.length} accounts from Solana${failures ? `; ${failures} failed` : ""}.`,
        );
      }
    }
    if (controller.current === abort) {
      controller.current = null;
      setBusy(false);
      setProgress("");
    }
  }
  function openAdd(a?: Account) {
    setEditing(a?.address || null);
    setLabel(a?.label || "");
    setAddress(a?.address || "");
    setType(a?.accountType || "W");
    setFormError("");
    setModal(true);
  }
  function saveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!validAddress(address.trim())) {
      setFormError("Enter a valid Solana public address.");
      return;
    }
    if (
      accounts.some(
        (a) => a.address === address.trim() && a.address !== editing,
      )
    ) {
      setFormError("This account is already tracked.");
      return;
    }
    if (!label.trim()) {
      setFormError("Give this account a label.");
      return;
    }
    const item = {
      label: label.trim(),
      address: address.trim(),
      accountType: type,
    };
    setAccounts((old) =>
      editing
        ? old.map((a) => (a.address === editing ? item : a))
        : [...old, item],
    );
    setModal(false);
    setNotice(
      editing
        ? "Account updated."
        : "Account added. Refresh to read its balances.",
    );
  }
  async function copy(s: string) {
    try {
      await navigator.clipboard.writeText(s);
      setCopied(s);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setError("Clipboard unavailable. Copy the address from account details.");
    }
  }
  function exportBalances() {
    const rows = [
      [
        "Label",
        "Address",
        "Type",
        "Symbol",
        "Mint",
        "Amount",
        "USD value",
        "Source",
        "Observed at",
        "Asset review",
      ],
      ...accounts.flatMap((a) => {
        const r = readings[a.address];
        return r
          ? r.holdings.map((h) => [
              a.label,
              a.address,
              TYPE_LABELS[a.accountType],
              h.symbol,
              h.mint,
              String(h.amount),
              h.value === null ? "" : String(h.value),
              r.source,
              new Date(r.observedAt).toISOString(),
              h.reviewStatus ||
                (isReviewedMint(h.mint) ? "reviewed" : "unreviewed"),
            ])
          : [
              [
                a.label,
                a.address,
                TYPE_LABELS[a.accountType],
                "",
                "",
                "",
                "",
                "unread",
                "",
                "",
              ],
            ];
      }),
    ];
    download(
      "grape-treasury-balances.csv",
      rows.map((r) => r.map(csvCell).join(",")).join("\n"),
      "text/csv",
    );
  }
  function navigate(v: View) {
    setView(v);
    setMobile(false);
    setSearch("");
    setFilter("all");
  }
  function restore() {
    setAccounts((old) => [
      ...old,
      ...defaults().filter((a) => !old.some((o) => o.address === a.address)),
    ]);
    setNotice("Missing default accounts restored.");
  }
  function rpcSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      const endpoint = validateRpc(rpcDraft.trim());
      if (rememberRpc) localStorage.setItem("grape:rpc", endpoint);
      else localStorage.removeItem("grape:rpc");
      setRpcUrl(endpoint);
      setNotice("RPC settings saved. Refresh to use this endpoint.");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save RPC settings.");
    }
  }
  const snapshotDates = current
    .filter((r) => r.source === "snapshot")
    .map((r) => r.observedAt);
  const oldest = snapshotDates.length ? Math.min(...snapshotDates) : null;
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobile ? "mobile-open" : ""}`}>
        <a
          href="https://grapedao.org"
          target="_blank"
          rel="noreferrer"
          className="brand"
        >
          <img src="/grape-logo.png" alt="Grape" />
          <span>
            Grape<span className="brand-sub">TREASURY OPS</span>
          </span>
        </a>
        <div className="workspace">
          <div className="workspace-avatar">G</div>
          <div>
            Grape DAO<span>Treasury workspace</span>
          </div>
          <span className="workspace-chevron">⌄</span>
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav>
          {(
            [
              ["overview", LayoutDashboard, "Overview"],
              ["wallets", Wallet, "Wallet accounts"],
              ["assets", Coins, "Asset holdings"],
              ["rewards", Activity, "DAO calls & rewards"],
              ["settings", Settings2, "Settings"],
              ["guide", BookOpen, "Guide & tutorial"],
            ] as const
          ).map(([key, Icon, text]) => (
            <button
              key={key}
              className={view === key ? "nav-item active" : "nav-item"}
              aria-current={view === key ? "page" : undefined}
              onClick={() => navigate(key)}
            >
              <Icon size={18} />
              {text}
              {key === "wallets" && (
                <span className="nav-count">{accounts.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <a href="https://governance.so" target="_blank" rel="noreferrer">
            <ArrowUpRight size={17} />
            Grape Governance
            <ExternalLink size={13} />
          </a>
          <a
            href="https://grapedao.gitbook.io"
            target="_blank"
            rel="noreferrer"
          >
            <CircleHelp size={17} />
            Grape ecosystem docs
            <ExternalLink size={13} />
          </a>
          <div className="chain-status">
            <span className="status-dot" />
            <div>
              Solana mainnet<span>Public on-chain data</span>
            </div>
            <img src="/grape-logo.png" alt="" />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobile(!mobile)}
              aria-label="Toggle navigation"
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>
              {view === "overview"
                ? "Treasury overview"
                : view === "wallets"
                  ? "Wallet accounts"
                  : view === "assets"
                    ? "Asset holdings"
                    : view === "rewards"
                      ? "DAO calls & rewards"
                      : view === "guide"
                        ? "Guide & tutorial"
                        : "Settings"}
            </strong>
          </div>
          <div className="top-actions">
            <button
              className="icon-button"
              title="Open guide and tutorial"
              aria-label="Open guide and tutorial"
              onClick={() => navigate("guide")}
            >
              <CircleHelp size={19} />
            </button>
            <span className="network-pill">
              <span className="status-dot" />
              Mainnet
            </span>
            <WalletConnect
              onConnected={(a) => {
                if (accounts.some((x) => x.address === a)) {
                  setNotice("This wallet is already tracked.");
                  return;
                }
                openAdd({ address: a, label: "My wallet", accountType: "W" });
                setEditing(null);
              }}
            />
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                GRAPE TREASURY OPS <span> / </span>{" "}
                {view === "overview" ? "COMMAND CENTER" : view.toUpperCase()}
              </div>
              <h1>
                {view === "overview"
                  ? "Treasury overview"
                  : view === "wallets"
                    ? "Your treasury accounts"
                    : view === "assets"
                      ? "Every asset, in one place"
                      : view === "rewards"
                        ? "DAO calls & rewards"
                        : view === "guide"
                          ? "Treasury and rewards, explained"
                          : "Make it your workspace"}
              </h1>
              <p>
                {view === "overview"
                  ? "A clear view of your DAO’s capital. Straight from the chain."
                  : view === "wallets"
                    ? "Organize, label, and track your Solana accounts."
                    : view === "assets"
                      ? "Explore holdings across your tracked treasury accounts."
                      : view === "rewards"
                        ? "Review member work, calculate rewards, and prepare a DAO proposal."
                        : view === "guide"
                          ? "Practical tutorials for treasury reviews, DAO calls, reward levels, and proposals."
                          : "Manage your connection and your browser’s watchlist."}
              </p>
            </div>
            <div className="heading-actions">
              {view !== "settings" &&
                view !== "guide" &&
                view !== "rewards" && (
                  <>
                    <ExecutiveReport
                      accounts={accounts}
                      readings={readings}
                      busy={busy || !ready}
                    />
                    <button className="button" onClick={exportBalances}>
                      <Download size={16} />
                      Export
                    </button>
                    <button
                      className="button primary"
                      onClick={() => openAdd()}
                      disabled={busy}
                    >
                      <Plus size={17} />
                      Add account
                    </button>
                  </>
                )}
            </div>
          </div>
          {error && (
            <div className="alert error" role="alert">
              <AlertTriangle size={18} />
              <span>{error}</span>
              <button
                aria-label="Dismiss error"
                className="icon-button"
                onClick={() => setError("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {["overview", "wallets", "assets"].includes(view) &&
            accountFailures.length > 0 && (
              <section
                className="account-read-failures"
                aria-label="Accounts needing attention"
              >
                <div className="account-failure-heading">
                  <AlertTriangle size={18} />
                  <strong>
                    {accountFailures.length}{" "}
                    {accountFailures.length === 1
                      ? "account needs"
                      : "accounts need"}{" "}
                    attention
                  </strong>
                </div>
                {accountFailures.map((failure) => (
                  <div
                    className="account-failure-row"
                    key={failure.account.address}
                  >
                    <div>
                      <strong>{failure.account.label}</strong>
                      <code>{failure.account.address}</code>
                      <p>
                        {failure.missing
                          ? "No account was found at this address. It may be closed or not yet funded. Check the address before removing it."
                          : failure.message}
                      </p>
                    </div>
                    <div className="account-failure-actions">
                      <a
                        className="button"
                        href={`https://explorer.solana.com/address/${failure.account.address}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink size={14} />
                        View account
                      </a>
                      {failure.missing && (
                        <button
                          className="button"
                          disabled={busy}
                          onClick={() => setRemove(failure.account)}
                        >
                          <Trash2 size={14} />
                          Remove from watchlist
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <small>
                  Unread accounts are excluded from totals. Use Refresh balances
                  to retry. A missing account does not necessarily mean the
                  address is invalid.
                </small>
              </section>
            )}
          {view !== "settings" && view !== "guide" && view !== "rewards" && (
            <div className="data-banner">
              <div>
                <span
                  className={`data-indicator ${liveCount === accounts.length && accounts.length ? "live" : ""}`}
                />
                <span>
                  {busy
                    ? progress
                    : oldest
                      ? `Reference snapshot · ${new Date(oldest).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`
                      : liveCount
                        ? `${cachedBalances ? "Today’s cached balances" : "Balances updated"} · ${liveCount} of ${accounts.length} accounts · ${new Date(Math.min(...current.map((r) => r.observedAt))).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`
                        : "Ready to read on-chain balances"}
                  {oldest && (
                    <span className="banner-sub">
                      Refresh for current balances
                    </span>
                  )}
                </span>
              </div>
              <button
                onClick={busy ? () => controller.current?.abort() : refresh}
                disabled={!ready || !accounts.length}
                className="text-button"
              >
                <RefreshCw size={14} className={busy ? "spin" : ""} />
                {busy ? "Cancel refresh" : "Refresh balances"}
              </button>
            </div>
          )}
          {view === "overview" && (
            <>
              <section className="stats-grid">
                <div className="stat-card total-card">
                  <div className="stat-label">
                    Priced treasury value{" "}
                    <span className="stat-icon">
                      <Coins size={16} />
                    </span>
                  </div>
                  <div className="stat-value">
                    {current.length ? money(total) : "—"}
                    <span>USD</span>
                  </div>
                  <div className="stat-foot">
                    <span className="tiny-dot" />{" "}
                    {liveCount
                      ? "On-chain balance reads"
                      : "Waiting for on-chain balances"}
                    <span className="quiet-badge">
                      {liveCount && oldest
                        ? "Mixed sources"
                        : liveCount
                          ? cachedBalances
                            ? "Cached today"
                            : "Live read"
                          : "Not loaded"}
                    </span>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">
                    Tracked accounts <Wallet size={17} />
                  </div>
                  <div className="stat-value">
                    {accounts.length}
                    <span>accounts</span>
                  </div>
                  <div className="stat-foot">
                    {accounts.filter((a) => a.accountType === "W").length}{" "}
                    wallets <span className="separator">·</span>{" "}
                    {accounts.filter((a) => a.accountType === "S").length} stake
                    accounts
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">
                    Assets discovered <Coins size={17} />
                  </div>
                  <div className="stat-value">
                    {aggregate.length || "—"}
                    <span>tokens</span>
                  </div>
                  <div className="stat-foot">
                    {aggregate.filter((h) => h.value !== null).length} priced{" "}
                    <span className="separator">·</span>{" "}
                    {aggregate.filter((h) => h.value === null).length} unpriced
                  </div>
                </div>
              </section>
              <section className="insight-grid">
                <div className="panel allocation-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Asset allocation</h2>
                      <p>Distribution of priced token holdings</p>
                    </div>
                    <span className="small-badge">USD</span>
                  </div>
                  <div className="allocation-content">
                    <div
                      className="donut"
                      style={{
                        background: gradient
                          ? `conic-gradient(${gradient})`
                          : "#292b30",
                      }}
                    >
                      <div className="donut-hole">
                        <Coins size={21} />
                        <strong>
                          {aggregate.filter((h) => h.value !== null).length}
                        </strong>
                        <span>priced assets</span>
                      </div>
                    </div>
                    <div className="allocation-legend">
                      {allocation.length ? (
                        allocation.map((a, i) => (
                          <div key={a.label}>
                            <span className="legend-name">
                              <i style={{ background: COLORS[i] }} />
                              {a.label}
                            </span>
                            <span>
                              {((a.value / allocationTotal) * 100).toFixed(1)}
                              <small>%</small>
                            </span>
                            <strong>{money(a.value)}</strong>
                          </div>
                        ))
                      ) : (
                        <p className="muted">
                          Refresh balances to see allocation.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
                <div className="panel workspace-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Your treasury. Your control.</h2>
                      <p>Built for on-chain organizations.</p>
                    </div>
                    <span className="shield-icon">
                      <ShieldCheck size={23} />
                    </span>
                  </div>
                  <div className="feature-row">
                    <span className="feature-icon">
                      <DatabaseZap size={18} />
                    </span>
                    <div>
                      <strong>No database. No middleman.</strong>
                      <p>
                        Balances come from Solana. Your watchlist stays in this
                        browser.
                      </p>
                    </div>
                  </div>
                  <div className="feature-row">
                    <span className="feature-icon">
                      <Wallet size={18} />
                    </span>
                    <div>
                      <strong>Connect. Organize. Monitor.</strong>
                      <p>
                        Track any public account. Connecting a wallet never
                        grants spending access.
                      </p>
                    </div>
                  </div>
                  <button
                    className="workspace-footer"
                    onClick={() => navigate("settings")}
                  >
                    <span>
                      <Settings2 size={15} />
                      Manage workspace
                    </span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              </section>
            </>
          )}
          {(view === "overview" || view === "wallets") && (
            <section className="panel accounts-panel">
              <div className="panel-heading accounts-title">
                <div className="title-inline">
                  <h2>Treasury accounts</h2>
                  <span className="small-badge">{accounts.length}</span>
                </div>
                <button
                  className="text-button"
                  onClick={() => file.current?.click()}
                  disabled={busy}
                >
                  <Upload size={15} />
                  Import watchlist
                </button>
              </div>
              <div className="table-toolbar">
                <div className="filter-tabs">
                  {[
                    ["all", "All accounts"],
                    ["W", "Wallets"],
                    ["T", "Token"],
                    ["S", "Stake"],
                    ["W-LP", "Liquidity"],
                  ].map(([value, name]) => (
                    <button
                      className={filter === value ? "selected" : ""}
                      key={value}
                      onClick={() => setFilter(value)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <div className="table-tools">
                  <label className="search-box">
                    <Search size={16} />
                    <input
                      aria-label="Search accounts"
                      placeholder="Search accounts…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  <label className="sort-box">
                    <SlidersHorizontal size={15} />
                    <select
                      aria-label="Sort accounts"
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      <option value="default">Default</option>
                      <option value="value">Value</option>
                      <option value="name">Name</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="table-scroll">
                <table className="accounts-table">
                  <thead>
                    <tr>
                      <th>ACCOUNT</th>
                      <th>TYPE</th>
                      <th>TOP HOLDINGS</th>
                      <th className="right">PRICED VALUE</th>
                      <th>DATA SOURCE</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((a, i) => {
                      const r = readings[a.address];
                      const tokens = r?.holdings
                        .filter((h) => h.amount > 0 && isReviewedMint(h.mint))
                        .sort((a, b) => (b.value || 0) - (a.value || 0));
                      return (
                        <tr key={a.address}>
                          <td>
                            <div className="account-cell">
                              <span
                                className={`account-avatar type-${a.accountType}`}
                              >
                                {a.accountType === "S" ? (
                                  <Activity size={19} />
                                ) : a.accountType === "T" ? (
                                  <Coins size={19} />
                                ) : a.accountType === "W-LP" ? (
                                  <SlidersHorizontal size={19} />
                                ) : (
                                  <Wallet size={19} />
                                )}
                              </span>
                              <div>
                                <button
                                  className="account-name"
                                  onClick={() => setSelected(a)}
                                >
                                  {a.label}
                                </button>
                                <div className="address-line">
                                  <span>{short(a.address)}</span>
                                  <button
                                    className="copy-button"
                                    aria-label={`Copy ${a.label} address`}
                                    onClick={() => copy(a.address)}
                                  >
                                    {copied === a.address ? (
                                      <Check size={12} />
                                    ) : (
                                      <Copy size={12} />
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`type-badge badge-${a.accountType}`}
                            >
                              {TYPE_LABELS[a.accountType]}
                            </span>
                          </td>
                          <td>
                            <div className="token-chips">
                              {tokens?.slice(0, 3).map((h, j) => (
                                <span
                                  className="token-chip"
                                  key={`${h.mint}-${j}`}
                                >
                                  <i style={{ background: COLORS[j] }}>
                                    {h.symbol.slice(0, 1)}
                                  </i>
                                  {h.symbol}
                                </span>
                              ))}
                              {tokens && tokens.length > 3 && (
                                <span className="token-extra">
                                  +{tokens.length - 3}
                                </span>
                              )}
                              {!tokens?.length && (
                                <span className="muted">
                                  {r ? "No reviewed holdings" : "Awaiting read"}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="right">
                            <strong className="table-value">
                              {r ? money(r.value) : "—"}
                            </strong>
                            <span className="value-sub">
                              {r
                                ? r.holdings.some((h) => h.value === null)
                                  ? "Excludes unpriced assets"
                                  : "Priced assets only"
                                : "Refresh to load"}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`source-badge ${r?.source === "rpc" ? "onchain" : ""}`}
                            >
                              <span />
                              {r
                                ? r.source === "rpc"
                                  ? "On-chain"
                                  : "Not loaded"
                                : "Not read"}
                            </span>
                          </td>
                          <td>
                            <button
                              className="icon-button"
                              aria-label={`View ${a.label}`}
                              onClick={() => setSelected(a)}
                            >
                              <MoreHorizontal size={18} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!visible.length && (
                  <div className="empty-state">
                    <Wallet size={28} />
                    <h3>
                      {accounts.length
                        ? "No matching accounts"
                        : "Start your treasury watchlist"}
                    </h3>
                    <p>
                      {accounts.length
                        ? "Try another search or account type."
                        : "Add a Solana account or restore the Grape defaults."}
                    </p>
                    <button
                      className="button"
                      onClick={() =>
                        accounts.length
                          ? (setSearch(""), setFilter("all"))
                          : openAdd()
                      }
                    >
                      {accounts.length ? "Clear filters" : "Add account"}
                    </button>
                  </div>
                )}
              </div>
              <div className="table-footer">
                <span>
                  Showing {visible.length} of {accounts.length} accounts
                </span>
                <span>
                  <ShieldCheck size={14} />
                  Read-only tracking · No custody
                </span>
              </div>
            </section>
          )}
          {view === "assets" && (
            <section className="panel assets-panel">
              <div className="panel-heading">
                <h2>
                  Token holdings{" "}
                  <span className="small-badge">{aggregate.length}</span>
                </h2>
                <label className="search-box">
                  <Search size={16} />
                  <input
                    aria-label="Search assets"
                    placeholder="Search token or mint…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
              </div>
              <div className="asset-safety-banner">
                <ShieldCheck size={17} />
                <div>
                  <strong>Unreviewed assets are isolated</strong>
                  <p>
                    Only configured mint addresses can contribute to totals. NFT
                    artwork, metadata links, and claim actions are never loaded.
                  </p>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={showUnreviewed}
                      onChange={(e) => setShowUnreviewed(e.target.checked)}
                    />
                    Show{" "}
                    {aggregate.filter((h) => !isReviewedMint(h.mint)).length}{" "}
                    unreviewed assets (mint and quantity only)
                  </label>
                </div>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>ASSET</th>
                      <th>MINT ADDRESS</th>
                      <th className="right">QUANTITY</th>
                      <th className="right">PRICE</th>
                      <th className="right">USD VALUE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aggregate
                      .filter((h) => showUnreviewed || isReviewedMint(h.mint))
                      .filter((h) =>
                        `${h.symbol} ${h.mint}`
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                      )
                      .map((h, i) => (
                        <tr key={h.mint}>
                          <td>
                            <div className="asset-name">
                              <span
                                className="asset-circle"
                                style={{
                                  background: COLORS[i % COLORS.length],
                                }}
                              >
                                {h.symbol.slice(0, 1)}
                              </span>
                              <strong>
                                {h.symbol}
                                {!isReviewedMint(h.mint) && (
                                  <span className="asset-review-label">
                                    Unreviewed
                                  </span>
                                )}
                              </strong>
                            </div>
                          </td>
                          <td>
                            {isReviewedMint(h.mint) ? (
                              <a
                                className="mint-link"
                                href={`https://solscan.io/token/${h.mint}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {short(h.mint)}
                                <ExternalLink size={12} />
                              </a>
                            ) : (
                              <code className="muted">{h.mint}</code>
                            )}
                          </td>
                          <td className="right">{quantity(h.amount)}</td>
                          <td className="right">
                            {h.usd === null
                              ? "—"
                              : h.usd < 0.01
                                ? `$${h.usd.toPrecision(4)}`
                                : money(h.usd)}
                          </td>
                          <td className="right">
                            {h.value === null ? (
                              <span className="small-badge">
                                {isReviewedMint(h.mint)
                                  ? "Unpriced"
                                  : "Excluded"}
                              </span>
                            ) : (
                              money(h.value)
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {!aggregate.length && (
                  <div className="empty-state">
                    <Coins />
                    <h3>No holdings loaded</h3>
                    <p>Refresh your accounts to discover token balances.</p>
                  </div>
                )}
              </div>
            </section>
          )}
          {view === "rewards" && <DaoRewards initialStep={rewardGuideStep} />}
          {view === "guide" && (
            <UserGuide
              onNavigate={(destination, rewardStep) => {
                if (destination === "rewards")
                  setRewardGuideStep(rewardStep ?? "template");
                navigate(destination);
              }}
              tutorial={tutorialTrack}
              onTutorial={(track) => {
                setTutorialTrack(track);
                setTutorialStep(0);
              }}
              step={tutorialStep}
              onStep={setTutorialStep}
            />
          )}
          {view === "settings" && (
            <div className="settings-grid">
              <section className="panel settings-panel">
                <h2>Solana RPC connection</h2>
                <p className="muted">
                  Use a dedicated mainnet RPC such as Shyft for reliable reads.
                  Requests go directly from your browser.
                </p>
                <form onSubmit={rpcSave}>
                  <label className="field-label" htmlFor="rpc-url">
                    RPC endpoint
                  </label>
                  <input
                    id="rpc-url"
                    type="password"
                    className="form-input"
                    value={rpcDraft}
                    onChange={(e) => setRpcDraft(e.target.value)}
                    required
                    placeholder="https://rpc.shyft.to/?api_key=…"
                  />
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={rememberRpc}
                      onChange={(e) => setRememberRpc(e.target.checked)}
                    />
                    Remember endpoint in this browser
                  </label>
                  <p className="form-help">
                    Browser RPC keys are visible to the browser. Restrict your
                    key to your domain in the provider dashboard.
                  </p>
                  <button
                    className="button primary"
                    type="submit"
                    disabled={busy}
                  >
                    Save connection
                  </button>
                </form>
              </section>
              <section className="panel settings-panel">
                <h2>Portable watchlists</h2>
                <p className="muted">
                  Labels and tracked addresses are stored locally. Move your
                  workspace between browsers with a JSON file.
                </p>
                <div className="settings-buttons">
                  <button
                    className="button"
                    onClick={() =>
                      download(
                        "grape-treasury-watchlist.json",
                        JSON.stringify({ version: 1, accounts }, null, 2),
                      )
                    }
                  >
                    <Download size={16} />
                    Export watchlist
                  </button>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => file.current?.click()}
                  >
                    <Upload size={16} />
                    Import watchlist
                  </button>
                  <button className="button" disabled={busy} onClick={restore}>
                    <RotateCcw size={16} />
                    Restore missing Grape accounts
                  </button>
                </div>
                <p className="form-help">
                  Exports contain public addresses and labels only. Your RPC key
                  is never included.
                </p>
              </section>
              <section className="panel settings-panel full-width">
                <h2>Valuation & data transparency</h2>
                <div className="explanation-grid">
                  <div>
                    <h3>Balances from the chain</h3>
                    <p>
                      SOL, stake-account lamports, SPL Token, and Token-2022
                      balances are read at confirmed commitment. Explicit token
                      accounts are deduplicated against tracked owner wallets.
                    </p>
                  </div>
                  <div>
                    <h3>Market prices are estimates</h3>
                    <p>
                      Only configured mint addresses are eligible for prices
                      from Dexscreener. Unreviewed assets, NFT appraisals, and
                      legacy snapshot adjustments are excluded. Artwork, remote
                      metadata, and claim links are not loaded. Configured
                      status is not a guarantee of asset safety or market value.
                    </p>
                  </div>
                  <div>
                    <h3>Local means local</h3>
                    <p>
                      Connecting a wallet identifies your address; it does not
                      prove DAO authority. Watchlist edits affect this browser
                      only. There is no shared admin database or automatic
                      background capture.
                    </p>
                  </div>
                </div>
              </section>
            </div>
          )}
          {view !== "settings" && view !== "guide" && view !== "rewards" && (
            <div className="valuation-note">
              <CircleHelp size={15} />
              <span>
                Values are estimates. Unreviewed assets and NFT appraisals are
                excluded from totals. Only configured mint addresses are
                eligible for pricing.
                <button onClick={() => navigate("settings")}>
                  How we value assets
                </button>
              </span>
            </div>
          )}
          <footer className="page-footer">
            <span>
              <img src="/grape-logo.png" alt="" />
              Grape Treasury OPS <span className="footer-divider">/</span> Built
              for the DAO.
            </span>
            <span>
              On-chain clarity. Community owned.
              <a
                href="https://github.com/Grape-Labs/grape-treasury-ops"
                target="_blank"
                rel="noreferrer"
              >
                GitHub
                <ExternalLink size={12} />
              </a>
            </span>
          </footer>
        </main>
      </div>
      <input
        type="file"
        ref={file}
        className="sr-only"
        accept="application/json,.json"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            if (f.size > 200000)
              throw new Error("Watchlist file is too large.");
            setImported(parseWatchlist(JSON.parse(await f.text())));
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Invalid watchlist file.",
            );
          }
        }}
      />
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          {notice}
        </div>
      )}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(false)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="icon-button modal-close"
              aria-label="Close account dialog"
              onClick={() => setModal(false)}
            >
              <X size={20} />
            </button>
            <span className="modal-icon">
              <Wallet />
            </span>
            <h2 id="account-dialog-title">
              {editing ? "Edit account" : "Track a new account"}
            </h2>
            <p className="muted">
              Add any public Solana account to your workspace.
            </p>
            <form onSubmit={saveAccount}>
              <label className="field-label" htmlFor="account-label">
                Account label
              </label>
              <input
                autoFocus
                id="account-label"
                className="form-input"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={120}
                required
                placeholder="e.g. Operations treasury"
              />
              <label className="field-label" htmlFor="account-address">
                Solana address
              </label>
              <input
                id="account-address"
                className="form-input mono"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                spellCheck={false}
                autoComplete="off"
                placeholder="Enter a public wallet or account address"
              />
              <label className="field-label" htmlFor="account-type">
                Account type
              </label>
              <select
                id="account-type"
                className="form-input"
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
              >
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
              {formError && (
                <p className="error-text" role="alert">
                  {formError}
                </p>
              )}
              <p className="form-help">
                <DatabaseZap size={14} />
                Saved in this browser. Export your watchlist to back it up.
              </p>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => setModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="button primary">
                  {editing ? "Save changes" : "Add account"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {selected && (
        <AccountDrawer
          key={selected.address}
          account={selected}
          reading={readings[selected.address]}
          treasuryValue={total}
          busy={busy}
          copied={copied === selected.address}
          onCopy={() => void copy(selected.address)}
          onClose={() => setSelected(null)}
          onEdit={() => {
            openAdd(selected);
            setSelected(null);
          }}
          onRemove={() => {
            setRemove(selected);
            setSelected(null);
          }}
        />
      )}
      {remove && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-title"
          >
            <h2 id="remove-title">Remove {remove.label}?</h2>
            <p>
              <code style={{ overflowWrap: "anywhere" }}>{remove.address}</code>
            </p>
            <p className="muted">
              This removes the account from this browser’s watchlist. Its
              on-chain assets are unaffected.
            </p>
            <div className="dialog-actions">
              <button className="button" onClick={() => setRemove(null)}>
                Cancel
              </button>
              <button
                className="button danger"
                onClick={() => {
                  setAccounts((old) =>
                    old.filter((a) => a.address !== remove.address),
                  );
                  setRemove(null);
                  setNotice("Account removed from watchlist.");
                }}
              >
                Remove account
              </button>
            </div>
          </section>
        </div>
      )}
      {imported && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-title"
          >
            <h2 id="import-title">Import {imported.length} accounts</h2>
            <p className="muted">
              Merge adds new addresses and preserves your current labels.
              Replace switches this browser to the imported list.
            </p>
            <div className="import-preview">
              {imported.map((a) => (
                <div key={a.address}>
                  {a.label}
                  <code>{short(a.address)}</code>
                </div>
              ))}
            </div>
            <div className="dialog-actions">
              <button className="button" onClick={() => setImported(null)}>
                Cancel
              </button>
              <button
                className="button"
                onClick={() => {
                  setAccounts(imported);
                  setImported(null);
                  setNotice("Watchlist replaced.");
                }}
              >
                Replace
              </button>
              <button
                className="button primary"
                onClick={() => {
                  setAccounts((old) => [
                    ...old,
                    ...imported.filter(
                      (a) => !old.some((o) => o.address === a.address),
                    ),
                  ]);
                  setImported(null);
                  setNotice("Watchlist merged.");
                }}
              >
                Merge
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
