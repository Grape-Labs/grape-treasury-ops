# Grape Treasury OPS

A React / Next.js treasury workspace for Grape DAO. Wallet-signed DAO member access, direct Solana RPC reads, Solana Wallet Standard connection, and browser-local watchlists. A stateless Next.js server verifies membership; no database is required.

## Run

```sh
npm install
cp .env.example .env.local # only for a new checkout; preserve existing local credentials
npm run dev
```

Set `TREASURY_AUTH_SECRET` to a random secret of at least 32 characters (for example, generate one with `openssl rand -hex 32`) and set `SOLANA_RPC_URL` to a trusted mainnet RPC. These server variables are required for login; they are already configured in this checkout’s ignored `.env.local`. Open http://localhost:3000. Configure a mainnet RPC in `.env.local` or in **Settings**. The supplied Shyft RPC is configured in the ignored local environment for this checkout. `NEXT_PUBLIC_` values are intentionally browser-visible; restrict provider keys to your deployment domain. An RPC saved in Settings overrides the environment for this browser.

```sh
npm test
npm run typecheck
npm run build
```

Deploy to a Node.js host supporting Next.js Route Handlers, with the server environment variables above and `TREASURY_APP_ORIGIN` set to the exact public HTTPS origin (no trailing slash), and run `npm run build` then `npm start`. HTTPS is required in production. This app now requires a running server; static-only export and the old `out/` deployment are no longer supported. Browser-facing `NEXT_PUBLIC_` environment changes require a rebuild.

## Included

- 16 default treasury accounts discovered from the original treasury tracker's public `grape-config.js`.
- Browser-local add, edit, remove, search, type filtering, and sorting.
- JSON watchlist export/import with merge or replace, validation, and duplicate protection.
- Asset aggregation and allocation, account details, explorer links, address copying, CSV balance exports.
- Executive report with an executive position summary, treasury/reserve trends, comparable-period changes, historical drawdown or budget runway scenarios, and an account/history evidence appendix. Download self-contained HTML (including embedded Grape logo) or print / save as PDF through the browser. Reports cover the entire current watchlist regardless of search filters, and exclude RPC credentials.
- Solana Wallet Standard discovery and explicit connect/disconnect. A login message signature proves wallet ownership. No transaction or spending approval is requested. A wallet connection alone does not grant access.
- Direct mainnet reads of native SOL, stake account lamports, SPL Token and Token-2022 balances. Explicitly tracked token accounts are deduplicated against owner wallet reads.
- Configurable RPC, cancellable refresh, clear read failures and unpriced holdings.

## DAO member access

Access requires **both** a positive GRAPE governance deposit and positive Vine reputation in **any season** for the same connected wallet in realm `By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip`. Thresholds are strictly greater than zero; past-season raw points count without decay. Council tokens, delegates, ordinary GRAPE holdings, and liquid Vine token holdings do not substitute for these records.

The server validates the realm owner and GRAPE community mint, derives the canonical SPL Governance token-owner record, and checks its realm, mint, owner, type, and u64 deposit. Vine checks derive canonical reputation PDAs for this DAO, wallet, and every season from the current season backwards, in batches of up to 100. Each record must have the expected program owner, discriminator, version, wallet, and season. This excludes reputation earned in another DAO. The scan stops after a batch establishes positive points; returned points and season numbers describe qualifying records found, not a complete lifetime score. The current season is read from the validated on-chain config; future-season records do not qualify. No member allowlist is stored.

Login uses a five-minute, origin- and wallet-bound message challenge and verifies its Ed25519 signature. HMAC-signed HttpOnly, SameSite=Strict cookies carry a 15-minute server session without a database. Cookies are Secure over HTTPS. Every session check and reference snapshot request rechecks both membership conditions with the trusted server RPC; RPC errors fail closed. The browser rechecks every 60 seconds and on focus, and locks on expiry, disconnect, or wallet change. The server RPC must support `getMultipleAccounts`; no program-account index or full member scan is needed. Browser RPC settings never alter the authorization RPC.

The former public snapshot URL is removed. Authenticated snapshot responses use `private, no-store`; no balances are rendered into the public login page. Public Solana accounts, public source code, and the original tracker remain public. Downloaded reports, browser-local labels, and data already delivered to an eligible member are not made confidential or revoked by this login. Anyone with source access can inspect checked-in reference data. To rotate sessions, rotate `TREASURY_AUTH_SECRET` and restart the server.

Verification uses a stateless challenge; a captured valid signed challenge and its cookie can be replayed until the challenge expires. This is bounded to five minutes, and each use rechecks on-chain eligibility. Deploy behind normal request-rate limits appropriate to your RPC plan.

## In-app guide

Open **Guide & tutorial** in the sidebar, or use the help icon in the header. The five-step tutorial covers the overview, RPC configuration, account management, balance refresh, and report exports. Tutorial position is preserved while moving between views during the current app session. Searchable workflow documentation and troubleshooting FAQs explain wallet connection, valuations, local storage, backups, and reporting.

## Data and valuation

The checked-in `data/treasury-snapshot.json` (server-only, served through `/api/treasury-snapshot` after signature and membership checks) is a reference snapshot downloaded from the original tracker on 2 December 2026. Its actual observation times appear in the interface. It is not a live feed and is not refreshed automatically. Snapshot totals are recalculated from configured-mint holdings. Original total overrides, NFT appraisals, unknown-token values, and LP adjustments are discarded.

Refreshing replaces the reference readings with fresh RPC reads. Failed accounts are left unread rather than silently retaining old balances. The dashboard reopens with the reference snapshot, while configured-mint holdings from reference loads and completed refreshes are also saved in a separate local report history. Watchlist edits and an optionally remembered RPC endpoint live only in browser localStorage. Export watchlists to share them across devices; exports never include RPC settings.

Only exact mint addresses in the source-configured asset list can contribute to priced totals. Live token prices come from Dexscreener's public `/tokens/v1/solana/{addresses}` endpoint, in batches of at most 30, choosing each mint's most liquid available base-token pair. Unreviewed mints are never sent for pricing, regardless of available market listings. Missing prices remain unpriced; there is no assumption that stablecoins always trade at $1. Quotes are estimates and may include unsolicited tokens. Live totals do not independently appraise NFTs, underlying LP reserves, governance escrow look-through, or stake authority/control. The app does not check withdrawal authority and does not display account-specific custody warnings without verification. Account-type labels are organizational metadata, not proof of on-chain ownership.

## Executive history and runway

Executive report separates the position, reserve analysis, and evidence appendix. The app defaults to a concise executive brief, with an optional detailed account/history appendix. The HTML export includes self-contained SVG charts and a print stylesheet; the PDF action uses the browser print dialog.

- Reference loads and completed balance refreshes save configured-mint captures to localStorage (`grape-treasury-ops:captures:v1`). The report has explicit Save capture, Import history, and Export history controls. Up to 120 observations are retained, prioritizing monthly baselines and recent observations so frequent refreshes do not evict all long-term history. Captures contain underlying account holdings, observation times, quote values, and account scope; metadata, unknown-token positions, RPC credentials, and wallet sessions are excluded.
- Capture dates are actual latest observation times, not the time the Save button was pressed. Saving unchanged observations replaces the matching record and cannot create a fake month of history.
- Imports accept the app’s version-1 JSON archive. The importer validates account addresses/types, observation dates, and holdings, reapplies asset safety, recalculates values, and marks records as user imports. Imported provenance is not independently authenticated. The old tracker’s API is protected. Its already-authorized browser report exposed the monthly trend table, which was transcribed at displayed precision into server-only `data/legacy-history.json` on 2 December 2026. The original adjusted/approximate labels and missing metrics are preserved. `/api/treasury-history` requires current member authorization and no-store responses. This frozen reference is not independently revalued under the current asset policy and never contributes to current totals. Aggregate-only legacy values are not accepted as native capture records.
- Comparisons require a complete matching account scope (addresses and types) and matching per-account reference/RPC basis. Price-dependent treasury deltas additionally require priced configured holdings. Incompatible captures remain in the register but do not enter comparison charts or drawdown. Incomplete current coverage suppresses runway.
- Historical mode needs at least 28 days of comparable observations. Net reserve drawdown is `(starting units − ending units) / (elapsed milliseconds / MONTH_MS)`, with `MONTH_MS = 365.2425 / 12 days`. It includes inflows and outflows. USDC and SOL drawdowns are converted at the current capture’s respective quotes, which prevents price movement alone being counted as SOL spending. It is not a transaction-derived operating expense calculation.
- The default Original reported USDC drawdown scenario uses that source’s first-to-last liquid USDC balance reduction divided by elapsed time, converted at the current USDC quote. Both USDC-only and USDC-plus-SOL reserve pools use the same approximate cash rate; it does not infer a separate historical SOL spending rate. Scope changes, source rounding, transfers, and inflows remain limitations. Legacy source charts and the source register are visibly separated from like-for-like current comparisons.
- Budget mode accepts a positive USD/month assumption and applies that same budget to both reserve pools. No default budget is supplied. Runway is current reserve USD value divided by a positive monthly rate. Non-positive historical drawdown is labelled Not depleting; missing observations, quotes, history, or budget are shown as unavailable.
- Cash reserves use USDC in wallet/token-labelled accounts. The combined scenario adds native/wrapped SOL from those accounts. Stake/LP-labelled accounts are excluded by default. An explicit optional scenario includes other stake under a withdrawability assumption; Stake #4 is always excluded, including if its label/type is changed. Labels do not prove liquidity or authority. Projections hold starting quotes constant, assume no new funding, exclude fees/slippage/delays, stop at zero, and clip chart horizons to 120 months.

## Unsolicited asset safety

NFT metadata, artwork, animations, claim URLs, and external asset HTML are never fetched or rendered. There are no claim, burn, transfer, approval, or token cleanup transactions. Unknown mints are retained as inert mint/quantity records, hidden by default in Asset holdings, and excluded from every valuation. Their remote symbols, names, quotes, and precomputed values are discarded. Configured mint symbols come from local source. This is a conservative valuation policy, not an NFT classifier or malware detector; legitimate new assets also need independent mint review and a source update.

The authenticated snapshot endpoint returns normalized readings, not the original metadata-rich payload. Report generation reapplies the valuation policy, escapes text, and embeds a restrictive content security policy blocking scripts and external resources. Standalone HTML is printed using the browser Print menu. CSV exports normalize control/bidirectional characters, quote cells, and prefix formula-like text; this mitigates initial export injection but is not a guarantee across every spreadsheet or after re-saving files. Existing downloaded exports are not changed by this update.

## Sources reviewed

- Original tracker: https://grape-treasury.starhorizonsofficial.workers.dev/solana-wallet.html (public HTML, JS configuration, and snapshot).
- Official branding: https://www.grapedao.org/ — `grape-avatar.991af119.png`, copied to `public/grape-logo.png`.
- Grape Labs public repository catalog: https://github.com/Grape-Labs and existing governance/DAO package manifests. The new `Grape-Labs/grape-treasury-ops` remote is configured locally but was unavailable through the public GitHub API; the initial checkout had no commits or source to review.
- Membership sources: https://github.com/Grape-Labs/grape-governance (`spl_governance` IDL / member UI), https://github.com/Grape-Labs/og-reputation-dashboard (`VineReputation.tsx`), and https://github.com/Grape-Labs/vine-reputation-npm (`src/index.ts` PDA seeds and decoders).
- RPC documentation: https://solana.com/developers/docs/rpc/http/gettokenaccountsbyowner
- Price API: https://docs.dexscreener.com/api/reference

There is no shared admin access list, transaction signing, or scheduled snapshot service. Watchlist edits remain browser-local.
