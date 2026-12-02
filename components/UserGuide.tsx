"use client";
import { useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Search,
  Settings2,
  Wallet,
  RefreshCw,
  FileText,
  ShieldCheck,
  Download,
  CircleHelp,
} from "lucide-react";
export type GuideDestination = "overview" | "wallets" | "assets" | "settings";
const steps: {
  title: string;
  lead: string;
  instructions: string[];
  destination: GuideDestination;
  action: string;
  icon: typeof Wallet;
}[] = [
  {
    title: "Start with the treasury overview",
    lead: "Your workspace starts with the 16 public accounts from the original Grape treasury tracker. Connect and verify an eligible DAO wallet before entering the workspace.",
    instructions: [
      "Check the data banner before reading totals: the first load uses a bundled reference snapshot.",
      "Open an account name to inspect its address, holdings, observation time, and source.",
      "A snapshot is a reference point, not a current balance. Refresh before making a current treasury report.",
    ],
    destination: "overview",
    action: "Open overview",
    icon: BookOpen,
  },
  {
    title: "Set up your Solana connection",
    lead: "Use a dedicated mainnet RPC endpoint for reliable balance reads. You can use your Shyft endpoint in Settings.",
    instructions: [
      "Open Settings and paste your full HTTPS mainnet RPC URL into RPC endpoint.",
      "Choose Remember endpoint in this browser only if you want it to survive a reload, then select Save connection.",
      "If you leave Remember unchecked, the setting lasts for this app session. After reload, the configured build-time endpoint or public default is used.",
    ],
    destination: "settings",
    action: "Open RPC settings",
    icon: Settings2,
  },
  {
    title: "Organize your treasury accounts",
    lead: "A tracked account is a public address plus a label. Adding one never gives the app access to its funds.",
    instructions: [
      "Select Add account, enter a label and valid Solana address, choose an account type, then save.",
      "Use Wallet accounts to search by label or address, filter account types, and sort by name or value.",
      "Open an account’s name or three-dot button to edit its label or remove it from this browser’s watchlist.",
    ],
    destination: "wallets",
    action: "Manage accounts",
    icon: Wallet,
  },
  {
    title: "Refresh and inspect holdings",
    lead: "Refresh balances reads your current watchlist directly from Solana and then requests available market prices.",
    instructions: [
      "Select Refresh balances and wait for both the account reads and token-price lookup to finish.",
      "Review any error banner. Failed accounts become Not read and are excluded from totals; they are not treated as zero balances.",
      "Open Asset holdings to inspect quantities and priced or unpriced positions. Prices are estimates; unpriced does not mean worthless.",
    ],
    destination: "assets",
    action: "Explore asset holdings",
    icon: RefreshCw,
  },
  {
    title: "Export your executive report",
    lead: "Create a portable report for a treasury review, then back up the watchlist so you can reuse your workspace.",
    instructions: [
      "From Overview, Wallet accounts, or Asset holdings, select Executive report. It captures all tracked accounts, even if the table is filtered.",
      "Review sources, observation times, and data-quality notes. Download HTML for a self-contained offline report, or choose Print / Save PDF and select Save as PDF in your browser.",
      "Use Export for a CSV of loaded balances. In Settings, use Export watchlist for a reusable JSON backup of your addresses and labels.",
    ],
    destination: "overview",
    action: "Return to reporting",
    icon: FileText,
  },
];
const articles = [
  {
    id: "accounts",
    title: "Managing a watchlist",
    icon: Wallet,
    summary: "Add, edit, remove, restore, and move your account list.",
    paragraphs: [
      "You can track any valid Solana public address. Wallet, Token account, Stake account, and Liquidity are labels that help organize your list; they do not prove account ownership or DAO authority.",
      "Removing an account changes only this browser’s watchlist. Restore missing Grape accounts in Settings re-adds missing defaults while preserving custom accounts and existing labels.",
      "Export watchlist downloads public addresses, labels, and account types as JSON. Import watchlist accepts the same format (up to 200 accounts). Merge adds new addresses and keeps your current labels. Replace switches to the imported list, so export a backup first.",
      "A CSV balance export and an executive report are reports, not watchlist backups. Use the JSON watchlist export when moving to another browser or device.",
    ],
    destination: "wallets" as GuideDestination,
    action: "Open wallet accounts",
  },
  {
    id: "wallet",
    title: "Connecting your wallet",
    icon: ShieldCheck,
    summary: "Wallet-signed membership login, without spending approval.",
    paragraphs: [
      "Connect wallet lists compatible Solana Wallet Standard wallets detected in your browser. Select a wallet and approve its connection prompt. Connecting alone does not sign anything. To unlock the workspace, select Verify DAO membership and sign the displayed login message. No transaction or spending approval is requested.",
      "Once connected, open your wallet button and choose Add to watchlist. You will still review the account label and address before saving. Connecting alone does not add the account.",
      "Access requires a wallet-signed login, a positive GRAPE community-token deposit in Grape DAO governance, and positive Vine reputation in at least one season of that same DAO. A wallet token balance, council membership, or delegated voting power alone does not qualify. The signed server session lasts 15 minutes; eligibility is rechecked every minute while the app is open.",
      "To disconnect, open the connected wallet button and select Disconnect. Your tracked account list stays in this browser. Disconnecting or changing the connected wallet locks the workspace, and export files already downloaded remain on your device.",
    ],
    destination: "overview" as GuideDestination,
    action: "Open overview",
  },
  {
    id: "data",
    title: "Understanding balances and values",
    icon: RefreshCw,
    summary: "Know what Snapshot, On-chain, Not read, and Unpriced mean.",
    paragraphs: [
      "Snapshot means the bundled reference data from the original tracker. Its actual observation times appear in the app and report. This snapshot does not update automatically.",
      "On-chain means the app read the account through the configured RPC during your last refresh. It is not a continuous live stream. Reads are sequential at confirmed commitment, so the treasury total is not an atomic snapshot at one Solana slot.",
      "Not read means there is no loaded balance reading for that account. It is excluded from totals. A successful account read with no holdings can correctly show a zero value.",
      "Live reads include native SOL, stake-account lamports, SPL Token, and Token-2022 balances. Explicitly tracked token accounts are deduplicated against owner wallet reads. Only mint addresses in the configured asset list are eligible for Dexscreener prices. Other assets remain unreviewed and excluded, even if a market pair exists. Unavailable quotes remain unpriced.",
      "Live totals do not independently appraise NFTs, underlying LP reserves, governance escrow, or DAO authority. The snapshot is revalued from configured mint holdings; its original total overrides, NFT appraisals, and LP adjustments are discarded. The app does not check withdrawal authority.",
    ],
    destination: "assets" as GuideDestination,
    action: "Inspect holdings",
  },
  {
    id: "reports",
    title: "Sharing an executive report",
    icon: FileText,
    summary: "Choose HTML, PDF, CSV, or JSON for the right purpose.",
    paragraphs: [
      "Executive report opens a frozen copy of the current readings for your entire watchlist. It includes an executive position summary, treasury and reserve trends, comparable-period movements, runway scenarios, account breakdowns, and an evidence appendix.",
      "Download HTML includes the logo and styling and can be opened offline. Print / Save PDF uses your browser’s print dialog; choose Save as PDF as the destination. If embedded printing is unavailable, download the HTML, open it in a browser, and print from there.",
      "Use Save capture, Import history, and Export history in the report toolbar to manage browser-local records. Completed balance loads and refreshes save captures automatically, up to 120 observations with monthly baselines preserved. Re-saving old readings does not create a new historical date. History JSON is separate from watchlist JSON; imports are user-supplied records, not audited balances.",
      "Export downloads all loaded token holdings as CSV. Export watchlist in Settings downloads JSON for re-importing the account list. Reports and CSV exports do not include RPC credentials or wallet sessions, but do include your public addresses and account labels.",
    ],
    destination: "overview" as GuideDestination,
    action: "Open reporting",
  },
  {
    id: "storage",
    title: "Where your workspace lives",
    icon: Download,
    summary:
      "Browser-local configuration and portable backups, without a database.",
    paragraphs: [
      "Your labels and tracked addresses are stored in this browser’s local storage for this site. Different devices, browsers, private windows, and site addresses have separate workspaces.",
      "Clearing site data can remove your watchlist and remembered RPC endpoint. Export a JSON watchlist backup before clearing data or moving to a new device. A browser without storage access may not preserve your edits.",
      "On reload, the dashboard loads the reference snapshot again; refresh for current balances. Reference loads and completed refreshes also save configured-mint holdings to a separate browser-local report history. Those historical captures survive reloads but are not used as current dashboard balances. Export history to move or back up those records.",
      "Treasury balance requests go from your browser to your configured provider; price requests go to Dexscreener. A stateless Next.js server verifies signatures and membership through its own trusted mainnet RPC, and protects the reference snapshot endpoint. There is no shared admin database, background snapshot capture, or automatic watchlist synchronization. Browser-visible RPC keys should use your provider’s domain restrictions.",
    ],
    destination: "settings" as GuideDestination,
    action: "Back up your workspace",
  },
];
articles.push({
  id: "runway",
  title: "History, drawdown & runway",
  icon: FileText,
  summary:
    "Make comparisons and projections with explicit data and assumptions.",
  paragraphs: [
    "Executive reports now separate the current position, reserve analysis, and evidence. Treasury value, liquid USDC, total SOL, and GRAPE charts use recorded observations. A single capture is a point, not a trend. Matching accounts, account types, complete coverage, and the same reference/RPC basis are required for comparisons. Different scopes or bases remain in the capture register but are excluded from comparisons.",
    "The default Original reported USDC drawdown scenario uses the source report’s first-to-last reported liquid USDC balances at displayed precision. Both reserve pools use that cash drawdown rate; it does not estimate historical SOL spending and is marked approximate. Original adjusted history is shown as context, never added to current treasury value. Choose Historical net reserve drawdown to use comparable Treasury OPS captures spanning at least 28 days. The calculation uses starting minus ending reserve units, divided by elapsed days / 30.436875, including net inflows and outflows. USDC and SOL are converted at the current capture’s respective quotes. Market price declines alone do not count as SOL spending.",
    "Balance drawdown is a proxy, not verified operating expenses: transfers, swaps, rewards, and funding can change reserve balances. If there is insufficient history, choose Monthly budget scenario and enter a positive monthly USD budget. No default spending rate is invented. Zero or negative historical drawdown is shown as Not depleting, rather than an infinite runway.",
    "The USDC-only scenario uses USDC in wallet/token-labelled accounts. The combined scenario also uses their native and wrapped SOL. Stake and LP-labelled accounts are excluded by default; labels do not establish actual withdrawability. The optional staked SOL scenario assumes other stake can be withdrawn and converted at the starting quote, and always excludes Stake Account #4.",
    "The report includes the original monthly trend table as observed in the authorized source report on 2 December 2026, preserving its adjusted and approximate labels and missing values. These records are a frozen reference, not a live feed. Import history accepts a Treasury OPS capture archive (version 1) with underlying account holdings and timestamps; aggregate source values are never treated as safely revalued current holdings. The default is a concise executive brief; enable Include detailed account and history appendix for the complete ledger and source tables. Download HTML or Print / Save PDF includes the scenario settings you chose. History exports contain public account data and reviewed holdings only, with no RPC credentials or wallet session.",
  ],
  destination: "overview",
  action: "Open executive reporting",
});
articles.push({
  id: "asset-safety",
  title: "Unsolicited tokens & NFT safety",
  icon: ShieldCheck,
  summary:
    "Inspect quantities without trusting artwork, links, symbols, or market listings.",
  paragraphs: [
    "Treasury OPS does not fetch or render NFT artwork, metadata JSON, animations, HTML, or claim links. It does not offer claim, burn, transfer, approval, or token cleanup transactions. The only wallet message-signing request is the site’s server-issued membership login challenge.",
    "A token name or a market listing does not establish trust. Only exact mint addresses in the configured asset list are eligible for treasury pricing. Unknown mints are unreviewed: their supplied names and symbols are replaced by a shortened mint address, and their prices and values are discarded. This policy applies to both reference snapshots and live reads.",
    "Asset holdings hides unreviewed entries by default. Choose Show unreviewed assets to inspect mint addresses and quantities as text; these entries have no asset links or artwork. Account details and CSV exports also identify them as unreviewed. Finding an entry here does not mean the app has classified it as an NFT or confirmed it is malicious.",
    "Executive reports exclude unreviewed valuations and original snapshot total overrides. Reports escape text and disallow scripts and external resources. CSV exports neutralize formula-like text on initial export, but spreadsheet applications differ; re-saving a CSV can change how text is interpreted.",
    "To consider a new legitimate asset for pricing, review its mint independently and update the configured asset list in the project source. No remote metadata or one-click claim can add a mint to that list. Configured assets are not guaranteed safe, liquid, or correctly priced.",
  ],
  destination: "assets",
  action: "Review asset holdings",
});
const faqs = [
  {
    question: "Why do I see a snapshot when I open the app?",
    answer:
      "The app loads a bundled reference snapshot so you can explore the treasury immediately. Current readings are not saved across reloads. Configure your mainnet RPC and select Refresh balances to replace reference data with fresh reads.",
  },
  {
    question: "Why did refresh fail or leave accounts unread?",
    answer:
      "Check the error banner, your full RPC URL, provider key, mainnet configuration, domain restrictions, and rate limits. A public endpoint may reject browser requests or hit its limits. Save a working dedicated endpoint in Settings, then retry. Failed rows are excluded from totals.",
  },
  {
    question: "Why is a token unpriced or the total lower than expected?",
    answer:
      "An on-chain quantity can be known even when no usable market quote is available. Unpriced assets are excluded from valued totals. Valuation excludes unreviewed mints, NFT appraisals, and underlying LP appraisal, so it may differ from the original tracker’s broader snapshot totals.",
  },
  {
    question: "Why is no wallet detected?",
    answer:
      "Enable a compatible Solana Wallet Standard extension in this browser, unlock it if needed, and reload the page. A different browser or private window may not have extension access. Membership login also requires message-signing support.",
  },
  {
    question: "Why is my executive report out of date?",
    answer:
      "Opening the report freezes the current readings; it does not trigger a refresh. Close it, refresh balances, review the data banner and errors, then open a new executive report. The generated time and balance observation times are shown separately.",
  },
  {
    question: "How do I share a workspace with another DAO member?",
    answer:
      "Export the JSON watchlist from Settings and send the file to the other member. They can import and merge or replace their browser’s list. They will use their own RPC settings and refresh their own balances. This does not grant access to funds or synchronize future edits.",
  },
];
export default function UserGuide({
  onNavigate,
  step,
  onStep,
}: {
  onNavigate: (destination: GuideDestination) => void;
  step: number;
  onStep: (step: number) => void;
}) {
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLowerCase();
  const visibleArticles = articles.filter((a) =>
    `${a.title} ${a.summary} ${a.paragraphs.join(" ")}`
      .toLowerCase()
      .includes(normalized),
  );
  const visibleFaqs = faqs.filter((f) =>
    `${f.question} ${f.answer}`.toLowerCase().includes(normalized),
  );
  const active = steps[step];
  const Icon = active.icon;
  return (
    <div className="user-guide">
      <div className="guide-search-row">
        <div>
          <BookOpen size={18} />
          <span>Practical help for your treasury workspace</span>
        </div>
        <label className="search-box">
          <Search size={16} />
          <input
            aria-label="Search the user guide"
            placeholder="Search wallet, report, RPC…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {!normalized && (
        <section
          className="panel tutorial-panel"
          aria-labelledby="tutorial-title"
        >
          <div className="tutorial-intro">
            <span className="small-badge">GETTING STARTED</span>
            <h2 id="tutorial-title">Your first treasury review</h2>
            <p>
              Follow five steps at your own pace. Use the shortcuts to try each
              task in the app.
            </p>
          </div>
          <div className="tutorial-layout">
            <nav className="tutorial-steps" aria-label="Tutorial steps">
              {steps.map((s, i) => (
                <button
                  key={s.title}
                  className={
                    step === i ? "tutorial-step current" : "tutorial-step"
                  }
                  onClick={() => onStep(i)}
                  aria-current={step === i ? "step" : undefined}
                >
                  <s.icon size={17} />
                  <span>{s.title}</span>
                </button>
              ))}
            </nav>
            <div className="tutorial-body">
              <div className="tutorial-step-meta">
                STEP {step + 1} OF {steps.length}
              </div>
              <h3>
                <Icon size={20} />
                {active.title}
              </h3>
              <p className="tutorial-lead">{active.lead}</p>
              <ol>
                {active.instructions.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <button
                className="button primary"
                onClick={() => onNavigate(active.destination)}
              >
                {active.action}
              </button>
              <div className="tutorial-controls">
                <button
                  className="text-button"
                  disabled={step === 0}
                  onClick={() => onStep(step - 1)}
                >
                  <ChevronLeft size={15} />
                  Previous
                </button>
                <span aria-live="polite">
                  {step + 1} / {steps.length}
                </span>
                {step < steps.length - 1 ? (
                  <button className="button" onClick={() => onStep(step + 1)}>
                    Next step
                  </button>
                ) : (
                  <button className="button" onClick={() => onStep(0)}>
                    Restart tutorial
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
      <div className="guide-section-heading">
        <h2>Workspace guide</h2>
        <span className="muted" role="status">
          {normalized
            ? `${visibleArticles.length} guides · ${visibleFaqs.length} answers found`
            : "Find the workflow you need"}
        </span>
      </div>
      <div className="guide-articles">
        {visibleArticles.map((a) => (
          <section key={a.id} className="panel guide-article">
            <div className="guide-article-title">
              <span className="feature-icon">
                <a.icon size={19} />
              </span>
              <div>
                <h3>{a.title}</h3>
                <p>{a.summary}</p>
              </div>
            </div>
            {a.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <button
              className="button"
              onClick={() => onNavigate(a.destination)}
            >
              {a.action}
            </button>
          </section>
        ))}
      </div>
      {visibleFaqs.length > 0 && (
        <section className="panel guide-faq" aria-labelledby="faq-title">
          <h2 id="faq-title">
            <CircleHelp size={19} />
            Troubleshooting & common questions
          </h2>
          {visibleFaqs.map((f) => (
            <details key={f.question}>
              <summary>
                {f.question}
                <ChevronRight size={16} />
              </summary>
              <p>{f.answer}</p>
            </details>
          ))}
        </section>
      )}
      {normalized && !visibleArticles.length && !visibleFaqs.length && (
        <div className="empty-state">
          <Search size={27} />
          <h3>No matching guide entries</h3>
          <p>Try “RPC”, “wallet”, “PDF”, or “snapshot”.</p>
          <button className="button" onClick={() => setQuery("")}>
            Clear search
          </button>
        </div>
      )}
      <div className="guide-bottom-note">
        <ShieldCheck size={18} />
        <p>
          Tracking and reporting are read-only. The app never asks for a seed
          phrase, private key, or transaction approval. Membership login uses a
          message signature that grants no spending permission.
        </p>
      </div>
    </div>
  );
}
