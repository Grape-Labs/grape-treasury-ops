import { validateSignedDraftTransaction, submitSignedDraft } from "@/lib/server/governance-transaction";
import { governanceFetch, governanceFailure } from "@/lib/server/governance-rpc";
import { GUIDE_PROGRAMS, type GuideProgram } from "@/lib/proposal-guides";
import { NextRequest } from "next/server";
import { Connection } from "@solana/web3.js";
import { GOVERNANCE_PROGRAM } from "@/lib/membership";
import { validAddress } from "@/lib/treasury";
import { proposalConflictTarget, assessProposalConflicts } from "@/lib/governance-conflicts";
import { grapeProposalHistory, recentGrapeProposals, assertNoRecentProposalConflict, guardNewProposal } from "@/lib/server/governance-conflicts";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
  requestOrigin,
  membershipRpc,
  AuthError,
} from "@/lib/server/auth";
import { boundedBytes } from "@/lib/server/reward-workbook";
import { requireSavedProposalSnapshot, publishedSnapshotWarning, requireSavedPublicationForCreation } from "@/lib/server/proposal-snapshots";
import { parseCycle } from "@/lib/rewards";
import { canonical, sha256 } from "@/lib/reward-versions";
import {
  prepareGovernanceDraft,
  resolveGovernanceSource,
  signDraftTicket,
  readDraftTicket,
  draftStep,
  buildDraftSigningBatch,
  verifyCompletedDraft,
} from "@/lib/server/governance-draft";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  let stage = "Membership verification";
  try {
    assertOrigin(request);
    const member = await requireMembership(request, { maxAgeMs: 60_000 }),
      origin = requestOrigin(request);
    stage = "Reading proposal request";
    const body = JSON.parse(
      (await boundedBytes(request.body, 3 * 1024 * 1024)).toString("utf8"),
    );
    const stages: Record<string, string> = {
      source: "Resolving treasury", prepare: "Preparing proposal", build: "Building transaction",
      history: "Reading Grape DAO history",
      recent: "Checking recent Grape proposals",
      buildBatch: "Building transaction", send: "Submitting transaction", verify: "Verifying proposal",
    };
    stage = stages[body.action] ?? "Reading proposal request";
    const connection = new Connection(membershipRpc(), {
      commitment: "confirmed",
      disableRetryOnRateLimit: true,
      fetch: governanceFetch,
    });
    if (body.action === "history") return privateResponse(await grapeProposalHistory(connection, body.refresh === true));
    if (body.action === "recent") return privateResponse(await recentGrapeProposals(connection, body.refresh === true));
    if (body.action === "source") {
      if (
        !GUIDE_PROGRAMS.includes(body.program as GuideProgram) ||
        (body.governance !== undefined && typeof body.governance !== "string")
      )
        throw new AuthError(
          "Choose a reward program and valid governance account.",
          400,
        );
      return privateResponse(
        await resolveGovernanceSource(
          connection,
          body.program,
          body.governance || undefined,
        ),
      );
    }
    if (body.action === "prepare") {
      const cycle = parseCycle(body.cycle);
      stage = "Verifying saved Arweave worksheet";
      await requireSavedProposalSnapshot(cycle, cycle.proposalProgram ?? "grip", origin);
      stage = "Preparing proposal";
      if (typeof body.descriptionUrl !== "string")
        throw new AuthError(
          "Enter the reviewed public proposal document URL.",
          400,
        );
      stage = "Verifying published snapshot reference";
      const documentWarning = await publishedSnapshotWarning(cycle, cycle.proposalProgram ?? "grip", body.descriptionUrl);
      stage = "Preparing proposal";
      const plan = await prepareGovernanceDraft(
        connection,
        cycle,
        member.wallet,
        {
          descriptionUrl: body.descriptionUrl,
          governance: body.governance || undefined,
          source: body.source === "governance" ? "governance" : "treasury",
        },
      );
      if (body.reviewedConflicts !== undefined && (!Array.isArray(body.reviewedConflicts) || body.reviewedConflicts.length > 10 || body.reviewedConflicts.some((id: unknown) => typeof id !== "string" || !validAddress(id)))) throw new AuthError("Review the matching recent proposals before preparing.", 400);
      stage = "Checking recent Grape proposals";
      const target = proposalConflictTarget(cycle);
      const recentProposals = await assertNoRecentProposalConflict(connection, target, body.reviewedConflicts ?? []);
      plan.conflictTarget = target;
      plan.reviewedConflicts = assessProposalConflicts(recentProposals, target).filter((match) => match.severity === "review" && body.reviewedConflicts?.includes(match.id)).map((match) => match.id);
      const ticket = signDraftTicket({
        wallet: member.wallet,
        origin,
        expires: Date.now() + 30 * 60 * 1000,
        planHash: await sha256(canonical(plan)),
      });
      return privateResponse({ plan, ticket, recentProposals, documentWarning });
    }
    if (
      body.action === "build" ||
      body.action === "buildBatch" ||
      body.action === "verify"
    ) {
      const ticket = readDraftTicket(body.ticket, member.wallet, origin);
      if (
        !body.plan ||
        ticket.planHash !== (await sha256(canonical(body.plan))) ||
        body.plan.proposer !== member.wallet
      )
        throw new AuthError(
          "The prepared instructions have changed. Prepare again.",
          400,
        );
      if (body.action === "verify")
        return privateResponse({
          verified: await verifyCompletedDraft(connection, body.plan),
        });
      let documentWarning: string | undefined;
      if (body.index === 0) {
        stage = "Checking recent Grape proposals";
        const newProposal = await guardNewProposal(connection, body.plan);
        if (newProposal) {
          stage = "Verifying saved worksheet before signing";
          const cycle = parseCycle(body.cycle);
          await requireSavedPublicationForCreation(cycle, body.plan, origin);
          documentWarning = await publishedSnapshotWarning(cycle, body.plan.program, body.plan.descriptionUrl);
        }
        stage = "Building transaction";
      }
      if (body.action === "buildBatch") {
        const batch = await buildDraftSigningBatch(
          connection,
          body.plan,
          body.index,
        );
        return privateResponse({
          ...batch,
          documentWarning,
          steps: batch.steps.map((step) => ({
            ...step,
            ...(!step.skip
              ? {
                  ticket: signDraftTicket({
                    wallet: member.wallet,
                    origin,
                    expires: Date.now() + 120000,
                    messageHash: step.messageHash,
                    blockhash: step.blockhash,
                    lastValidBlockHeight: step.lastValidBlockHeight,
                    planHash: ticket.planHash,
                    index: step.index,
                  }),
                }
              : {}),
          })),
        });
      }
      const step = await draftStep(connection, body.plan, body.index);
      return privateResponse({
        ...step,
        ...(!step.skip
          ? {
              ticket: signDraftTicket({
                wallet: member.wallet,
                origin,
                expires: Date.now() + 120000,
                messageHash: step.messageHash,
                blockhash: step.blockhash,
                lastValidBlockHeight: step.lastValidBlockHeight,
                planHash: ticket.planHash,
                index: body.index,
              }),
            }
          : {}),
      });
    }
    if (body.action === "send") {
      const ticket = readDraftTicket(body.ticket, member.wallet, origin);
      if (
        typeof body.transaction !== "string" ||
        body.transaction.length > 4000
      )
        throw new AuthError("Invalid signed transaction.", 400);
      const bytes = Buffer.from(body.transaction, "base64");
      const signed = await validateSignedDraftTransaction(bytes, ticket, member.wallet);
      const createsProposal = signed.message.compiledInstructions.some((ix) => signed.message.staticAccountKeys[ix.programIdIndex]?.toBase58() === GOVERNANCE_PROGRAM && ix.data[0] === 6);
      if (createsProposal) {
        if (ticket.index !== 0 || !ticket.planHash || !body.plan || ticket.planHash !== await sha256(canonical(body.plan)) || body.plan.proposer !== member.wallet) throw new AuthError("Prepare this proposal again so its duplicate check is bound to the creation transaction.", 409);
        stage = "Checking recent Grape proposals";
        await guardNewProposal(connection, body.plan, true);
        stage = "Verifying saved worksheet before creation";
        await requireSavedPublicationForCreation(parseCycle(body.cycle), body.plan, origin);
        stage = "Submitting transaction";
      }
      const signature = await submitSignedDraft(connection, bytes);
      try {
        const result = await connection.confirmTransaction(
          {
            signature,
            blockhash: ticket.blockhash,
            lastValidBlockHeight: ticket.lastValidBlockHeight,
          },
          "confirmed",
        );
        return privateResponse({
          signature,
          confirmed: !result.value.err,
          error: result.value.err
            ? "Transaction failed on-chain. Review it before retrying."
            : undefined,
        });
      } catch {
        return privateResponse({
          signature,
          confirmed: false,
          error:
            "Confirmation is pending. Check governance.so before retrying; the draft may already contain this step.",
        });
      }
    }
    throw new AuthError("Unsupported draft action.", 400);
  } catch (error) {
    return stage === "Membership verification" ? authFailure(error) : governanceFailure(error, stage);
  }
}
