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
  let reason = "Check the Treasury Ops deployment origin.";
  try {
    const origin = requestOrigin(request);
    reason = "The sign-in cookie is missing or expired. Start again from Treasury Ops in the same browser.";
    const flow = openGithub(
      request.cookies.get(GITHUB_FLOW)?.value,
      "flow",
      null,
      origin,
    );
    const code = request.nextUrl.searchParams.get("code"),
      state = request.nextUrl.searchParams.get("state");
    reason = request.nextUrl.searchParams.get("error") === "access_denied"
      ? "GitHub authorization was declined. Connect again to grant Gist access."
      : "This sign-in attempt is invalid or expired. Close other sign-in windows and try again.";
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
    reason = "DAO membership could not be verified. Retry the membership check in Treasury Ops.";
    const member = await checkMembership(flow.wallet, membershipRpc());
    if (!member.eligible) throw Error();
    reason = "Could not exchange the authorization code with GitHub. Start a fresh sign-in.";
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
    if (!exchange.ok || typeof data?.access_token !== "string" || !data.access_token) {
      switch (data?.error) {
        case "incorrect_client_credentials":
          reason = "GitHub rejected the OAuth credentials. Check that the production client ID and secret belong to the same OAuth app, then redeploy.";
          break;
        case "redirect_uri_mismatch":
          reason = "GitHub rejected the callback URL. Check the redirect URI in the OAuth app settings.";
          break;
        case "bad_verification_code":
          reason = "GitHub rejected the authorization code. Close this window and start a fresh sign-in.";
          break;
      }
      throw Error();
    }
    reason = "GitHub did not grant Gist access. Reconnect and authorize the gist scope.";
    if (!String(data.scope).split(/[ ,]+/).includes("gist")) throw Error();
    reason = "Could not verify the GitHub account. Try connecting again.";
    const user = await githubApi("/user", data.access_token);
    if (
      typeof user.login !== "string" ||
      !/^[A-Za-z0-9-]{1,39}$/.test(user.login)
    )
      throw Error();
    reason = "Could not save the GitHub session. Check the server session configuration.";
    const lifetime = Number.isSafeInteger(data.expires_in) && data.expires_in > 0
      ? Math.min(3600, data.expires_in) : 3600;
    response = githubCallbackPage(origin, true);
    githubCookie(
      response,
      request,
      GITHUB_SESSION,
      sealGithub({
        kind: "session",
        wallet: member.wallet,
        origin,
        expires: Date.now() + lifetime * 1000,
        token: data.access_token,
        login: user.login,
      }),
      lifetime,
    );
  } catch {
    let origin: string;
    try {
      origin = requestOrigin(request);
    } catch {
      origin = request.nextUrl.origin;
    }
    response = githubCallbackPage(origin, false, reason);
  }
  try {
    githubCookie(response, request, GITHUB_FLOW, "", 0);
  } catch {
    /* Invalid deployment origin is reported by the completion page. */
  }
  return response;
}
