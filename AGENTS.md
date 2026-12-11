<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product experience

- Keep user flows easy and clean. Show the essential task first, use short plain-language instructions, and provide one clear primary next action.
- Avoid repeated headings, summaries, progress indicators, and navigation buttons. Reduce decisions and visible controls instead of adding explanations to a crowded screen.
- Keep backup, recovery, archives, historical references, full-cycle reports, and advanced settings available in clearly labeled expandable sections. Open a section automatically when it contains an issue the user must resolve.
- Preserve existing drafts, imported data, and optional capabilities when simplifying the interface.

## DAO calls & rewards

- Keep JSON backup / Grape Manager import clearly visible in Step 1 alongside Excel / Google Sheet import; do not hide importing under Draft tools.
- Keep the main workflow to three steps: Setup → Review rewards → Proposal & batches. Attendance and call notes are optional, not required stages.
- Require wallet validation and distinct wallets only for members with positive payable rewards in the selected proposal's track and tokens, using the same rounding as the exported recipient batches. Zero-reward wallets must not block proposal readiness or export.
- Zero-reward contribution rows do not require review and must not block exports. Keep them available for optional inspection and level editing; do not remove them from calculations or imported data.
- Make recipient lists, pending-review counts, readiness checks, and exports consistent about which rewards are in scope. Unrelated programs must not block the selected proposal.
- Keep budget and allocation confirmation clear. Preserve required checks for payable rewards and wallet approval for on-chain actions. Personal Gist publication remains optional and belongs in its own section, collapsed by default, separate from proposal text and on-chain creation.
- On-chain proposal creation is a primary action in the proposal step. Keep its section prominent and open by default; do not hide it among secondary tools or behind nested expanders. If collapsible, use a large, clearly styled section heading.
- When changing eligibility or export gating, add focused regression coverage for zero rewards, positive rewards, and selected-program scope. Run the relevant tests and type checking; verify the production build for UI changes.

- Import actions must only import; never trigger an automatic backup download. Offer a separate, explicitly labeled download/backup button so the user chooses whether to save the current draft.
- In the Gist section, let users paste an existing Gist link and explicitly apply it as the on-chain proposal document without requiring GitHub login or uploading a new Gist. Do not treat externally supplied text as verified against current allocations.
- Loading a selected personal Gist must immediately populate the current proposal's Published description URL. Do not require a separate guide-selection or apply action for the loaded URL.
- Confirm proposal-account creation first, then batch-sign up to 20 instruction-insertion transactions through the wallet’s batch-signing feature. Submit and confirm each signed transaction in order, keep preflight enabled, and retain confirmed progress on failure. Never silently sign, request private keys, or ask users to bypass wallet security warnings.
- Keep the Gist interface to Save Gist and Load Gist views. Selecting an existing Gist or saving a new one applies its URL automatically. Use one current-document link, with no separate apply/guide step or duplicate text previews. Persist document links per proposal program in the draft; changing a link alone must not reset reward review confirmation.
- The governance preview should render the selected document's Markdown when available, clearly label local-draft fallbacks, and approximate governance.so without fabricated votes or dates. Never render raw HTML or fetch external images from proposal content.

- Temporary membership/RPC failures must not log out a verified wallet or unmount an active proposal workflow. Renew active sessions only after successful on-chain membership checks; genuine denial, identity changes and expiration still require authorization. Preserve prepared drafts through re-verification and keep server-side ticket, wallet, origin and transaction checks intact.
- Load treasury balances once on workspace entry (reuse a valid initial cache when available), then leave readings unchanged until Refresh balances is pressed. Do not refresh balances on timers, tab focus, visibility changes, cache expiry, or reward/session activity. Keep membership security checks separate. Watchlist/RPC edits must cancel obsolete work without triggering automatic balance reads; explicit refresh must use the current scope and RPC.
- Keep governance and authentication error boundaries separate: transaction build, simulation, submission and confirmation errors must never be reported as membership failures. Report the failing stage and safe actionable details; do not expose RPC URLs, API keys or raw transport errors. Retry only bounded read-only RPC failures automatically.
- Prepare explicit compute-unit limit and priority-fee instructions before simulation, hashing and wallet signing so wallets do not add fee instructions afterward. Include this overhead in packet-size checks. Simulate the exact compiled message/blockhash, and verify returned signatures against wire message bytes; never relax prepared-message validation to accommodate arbitrary wallet edits.
- Before changing proposal creation/signing/submission, inspect the current governance.so GitHub implementation and record its commit and active call path. Align with its v0 message construction and signer/sequence handling rather than guessing from wallet/browser symptoms. Document deliberate differences (server-signed instruction binding, preflight enabled, creation confirmed before insertion batch approval).
- Never discard an unrecognized Solana preflight reason. Preserve sanitized RPC messages and bounded program logs; on submission rejection, read-only simulation may recover structured errors using the exact signed bytes. Diagnostic failure must retain the original rejection, and must not trigger resubmission or disable preflight.
- Reward proposals must not include recipient ATA creation. USDC uses existing, validated recipient USDC token accounts (prefer the associated address, otherwise an existing account owned by that recipient); report missing/frozen/invalid accounts before signing. SOL uses native transfers. GRAPE grants voting power via governance deposits, without a recipient ATA or recipient signature. Creating a missing governance token-owner record is distinct from ATA creation.

## Collaborative reward checkpoints

- Use immutable, wallet-signed, encrypted Arweave checkpoints for share links; no shared database or silently mutable latest document. A shared link identifies exact content, author and parent revision. Describe this as asynchronous handoff, not live simultaneous editing or automatic merging.
- Keep decryption keys in the URL fragment and browser only. Pass only the archive ID to APIs. Remove incoming keys from the address bar/history after capturing them. Explain that anyone holding the full link can decrypt it and permanent shares cannot be revoked.
- Verify decryption, hashes and author signatures before preview; opening requires an explicit action and must preserve the previous local draft. Maintain separate local drafts for past/future periods and fork conflicting edits instead of overwriting them.
- Period changes start a new cycle identity, retaining a source-checkpoint reference. Same-period edits create descendants; equal revision numbers with different hashes are sibling branches, never an automatic winner.
- Preserve the complete app worksheet, work notes, import audit fields, proposal edits and links inside encrypted working checkpoints. Public proposal archives keep their existing reduced publication format. Never include wallet sessions, credentials, RPC settings, prepared signing tickets or recovery secrets in worksheet content.
- A signed author-declared timestamp is not an independently confirmed blockchain timestamp; upload acceptance is not settlement or DAO approval. Encrypted checkpoint URLs are collaboration links, not public governance descriptions. Keep uploads explicit, quote costs, preserve uncertain-upload recovery, and never auto-publish edits.
- Compress signed working checkpoints before encryption using the authenticated schema-2 gzip envelope; retain schema-1 recovery and bound decompressed data before parsing. Check live item-size policy, wallet free quota and Turbo credit balance rather than treating a nonzero list price as the actual free-tier charge. Stop known unfunded uploads before signing and require a refreshed quote when the estimate increases. Show concise payment-required guidance with a credit-management link; never expose raw HTTP/x402 responses or authorize automatic Base/USDC payment. Free eligibility remains an estimate because service/IP quotas can still reject an upload.
- Show a persistent, explicit active-period heading throughout reward work, with Performance and Merit periods separately labeled. Never default an imported/shared historical worksheet to today's month. Period controls must stage edits and explicitly switch/open or create a separate working draft; changing periods/imports must not overwrite another saved period. Include the period in sharing and handoff actions.
- Social previews must use public, static app branding and Open Graph/large Twitter cards. Checkpoint fragments and decryption keys remain browser-only; never move them to query parameters, fetch private worksheets for crawlers, or expose member data in metadata. Existing checkpoint URLs must continue to work.
