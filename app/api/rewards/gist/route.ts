import { NextRequest } from "next/server";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
  AuthError,
} from "@/lib/server/auth";
import { githubSession, createProposalGist } from "@/lib/server/github";
import { boundedBytes } from "@/lib/server/reward-workbook";
import { parseCycle } from "@/lib/rewards";
import { GUIDE_PROGRAMS } from "@/lib/proposal-guides";
import {
  streamProposal,
  streamProposalTitle,
  streamProposalIssues,
  type RewardTemplate,
} from "@/lib/reward-proposals";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    const member = await requireMembership(request);
    const session = githubSession(request, member.wallet);
    let cycle, program: RewardTemplate, isPublic: boolean;
    try {
      const body = JSON.parse(
        (await boundedBytes(request.body, 2 * 1024 * 1024)).toString("utf8"),
      );
      if (
        !GUIDE_PROGRAMS.includes(body.program) ||
        typeof body.public !== "boolean"
      )
        throw Error();
      cycle = parseCycle(body.cycle);
      program = body.program;
      isPublic = body.public;
    } catch {
      throw new AuthError("Invalid proposal upload.", 400);
    }
    const issues = streamProposalIssues(cycle, program);
    if (issues.length)
      return privateResponse(
        {
          error: "Complete the proposal review before uploading a Gist.",
          issues,
        },
        400,
      );
    const title = streamProposalTitle(cycle, program),
      text = streamProposal(cycle, program);
    if (Buffer.byteLength(text) > 1000000)
      throw new AuthError("Proposal text exceeds the Gist upload limit.", 400);
    const url = await createProposalGist(
      session.token,
      title,
      text,
      `${program}-proposal.md`,
      isPublic,
    );
    return privateResponse({ url });
  } catch (error) {
    return authFailure(error);
  }
}
