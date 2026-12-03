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

Open **Guide & tutorial** in the sidebar, or use the help icon in the header. Choose a tutorial: the five-step **Treasury review** tutorial covers overview, RPC configuration, account management, balance refresh and report exports; the six-step **DAO calls & rewards** tutorial starts with a proposal template and covers unchanged workbook imports, members/call notes, Level 0–3 scoring, pools/profiles/caps and stream proposals/batch grants. Tutorial selection and position are preserved while moving between views during the current app session. Rewards shortcuts open the relevant workflow step. Searchable articles and FAQs cover wallet login, valuation, storage/backups, reporting, original-payout versus recalculated modes, task criteria, shared rewards, the four proposal templates and governance.so wallet,amount exports.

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
- Cash reserves use USDC in wallet/token-labelled accounts. The combined scenario adds native/wrapped SOL from those accounts and recorded SOL from all stake accounts, including Stake #4. Staked SOL may require unstaking before use. LP-labelled reserves are excluded. Labels do not prove liquidity or authority. Projections hold starting quotes constant, assume no new funding, exclude fees/slippage/delays, stop at zero, and clip chart horizons to 120 months.

## Unsolicited asset safety

NFT metadata, artwork, animations, claim URLs, and external asset HTML are never fetched or rendered. There are no claim, burn, transfer, approval, or token cleanup transactions. Unknown mints are retained as inert mint/quantity records, hidden by default in Asset holdings, and excluded from every valuation. Their remote symbols, names, quotes, and precomputed values are discarded. Configured mint symbols come from local source. This is a conservative valuation policy, not an NFT classifier or malware detector; legitimate new assets also need independent mint review and a source update.

The authenticated snapshot endpoint returns normalized readings, not the original metadata-rich payload. Report generation reapplies the valuation policy, escapes text, and embeds a restrictive content security policy blocking scripts and external resources. Standalone HTML is printed using the browser Print menu. CSV exports normalize control/bidirectional characters, quote cells, and prefix formula-like text; this mitigates initial export injection but is not a guarantee across every spreadsheet or after re-saving files. Existing downloaded exports are not changed by this update.

## Sources reviewed

- Official branding: https://www.grapedao.org/ — `grape-avatar.991af119.png`, copied to `public/grape-logo.png`.
- Grape Labs public repository catalog: https://github.com/Grape-Labs and existing governance/DAO package manifests. The new `Grape-Labs/grape-treasury-ops` remote is configured locally but was unavailable through the public GitHub API; the initial checkout had no commits or source to review.
- Membership sources: https://github.com/Grape-Labs/grape-governance (`spl_governance` IDL / member UI), https://github.com/Grape-Labs/og-reputation-dashboard (`VineReputation.tsx`), and https://github.com/Grape-Labs/vine-reputation-npm (`src/index.ts` PDA seeds and decoders).
- RPC documentation: https://solana.com/developers/docs/rpc/http/gettokenaccountsbyowner
- Price API: https://docs.dexscreener.com/api/reference

There is no shared admin access list, transaction signing, or scheduled snapshot service. Watchlist edits remain browser-local.

## DAO calls & rewards

The **DAO calls & rewards** sidebar tab supports member lists, dated call attendance/recaps, contribution evidence and reviewed 0/33/66/100% scores. It calculates Performance GRAPE, GUBA USDC, SOL, Merit GRAPE and GUBA Merit USDC with editable pools, category weights and member caps. Attendance does not award tokens automatically. A new cycle downloads the prior draft as JSON and retains the member directory; JSON backups can also be imported on another device.

The formula profile and category presets come from the [October 2026 GRIPv3 workbook](https://docs.google.com/spreadsheets/d/1f-MNR3Q7falz-rtZ9KzkTOcEbxUbknfQcije9b9QKH0/edit), specifically `GUS: POOLS`, `SCORE: PERFORM & GUBA EMIT` O/R/U, `SCORE: MERIT EMIT & GUBA MERIT` O/X, and the REF member aggregation/caps. Monthly Merit budgets multiply by the selected months before allocation. The Merit sole-positive-score branch includes zero-score rows in the category count, and Merit USDC rounds per contribution to whole units. No redistribution follows member caps. Cap amounts start unset; the explicit October cap preset applies GRIP Performance GRAPE, GUBA USDC and GUBA SOL period pools × 25% separately and monthly Merit pools × 0.5 / 3 × 5. Those source formulas are period-specific and must be reviewed for each proposal. This is not a generic spreadsheet evaluator or a reproduction of historical GRIPv2 policies, Discord boosts, recurring payments or proposal-architect extras.

Proposal exports include a Markdown decision, member allocation table, evidence, calls, policy and remaining funds. A separate CSV aggregates each member’s GRAPE/USDC/SOL allocation. Ready exports require a period, reviewed evidence, valid distinct recipient wallets, a funded allocation, policy confirmation and no budget overrun. Draft exports remain available with outstanding issues labelled. Exports do not publish governance proposals or execute transactions. No Sheets credentials, live synchronization or shared editing service is added; drafts stay in browser storage under `grape-treasury-ops:rewards:v1`. Existing Grape member authentication still applies.

### Import existing GRIPv2 / GRIPv3 workbooks

In **DAO calls & rewards → Import Google Sheet / Excel**, paste the complete Google Sheets link (any `gid` is fine) or upload its unchanged `.xlsx` download. Quick links select the three supplied workbooks. A private workbook can be imported with **File → Download → Microsoft Excel (.xlsx)** without changing its sharing. The application does not inherit this chat’s Google Drive connection.

The preview imports members/wallets, named Performance and Merit score rows, task/category pools, reward period/months, budgets, member caps, and final per-member Performance GRAPE / GUBA USDC / SOL / Merit GRAPE / GUBA Merit USDC values. It reconciles the member allocations against the five `EMISSIONS RESULTS` reward totals and reports conflicts or unrecognized rows. Original saved payouts are authoritative in imported mode, preserving historical formula and rounding differences, including GRIPv2. Workbooks are read, never modified or executed. Boosts, recurring payments and proposal rent outside those five reward columns are excluded and called out in the preview.

Accept the source scores once in the preview rather than marking every row again. Applying an import first downloads a backup of the current draft, then replaces it. Policy confirmation remains necessary for a ready proposal. Wallet, evidence and call-note edits retain the imported payouts. Changing calculation inputs invalidates the source snapshot and blocks proposal export until reimport or an explicit switch to the chosen calculation profile. Proposal exports record source provenance, original-payout versus recalculated mode, and import notes.

The import endpoint requires the existing Grape membership session and same-origin POST. Direct-link downloads use Google's workbook export with bounded redirects to Google document-export hosts, without browser cookies or third-party credentials. Uploads/downloads are limited to 12 MB, ZIP central-directory expansion to 80 MB, and imported sheet dimensions/record counts are bounded. The server processes the workbook in memory and returns a private, uncached preview; drafts remain browser-local. There is no live synchronization with Sheets.

In the Proposal step, **Batch transfers / grants** provides separate GRAPE, USDC and SOL recipient lists for governance.so. Copy or download bare `wallet,amount` lines with no header, names or extra columns. Select an individual stream (GRIP Performance GRAPE, GUBA Performance USDC, GUBA SOL incentives, GRAPE Merit, or GUBA Merit), or explicitly choose a custom combined token list for a token. Zero recipients are omitted. Each batch has a matching proposal title and a filename identifying its reward period and stream. Lists follow the allocation CSV precision (six decimal places for GRAPE/USDC, nine for SOL, with trailing zeros removed) and require the same proposal review checks, including valid distinct recipient wallets. No transaction is submitted by these exports.

### Proposal templates grounded in governance history

The proposal step offers four stream-specific Markdown templates based on proposals reviewed in governance.so: GRIP Graperator Performance (GRAPE), GUBA Graperator Performance (USDC **and** SOL incentives in one proposal), GRAPE Merit, and GUBA Merit. Each includes Summary, Abstract/objectives, applied methodology, current pool allocations/caps, budget/distribution/productivity, recipient wallets, contribution evidence, YES/NO authorization text, prior proposal links and supporting references. Performance and Merit have separately editable reward periods; imports infer them from the corresponding source tabs and workbook year. The full allocation summary remains a separate cross-stream report.

Templates contain current draft figures, not historical payout amounts. Their recipient rows and totals use the same precision as batch exports. Historical GRIPv2 rationale is labelled historical; original imported payouts stay authoritative until the user explicitly changes calculation mode. GUBA per-member USDC and SOL caps are imported, editable and applied separately in app calculation mode. Differences from the October precedent’s 25% Performance policy are displayed for review. Existing backups without these optional caps continue loading without changing their source snapshot fingerprint.

Combined token exports are labelled custom and have no historical proposal template. DAO call attendance, raffles and proposal-voting participation rewards are a distinct program and are not represented by these four templates. Templates include an execution reconciliation step because historical proposal descriptions and displayed executable totals can differ; the application does not assert that exported proposals have matching on-chain instructions or have been executed.

### Assign levels during a DAO call

Open **3. Set levels** for the editable scoring table. Each row selects a member, task/category and Level 0 (0%), Level 1 (33%), Level 2 (66%) or Level 3 (100%). WORK/Performance scores jointly drive GRIP GRAPE, GUBA USDC and SOL; Merit rows separately drive GRAPE Merit and GUBA Merit. Filter by member or task, add rows, record work evidence and mark rows reviewed individually or mark the shown evidenced rows together. Changed scores/assignments/evidence become unreviewed and clear proposal policy confirmation. Task-level amounts update immediately before member caps; all-member totals show capped payouts. One-step undo restores the prior edit. Repeated source member/task rows are retained and flagged; new duplicate assignments are prevented.

Starter level descriptions are explicitly review cues, not adopted DAO thresholds. Use **Define level criteria for a task** to record agreed expectations for each level; saved criteria are displayed beside the selected level and included with proposal evidence. Criteria edits reset review status for that task but do not change source snapshot amounts.

Imported scores remain visible with original payouts preserved until **Back up & enable level editing** is selected. This downloads a backup and enables live calculations under the imported workbook’s profile. The original imported level is retained for comparison. GRIPv2 uses whole-unit GRAPE/USDC per-row rounding; its performance GRAPE sole-score branch uses active counts, while USDC/SOL use all category rows. GRIPv3 retains the current single/shared-task caps and unrounded Performance values; only Merit USDC rounds per row. Separate token weights are imported where present. The formula profile can be changed explicitly in Pools & policy. Recalculation parity is covered by anonymous December GRIPv2 and October GRIPv3 score fixtures.

**1. Template** starts with four **Use this template** cards linking to the reviewed original proposals. In **5. Proposal & batches**, the selected proposal text and **Batch instructions** appear together, with explicit **Copy GRAPE/USDC/SOL wallet,amount** buttons. GUBA displays both token lists simultaneously. Batch boxes remain visible when review is incomplete, with the outstanding items and shortcuts to review levels, wallets, pools and policy. Combined exports are under **Custom combined token exports**. The all-stream allocation summary follows below the proposal builder.

### Paste or select a proposal guide

In **1. Template → Choose a proposal to use as a guide**, use **Select a reviewed or saved proposal** or paste a specific `https://www.governance.so/proposal/<Grape realm>/<proposal address>` URL and select **Load proposal guide**. The loader reads SPL Governance V1/V2 account metadata through the trusted server RPC, checks program ownership and verifies the governance account belongs to the Grape realm. The preview shows the title and recorded status, suggests a reward program from the title, and lets the user explicitly choose which program the guide is for. Source descriptions hosted on public GitHub Gists or Arweave can be displayed as inert text; other HTTPS source hosts remain links. Unavailable source text does not discard verified proposal metadata.

**Use this proposal as guide** saves the reference with the reward draft and includes it in future backups, dropdown choices and generated proposal references. It does not import historical recipients, amounts, levels, budgets or policies, and it does not change calculation fingerprints. Current program templates remain the new proposal’s structure and selected rules; source text is available for comparison. Changing a guide clears policy confirmation. The dropdown includes the four reviewed proposals plus the guides saved for the reward programs, not a live index of all DAO history.

The metadata endpoint requires same-origin POST and the existing membership session. Pasted URLs never become arbitrary fetch destinations: the chain lookup uses only the validated proposal address, and automatic source fetches are limited to canonical public Gist API and Arweave URLs with no redirects or browser credentials. Source previews have byte/text limits and are never rendered as HTML or executed.

Proposal guides also load their on-chain recipient instructions automatically when selected. The reference table shows beneficiary wallets, exact token amounts, vote option indices and governance-deposit versus transfer delivery. Unsupported or unresolved instructions are reported. Token-transfer wallets use current token-account ownership; historical recipient data stays separate from current reward allocations.
