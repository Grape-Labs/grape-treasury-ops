import { NextRequest, NextResponse } from "next/server";
import bs58 from "bs58";
import { checkMembership, GRAPE_REALM, Membership } from "../membership";
import { validAddress } from "../treasury";
const SESSION = "grape_ops_session";
const CHALLENGE = "grape_ops_challenge";
export const SESSION_SECONDS = 15 * 60;
const encoder = new TextEncoder();
export class AuthError extends Error {
  constructor(
    message: string,
    public status = 401,
  ) {
    super(message);
  }
}
export type Token = {
  kind: "challenge" | "session";
  wallet: string;
  origin: string;
  expires: number;
  membership?: Membership;
  nonce?: string;
  message?: string;
};
function secret() {
  const value = process.env.TREASURY_AUTH_SECRET;
  if (!value || value.length < 32)
    throw new Error(
      "TREASURY_AUTH_SECRET must be configured with at least 32 characters.",
    );
  return value;
}
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
async function hmacKey() {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
export async function signToken(token: Token) {
  const body = b64(encoder.encode(JSON.stringify(token)));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(),
    encoder.encode(body),
  );
  return `${body}.${b64(new Uint8Array(signature))}`;
}
export async function readToken(
  value: string | undefined,
  kind: Token["kind"],
  origin: string,
  now = Date.now(),
): Promise<Token> {
  if (!value || value.length > 6000)
    throw new AuthError("Connect and verify your wallet to continue.");
  const parts = value.split(".");
  if (parts.length !== 2) throw new AuthError("Invalid session.");
  const signature = Uint8Array.from(Buffer.from(parts[1], "base64url"));
  if (
    !(await crypto.subtle.verify(
      "HMAC",
      await hmacKey(),
      signature,
      encoder.encode(parts[0]),
    ))
  )
    throw new AuthError("Invalid session signature.");
  let token: Token;
  try {
    token = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    throw new AuthError("Invalid session.");
  }
  if (
    token.kind !== kind ||
    token.origin !== origin ||
    !Number.isFinite(token.expires) ||
    token.expires <= now ||
    !validAddress(token.wallet)
  )
    throw new AuthError(
      "Your verification session expired. Please verify again.",
    );
  return token;
}
export function requestOrigin(request: NextRequest) {
  const configured = process.env.TREASURY_APP_ORIGIN;
  if (configured) {
    const url = new URL(configured);
    if (
      url.origin !== configured ||
      (process.env.NODE_ENV === "production" && url.protocol !== "https:")
    )
      throw new Error(
        "TREASURY_APP_ORIGIN must be an HTTPS origin in production.",
      );
    return url.origin;
  }
  if (
    process.env.NODE_ENV === "production" &&
    process.env.VERCEL_ENV === "production" &&
    process.env.VERCEL_PROJECT_PRODUCTION_URL
  ) {
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    if (!/^[a-zA-Z0-9.-]+$/.test(host) || !host.includes("."))
      throw Error("Invalid Vercel production domain.");
    return `https://${host.toLowerCase()}`;
  }
  if (process.env.NODE_ENV === "production")
    throw new Error("TREASURY_APP_ORIGIN is required in production.");
  // Next.js can normalize request.nextUrl to localhost in development. Host is the actual browser origin.
  const host = request.headers.get("host") || request.nextUrl.host;
  return new URL(`${request.nextUrl.protocol}//${host}`).origin;
}
export function assertOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin !== requestOrigin(request))
    throw new AuthError("Request origin is not allowed.", 403);
}
export function privateResponse(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
function cookieOptions(request: NextRequest, maxAge: number) {
  return {
    httpOnly: true,
    secure: new URL(requestOrigin(request)).protocol === "https:",
    sameSite: "strict" as const,
    path: "/",
    maxAge,
  };
}
export function setAuthCookie(
  response: NextResponse,
  request: NextRequest,
  kind: "session" | "challenge",
  value: string,
  maxAge: number,
) {
  response.cookies.set(
    kind === "session" ? SESSION : CHALLENGE,
    value,
    cookieOptions(request, maxAge),
  );
}
export function clearAuthCookies(response: NextResponse, request: NextRequest) {
  setAuthCookie(response, request, "session", "", 0);
  setAuthCookie(response, request, "challenge", "", 0);
}
export function membershipRpc() {
  const endpoint =
    process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  if (!endpoint)
    throw new Error(
      "A trusted server SOLANA_RPC_URL must be configured for membership checks.",
    );
  return endpoint;
}
export async function readSession(request: NextRequest) {
  return readToken(
    request.cookies.get(SESSION)?.value,
    "session",
    requestOrigin(request),
  );
}
export async function requireMembership(
  request: NextRequest,
  options: { maxAgeMs?: number } = {},
): Promise<Membership> {
  const token = await readSession(request);
  const cached = token.membership;
  // Only a server-signed, recent proof for this wallet can avoid duplicate RPC work.
  const maxAge = Math.min(Math.max(options.maxAgeMs ?? 0, 0), 60_000);
  if (cached?.eligible && cached.wallet === token.wallet && Number.isFinite(cached.checkedAt) && cached.checkedAt <= Date.now() && Date.now() - cached.checkedAt < maxAge)
    return cached;
  const membership = await checkMembershipWithRetry(token.wallet);
  if (!membership.eligible)
    throw new AuthError(
      "Access requires deposited GRAPE and positive Vine reputation in this DAO.",
      403,
    );
  return membership;
}
export async function checkMembershipWithRetry(wallet: string): Promise<Membership> {
  const endpoint = membershipRpc();
  try {
    return await checkMembership(wallet, endpoint, AbortSignal.timeout(8000));
  } catch {
    // Retry an unavailable read, never a successful ineligibility result.
    return checkMembership(wallet, endpoint, AbortSignal.timeout(8000));
  }
}
export async function renewSession(request: NextRequest, membership: Membership) {
  const expires = Date.now() + SESSION_SECONDS * 1000;
  const response = privateResponse({ membership, expires });
  setAuthCookie(response, request, "session", await signToken({
    kind: "session", wallet: membership.wallet, origin: requestOrigin(request), expires, membership,
  }), SESSION_SECONDS);
  return response;
}
export async function verifyMessage(
  wallet: string,
  message: string,
  signature: Uint8Array,
) {
  if (!validAddress(wallet) || signature.length !== 64) return false;
  const publicKey = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(bs58.decode(wallet)),
    { name: "Ed25519" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "Ed25519",
    publicKey,
    Uint8Array.from(signature),
    encoder.encode(message),
  );
}
export async function issueChallenge(
  wallet: string,
  origin: string,
  now = Date.now(),
) {
  if (!validAddress(wallet))
    throw new AuthError("Invalid wallet address.", 400);
  const nonce = b64(crypto.getRandomValues(new Uint8Array(32)));
  const expires = now + 5 * 60 * 1000;
  const message = `Grape Treasury OPS membership verification\n\nSite: ${origin}\nWallet: ${wallet}\nDAO: ${GRAPE_REALM}\nRequirement: deposited GRAPE AND positive Vine points in any season.\n\nThis message verifies wallet ownership. It does not authorize a transaction or spending.\nNonce: ${nonce}\nIssued: ${new Date(now).toISOString()}\nExpires: ${new Date(expires).toISOString()}`;
  return {
    kind: "challenge" as const,
    wallet,
    origin,
    expires,
    nonce,
    message,
  };
}
export function challengeCookie(request: NextRequest) {
  return request.cookies.get(CHALLENGE)?.value;
}
export function authFailure(error: unknown) {
  if (error instanceof AuthError)
    return privateResponse({ error: error.message }, error.status);
  console.error(
    "Membership verification unavailable:",
    error instanceof Error ? error.name : "unknown",
  );
  const detail = error instanceof Error ? error.message : "";
  const hint = /401|403|unauthorized|forbidden|invalid api.key/i.test(detail)
    ? "The server RPC rejected access; the administrator must check SOLANA_RPC_URL and its API key or allowlist."
    : /429|rate.limit|too many requests/i.test(detail)
      ? "The server RPC is rate-limited; retry shortly."
      : "The server could not read membership records from Solana; retry shortly.";
  return privateResponse({
    error: `Membership verification unavailable. ${hint} Your draft is preserved.`,
    code: "MEMBERSHIP_UNAVAILABLE",
    stage: "Membership verification",
  }, 503);
}
