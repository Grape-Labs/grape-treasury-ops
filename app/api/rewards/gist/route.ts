import { NextRequest } from "next/server";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
  AuthError,
  requestOrigin,
} from "@/lib/server/auth";
import { githubSession, createProposalGist, updateProposalGist } from "@/lib/server/github";
import { boundedBytes } from "@/lib/server/reward-workbook";
import { parseCycle } from "@/lib/rewards";
import { GUIDE_PROGRAMS } from "@/lib/proposal-guides";
import { currentProposalSnapshot, proposalSnapshotBasis } from "@/lib/proposal-snapshot";
import { canonical } from "@/lib/reward-versions";
import { fetchProposalSnapshot } from "@/lib/server/proposal-snapshots";
import {
  gistReferenceIssue,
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
    let cycle, program: RewardTemplate, isPublic: boolean, updateUrl: string | undefined;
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
      if (body.updateUrl !== undefined && typeof body.updateUrl !== "string") throw Error();
      updateUrl = body.updateUrl;
      if (updateUrl !== undefined && updateUrl !== cycle.proposalDocuments?.[program]?.url) throw Error();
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
    const ref = currentProposalSnapshot(cycle, program);
    if (!ref || new URL(ref.url).origin !== requestOrigin(request))
      throw new AuthError("Save the current proposal worksheet before publishing its Gist.", 400);
    let snapshot;
    try { snapshot = await fetchProposalSnapshot(ref.archiveId); }
    catch { throw new AuthError("The worksheet was saved but is not yet available from the archive gateways. Retry Save snapshot & Gist shortly; the saved worksheet will be reused.", 503); }
    if (snapshot.hash !== ref.hash || snapshot.revision !== ref.revision || snapshot.author !== ref.author || snapshot.createdAt !== ref.createdAt || snapshot.data.period !== ref.period || canonical(snapshot.data) !== proposalSnapshotBasis(cycle, program))
      throw new AuthError("The saved worksheet does not match these rewards. Save a new snapshot before publishing the Gist.", 400);
    const title = streamProposalTitle(cycle, program),
      text = streamProposal(cycle, program);
    const issue = gistReferenceIssue(text, ref);
    if (issue) throw new AuthError(issue, 400);
    if (Buffer.byteLength(text) > 1000000)
      throw new AuthError("Proposal text exceeds the Gist upload limit.", 400);
    const url = updateUrl ? await updateProposalGist(session.token, session.login, updateUrl, title, text, `${program}-proposal.md`) : await createProposalGist(
      session.token,
      title,
      text,
      `${program}-proposal.md`,
      isPublic,
    );
    return privateResponse({ url, text });
  } catch (error) {
    return authFailure(error);
  }
}
