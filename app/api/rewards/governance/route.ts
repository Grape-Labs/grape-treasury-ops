import { governanceFetch, governanceFailure } from "@/lib/server/governance-rpc";
import { GUIDE_PROGRAMS, type GuideProgram } from "@/lib/proposal-guides";
import { NextRequest } from "next/server";
import { Connection, Transaction } from "@solana/web3.js";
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
      buildBatch: "Building transaction", send: "Submitting transaction", verify: "Verifying proposal",
    };
    stage = stages[body.action] ?? "Reading proposal request";
    const connection = new Connection(membershipRpc(), {
      commitment: "confirmed",
      disableRetryOnRateLimit: true,
      fetch: governanceFetch,
    });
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
      if (typeof body.descriptionUrl !== "string")
        throw new AuthError(
          "Enter the reviewed public proposal document URL.",
          400,
        );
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
      const ticket = signDraftTicket({
        wallet: member.wallet,
        origin,
        expires: Date.now() + 30 * 60 * 1000,
        planHash: await sha256(canonical(plan)),
      });
      return privateResponse({ plan, ticket });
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
      if (body.action === "buildBatch") {
        const batch = await buildDraftSigningBatch(
          connection,
          body.plan,
          body.index,
        );
        return privateResponse({
          ...batch,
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
      const bytes = Buffer.from(body.transaction, "base64"),
        tx = Transaction.from(bytes);
      if (
        !ticket.messageHash ||
        ticket.messageHash !==
          (await sha256(tx.serializeMessage().toString("base64"))) ||
        tx.feePayer?.toBase58() !== member.wallet ||
        !tx.verifySignatures()
      )
        throw new AuthError(
          "The wallet signature or prepared transaction does not match.",
          400,
        );
      const signature = await connection.sendRawTransaction(bytes, {
        skipPreflight: false,
        maxRetries: 2,
      });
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
