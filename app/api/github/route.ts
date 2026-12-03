import { randomBytes, createHash } from "node:crypto";
import { NextRequest } from "next/server";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
  requestOrigin,
} from "@/lib/server/auth";
import {
  GITHUB_FLOW,
  GITHUB_SESSION,
  githubConfigured,
  githubOAuthStatus,
  githubCookie,
  githubSession,
  sealGithub,
} from "@/lib/server/github";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try {
    const member = await requireMembership(request);
    let login: string | null = null;
    try {
      login = githubSession(request, member.wallet).login;
    } catch {}
    return privateResponse({ ...githubOAuthStatus(request), login });
  } catch (error) {
    return authFailure(error);
  }
}
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    const member = await requireMembership(request);
    if (!githubConfigured())
      return privateResponse(
        {
          error:
            "GitHub connection needs server setup: GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.",
        },
        503,
      );
    const configuration = githubOAuthStatus(request);
    const state = randomBytes(32).toString("base64url"),
      verifier = randomBytes(32).toString("base64url"),
      origin = requestOrigin(request);
    const url = new URL("https://github.com/login/oauth/authorize");
    url.search = new URLSearchParams({
      client_id: process.env.GITHUB_CLIENT_ID!.trim(),
      redirect_uri: configuration.callbackUrl,
      scope: "gist",
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();
    const response = privateResponse({ url: url.toString() });
    githubCookie(
      response,
      request,
      GITHUB_FLOW,
      sealGithub({
        kind: "flow",
        wallet: member.wallet,
        origin,
        expires: Date.now() + 600000,
        state,
        verifier,
      }),
      600,
    );
    return response;
  } catch (error) {
    return authFailure(error);
  }
}
export async function DELETE(request: NextRequest) {
  try {
    assertOrigin(request);
    await requireMembership(request);
    const response = privateResponse({ disconnected: true });
    githubCookie(response, request, GITHUB_SESSION, "", 0);
    githubCookie(response, request, GITHUB_FLOW, "", 0);
    return response;
  } catch (error) {
    return authFailure(error);
  }
}
