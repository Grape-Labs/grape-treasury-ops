# Rebuild Grape Treasury OPS — AI implementation prompt

Specification version: 2026-12-06. Copy this entire document into your coding assistant. It contains public configuration only. Never append live credentials, member names, Discord-to-wallet mappings or private archives to an AI prompt. Use synthetic fixtures during development.

## Your assignment

Build a complete, usable, privacy-conscious Grape DAO treasury and rewards web app. Implement the working UI, calculation engine, imports/exports, documentation and tests; do not stop at a mockup. Work in the supplied repository if available. Inspect its README, AGENTS.md, configuration and tests before changing anything. Preserve user data and unrelated changes. If starting fresh, use TypeScript, React and the current stable Next.js App Router, with a lockfile and deployment instructions. Read the installed framework's documentation before coding; do not assume older Next.js conventions still apply.

Keep the app usable without GitHub, Discord, Arweave or a centralized database. No shared application database, managed KV, private server wallet or custody. A stateless server can verify membership, proxy bounded requests to trusted sources, handle OAuth and prepare unsigned governance transactions. Clearly distinguish working integrations from optional future features. Never invent historical treasury captures, reward policy, proposal links, recipients or paid allocations.

## Public chain configuration and boundaries

Use a configurable DAO adapter with Grape defaults:
- Solana mainnet Grape realm: By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip
- Governance program: GovER5Lthms3bLBqWub97yVrMmEogzX7xNjdXpPPCVZw
- GRAPE mint: 8upjSpvjcdpuzhfR1zriwg5NXkwDruejqNE9WNbPRtyA (6 decimals)
- Vine reputation program: V1NE6WCWJPRiVFq5DtaN8p87M9DmmUd2zQuVbvLgQwX
- USDC: canonical Solana mainnet mint EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v (6 decimals); native SOL has 9 decimals.

Derive and verify accounts on-chain. Do not treat copied governance/treasury addresses as permanently authoritative. Consult Grape-Labs/grape-governance and Grape-Labs/og-reputation-dashboard on GitHub as implementation references, recording the commits inspected. Reference code is evidence to validate, not permission to execute transactions.

## Privacy, access and recovery

Use Solana Wallet Standard explicit connection. Verify wallet ownership with a readable, short-lived, nonce-, origin- and wallet-bound login message; it must not request a spending transaction. Reject replayed/expired challenges and account mismatches. Keep authentication usable after cancellation and wallet changes.

Vine points are reputation account values, NOT a transferable token holding. The existing Grape access policy is positive verified GRAPE governance deposit AND positive verified Vine reputation in a canonical season account. Preserve that policy when rebuilding; expose it clearly instead of silently changing it to Vine-only or token-balance access. Validate program ownership, account discriminators, DAO, wallet, canonical PDA and season. Verify on a trusted server RPC, fail closed on RPC failures and keep it separate from user-selected portfolio RPC settings. Recheck membership for protected endpoints and when the UI resumes. Use secure HttpOnly origin-bound signed/encrypted session cookies, short expirations and origin checks. Do not expose protected snapshots in public HTML or static assets.

Persist drafts/watchlists/history locally in the browser with schema validation, bounded retention, backup/import and clear storage-failure states. Browser storage is plaintext and does not provide encryption at rest. Never persist OAuth credentials, session secrets or archive recovery keys in browser drafts, logs, URLs, telemetry or exports. Do not log member mappings. RPC URLs can contain secrets: exclude them from reports and portable files. Treat all imported text as untrusted; escape HTML and guard CSV formula injection. Bound files, network responses, redirects and allowed hosts; avoid arbitrary URL fetch proxies.

Never fetch or render unknown NFT metadata, artwork, executable content or claim URLs merely because an account holds an asset. Unknown tokens remain inert mint/quantity records, hidden or clearly separated and excluded from valuation until explicitly configured. Do not add analytics recording wallet identities. Never require certificate exceptions or disabling antivirus/TLS verification to use the app.

Explain the privacy limits: public on-chain wallets, instruction recipients and signatures are public; wallet/member/Discord associations and private notes need separate protection. Membership gating does not make blockchain data private. Encryption does not hide uploader identity, timing or ciphertext size. No seeds/private keys are ever requested.

## Treasury UI and reporting

Build a polished dark interface with restrained green accents, readable typography, accessible labels/focus/error states, responsive layouts and mobile-friendly controls. Main areas: Overview, Wallet accounts, Asset holdings, DAO rewards, Guide/tutorial and Settings. Provide real empty/loading/error/partial-data states. Use compact toolbars, aligned buttons and thousands separators; preserve precise underlying decimal values. Keep technical details in expandable sections when they are not needed for a decision.

Provide configurable named account watchlists with types, add/edit/remove/search/filter/sort, import/export and workspace backups. If multiple local workspaces are supported, isolate storage and provide explicit switching. Do not copy private watchlists from another user. Read SOL and configured SPL holdings from RPC, deduplicate token accounts and price only approved assets using attributable quotes. Show per-account observation time, quote time and missing coverage. Failed refreshes must not masquerade as fresh readings. Automatically read recent balances on authenticated workspace entry unless a complete validated same-UTC-day browser cache exists for that wallet, account scope and RPC endpoint. Hash endpoint identity so credentials do not enter cache payloads/keys. Revalidate cached data and timestamps, retain exact observation times and label cached readings. Manual refresh bypasses the cache; check expiry on focus and while open. Never mark partial or unpriced reads as a complete daily cache. Abort obsolete requests on scope/identity/endpoint changes. A reference snapshot must not load as current startup data; keep any explicit reference source visibly labelled and timestamped.

Capture underlying holdings, scope, observation times and quotes locally; provide explicit save, export and validated import. Preserve monthly baselines and recent observations within a bounded history (reference implementation retains up to 120 captures). Re-saving identical observations must not manufacture a new history date. Compare only compatible account scopes and valuation bases; separate unverifiable legacy aggregate history from native captures. Never imply a summary is a full historical archive.

Executive reports must include current position, liquid USDC/SOL reserves, comparable trends, source dates, coverage and limitations, with self-contained HTML and print/PDF exports and a detailed optional evidence appendix. Historical net reserve drawdown requires at least 28 days of comparable observations; it is net balance change, not proven operating expense. Use elapsed time, not invented equal month intervals. Value unit drawdown at the current comparison quote so price movement alone does not count as SOL spending. Offer a separate explicit monthly-budget scenario without inventing a default budget. Show unavailable/non-depleting states accurately. Charts and exports must use the same capture points.

## Rewards UI: templates first

Implement this flow:
1. Template and reward period.
2. Members, automatic Vine attendance and optional call notes.
3. Set levels with member-first editable scoring rows.
4. Budgets, task weights and caps.
5. Allocation review, editable proposal, batch exports and optional on-chain draft creation at the bottom.

Support four distinct proposal programs: GRIP Performance (GRAPE governance-power grants), GUBA Performance (USDC transfers plus SOL incentives), GRAPE Merit (GRAPE governance-power grants), GUBA Merit (USDC transfers). Performance and Merit have separate reviews and periods. A shared Performance score can drive GRAPE, USDC and SOL; that does not make their delivery mechanisms identical. Use plain budget labels; do not introduce unexplained pool acronyms.

A previous governance.so proposal can be selected from verified references or pasted as a guide. Verify DAO ownership/status and bound any source-text fetching. Show historical recipients/amounts as reference information, never silently carry them into a new payable batch. Allow importing a complete existing Excel workbook as-is to bootstrap members, wallets, tasks, levels, weights, budgets and source payouts. Preserve IDs as strings, including long Discord IDs. Preview missing/ambiguous data and require deliberate replacement with a backup. Do not require manual reconstruction of every row or ongoing Sheets access. Spreadsheet citations are optional import provenance, separate from native work notes and published evidence. A sheet URL must not remain a mandatory dependency.

Offer original imported payout preservation versus explicit live recalculation, with clear source/profile labels. Changed calculation inputs invalidate preserved-source readiness. Resolve duplicates and wallet conflicts visibly; do not guess. Members can have multiple tasks; reject duplicate member/task rows. Changing a level updates task sharing and member totals immediately. Levels are 0%, 33%, 66%, 100%, with editable per-task criteria and optional native review notes. Starter criteria are suggestions requiring DAO agreement, not adopted policy or AI judgments. Changes to assignment/score/evidence clear review status; material changes require policy reconfirmation.

## Exact calculation behavior

Use deterministic calculations and explicit decimal/rounding policy, with exact integer base units for executable transfers. Do not infer governance policy from screenshots. Reproduce the repository's tested formula profiles if source is available.

GRIPv3 Performance: for each task/token derive task pool from that token budget and task weight. Positive scores only determine active count. No active contributors gives zero. One active contributor receives task pool × single-contributor cap × score fraction. Multiple active contributors receive task pool × shared-task cap × individual score / sum of positive scores. Apply per-token member caps after aggregation; unallocated funds stay unallocated and are not redistributed. A 66% level is a weighting input, not always 66% of a member's eventual payout.

Merit: monthly pools × configured number of months, then category weights. For a category with one positive row, divide category pool by ALL category rows, including zeros, and multiply by that score. With multiple positive rows share proportionally by score. In GRIPv3, round USDC per row to whole units while retaining GRAPE calculated precision; member caps apply afterward. For GRIPv2 compatibility, implement its different single-row denominators and whole-unit GRAPE/USDC rounding only when the imported profile requires it. For v2 Performance, the sole-positive-score branch divides by active contributor count for GRAPE and by all category rows for USDC/SOL; the multiple-positive-score branch shares proportionally by score without the v3 task caps. Round GRAPE/USDC per row to whole units in v2. Merit never allocates SOL in either profile. Do not blend v2 and v3. Verify with reconciled workbook fixtures, shared-task, zero-row and cap examples. Every pool, weight, duration and cap must be visible and adjustable, never silently adopted from a demonstration.

Ready outputs require valid period, reviewed contributions, policy confirmation, funded non-overrunning allocations and valid distinct recipient wallets. Draft exports can show unresolved issues clearly. Use the same rounded amounts everywhere: 6 decimals for GRAPE/USDC, 9 for SOL, omit zero recipients. Aggregate by wallet within each stream.

## Attendance and optional Discord

Automatically read successful Grape Vine add_reputation instructions awarding exactly 1 point, including inner instructions. Validate the fixed program/config; exclude failed transactions, different DAO spaces, non-1-point awards and same-transaction reset/set/undo operations. Never infer calls from cumulative points. Match existing members by wallet. Group by UTC award date, explicitly distinguish it from verified call date, show transaction evidence, unmatched wallets, pagination and unavailable history. Allow date ranges up to 93 days, bounded RPC scans and saving matched attendance locally without retyping members. A scan ending is not proof every historical record is available; later separate reversals require additional review.

Use compact date cards, member chips and collapsed evidence links. Call notes are optional for contribution-review decisions. Attendance itself does not assign Performance/Merit rewards. Discord is optional, not implemented merely by displaying a button: future linking must require user consent and verified ownership, minimize retained identifiers and never replace wallet/Vine eligibility. Voice monitoring requires a running bot; do not pretend a stateless website observes unattended calls.

## Proposals, Gists and batch instructions

Generate a clear proposal title and editable Markdown covering program/period, summary, methodology, budgets/caps, distributions, review evidence, vote choices and governance references. Keep edits per program in backups. If calculation inputs change, preserve text but flag it stale and require review/rebase/reset before publishing. Copy/download/Gist/archive must use the exact edited version.

Provide per-token copy/paste batches of bare wallet,amount lines, WITHOUT a header, names or extra columns. Label GRAPE as governance-power grants, USDC/SOL as transfers. Show readable recipient previews with full precision; separators belong in UI only, not executable CSV numbers. Optional combined exports must be explicit.

Optional GitHub OAuth uses each user's own account and gist scope only. Server-only GITHUB_CLIENT_ID/GITHUB_CLIENT_SECRET, exact origin callback /api/github/callback, state/PKCE, encrypted short-lived wallet-bound HttpOnly token cookie, disconnect/revoke guidance and robust popup/cancellation handling. Never require repository permissions. Offer a personal-token alternative with the same protections. Browse/preview owned Gists with limits and ownership checks. Published proposal Gists are intentionally unencrypted and owner-deletable, not the sole durable DAO record. No upload without an explicit user action.

## Optional signed versions and archives

Use portable version packages containing calculation version, schema, cycle data, exact proposal text and file hashes in a deterministic manifest, signed by the author's wallet. Verify signatures AND content hashes on load. Preserve serialization that fingerprints depend on. Show parent hashes and comparison history; restored versions become new drafts with review cleared. A valid author signature is not DAO approval. Local revision numbers are not a globally agreed ordering.

Default to browser history plus downloads/imports. Optional public Arweave publication requires explicit review, fee estimate and user authorization; support partial-upload recovery and gateway verification. Gateway acceptance is not final settlement. Optional private archives use browser-side AES-256-GCM, a fresh random 256-bit key and 96-bit nonce, authenticated versioned envelope and a separately downloaded recovery key. Upload ciphertext only; no plaintext companion or recovery key. Decrypt and verify locally before restore. Warn about lost keys and plaintext browser storage. GitHub/Arweave outages must not prevent local work.

The existing app archives reward versions. Applying signed optional archives to treasury captures is an extension: implement and test it separately if included, rather than claiming reward backups already archive treasury history. No scheduled uploads, mandatory database or centralized mutable latest-record authority. Reports should identify exact source captures/archive hashes.

## Optional direct governance draft creation

Place allocation review first, proposal editing/publication next and on-chain creation last. Show title, published readable description URL and treasury address before preparation. Reuse the existing Gist section with jump links instead of duplicating it. Clearly explain disabled actions. Center and separate primary prepare/sign buttons.

Build unsigned governance v3 CreateProposal + AddSignatory + InsertTransaction actions. GRAPE awards must store governance-power deposit/grant instructions; they are NOT ordinary GRAPE token transfers. USDC requires safe ATA creation/transfer; SOL uses native transfer. Validate current realm, governance ownership/version, proposer record/threshold, treasury derivation, sources, balances, decimal/u64 bounds, rent and execution delay. Unsupported add-ins must block creation, not bypass authorization. Never sign off, start voting or execute rewards during draft creation.

Keep recipient actions atomic within stored governance transactions. Greedily pack outer insertion instructions under Solana's 1232-byte wire limit and appropriate compute limits; do not request one prompt per recipient. Request up to 16 transactions together with Wallet Standard's variadic signTransaction feature; wallet UI ultimately determines its review experience. Share a fresh blockhash per signing batch, simulate the first pending dependency, and preflight/confirm subsequent transactions in order. Never silently fall back to a flood of individual approval prompts. Clearly distinguish recipient actions, on-chain transaction count and batch signing requests.

Bind prepared plans and short-lived transaction tickets to wallet/origin/content. Verify signed message bytes, fee payer and signatures before sending. Stop on cancellation, changed inputs/account, expired blockhash or uncertain confirmation. Preserve confirmed progress, validate existing draft slots exactly and resume missing instructions only. Final verification must confirm exact recipient actions/count, title/link, author, hold time and Draft state. Never execute real chain writes in tests or publish/deploy as part of a rebuild without user instruction.

## Delivery and acceptance

Deliver working source, lockfile, environment-variable example with placeholders, setup/deployment guide, privacy/storage explanation, user guide and guided treasury/rewards tutorials. Include this rebuild prompt in the app with copy and download controls so another person can rebuild independently. Avoid inaccessible private dependencies, embedded secrets or essential fixtures containing real Discord/member mappings.

Run type checking, a production build and meaningful tests: on-chain decoding and authentication failures; formula reconciliation and rounding; import validation; stale edits; CSV consistency; encrypted recovery/tampering; archive signatures; OAuth origin/account boundaries; exact grants versus transfers; wire-size packing, batch signing, safe resume; attendance filtering and incomplete history. Check desktop/mobile UI with realistic synthetic data, empty/error states, accessible focus and collapsed evidence. Explain what passed, what remains unconfigured and privacy limitations honestly. Do not claim a live integration or deployment succeeded from mocks alone.
