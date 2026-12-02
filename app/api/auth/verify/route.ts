import { NextRequest } from "next/server";
import { checkMembership } from "@/lib/membership";
import {
  requestOrigin,
  assertOrigin,
  privateResponse,
  setAuthCookie,
  signToken,
  readToken,
  verifyMessage,
  membershipRpc,
  challengeCookie,
  authFailure,
  AuthError,
  SESSION_SECONDS,
} from "@/lib/server/auth";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    const token = await readToken(
      challengeCookie(request),
      "challenge",
      requestOrigin(request),
    );
    if (Number(request.headers.get("content-length")) > 4096)
      throw new AuthError("Request too large.", 413);
    const { wallet, signature } = await request.json();
    if (
      wallet !== token.wallet ||
      typeof signature !== "string" ||
      signature.length > 128 ||
      !token.message ||
      !(await verifyMessage(
        wallet,
        token.message,
        Uint8Array.from(Buffer.from(signature, "base64")),
      ))
    )
      throw new AuthError("Wallet signature could not be verified.", 403);
    const membership = await checkMembership(wallet, membershipRpc());
    if (!membership.eligible) {
      const denied = privateResponse(
        {
          error:
            "This wallet needs deposited GRAPE and positive Vine reputation in the Grape DAO.",
          membership,
        },
        403,
      );
      setAuthCookie(denied, request, "challenge", "", 0);
      return denied;
    }
    const expires = Date.now() + SESSION_SECONDS * 1000;
    const response = privateResponse({ membership, expires });
    setAuthCookie(
      response,
      request,
      "session",
      await signToken({
        kind: "session",
        wallet,
        origin: requestOrigin(request),
        expires,
      }),
      SESSION_SECONDS,
    );
    setAuthCookie(response, request, "challenge", "", 0);
    return response;
  } catch (e) {
    return authFailure(e);
  }
}
