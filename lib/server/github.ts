import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { AuthError, requestOrigin } from "./auth";
export const GITHUB_SESSION = "grape_ops_github";
export const GITHUB_FLOW = "grape_ops_github_flow";
type GithubSession = {
  kind: "session";
  wallet: string;
  origin: string;
  expires: number;
  token: string;
  login: string;
};
type GithubFlow = {
  kind: "flow";
  wallet: string;
  origin: string;
  expires: number;
  state: string;
  verifier: string;
};
function key() {
  const secret = process.env.TREASURY_AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw Error("Server session secret is not configured.");
  return createHash("sha256").update(`github:${secret}`).digest();
}
export function sealGithub(value: GithubSession | GithubFlow) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}
export function openGithub(
  value: string | undefined,
  kind: "session" | "flow",
  wallet: string | null,
  origin: string,
): GithubSession | GithubFlow {
  try {
    if (!value || value.length > 6000) throw Error();
    const b = Buffer.from(value, "base64url"),
      cipher = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    cipher.setAuthTag(b.subarray(12, 28));
    const payload = JSON.parse(
      Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]).toString(
        "utf8",
      ),
    );
    if (
      payload.kind !== kind ||
      (wallet !== null ? payload.wallet !== wallet : kind !== "flow") ||
      payload.origin !== origin ||
      !Number.isFinite(payload.expires) ||
      payload.expires <= Date.now()
    )
      throw Error();
    return payload;
  } catch {
    throw new AuthError("Connect GitHub again to continue.");
  }
}
export function githubSession(request: NextRequest, wallet: string) {
  return openGithub(
    request.cookies.get(GITHUB_SESSION)?.value,
    "session",
    wallet,
    requestOrigin(request),
  ) as GithubSession;
}
export function githubConfigured() {
  return Boolean(
    process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET,
  );
}
export function githubCookie(
  response: NextResponse,
  request: NextRequest,
  name: string,
  value: string,
  maxAge: number,
) {
  response.cookies.set(name, value, {
    httpOnly: true,
    secure: new URL(requestOrigin(request)).protocol === "https:",
    sameSite: "lax",
    path: "/api",
    maxAge,
  });
}
export async function githubApi(
  path: "/user" | "/gists",
  token: string,
  body?: unknown,
) {
  const response = await fetch(`https://api.github.com${path}`, {
    method: body ? "POST" : "GET",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok)
    throw new AuthError(
      response.status === 401
        ? "GitHub authorization expired. Reconnect GitHub."
        : "GitHub could not complete this request. Check your Gist permission and try again.",
      response.status === 401 ? 401 : 502,
    );
  return response.json();
}
export async function createProposalGist(
  token: string,
  title: string,
  text: string,
  filename: string,
  isPublic: boolean,
) {
  const result = await githubApi("/gists", token, {
    description: title.slice(0, 256),
    public: isPublic,
    files: { [filename]: { content: text } },
  });
  if (
    typeof result.html_url !== "string" ||
    !/^https:\/\/gist\.github\.com\/[A-Za-z0-9-]+\/[a-f0-9]+$/.test(
      result.html_url,
    )
  )
    throw Error("Invalid Gist response.");
  return result.html_url as string;
}
