import { createHmac, timingSafeEqual } from "node:crypto";
import {
  Connection,
  ComputeBudgetProgram,
  VersionedTransaction,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  TransactionInstruction,
} from "@solana/web3.js";
import BN from "bn.js";
import {
  getGovernance,
  getProposal,
  getRealm,
  tryGetRealmConfig,
  getTokenOwnerRecordAddress,
  getTokenOwnerRecord,
  getNativeTreasuryAddress,
  getRealmConfigAddress,
  withCreateTokenOwnerRecord,
  withDepositGoverningTokens,
  withCreateProposal,
  withAddSignatory,
  withInsertTransaction,
  createInstructionData,
  VoteType,
  ProposalState,
  getProposalTransactionAddress,
  getGovernanceAccount,
  ProposalTransaction,
} from "@solana/spl-governance";
import { GRAPE_MINT, GOVERNANCE_PROGRAM } from "../membership";
import { GUIDE_REALM } from "../proposal-guides";
import {
  REWARD_TEMPLATES,
  streamProposal,
  streamProposalIssues,
  streamProposalTitle,
  type RewardTemplate,
} from "../reward-proposals";
import { batchTransfers } from "../reward-transfers";
import { canonical, sha256 } from "../reward-versions";
import { type RewardCycle } from "../rewards";
import {
  type DraftInstruction,
  type DraftGroup,
  type GovernanceDraftPlan,
  GOVERNANCE_REFERENCE_COMMIT,
  atomicRewardAmount,
  draftSigningWindow,
} from "../governance-draft";
import { AuthError } from "./auth";
const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
  ATA = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const USDC = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
  GOV = new PublicKey(GOVERNANCE_PROGRAM),
  REALM = new PublicKey(GUIDE_REALM),
  GRAPE = new PublicKey(GRAPE_MINT);
export const encodeDraftInstruction = (
  i: TransactionInstruction,
): DraftInstruction => ({
  programId: i.programId.toBase58(),
  keys: i.keys.map((k) => ({ ...k, pubkey: k.pubkey.toBase58() })),
  data: i.data.toString("base64"),
});
export const decodeDraftInstruction = (i: DraftInstruction) =>
  new TransactionInstruction({
    programId: new PublicKey(i.programId),
    keys: i.keys.map((k) => ({ ...k, pubkey: new PublicKey(k.pubkey) })),
    data: Buffer.from(i.data, "base64"),
  });
const ata = (owner: PublicKey, mint: PublicKey) =>
  PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN.toBuffer(), mint.toBuffer()],
    ATA,
  )[0];
function approvedDescription(value: string) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    value.length > 240
  )
    throw Error();
  return u.toString();
}
export function transferInstructions(
  token: "usdc" | "sol",
  from: PublicKey,
  to: PublicKey,
  amount: string,
  destinationTokenAccount?: PublicKey,
): TransactionInstruction[] {
  if (token === "sol")
    return [
      SystemProgram.transfer({
        fromPubkey: from,
        toPubkey: to,
        lamports: atomicRewardAmount(amount, 9),
      }),
    ];
  const destination = destinationTokenAccount ?? ata(to, USDC),
    source = ata(from, USDC);
  const data = Buffer.alloc(9);
  data[0] = 3;
  data.writeBigUInt64LE(atomicRewardAmount(amount, 6), 1);
  return [
    new TransactionInstruction({
      programId: TOKEN,
      keys: [
        { pubkey: source, isSigner: false, isWritable: true },
        { pubkey: destination, isSigner: false, isWritable: true },
        { pubkey: from, isSigner: true, isWritable: false },
      ],
      data,
    }),
  ];
}
// Use existing accounts only. Prefer the standard address, then an existing
// non-associated USDC account owned by the recipient. Never create an ATA.
export async function existingUsdcDestination(connection: Connection, recipient: PublicKey) {
  const associated = ata(recipient, USDC);
  const usable = (account: Awaited<ReturnType<Connection["getAccountInfo"]>>) =>
    !!account?.owner.equals(TOKEN) && account.data.length >= 165 &&
    new PublicKey(account.data.subarray(0, 32)).equals(USDC) &&
    new PublicKey(account.data.subarray(32, 64)).equals(recipient) &&
    account.data[108] === 1;
  if (usable(await connection.getAccountInfo(associated, "confirmed"))) return associated;
  const existing = await connection.getTokenAccountsByOwner(recipient, { mint: USDC }, "confirmed");
  const candidates = existing.value.filter(({ account }) => usable(account))
    .sort((a, b) => a.pubkey.toBase58().localeCompare(b.pubkey.toBase58(), "en"));
  if (candidates.length) return candidates[0].pubkey;
  throw new AuthError(`Cannot prepare USDC transfer: recipient ${recipient.toBase58()} has no usable existing USDC token account. No ATA creation is included.`, 400);
}
export async function grantInstructions(
  version: number,
  from: PublicKey,
  to: PublicKey,
  amount: string,
  recordExists: boolean,
  executionPayer: PublicKey = from,
) {
  const instructions: TransactionInstruction[] = [];
  if (!recordExists)
    await withCreateTokenOwnerRecord(
      instructions,
      GOV,
      version,
      REALM,
      to,
      GRAPE,
      executionPayer,
    );
  await withDepositGoverningTokens(
    instructions,
    GOV,
    version,
    REALM,
    ata(from, GRAPE),
    GRAPE,
    to,
    from,
    executionPayer,
    new BN(atomicRewardAmount(amount, 6).toString()),
    false,
  );
  const config = await getRealmConfigAddress(GOV, REALM);
  for (const ix of instructions)
    for (const key of ix.keys)
      if (key.pubkey.equals(config)) key.isWritable = false;
  return instructions;
}
// Fix fee instructions before hashing/signing; Phantom otherwise adds its own.
// 1,000 micro-lamports/CU caps the priority fee at 1,400 lamports (0.0000014 SOL).
export function draftComputeBudget() {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 }),
  ];
}
// Matches governance.so's modifiedMangolana sender: compile instructions directly
// to a v0 message and preserve that message through wallet signing and submission.
export function compileDraftTransaction(payer: PublicKey, instructions: TransactionInstruction[], blockhash: string) {
  return new VersionedTransaction(new TransactionMessage({
    payerKey: payer,
    instructions: [...draftComputeBudget(), ...instructions],
    recentBlockhash: blockhash,
  }).compileToV0Message());
}
export function packDraftInsertions(
  payer: PublicKey,
  insertions: DraftInstruction[][],
) {
  const batches: DraftInstruction[][] = [],
    groupIndices: number[][] = [];
  let current: DraftInstruction[] = [],
    indices: number[] = [];
  function fits(instructions: DraftInstruction[]) {
    try {
      return compileDraftTransaction(payer, instructions.map(decodeDraftInstruction), PublicKey.default.toBase58()).serialize().length <= 1232;
    } catch {
      return false;
    }
  }
  for (let index = 0; index < insertions.length; index++) {
    const next = [...current, ...insertions[index]];
    if (current.length && (indices.length >= 4 || !fits(next))) {
      batches.push(current);
      groupIndices.push(indices);
      current = [];
      indices = [];
    }
    current.push(...insertions[index]);
    indices.push(index);
    if (!fits(current))
      throw new AuthError(
        "A draft instruction exceeds the Solana transaction size limit.",
        400,
      );
  }
  if (current.length) {
    batches.push(current);
    groupIndices.push(indices);
  }
  return { batches, groupIndices };
}
export async function resolveGovernanceSource(
  connection: Connection,
  program: RewardTemplate,
  override?: string,
) {
  const precedent = new PublicKey(
    REWARD_TEMPLATES[program].precedent.split("/").at(-1)!,
  );
  const previous = await getProposal(connection, precedent);
  if (!previous.owner.equals(GOV))
    throw new AuthError(
      "The reference proposal is not owned by the governance program.",
      400,
    );
  const governance = override
    ? new PublicKey(override)
    : previous.account.governance;
  const g = await getGovernance(connection, governance);
  if (!g.owner.equals(GOV) || !g.account.realm.equals(REALM))
    throw new AuthError(
      "Choose a governance account belonging to the Grape realm.",
      400,
    );
  return {
    governance: governance.toBase58(),
    nativeTreasury: (
      await getNativeTreasuryAddress(GOV, governance)
    ).toBase58(),
  };
}
export async function prepareGovernanceDraft(
  connection: Connection,
  cycle: RewardCycle,
  proposer: string,
  input: {
    descriptionUrl: string;
    governance?: string;
    source?: "treasury" | "governance";
  },
): Promise<GovernanceDraftPlan> {
  const program = cycle.proposalProgram ?? "grip";
  const issues = streamProposalIssues(cycle, program);
  if (issues.length)
    throw new AuthError(
      "Complete the reward proposal review before preparing on-chain instructions.",
      400,
    );
  let descriptionUrl: string;
  try {
    descriptionUrl = approvedDescription(input.descriptionUrl);
  } catch {
    throw new AuthError(
      "Enter the HTTPS URL of the reviewed public proposal document (up to 240 characters).",
      400,
    );
  }
  const payer = new PublicKey(proposer),
    template = REWARD_TEMPLATES[program];
  const precedent = new PublicKey(template.precedent.split("/").at(-1)!);
  const previous = await getProposal(connection, precedent);
  if (!previous.owner.equals(GOV))
    throw new AuthError(
      "The reference proposal is not owned by the Grape governance program.",
      400,
    );
  const governance = input.governance
    ? new PublicKey(input.governance)
    : previous.account.governance;
  const [g, realm, config] = await Promise.all([
    getGovernance(connection, governance),
    getRealm(connection, REALM),
    tryGetRealmConfig(connection, GOV, REALM),
  ]);
  if (!g.owner.equals(GOV))
    throw new AuthError(
      "The selected governance account is not owned by the Grape governance program. Choose the default proposal source in Advanced governance source settings.",
      400,
    );
  if (!g.account.realm.equals(REALM))
    throw new AuthError(
      "The selected governance account belongs to another DAO. Choose a Grape DAO governance account in Advanced governance source settings.",
      400,
    );
  if (!realm.owner.equals(GOV) || !realm.account.communityMint.equals(GRAPE))
    throw new AuthError(
      "The Grape DAO configuration could not be verified. No proposal was prepared. Ask the administrator to check the governance program and GRAPE mint configuration.",
      400,
    );
  // Match governance.so: createProposalInstructionsV0 ->
  // getGrapeGovernanceProgramVersion returns 3 (GOVERNANCE_REFERENCE_COMMIT).
  // Apply this ABI only after verifying the fixed Grape program, realm and mint.
  // The SDK detector swallows probe failures and defaults to V1; its fallback
  // must not masquerade as an unsupported governance account here.
  const version = 3;
  const native = await getNativeTreasuryAddress(GOV, governance),
    treasury = input.source === "governance" ? governance : native;
  const record = await getTokenOwnerRecordAddress(GOV, REALM, GRAPE, payer);
  const blockers: string[] = [];
  if (config?.account.communityTokenConfig.voterWeightAddin)
    blockers.push(
      "This realm requires a voter-weight add-in. Instructions are prepared, but create this draft in governance.so until that add-in is supported here.",
    );
  const proposerRecord = await connection.getAccountInfo(record, "confirmed");
  if (!proposerRecord)
    blockers.push(
      "The connected wallet has no GRAPE token-owner record for this realm.",
    );
  else {
    const r = await getTokenOwnerRecord(connection, record);
    if (
      !r.owner.equals(GOV) ||
      !r.account.realm.equals(REALM) ||
      !r.account.governingTokenMint.equals(GRAPE) ||
      !r.account.governingTokenOwner.equals(payer)
    )
      throw Error("Invalid proposer record.");
    if (
      !config?.account.communityTokenConfig.voterWeightAddin &&
      r.account.governingTokenDepositAmount.lt(
        g.account.config.minCommunityTokensToCreateProposal,
      )
    )
      blockers.push(
        "The connected wallet’s deposited GRAPE does not meet this governance’s proposal threshold.",
      );
  }
  const groups: DraftGroup[] = [];
  for (const token of template.tokens) {
    const lines = batchTransfers(cycle, token, template.track)
      .split("\n")
      .filter(Boolean);
    if (lines.length > 200)
      throw new AuthError(
        "Prepare at most 200 recipients per token in one draft.",
        400,
      );
    if (!lines.length) continue;
    if (token !== "sol") {
      const mint = token === "grape" ? GRAPE : USDC;
      const [mintAccount, source] = await Promise.all([
        connection.getAccountInfo(mint, "confirmed"),
        connection.getAccountInfo(ata(treasury, mint), "confirmed"),
      ]);
      if (
        !mintAccount?.owner.equals(TOKEN) ||
        mintAccount.data.length < 82 ||
        mintAccount.data[44] !== 6
      )
        throw Error("Unexpected token mint configuration.");
      if (
        !source?.owner.equals(TOKEN) ||
        source.data.length < 165 ||
        !new PublicKey(source.data.subarray(0, 32)).equals(mint) ||
        !new PublicKey(source.data.subarray(32, 64)).equals(treasury) ||
        source.data[108] !== 1
      )
        throw new AuthError(
          `The selected governance source has no usable ${token.toUpperCase()} associated token account. Choose the correct source or fund it before preparing.`,
          400,
        );
      const total = lines.reduce(
        (sum, line) => sum + atomicRewardAmount(line.split(",")[1], 6),
        0n,
      );
      if (source.data.readBigUInt64LE(64) < total)
        blockers.push(
          `The selected source currently has insufficient ${token.toUpperCase()} for these rewards.`,
        );
    } else {
      const source = await connection.getAccountInfo(treasury, "confirmed");
      if (!source?.owner.equals(SystemProgram.programId))
        throw new AuthError(
          "SOL transfers require the native governance treasury source.",
          400,
        );
      if (
        BigInt(source.lamports) <
        lines.reduce(
          (sum, line) => sum + atomicRewardAmount(line.split(",")[1], 9),
          0n,
        )
      )
        blockers.push(
          "The native treasury currently has insufficient SOL for the rewards; retain additional SOL for account rent.",
        );
    }
    for (const line of lines) {
      const [recipient, amount] = line.split(","),
        to = new PublicKey(recipient);
      const recordExists =
        token === "grape"
          ? !!(await connection.getAccountInfo(
              await getTokenOwnerRecordAddress(GOV, REALM, GRAPE, to),
              "confirmed",
            ))
          : false;
      const instructions =
        token === "grape"
          ? await grantInstructions(
              version,
              treasury,
              to,
              amount,
              recordExists,
              native,
            )
          : transferInstructions(token, treasury, to, amount,
              token === "usdc" ? await existingUsdcDestination(connection, to) : undefined);
      groups.push({
        token,
        recipient,
        amount,
        delivery: token === "grape" ? "governance-power-grant" : "transfer",
        instructions: instructions.map(encodeDraftInstruction),
      });
    }
  }
  const base: TransactionInstruction[] = [];
  const title = streamProposalTitle(cycle, program);
  const proposal = await withCreateProposal(
    base,
    GOV,
    version,
    REALM,
    governance,
    record,
    title,
    descriptionUrl,
    GRAPE,
    payer,
    g.account.proposalCount,
    VoteType.SINGLE_CHOICE,
    ["Approve"],
    true,
    payer,
  );
  await withAddSignatory(
    base,
    GOV,
    version,
    proposal,
    record,
    payer,
    payer,
    payer,
  );
  const insertions: DraftInstruction[][] = [];
  for (let index = 0; index < groups.length; index++) {
    const instructions: TransactionInstruction[] = [];
    await withInsertTransaction(
      instructions,
      GOV,
      version,
      governance,
      proposal,
      record,
      payer,
      index,
      0,
      g.account.config.minInstructionHoldUpTime,
      groups[index].instructions.map((ix) =>
        createInstructionData(decodeDraftInstruction(ix)),
      ),
      payer,
    );
    insertions.push(instructions.map(encodeDraftInstruction));
  }
  const packed = packDraftInsertions(payer, insertions);
  const batches = [base.map(encodeDraftInstruction), ...packed.batches];
  const batchGroupIndices = [[], ...packed.groupIndices];
  for (const batch of batches) {
    const tx = compileDraftTransaction(payer, batch.map(decodeDraftInstruction), PublicKey.default.toBase58());
    if (tx.serialize().length > 1232
    )
      throw new AuthError(
        "A draft instruction exceeds the Solana transaction size limit.",
        400,
      );
  }
  return {
    schema: 1,
    createdAt: new Date().toISOString(),
    proposer,
    governance: governance.toBase58(),
    treasury: treasury.toBase58(),
    realm: GUIDE_REALM,
    proposal: proposal.toBase58(),
    title,
    descriptionUrl,
    proposalText: streamProposal(cycle, program),
    program,
    groups,
    batches,
    batchGroupIndices,
    proposerRecord: record.toBase58(),
    holdUpSeconds: g.account.config.minInstructionHoldUpTime,
    canCreate: !blockers.length,
    blockers,
    referenceCommit: GOVERNANCE_REFERENCE_COMMIT,
  };
}
function secret() {
  const value = process.env.TREASURY_AUTH_SECRET;
  if (!value || value.length < 32)
    throw Error("Server session secret is not configured.");
  return value;
}
export function signDraftTicket(value: object) {
  const body = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(`governance-draft:${body}`).digest("base64url")}`;
}
export function readDraftTicket(
  ticket: string,
  wallet: string,
  origin: string,
) {
  try {
    if (typeof ticket !== "string" || ticket.length > 4000) throw Error();
    const [body, signature] = ticket.split(".");
    const expected = createHmac("sha256", secret())
      .update(`governance-draft:${body}`)
      .digest();
    const actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw Error();
    const value = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (
      value.wallet !== wallet ||
      value.origin !== origin ||
      !Number.isFinite(value.expires) ||
      value.expires <= Date.now()
    )
      throw Error();
    return value;
  } catch {
    throw new AuthError(
      "Draft preparation expired or changed. Prepare it again before signing.",
      400,
    );
  }
}
export async function draftStep(
  connection: Connection,
  plan: GovernanceDraftPlan,
  index: number,
  options: {
    state?: Awaited<ReturnType<typeof getProposal>> | null;
    block?: { blockhash: string; lastValidBlockHeight: number };
    allowFuture?: boolean;
    simulate?: boolean;
  } = {},
) {
  if (plan.groups?.some((group) => group.instructions.some((ix) => ix.programId === ATA.toBase58())))
    throw new AuthError("This prepared draft contains recipient ATA creation from an older version. Prepare the rewards again for transfer-only instructions. Existing on-chain drafts are not modified automatically.", 400);
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= plan.batches.length ||
    !plan.canCreate
  )
    throw new AuthError("Invalid draft creation step.", 400);
  const proposal = new PublicKey(plan.proposal);
  const state =
    options.state !== undefined
      ? options.state
      : (await connection.getAccountInfo(proposal, "confirmed"))
        ? await getProposal(connection, proposal)
        : null;
  let instructions = plan.batches[index];
  if (state) {
    const p = state;
    if (
      !p.owner.equals(GOV) ||
      p.account.state !== ProposalState.Draft ||
      !p.account.governingTokenMint.equals(GRAPE) ||
      p.account.signatoriesSignedOffCount !== 0 ||
      !p.account.governance.equals(new PublicKey(plan.governance)) ||
      !p.account.tokenOwnerRecord.equals(new PublicKey(plan.proposerRecord)) ||
      p.account.name !== plan.title ||
      p.account.descriptionLink !== plan.descriptionUrl
    )
      throw new AuthError(
        "This proposal no longer matches the prepared editable draft.",
        400,
      );
    if (index === 0) return { skip: true as const };
    const groupIndices = plan.batchGroupIndices?.[index] ?? [index - 1];
    const missing: DraftInstruction[] = [];
    for (let offset = 0; offset < groupIndices.length; offset++) {
      const groupIndex = groupIndices[offset];
      const ixAddress = await getProposalTransactionAddress(
        GOV,
        3,
        proposal,
        0,
        groupIndex,
      );
      if (await connection.getAccountInfo(ixAddress, "confirmed")) {
        const actual = await getGovernanceAccount(
          connection,
          ixAddress,
          ProposalTransaction,
        );
        if (
          !actual.owner.equals(GOV) ||
          actual.account.optionIndex !== 0 ||
          actual.account.instructionIndex !== groupIndex ||
          actual.account.holdUpTime !== plan.holdUpSeconds ||
          !actual.account.proposal.equals(proposal) ||
          canonical(
            actual.account.instructions.map((ix) =>
              encodeDraftInstruction(
                new TransactionInstruction({
                  programId: ix.programId,
                  keys: ix.accounts.map((k) => ({
                    pubkey: k.pubkey,
                    isSigner: k.isSigner,
                    isWritable: k.isWritable,
                  })),
                  data: Buffer.from(ix.data),
                }),
              ),
            ),
          ) !== canonical(plan.groups[groupIndex].instructions)
        )
          throw new AuthError(
            "An existing proposal instruction differs from the prepared rewards.",
            400,
          );
      } else missing.push(plan.batches[index][offset]);
    }
    if (!missing.length) return { skip: true as const };
    instructions = missing;
  } else if (index !== 0 && !options.allowFuture)
    throw new AuthError(
      "Create the proposal account before adding its instructions.",
      400,
    );
  const block =
    options.block ?? (await connection.getLatestBlockhash("confirmed"));
  const tx = compileDraftTransaction(new PublicKey(plan.proposer), instructions.map(decodeDraftInstruction), block.blockhash);
  let estimatedPayerDebitLamports: number | null = null;
  if (options.simulate !== false) {
    const payerBefore = await connection.getBalance(
      new PublicKey(plan.proposer),
      "confirmed",
    );
    // The legacy simulation overload fetches another blockhash internally.
    // Simulate the exact compiled message that will be signed instead.
    const simulation = await connection.simulateTransaction(tx, {
      sigVerify: false,
      replaceRecentBlockhash: false,
      commitment: "confirmed",
      accounts: { encoding: "base64", addresses: [plan.proposer] },
    });
    const payerAfter = simulation.value.accounts?.[0]?.lamports;
    estimatedPayerDebitLamports =
      typeof payerAfter === "number" && payerBefore >= payerAfter
        ? payerBefore - payerAfter
        : null;
    if (simulation.value.err)
      throw new AuthError(
        `Draft simulation failed: ${JSON.stringify(simulation.value.err)}. No signing request was sent. Check proposal permissions and payer SOL for fees, rent and deposit.`,
        400,
      );
  }
  const fee = await connection.getFeeForMessage(
    tx.message,
    "confirmed",
  );
  return {
    skip: false as const,
    transaction: Buffer.from(tx.serialize()).toString("base64"),
    messageHash: await sha256(Buffer.from(tx.message.serialize()).toString("base64")),
    ...block,
    feeLamports: fee.value,
    estimatedPayerDebitLamports,
    simulated: options.simulate !== false,
  };
}

export async function buildDraftSigningBatch(
  connection: Connection,
  plan: GovernanceDraftPlan,
  start: number,
) {
  if (
    !Number.isInteger(start) ||
    start < 0 ||
    start >= plan.batches.length ||
    !plan.canCreate
  )
    throw new AuthError("Invalid draft signing batch.", 400);
  const proposal = new PublicKey(plan.proposal);
  const state = (await connection.getAccountInfo(proposal, "confirmed"))
    ? await getProposal(connection, proposal)
    : null;
  if (!state && start !== 0)
    throw new AuthError(
      "Create the proposal account before resuming instruction insertion.",
      400,
    );
  const block = await connection.getLatestBlockhash("confirmed");
  const steps = [];
  const end = draftSigningWindow(start, plan.batches.length, !!state);
  let simulated = false;
  for (let index = start; index < end; index++) {
    const step = await draftStep(connection, plan, index, {
      state,
      block,
      allowFuture: false,
      simulate: !simulated,
    });
    if (!step.skip) simulated = true;
    steps.push({ index, ...step });
  }
  return { steps, nextIndex: end };
}
export async function verifyCompletedDraft(
  connection: Connection,
  plan: GovernanceDraftPlan,
) {
  const p = await getProposal(connection, new PublicKey(plan.proposal));
  if (
    p.account.state !== ProposalState.Draft ||
    p.account.options.length !== 1 ||
    p.account.options[0].instructionsCount !== plan.groups.length ||
    p.account.options[0].instructionsNextIndex !== plan.groups.length
  )
    throw new AuthError(
      "The draft has missing or additional instructions. Review it in governance.so.",
      400,
    );
  for (let index = 0; index < plan.batches.length; index++)
    if (!(await draftStep(connection, plan, index)).skip)
      throw new AuthError("The draft is not complete.", 400);
  return true;
}
