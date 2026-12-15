"use client";
import RebuildGuide from "./RebuildGuide";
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
  Upload,
  Users,
  ListChecks,
  Copy,
} from "lucide-react";
import type { RewardStep } from "@/lib/rewards";
export type GuideDestination =
  "overview" | "wallets" | "assets" | "settings" | "rewards";
export type GuideTutorial = "treasury" | "rewards";
type GuideStep = {
  title: string;
  lead: string;
  instructions: string[];
  destination: GuideDestination;
  rewardStep?: RewardStep;
  action: string;
  icon: typeof Wallet;
};
const treasurySteps: GuideStep[] = [
  {
    title: "Start with the treasury overview",
    lead: "Your workspace starts with the 16 public accounts from the original Grape treasury tracker. Connect and verify an eligible DAO wallet before entering the workspace.",
    instructions: [
      "Balances load automatically after sign-in. A complete same-day browser cache is reused for the same wallet, account list and RPC; otherwise the app reads Solana. Check the observation time in the data banner.",
      "Open an account name to inspect its address, holdings, observation time, and source.",
      "Refresh balances bypasses the daily cache whenever you need a newer reading. Failed account reads show the account label and address. A confirmed missing account offers View account and Remove from watchlist with confirmation; temporary RPC failures can be retried without removing the account. Cache dates use UTC. Balances load once on workspace entry and stay unchanged until you press Refresh balances; switching tabs or returning from your wallet does not refresh them. Failed or incomplete reads are not treated as a successful daily update.",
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
const rewardSteps: GuideStep[] = [
  {
    title: "Find a proposal or resume a worksheet",
    lead: "Open Grape DAO proposal history in Setup to search on-chain records across governance accounts.",
    instructions: [
      "Search for a month or quarter and filter by program or status. Program filters use titles, so clear the filter for unusually named proposals. Open the title for governance.so or the Gist for the current description.",
      "View rewards compares the proposal instructions and description by wallet. Select a source when they differ. Use for new period copies wallets and suggests a budget. Assign tasks and scores separately. History also checks for signed public worksheets and shared checkpoints. View public scores and payouts or reuse the setup for another period. For the full worksheet, verify a checkpoint, check the author and dates, then open a separate draft. A period match alone does not establish which revision the DAO reviewed.",
      "For spreadsheets choose Load rewards. If several sheets are linked, choose the emissions workbook. Check both periods and the original payouts before opening a separate draft. For a private sheet, upload its Excel download. You can also keep just the reference.",
      "Open a linked local draft when its saved proposal address matches. For other worksheets, open Local drafts & signed worksheet revisions. Use a private checkpoint to recover private notes on another device.",
    ],
    destination: "rewards",
    rewardStep: "template",
    action: "Choose a template",
    icon: FileText,
  },
  {
    title: "Import your existing reward workbook",
    lead: "Bring the complete GRIPv2 or GRIPv3 sheet into a browser-local reward draft without copying rows or rearranging columns.",
    instructions: [
      "Open DAO calls & rewards → Import Google Sheet / Excel. Paste a Google Sheets link or select the October, September or December shortcut, then choose Preview sheet.",
      "For a private sheet, use File → Download → Microsoft Excel (.xlsx) in Google Sheets, then Upload .xlsx here. Import the whole workbook, not a single-tab CSV.",
      "Review member wallets, score counts, category pools and the five reconciled reward totals. Accept the source scores and choose Back up current draft & import workbook. The existing draft downloads as JSON before replacement.",
      "Import opens 2. Members & calls with names and available wallets already populated. Open 3. Set levels to see the original scores. Saved source payouts remain authoritative until you enable level editing.",
    ],
    destination: "rewards",
    rewardStep: "template",
    action: "Open workbook importer",
    icon: Upload,
  },
  {
    title: "Review members and optional call notes",
    lead: "Review the imported member directory. OG Reputation / Vine supplies DAO call attendance; contribution-review notes are optional.",
    instructions: [
      "Open 2. Members & calls. Imported members and available wallets are already listed. If the list is empty, import the workbook here; use Add an additional member manually only for people missing from the sheet.",
      "Optionally choose Add call notes and enter a title, date and recap of task or level decisions. You do not need to record attendees again.",
      "OG Reputation / Vine tracks attendance with 1 point per member per DAO call. The attendance view automatically loads successful on-chain 1-point awards for the selected date range and matches member wallets. Load earlier records when history is partial. Awards are grouped by UTC award date, which can differ from the actual call date; transaction links provide evidence. Save loaded attendance to this cycle stores the matched members locally. Attendance rewards remain separate from Performance and Merit calculations.",
      "Check the reward period. Performance proposals and quarterly Merit proposals can have separate periods in 1. Template.",
    ],
    destination: "rewards",
    rewardStep: "call",
    action: "Open members & calls",
    icon: Users,
  },
  {
    title: "Assign and review Level 0–3",
    lead: "During the DAO call, agree what each person delivered for each task. The DAO chooses the level; the app calculates the rewards.",
    instructions: [
      "Open 3. Set levels. Select WORK / Performance for GRIP GRAPE, GUBA USDC and SOL, or MERIT for GRAPE Merit and GUBA Merit. Select a loaded member in the roster to show their task rows and live capped reward totals. Adjust Level 0–3 directly on each row; use Add scoring row for a member without that task. Members without assignments remain visible. You can also filter by task.",
      "Imported scores start locked. Choose Back up & enable level editing to download a backup and recalculate with the workbook’s GRIPv2 or GRIPv3 profile.",
      "Add a scoring row or edit its member and task, then use the dropdown: Level 0 = 0%, Level 1 = 33%, Level 2 = 66%, Level 3 = 100%. One Performance score drives all three Performance token rewards.",
      "Use Define level criteria for a task to record agreed expectations. Starter descriptions are review cues, not adopted DAO thresholds. Add evidence and mark the row Reviewed, or mark the shown rows together.",
      "Level changes update shared-task rewards immediately and reset that row’s review status. Row amounts are before caps; the totals above include member caps. Undo last edit restores the preceding edit. Repeated source member/task rows are flagged and retained for review.",
    ],
    destination: "rewards",
    rewardStep: "review",
    action: "Open level-setting table",
    icon: ListChecks,
  },
  {
    title: "Confirm the reward budget",
    lead: "Review the applicable period’s policy before treating the calculated rewards as a proposal.",
    instructions: [
      "Open 4. Budget & rules. The selected reward program’s approved budget is shown first. Performance uses the whole-period budget; Merit uses a monthly budget and the number of months covered. Advanced sections hold other program budgets, task shares, member limits and formula settings.",
      "Check category token weights and member caps. The October proposal preset applies a separate 25% member cap to GRIP GRAPE, GUBA USDC and GUBA SOL, and period-specific Merit cap formulas; do not assume that preset governs every historical period.",
      "GRIPv3 uses single/shared-task caps. GRIPv2 uses its legacy denominators and whole-unit GRAPE/USDC rounding. USDC/SOL task weights can differ from GRAPE weights. How the formulas work explains the selected profile.",
      "Changing calculation inputs in imported-payout mode invalidates its snapshot. Reimport to restore original payouts, or enable level editing to recalculate with the selected profile. Reconfirm policy in Allocation review after edits.",
    ],
    destination: "rewards",
    rewardStep: "policy",
    action: "Review pools & policy",
    icon: Settings2,
  },
  {
    title: "Use proposal templates and copy batches",
    lead: "Use the historical proposal template for the reward stream, then copy the matching wallet and amount lists into governance.so.",
    instructions: [
      "Open 5. Proposal & batches. Allocation review and policy confirmation appear first, with expandable member allocations. Proposal text and Gist publishing follow; Create draft proposal & instructions is the final section. Resolve pending task reviews, invalid or duplicate rewarded wallets and budget overruns, then confirm the period, budgets, weights and member caps.",
      "Check the saved reward program and proposal title. Use Change template or proposal guide to return to 1. Template if needed; exports use current draft scores and allocations.",
      "In Copy your proposal, use Copy proposal text for the proposal body or Copy title for its title. Beside it, Batch instructions contains the recipient wallet and amount text. Click Copy GRAPE wallet,amount, Copy USDC wallet,amount or Copy SOL wallet,amount and paste into governance.so’s batch transfers / grants recipient field for that token.",
      "GRAPE awards use Grant governance power, not token transfers. USDC and SOL use batch transfers. To prepare them here, open Create draft proposal & instructions, provide the readable proposal URL and review the generated instructions. Sign & create draft only stores the proposal and instructions; sign-off, voting and reward execution happen later.",
      "GUBA Performance uses one proposal covering both USDC and SOL. The GUBA template shows USDC and SOL recipient lists together, with separate Copy buttons. Calculated recipient lists appear immediately as draft previews. Copy/download and proposal creation require the selected track’s score review and other checks; unreviewed Merit does not block Performance. Review budgets is separate from marking scoring rows reviewed. Each line is wallet,amount with no header, names or extra columns; zero recipients are omitted.",
      "Combined token lists are custom exports, with no historical proposal template. Use separate streams or a combined list for a token, so the same rewards are not included twice.",
      "For a private backup, select a signed version in Versions & permanent archive, choose Encrypt selected version, and save the encrypted package plus its separate recovery key. Only ciphertext is uploaded on this path. Recover by importing both files and choosing Decrypt & verify locally. Keep the key separate; without it the package cannot be recovered.",
      "Open Versions & permanent archive above the workflow to Save signed draft version during review. Once checks pass, Freeze reviewed version. Download the signed package or estimate the permanent upload, inspect the saved proposal, confirm public permanent publication and sign with the connected wallet. Use Copy permanent proposal link for governance.so. Gist remains an optional personal copy.",
      "Before submission, compare governance.so’s decoded instructions, recipient counts and token totals with the proposal and batch files. Exports do not create or execute transactions. Use Backup to download a copy of the draft.",
    ],
    destination: "rewards",
    rewardStep: "proposal",
    action: "Open proposals & batches",
    icon: FileText,
  },
];
type GuideArticle = {
  id: string;
  title: string;
  icon: typeof Wallet;
  summary: string;
  paragraphs: string[];
  codeExample?: string;
  destination: GuideDestination;
  rewardStep?: RewardStep;
  action: string;
};
const articles: GuideArticle[] = [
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
      "Access requires a wallet-signed login, a positive GRAPE community-token deposit in Grape DAO governance, and positive Vine reputation in at least one season of that same DAO. A wallet token balance, council membership, or delegated voting power alone does not qualify. Successful membership checks renew the signed 15-minute session while the app is open. Eligibility is rechecked every minute. Temporary verification failures preserve the still-valid session and proposal progress; expired sessions require re-verification without resetting the same-wallet draft.",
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
      "On sign-in or reload, the dashboard reuses a complete same-UTC-day cache for your wallet, watchlist scope and RPC, or reads Solana automatically. Manual Refresh always bypasses the cache. Completed refreshes also save configured-mint holdings to separate browser-local report history; export history to move or back up those records.",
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
    "The USDC-only scenario uses USDC in wallet/token-labelled accounts. The combined scenario includes their native and wrapped SOL plus recorded SOL in all tracked stake accounts, including Stake #4. Staked SOL may require unstaking before use. LP reserves are excluded.",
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
articles.push(
  {
    id: "reward-import",
    title: "Importing GRIPv2 / GRIPv3 sheets",
    icon: Upload,
    summary:
      "Import the full Google Sheet or its unchanged Excel download, with a preview and backup.",
    paragraphs: [
      "DAO calls & rewards → Import Google Sheet / Excel accepts a Google Sheets link; a gid selects a view in Google, but this importer reads the complete workbook. Shortcuts select the three supplied workbooks. A private sheet can be downloaded as Microsoft Excel (.xlsx) and uploaded unchanged. No row-by-row re-entry or sharing change is needed. The app does not inherit this chat’s Google Drive connection.",
      "Preview imports member names/wallets, named Performance and Merit score rows, task pools, period/months, budgets, caps and final member payouts for GRIP GRAPE, GUBA USDC, GUBA SOL, GRAPE Merit and GUBA Merit. It checks these against all five EMISSIONS RESULTS reward totals and reports conflicts or unrecognized rows. Boosts, recurring payments and proposal rent outside those reward columns are excluded.",
      "Accept the source scores once, then apply the import. The current draft is backed up as JSON before replacement. Original saved payouts stay authoritative until Back up & enable level editing is selected. Formula errors or missing calculated values in required cells need resolution in the source workbook; let Google Sheets calculate and download it again.",
      "Import backup also accepts Grape Manager 2.4 JSON exports from grape-grip-performance.ai.studio. The file stays in your browser. The importer recommends the current month in Athens time, using the matching saved period when available or the active saved period as starting data. Choose Start current month for new work or Keep the saved reward period for historical review. Starting a new month clears previous review/publication state, recalculates rewards, and suggests its Merit quarter for confirmation. Select a saved period to import both Performance and Merit worksheets together, inspect each worksheet’s counts and budgets, and back up your current draft before applying. The worksheet uses compact spreadsheet rows with expandable notes and a separate review checkbox column. Zero-award rows are hidden by default; Show zero awards reveals them. Hidden rows remain in calculations and require review; the hidden-zero review control provides an explicit bulk confirmation. Mark shown rows reviewed affects only visible rows. Source-payout mode filters zero levels because per-task payouts are not authoritative. After import, follow the Step 3 of 5 panel: review the worksheet tabs, Continue to budgets, then Continue to proposal & Gist. Back and Continue controls appear above and below each stage. The tabs remain available for direct navigation; the step number shows your position, not approval status. Scores import unreviewed; duplicate scoring rows can change rewards and require reconciliation. Proposal fees, boosts, audit history and Discord IDs remain in your original backup. Keep it privately. Use the whole .xlsx workbook, up to 12 MB. A single-tab CSV is not a reward workbook. Rewards Backup/Import backup uses the app’s JSON format; watchlist JSON and treasury history JSON are different formats. Imports do not write back to the source sheet or keep it synchronized.",
    ],
    destination: "rewards",
    rewardStep: "template",
    action: "Open workbook importer",
  },
  {
    id: "reward-levels",
    title: "Allocating performance and Merit levels",
    icon: ListChecks,
    summary:
      "Assign a member, task and Level 0–3 with evidence during the DAO call.",
    paragraphs: [
      "Work notes & review is a native assessment record. Notes are optional and need no external sheet or link. Record delivered work or DAO call discussion when useful, then mark the task Reviewed. New workbook imports keep their source trail outside this field. Existing drafts move generated sheet citations out of notes automatically without removing DAO-authored notes or changing payouts.",
      "3. Set levels is the scoring table. WORK / Performance jointly allocates GRIP GRAPE, GUBA USDC and SOL; MERIT separately allocates GRAPE Merit and GUBA Merit. Select a member from the loaded roster to review their tasks and live token totals. Members without assignments remain visible. Use the member/task filters, then add a row or edit its assignment and level. The score mapping is Level 0 = 0%, Level 1 = 33%, Level 2 = 66% and Level 3 = 100%.",
      "The DAO determines the level against agreed work and evidence. Starter cues suggest no credited contribution, limited delivery, substantial delivery or full delivery, but they are not adopted DAO policy. Define level criteria for a task records the actual expectations for each level. Saved task criteria appear beside the score and in proposal evidence.",
      "A score is a weighting input, not a fixed percentage of a wallet’s final reward. In GRIPv3, a sole Level 2 contributor gets 66% of a task pool with a 100% single cap, but two Level 2 contributors share 50% each under a 100% shared cap. The profile, task caps, other members’ scores and member caps all affect the result.",
      "Changing a score immediately recalculates shared-task rewards and resets that row’s Reviewed status. Evidence edits also reset review, and task-criteria edits reset review for that task. Add work evidence or dated call notes before marking reviewed. Mark shown rows reviewed applies only to the currently filtered rows with evidence. Undo last edit restores the preceding edit.",
      "Imported scores are locked while original payouts are preserved. Back up & enable level editing downloads a backup and enables the source workbook’s formula profile. The imported level is shown when a score differs. Repeated source member/task rows are retained and flagged; the app prevents newly assigning a second row to an existing member/task pair. Review or remove a repeated row deliberately, since row counts can affect allocations.",
    ],
    destination: "rewards",
    rewardStep: "review",
    action: "Set and review levels",
  },
  {
    id: "reward-policy",
    title: "Reward formulas, budgets and caps",
    icon: Settings2,
    summary:
      "Understand profile differences, separate token pools and original-payout mode.",
    paragraphs: [
      "GUS POOLS is the imported workbook’s task-budget table, not a separate reward program. It holds task shares and contributor limits for GRAPE, USDC and SOL. In this tool, the selected program’s budget is shown first; Advanced: task budget shares and limits replaces that sheet table. During a normal call, confirm the budget, review member levels and prepare the proposal; change advanced rules only when the DAO changes its policy.",
      "4. Budget & rules holds Performance budgets for the whole period and monthly Merit budgets multiplied by Merit months. Advanced task shares and contributor limits are displayed as percentages from 0 to 100; imported USDC/SOL task weights can differ from GRAPE. GRIP GRAPE, GUBA USDC and GUBA SOL member caps apply separately after task aggregation in app calculation mode. Merit has separate GRAPE and USDC caps.",
      "GRIPv3 Performance uses task pool × single cap × score for one active contributor, and task pool × shared cap × individual score / combined active scores for shared tasks. Level 0 rows are excluded from active counts. No active contributors means no reward. Unallocated funds stay undistributed.",
      "GRIPv2 Performance uses the active count for the sole-positive GRAPE branch, but all category rows for the sole-positive USDC/SOL branch. Otherwise it distributes proportionally by score. GRAPE and USDC round per row to whole units; SOL does not. Merit’s sole-positive branch counts all category rows; GRIPv2 rounds GRAPE and USDC per row, while GRIPv3 rounds Merit USDC only. How the formulas work describes the current profile.",
      "Apply October proposal cap policy sets 25% caps for each Performance token and the October workbook’s Merit cap formulas. Caps are fixed amounts: reapply after a budget change, or enter the caps actually approved for your period. Proposal policy notes flag differences from the historical precedent rather than silently replacing your settings.",
      "Original-payout mode preserves the workbook’s saved final member allocations, including its rounding and caps. Editing evidence, wallets or descriptive task criteria does not change those source amounts. Changing calculation inputs invalidates that snapshot and blocks a ready proposal until reimport or a switch to live calculation. Original-payout totals and calculated row estimates are kept distinct.",
    ],
    destination: "rewards",
    rewardStep: "policy",
    action: "Inspect reward policy",
  },
  {
    id: "reward-governance-draft",
    title: "Create a governance proposal draft directly",
    icon: FileText,
    summary:
      "Optional in-app draft creation with GRAPE governance-power grants and USDC/SOL transfers.",
    paragraphs: [
      "GRAPE reward batches use Grant governance power, not a token transfer. The execution instruction deposits GRAPE into the Grape realm for each recipient’s token-owner record. Missing recipient records are prepared for creation. USDC uses treasury SPL transfers to existing recipient token accounts, with no ATA creation; SOL uses native treasury transfers. The wallet,amount format is shared, but the action differs by token.",
      "A disabled Prepare draft & instructions button now lists its missing requirements. If Description link is empty, the document has not been published or linked yet: use Prepare / upload Gist, then return to the automatically filled draft preview. The tool also explains missing wallet/review/treasury requirements or a stale uploaded document.",
      "The draft builder shows Proposal preview with the exact on-chain title, description link and prepared document text, followed by the treasury source and instruction preview. With no description link, Prepare / upload Gist jumps to the existing Gist area above; Edit proposal text jumps to the existing editor. There is only one Gist preparation area. A successful upload fills the draft description link automatically and opens the preview. If the text changes after upload, preparation is blocked for that known stale Gist until the corrected text is uploaded again.",
      "After completing the reward review in 5. Proposal & batches, open Create draft proposal & instructions. Publish the readable, corrected proposal text to Arweave or Gist and paste its HTTPS URL into Published proposal description URL. Do not use an encrypted backup URL as a public proposal description. The default governance account comes from the reviewed reward precedent, and the native governance treasury is selected as the source. Advanced source settings let you choose another verified governance account belonging to the Grape realm.",
      "Prepare draft & instructions checks realm/program ownership, source token accounts, current balances, the proposer’s token-owner record and proposal threshold. Inspect the recipient action, wallet, amount and token for each row, and Download prepared instructions if useful. Required voter-weight add-ins are detected; unsupported ones leave direct creation disabled instead of bypassing them. A preparation may also be blocked by an ineligible proposer or insufficient source balance. That does not prevent reviewing or downloading the prepared instruction package.",
      "Sign & create draft packs recipient insertions into size-limited transactions and requests signatures together in batches of up to 16 using Wallet Standard. The wallet controls how it displays that batch. Signed transactions submit and confirm in order. Your wallet pays network fees and account rent. It does not sign off the proposal, start voting, deposit awarded GRAPE or transfer USDC/SOL. The reward actions remain stored instructions requiring later governance approval and execution. Make sure the linked document matches the current edited proposal before signing.",
      "The first pending transaction is simulated before batch signing. Later transactions depend on earlier proposal creation/insertion and undergo preflight when submitted. The server verifies that the signed transaction matches the prepared message and proposer before submission. A completed step is checked on-chain before it is skipped on retry, and final verification compares the draft’s instruction count, contents, option and execution delay with the prepared package. Completion is reported only while it remains an unsigned-off Draft.",
      "If an approval is cancelled or confirmation is uncertain, confirmed steps remain on-chain. Resume the same prepared draft within its 30-minute preparation window, or use Open draft in governance.so to finish there. Changing reward inputs, source settings or wallet invalidates the preparation. Leaving the view stops further wallet prompts; an already submitted transaction can still confirm. The last draft link and submitted signatures are kept locally for recovery. No database or server-held signing key is used.",
      "Recipients in on-chain proposal instructions are publicly visible. Keep Discord/member-to-wallet mappings in encrypted records, and review the public description before creating a draft. Treasury funding and recipient account state can change before execution, so review executable instructions again in governance.so before final sign-off.",
    ],
    destination: "rewards",
    rewardStep: "proposal",
    action: "Prepare on-chain draft instructions",
  },
  {
    id: "reward-versions",
    title: "Signed versions and permanent DAO archives",
    icon: ShieldCheck,
    summary:
      "Save, compare, restore and publish reward versions without a database or dependence on a personal GitHub account.",
    paragraphs: [
      "Share checkpoint saves an encrypted, signed copy of the complete working sheet to Arweave after you review the upload quote. Copy the full link to hand off that exact revision. Anyone with the full link can decrypt it; forwarding cannot be revoked. Opening verifies and previews the checkpoint before Open as new working draft, which preserves the previous local draft. Use Working draft to switch local sheets, or Start another period to keep future/past cycles separate. Independent edits become branches, not automatic overwrites. Checkpoints are for asynchronous handoffs; use Gist or a public proposal archive for a readable governance description.",
      "Versions & permanent archive is available above the rewards workflow. Save signed draft version captures a wallet-signed snapshot. Freeze reviewed version is enabled after proposal checks pass and adds the exact token batch CSVs. Each package includes cycle JSON, proposal Markdown, file hashes, author wallet, timestamp, calculation release, cycle ID, revision and parent hash. Snapshot publication excludes generated spreadsheet citations, import warnings and downloaded guide bodies; saved payout inputs remain reproducible.",
      "Local history keeps the latest 20 saved or loaded versions in this browser. Download signed package for a portable copy. Compare saved version → current draft shows changed levels, assignments, wallets, budgets, caps and notes. Back up & restore as draft first downloads the current draft, then restores the selected version with policy confirmation cleared. Restoring never rewrites an existing published version. Different members can create branches; revision numbers are not a shared global ordering or proof of approval.",
      "For a private recoverable backup, select a signed version, then use Encrypted backup & recovery → Encrypt selected version. Download the encrypted package and the separate recovery key file. Keep the key in a password manager or another secure location; anyone with both the key and package can decrypt it. Confirm that the key is backed up before estimating and authorizing the encrypted Arweave upload. Draft snapshots can be archived privately before proposal review is complete. This path uploads only ciphertext and never creates a readable proposal document.",
      "To recover, import the encrypted JSON or load its Arweave package URL, import the separate recovery key file (or paste the key), then Decrypt & verify locally. Decryption, file-hash checks and author-signature verification run in this browser; the key is never sent to the server or upload service. Compare the loaded version and restore it as a new draft. Recovery does not depend on the uploader keeping a GitHub account or reconnecting the original wallet.",
      "Use encrypted archives for Discord/member identities and the mapping between members and recipient wallets. Public Gist upload requires an explicit identity-disclosure acknowledgement. On-chain transfer instructions still expose their recipient addresses; encryption of backups cannot hide on-chain recipients. Avoid putting Discord IDs or member-to-wallet mappings into public proposal text or work evidence.",
      "Encryption protects document contents, including member names, wallet lists, amounts, proposal text and call notes. The upload signer, timing, file size and application tags remain visible. Private uploads omit cycle, revision, author and plaintext-hash tags and do not appear in the public DAO version listing; retain the exact package URL or encrypted file. Keys stay in this view’s memory until cleared or the view closes, and are not saved to browser history storage or backups. Working drafts, previously saved local versions and decrypted versions remain unencrypted in this browser. Download signed package creates a plaintext file; Download encrypted package creates the protected copy.",
      "There is no recovery-key reset. Losing the key makes the encrypted package unrecoverable through the tool. Sharing the key grants access to the entire snapshot, and an exposed key cannot be revoked from an existing permanent upload. Future encrypted packages get independent random keys. Previously public Arweave or Gist uploads cannot be made private retroactively. Public governance publication — unencrypted remains a separate explicit choice when voters need a readable proposal.",
      "For durable shared storage, select a frozen version and Estimate permanent upload cost. The estimate covers the signed package plus a proposal document with its version reference. Confirm the public permanent upload, then Publish permanently to Arweave. Your connected Solana wallet signs the upload and its Turbo credits cover any charge. No GitHub login, database or server upload key is required. Manage credits at console.ar.io/topup if funding is needed; the tool does not send a SOL funding transaction.",
      "When using Public governance publication — unencrypted, member names, wallets, work evidence and DAO call notes in the snapshot become publicly readable and permanent. Review the saved proposal and changes before publishing. The permanent proposal document includes the package URL and version hash; Copy permanent proposal link supplies the governance.so description URL. Save the package ID as well so anyone can reopen the full reward cycle independently of the original uploader’s account.",
      "Browse DAO archives lists up to 25 recent candidates from the public Arweave index. Tags and author labels are untrusted until Load & verify checks file hashes and the wallet signature. You can also paste a package transaction ID or arweave.net URL, or import its downloaded JSON. A valid signature identifies a signer; DAO approval comes from the associated governance proposal. A higher revision does not automatically override another member’s branch.",
      "Upload accepted, gateway retrieval verified and on-chain settlement are separate states. Newly uploaded content can take time to propagate and appear in the index. Keep returned IDs and use Verify archive retrieval. The tool does not claim settlement from an upload receipt. If proposal-document upload fails after the package succeeds, retrying resumes from the saved package receipt. If no ID was returned, check for the version before retrying. This release verifies archived files and signatures, and reproduces calculations only for its supported calculation release; restoring older rules always opens a new draft for review.",
    ],
    destination: "rewards",
    rewardStep: "proposal",
    action: "Open reward version history",
  },
  {
    id: "reward-proposals",
    title: "Choosing the reward proposal template",
    icon: FileText,
    summary:
      "GRIP Performance, GUBA Performance with SOL, GRAPE Merit and GUBA Merit.",
    paragraphs: [
      "1. Template provides four templates based on the completed governance.so proposals reviewed for October Performance and Q3 2026 Merit. GRIP Performance distributes GRAPE for work; GUBA Performance covers USDC and SOL incentives in one proposal; GRAPE Merit and GUBA Merit are separate quarterly awards. GRIP is not the label for a combined cross-program token export.",
      "Choose one of the four Use this template cards at the top of 1. Template, then check Proposal reward period. Performance and Merit periods are separately editable. Imported workbooks infer these from their score tabs and workbook year. Templates use current draft figures and contain a summary, abstract, applied methodology, budget/distribution/productivity, pool allocations, recipient wallets, evidence, YES/NO authorization wording and references to the prior proposal and relevant source material.",
      "One-click OAuth on Vercel requires a registered GitHub OAuth app plus server-only GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in the deployment. Enable GitHub sign-in on Vercel shows the exact callback URL and missing settings. Register that same callback, use the same production host, and redeploy after changing environment variables. Production can use Vercel’s trusted production-domain variable when no explicit app origin is set; preview domains need their own matching origin/callback configuration.",
      "You can also use Use personal GitHub token to connect your own account without an administrator-configured OAuth app. Enter a token with Gists read/write access in the app’s password field (classic token: gist scope); no repository access is required. The field clears after submission. The encrypted HttpOnly session lasts one hour and is bound to the verified wallet. Disconnect clears this browser session; GitHub settings can revoke the token.",
      "After either GitHub connection method, Browse my Gists lists your Markdown/text files with Next/Previous page controls. Select a file, Load selected Gist, inspect its preview and Use this Gist as proposal guide. The guide is saved for the selected reward program and cited in References; it does not replace the current cycle’s wallets or calculations. Reconfirm proposal policy after selecting or removing it. Truncated or oversized previews are refused.",
      "To publish the reviewed text as a Gist, select Sign in with GitHub and authorize Gist access in the new window. Successful sign-in returns automatically to the existing proposal without reloading it. Choose Unlisted or Public and Upload proposal to Gist. Copy Gist link into governance.so’s proposal description link field. Anyone with the URL can read an unlisted Gist. Upload is enabled after proposal review; changed text requires a new upload. OAuth sign-in requires administrator setup; the personal-token option does not.",
      "Proposal text is editable. Make corrections before uploading; edits are saved separately for each reward program and used by Copy proposal text, Markdown downloads, Gist uploads and signed/versioned archives. Text edits clear policy confirmation but do not change calculated payouts or batch CSVs. If inputs later change, your text remains intact and ready proposal exports require you to review the new figures and Keep edits for current figures, or Reset to generated text. Compare current generated proposal shows what the tool would generate from today’s inputs.",
      "Use Copy your proposal to inspect the text, Download draft, Export proposal, Copy proposal text or Copy title. Ready exports require reviewed task assessments, valid distinct rewarded wallets, a funded allocation, no budget overrun, valid calculation inputs and policy confirmation. Export allocation summary is a separate cross-stream report, not a replacement for the selected proposal template.",
      "Choose a source in Select a reviewed or saved proposal, or paste a complete Grape governance.so proposal link and select Load proposal guide. The app verifies the proposal account and Grape DAO ownership on Solana, and displays its title and recorded status. Gist and Arweave source text can be previewed; other hosts remain links. Choose which reward program to guide, then Use this proposal as guide. Selecting a template loads its original recipient instructions automatically. GRAPE governance deposits identify the beneficiary wallet; token transfers resolve the current owner of the destination token account. Saved guides, including loaded recipients, are included in reward backups and appear in the dropdown.",
      "A selected guide provides a source to compare and cite. Its original recipient wallets, amounts, tokens and delivery type are displayed as reference data. Unsupported or unresolved instructions are flagged. These historical awards do not replace current draft allocations. The new proposal keeps the selected reward program’s structure and your current draft’s calculation rules, with the selected guide in References. Source text is displayed for comparison. Changing the guide requires policy reconfirmation, without changing allocations.",
      "Published assessments show current task levels, review status and DAO work notes. Automatically generated spreadsheet row citations and old imported score labels stay in the private draft audit history and are omitted from proposal exports and Gist uploads. References use governance.so proposals. Historical payout numbers are not reused. Legacy GRIPv2 rationale is labelled historical, and imported source payouts are preserved until you explicitly enable recalculation. The proposal does not assert that governance instructions exist or match; compare the actual decoded instructions before submission.",
    ],
    destination: "rewards",
    rewardStep: "template",
    action: "Choose a proposal template",
  },
  {
    id: "reward-batches",
    title: "Batch transfers, grants and governance.so",
    icon: Copy,
    summary:
      "Copy plain wallet,amount rows for the selected reward stream and token.",
    paragraphs: [
      "Choose a previous-proposal template in 1. Template. In 5. Proposal & batches, beside its proposal text, Batch instructions shows the wallet lists. Use Copy GRAPE wallet,amount, Copy USDC wallet,amount or Copy SOL wallet,amount, or download the matching CSV. Each line contains a Solana wallet, a comma and its amount. There is no header, member name, token symbol or extra column. Zero recipients are omitted. These are batch recipient lists for governance.so, not the multi-column Allocation CSV report.",
      "A GUBA Performance proposal authorizes USDC and SOL allocations together, but each token needs its own recipient list: the GUBA template shows both USDC recipients and SOL recipients boxes together; copy each list separately. GRIP Performance GRAPE, GRAPE Merit GRAPE and GUBA Merit USDC each have their own stream. Custom combined token lists add Performance and Merit for that token and have no historical proposal template. Use either separate streams or a combined list to avoid including the same rewards twice.",
      "The boxes stay visible even when copying is disabled. Read Complete these items to enable copying, then use its shortcuts to review levels/work notes, check wallets and pools, or jump to Confirm proposal policy. After resolving the items, the wallet lists populate and Copy becomes available. If clipboard access fails, click inside the list to select the text and copy manually, or download the token CSV.",
      "Proposal recipient rows and totals use the same amounts as the batch exports: six decimal places for GRAPE/USDC and nine for SOL, with trailing zeros removed. Before submission, compare governance.so’s decoded instructions, recipient counts and token totals against the proposal and batches. Historical proposal text and displayed executable totals can differ.",
      "Proposal allocation review shows only the selected program’s tokens, period and funded recipients, using the same rounded amounts as its proposal and batch instructions. Full-cycle summary downloads combine Performance and Merit and are labelled separately. Exports prepare a draft decision and recipient lists. They do not submit a proposal, request a spending signature, or execute transfers or grants. Attendance, raffles and proposal-voting participation rewards remain a separate program.",
    ],
    codeExample: "WALLET,AMOUNT\nWALLET2,AMOUNT",
    destination: "rewards",
    rewardStep: "proposal",
    action: "Open batch exports",
  },
  {
    id: "reward-drafts",
    title: "Reward drafts, calls and backups",
    icon: Download,
    summary:
      "Keep call notes and scoring work portable between periods and browsers.",
    paragraphs: [
      "Rewards save as you edit in this browser. Use Backup for the rewards JSON draft and Import backup to restore that format on another device. Browser-local drafts are not shared live with other DAO members. If browser storage is unavailable or full, download a backup before leaving.",
      "Select New cycle beside the Working draft picker to start with a blank worksheet. Reopen the previous cycle from Working draft. Use Change period to open a saved period or carry the current worksheet into a different period.",
      "2. Members & calls lists imported members and optional dated contribution-review notes. OG Reputation / Vine supplies attendance; the attendance view loads 1-point award transactions automatically without duplicate check-in. Choose the date range, load earlier history if needed, and optionally save matched attendance to the cycle. Unmatched wallets are displayed without adding new members. Wallets can be completed later, but every rewarded member needs a valid distinct wallet before a ready export. Source wallet conflicts reported during import should be resolved in the source workbook.",
    ],
    destination: "rewards",
    rewardStep: "call",
    action: "Manage reward drafts",
  },
);
const faqs = [
  {
    question: "Why do I see a snapshot when I open the app?",
    answer:
      "The app automatically reads Solana after sign-in unless a complete same-day browser cache is available. The banner shows the actual observation time and labels cached balances. Configure your mainnet RPC in Settings for reliable reads. Refresh balances bypasses the cache whenever you need a newer update.",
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
faqs.push(
  {
    question:
      "Where do I copy the batch instructions with all recipient wallets and amounts?",
    answer:
      "Open DAO calls & rewards → 1. Template, choose a Use this template card, then open 5. Proposal & batches and find Batch instructions beside the proposal text. Click Copy GRAPE wallet,amount, Copy USDC wallet,amount or Copy SOL wallet,amount. Paste those lines into governance.so’s batch transfers / grants recipient field for the same token. The text contains wallet,amount rows with no header. GUBA shows separate USDC and SOL lists together. This is different from Copy proposal text and the multi-column Allocation CSV.",
  },
  {
    question: "How do I use a previous reward proposal as a template?",
    answer:
      "Choose Use this template on one of the four reviewed proposals at the top of 1. Template: GRIP Performance, GUBA Performance, GRAPE Merit or GUBA Merit. View original proposal opens its precedent. Set the current reward period, then open 5. Proposal & batches and use Copy your proposal to copy the new title/body or export Markdown. The format and references follow the precedent, while wallets and amounts come from your current draft. You can also select a reviewed or saved proposal from the dropdown, or paste a specific Grape governance.so proposal URL and use Load proposal guide. Review its title, status and available source text, choose the reward program, then Use this proposal as guide. Its old payments are not imported.",
  },
  {
    question: "Why can’t I change an imported level?",
    answer:
      "Original-payout mode keeps imported scores locked. Open DAO calls & rewards → 3. Set levels → Back up & enable level editing. This downloads a backup and enables the source workbook’s GRIPv2 or GRIPv3 calculation rules. Changing a level then recalculates the task and marks the row unreviewed.",
  },
  {
    question: "How do we decide whether someone gets Level 1, 2 or 3?",
    answer:
      "The DAO assigns the level against the agreed task and evidence during review. Use Define level criteria for a task to record what each level means. The app’s starter cues are suggestions, not adopted thresholds. Levels map to 0%, 33%, 66% and 100%; the app does not infer a score from attendance or automatically judge delivery.",
  },
  {
    question: "Why did someone else’s reward change when I changed a level?",
    answer:
      "Members sharing a task share its pool by score under the selected profile. Changing a contributor’s level changes the denominator and can change everyone’s task reward. A Level 0 row can also affect legacy or Merit count-based branches. Row amounts are before member caps; all-member totals include caps.",
  },
  {
    question: "Why is a reward proposal or batch export disabled?",
    answer:
      "Check the review items in 5. Proposal & batches: reward period, accepted policy, reviewed task assessments, funded allocations, valid distinct wallets, budget overruns and import reconciliation issues. Calculation changes in original-payout mode invalidate its saved payouts. Reimport or enable recalculation, then review and reconfirm. A stream with no payable recipients has no ready proposal export.",
  },
  {
    question: "Can I import a private Google Sheet without changing sharing?",
    answer:
      "Yes. In Google Sheets use File → Download → Microsoft Excel (.xlsx), then Upload .xlsx in the workbook importer. Use the complete unchanged workbook, up to 12 MB. Let Sheets calculate required formulas first. The application cannot use this chat’s Google Drive connection to read a private link.",
  },
  {
    question: "Is the Allocation CSV the same as the governance.so batch list?",
    answer:
      "No. Allocation CSV is a multi-column report. Choose a previous-proposal template in 1. Template, then open 5. Proposal & batches and use Batch instructions to copy or download plain wallet,amount rows with no header. For GUBA Performance, export USDC and SOL separately even though both belong to one proposal.",
  },
);
export default function UserGuide({
  onNavigate,
  step,
  onStep,
  tutorial,
  onTutorial,
}: {
  onNavigate: (destination: GuideDestination, rewardStep?: RewardStep) => void;
  tutorial: GuideTutorial;
  onTutorial: (tutorial: GuideTutorial) => void;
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
  const steps = tutorial === "rewards" ? rewardSteps : treasurySteps;
  const activeStep = Math.min(Math.max(step, 0), steps.length - 1);
  const active = steps[activeStep];
  const Icon = active.icon;
  return (
    <div className="user-guide">
      <div className="guide-search-row">
        <div>
          <BookOpen size={18} />
          <span>Practical help for treasury and DAO rewards</span>
        </div>
        <label className="search-box">
          <Search size={16} />
          <input
            aria-label="Search the user guide"
            placeholder="Search levels, sheets, proposals, RPC…"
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
            <div
              className="filter-tabs guide-tutorial-tracks"
              role="group"
              aria-label="Choose a tutorial"
            >
              <button
                className={tutorial === "treasury" ? "selected" : ""}
                aria-pressed={tutorial === "treasury"}
                onClick={() => onTutorial("treasury")}
              >
                Treasury review
              </button>
              <button
                className={tutorial === "rewards" ? "selected" : ""}
                aria-pressed={tutorial === "rewards"}
                onClick={() => onTutorial("rewards")}
              >
                DAO calls & rewards
              </button>
            </div>
            <h2 id="tutorial-title">
              {tutorial === "rewards"
                ? "From DAO call to reward proposal"
                : "Your first treasury review"}
            </h2>
            <p>
              Follow {steps.length} steps at your own pace. Use the shortcuts to
              try each task in the app.
            </p>
          </div>
          <div className="tutorial-layout">
            <nav className="tutorial-steps" aria-label="Tutorial steps">
              {steps.map((s, i) => (
                <button
                  key={s.title}
                  className={
                    activeStep === i ? "tutorial-step current" : "tutorial-step"
                  }
                  onClick={() => onStep(i)}
                  aria-current={activeStep === i ? "step" : undefined}
                >
                  <s.icon size={17} />
                  <span>{s.title}</span>
                </button>
              ))}
            </nav>
            <div className="tutorial-body">
              <div className="tutorial-step-meta">
                STEP {activeStep + 1} OF {steps.length}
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
                onClick={() =>
                  onNavigate(active.destination, active.rewardStep)
                }
              >
                {active.action}
              </button>
              <div className="tutorial-controls">
                <button
                  className="text-button"
                  disabled={activeStep === 0}
                  onClick={() => onStep(activeStep - 1)}
                >
                  <ChevronLeft size={15} />
                  Previous
                </button>
                <span aria-live="polite">
                  {activeStep + 1} / {steps.length}
                </span>
                {activeStep < steps.length - 1 ? (
                  <button
                    className="button"
                    onClick={() => onStep(activeStep + 1)}
                  >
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
      {(!normalized ||
        "rebuild ai prompt privacy database treasury grip guba performance merit vine github arweave source developer".includes(
          normalized,
        )) && <RebuildGuide />}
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
            {a.codeExample && (
              <pre
                className="rewards-batch-example"
                aria-label="Batch recipient format example"
              >
                {a.codeExample}
              </pre>
            )}
            <button
              className="button"
              onClick={() => onNavigate(a.destination, a.rewardStep)}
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
          <p>Try “levels”, “import”, “batch”, “Merit”, “RPC”, or “snapshot”.</p>
          <button className="button" onClick={() => setQuery("")}>
            Clear search
          </button>
        </div>
      )}
      <div className="guide-bottom-note">
        <ShieldCheck size={18} />
        <p>
          Treasury reads and reward exports do not execute transactions. The app
          never asks for a seed phrase, private key, or transaction approval.
          Membership login uses a message signature that grants no spending
          permission.
        </p>
      </div>
    </div>
  );
}
