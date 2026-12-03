import { checkMembership } from "@/lib/membership";
import { NextRequest, NextResponse } from "next/server";
import { membershipRpc, requestOrigin } from "@/lib/server/auth";
import {
  GITHUB_FLOW,
  GITHUB_SESSION,
  githubCookie,
  githubApi,
  openGithub,
  sealGithub,
  githubOAuthStatus,
  githubCallbackPage,
} from "@/lib/server/github";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  let response: NextResponse;
  try {
    const origin = requestOrigin(request);
    const flow = openGithub(
      request.cookies.get(GITHUB_FLOW)?.value,
      "flow",
      null,
      origin,
    );
    const code = request.nextUrl.searchParams.get("code"),
      state = request.nextUrl.searchParams.get("state");
    if (
      flow.kind !== "flow" ||
      !code ||
      code.length > 1000 ||
      state !== flow.state ||
      request.nextUrl.searchParams.has("error")
    )
      throw Error();
    // The wallet session is SameSite=Strict and is absent on GitHub's return.
    // The authenticated, encrypted flow cookie binds this callback to its wallet.
    const member = await checkMembership(flow.wallet, membershipRpc());
    if (!member.eligible) throw Error();
    const exchange = await fetch(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID?.trim(),
          client_secret: process.env.GITHUB_CLIENT_SECRET?.trim(),
          code,
          redirect_uri: githubOAuthStatus(request).callbackUrl,
          code_verifier: flow.verifier,
        }),
      },
    );
    const data = await exchange.json();
    if (
      !exchange.ok ||
      typeof data.access_token !== "string" ||
      !String(data.scope).split(/[ ,]+/).includes("gist")
    )
      throw Error();
    const user = await githubApi("/user", data.access_token);
    if (
      typeof user.login !== "string" ||
      !/^[A-Za-z0-9-]{1,39}$/.test(user.login)
    )
      throw Error();
    response = githubCallbackPage(origin, true);
    githubCookie(
      response,
      request,
      GITHUB_SESSION,
      sealGithub({
        kind: "session",
        wallet: member.wallet,
        origin,
        expires: Date.now() + 3600000,
        token: data.access_token,
        login: user.login,
      }),
      3600,
    );
  } catch {
    let origin: string;
    try {
      origin = requestOrigin(request);
    } catch {
      origin = request.nextUrl.origin;
    }
    response = githubCallbackPage(origin, false);
  }
  try {
    githubCookie(response, request, GITHUB_FLOW, "", 0);
  } catch {
    /* Invalid deployment origin is reported by the completion page. */
  }
  return response;
}
