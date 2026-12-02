import { NextRequest } from "next/server";
import {
  requestOrigin,
  assertOrigin,
  issueChallenge,
  privateResponse,
  setAuthCookie,
  signToken,
  authFailure,
  AuthError,
} from "@/lib/server/auth";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    if (Number(request.headers.get("content-length")) > 4096)
      throw new AuthError("Request too large.", 413);
    const { wallet } = await request.json();
    const challenge = await issueChallenge(wallet, requestOrigin(request));
    const response = privateResponse({
      message: challenge.message,
      expires: challenge.expires,
    });
    setAuthCookie(
      response,
      request,
      "challenge",
      await signToken(challenge),
      300,
    );
    setAuthCookie(response, request, "session", "", 0);
    return response;
  } catch (e) {
    return authFailure(e);
  }
}
