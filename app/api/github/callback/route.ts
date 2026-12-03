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
          client_id: process.env.GITHUB_CLIENT_ID,
          client_secret: process.env.GITHUB_CLIENT_SECRET,
          code,
          redirect_uri: `${origin}/api/github/callback`,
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
    response = new NextResponse(
      "GitHub connected. Close this tab and return to your proposal.",
      {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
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
    response = new NextResponse(
      "GitHub connection could not be completed. Close this tab and try Connect GitHub again.",
      {
        status: 400,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  }
  githubCookie(response, request, GITHUB_FLOW, "", 0);
  return response;
}
