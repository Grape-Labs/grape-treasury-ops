import { NextRequest } from "next/server";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
  membershipRpc,
} from "@/lib/server/auth";
import { boundedBytes } from "@/lib/server/reward-workbook";
import { parseProposalGuideUrl } from "@/lib/proposal-guides";
import {
  loadProposalGuide,
  ProposalGuideError,
} from "@/lib/server/proposal-guides";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    await requireMembership(request);
  } catch (error) {
    return authFailure(error);
  }
  try {
    const body = JSON.parse(
      (await boundedBytes(request.body, 8192)).toString("utf8"),
    );
    if (typeof body.url !== "string" || body.url.length > 2000)
      throw new ProposalGuideError("Paste a proposal link.");
    let canonical: string;
    try {
      canonical = parseProposalGuideUrl(body.url).url;
    } catch (error) {
      throw new ProposalGuideError(
        error instanceof Error ? error.message : "Invalid proposal link.",
      );
    }
    return privateResponse({
      guide: await loadProposalGuide(canonical, membershipRpc(), body.descriptionOnly === true),
    });
  } catch (error) {
    // RPC/network errors can contain credential-bearing endpoint details.
    return privateResponse(
      {
        error:
          error instanceof ProposalGuideError
            ? error.message
            : "Unable to load the proposal right now. Check the link or use a reviewed proposal from the dropdown.",
      },
      400,
    );
  }
}
