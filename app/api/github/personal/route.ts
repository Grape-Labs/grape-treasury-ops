import { NextRequest } from "next/server";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
  requestOrigin,
  AuthError,
} from "@/lib/server/auth";
import { boundedBytes } from "@/lib/server/reward-workbook";
import {
  connectPersonalGithub,
  githubCookie,
  sealGithub,
  GITHUB_SESSION,
} from "@/lib/server/github";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    const member = await requireMembership(request);
    let token: string;
    try {
      const body = JSON.parse(
        (await boundedBytes(request.body, 4096)).toString("utf8"),
      );
      if (typeof body.token !== "string") throw Error();
      token = body.token.trim();
    } catch {
      throw new AuthError("Enter a personal GitHub token.", 400);
    }
    const login = await connectPersonalGithub(token);
    const response = privateResponse({ login });
    githubCookie(
      response,
      request,
      GITHUB_SESSION,
      sealGithub({
        kind: "session",
        wallet: member.wallet,
        origin: requestOrigin(request),
        expires: Date.now() + 3600000,
        token,
        login,
      }),
      3600,
    );
    return response;
  } catch (error) {
    return authFailure(error);
  }
}
