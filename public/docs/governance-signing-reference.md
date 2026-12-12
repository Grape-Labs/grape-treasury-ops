# Governance.so proposal signing reference

Reviewed 2026-12-10 against `OMG-Labs/grape-governance`, commit `f671ed0d9e2a4a81f11847e807db7469e13a5c16`, fetched from GitHub into an isolated reference checkout. The local development checkout was older (`1eac310c`); the relevant sender and v0 proposal builder matched the fetched source.

## Active reward proposal path

1. `src/Governance/GovernanceCreateProposal.tsx` calls `createProposalInstructionsV0` when instruction data is supplied.
2. `src/Governance/Proposals/createProposalInstructionsV0.tsx` builds `withCreateProposal`, `withAddSignatory`, then `withInsertTransaction` instructions. It resolves the proposal author record, checks voter-weight add-ins, and respects minimum hold-up time. Sign-off is omitted for drafts.
3. `src/utils/governanceTools/sendTransactionsV3.tsx` delegates to `v0_tools/modifiedMangolana.ts`.
4. That sender compiles `new TransactionMessage({payerKey, instructions, recentBlockhash}).compileToV0Message(lookupTableAccounts)`, wraps it in `VersionedTransaction`, gathers signatures, and submits the wallet-returned serialization. Sequential entries wait for confirmation before submitting the next. Retry tracking retains unprocessed entries.

The similarly named `sendVersionedTransactions.tsx` is not the sender called by this reward proposal path. The legacy proposal branch also exists, but is not the v0 builder used for supplied reward instructions.

## Treasury OPS alignment

- Draft transaction compilation now follows the reference's v0 construction, including wire-size checks on the actual v0 packet. No lookup tables are needed because OPS splits packets to fit the 1,232-byte limit.
- Proposal SDK instruction ordering and draft-only behavior are preserved. OPS currently supports the connected wallet's GRAPE owner record; delegated/council author selection and voter-weight add-ins remain outside its supported direct-creation scope and must not be bypassed.
- Explicit compute-unit limit and priority-fee instructions are fixed before simulation and signing. This is an OPS addition to keep the server's signed message binding stable when using Phantom; the active reference sender does not inject these instructions itself.
- OPS simulates the exact v0 message/blockhash before signing, verifies signatures over its raw message bytes, and submits those original signed bytes without recompilation.
- OPS intentionally retains preflight and confirms proposal-account creation before requesting a batch of up to 20 insertion signatures. It then submits and confirms the signed transactions sequentially. The reference signs batches (normally up to 20 sequential entries), and its sender defaults to skipping preflight. The skip-preflight default is not copied merely to hide a failure.
- OPS retains origin/wallet/expiry-bound server tickets and exact message hashes. Arbitrary wallet changes must still fail validation.

## Validation and limits

Regression coverage compares the OPS compiler with the reference v0 construction, signs/deserializes the wire transaction, verifies its exact message and bytes, rejects changed instructions/signatures, and checks packet sizes with compute-fee overhead. These are local tests, not evidence that a production Phantom transaction landed. Deployment and a live user signing retest remain necessary.

## Recipient token accounts (updated 2026-12-10)

The reference `BatchSendView.tsx` checks recipient ATA existence and creates an ATA only when missing; `TokenTransferView.tsx` also conditionally creates missing accounts. OPS previously added an idempotent creation instruction for every USDC recipient, which produced the repeated Create ATA labels. At the user's explicit direction, OPS now includes **no recipient ATA creation at all**. It validates existing USDC accounts, preferring the ATA and otherwise using another initialized account for the same mint and owner. A missing usable account stops preparation; rewards are not silently omitted. GRAPE remains a governance deposit/grant, not a transfer to the recipient ATA. Missing governance token-owner records are distinct accounts and can still be created for voting-power grants. Old prepared plans containing ATA creation are rejected and must be prepared again; existing on-chain proposals are not silently changed.

## Saved publication guard (2026-12-12)

Rechecked the upstream default-branch commit `f671ed0d9e2a4a81f11847e807db7469e13a5c16` and active `createProposalInstructionsV0.tsx` calls to `withCreateProposal`, `withInsertTransaction` and `sendTransactionsV3`. Transaction construction, signing sequence and preflight remain unchanged. OPS additionally rechecks the current worksheet against the server-bound prepared proposal text, retrieves its signed Arweave snapshot, and reads the published document's current References before initial creation signing and submission. Confirmed existing drafts can resume without repeating this new-creation guard. An edited worksheet requires saving a new snapshot, publishing the current reference and preparing again.
