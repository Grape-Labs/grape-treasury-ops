import { boundedBytes } from "./reward-workbook";
import { validateGistGuide } from "../github-gists";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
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
    process.env.GITHUB_CLIENT_ID?.trim() &&
    process.env.GITHUB_CLIENT_SECRET?.trim(),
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
export async function githubApi(path: string, token: string, body?: unknown, method?: "PATCH") {
  if (
    !/^\/(?:user|gists(?:\/[a-f0-9]{5,40}|\?per_page=30&page=\d{1,4})?)$/.test(
      path,
    )
  )
    throw new AuthError("Unsupported GitHub request.", 400);
  const response = await fetch(`https://api.github.com${path}`, {
    method: method ?? (body ? "POST" : "GET"),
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
  return JSON.parse(
    (await boundedBytes(response.body, 2 * 1024 * 1024)).toString("utf8"),
  );
}
export async function updateProposalGist(token: string, login: string, url: string, title: string, text: string, filename: string) {
  let id: string;
  try {
    const parsed = new URL(url);
    const match = /^\/([A-Za-z0-9-]+)\/([a-f0-9]{5,40})\/?$/.exec(parsed.pathname);
    if (parsed.protocol !== "https:" || parsed.hostname !== "gist.github.com" || parsed.port || parsed.username || parsed.password || parsed.search || parsed.hash || !match) throw Error();
    id = match[2];
  } catch { throw new AuthError("Choose a valid current Gist URL to update.", 400); }
  const gist = await githubApi(`/gists/${id}`, token);
  if (gist.owner?.login?.toLowerCase() !== login.toLowerCase()) throw new AuthError("This Gist belongs to another account. Connect its owner or save a new Gist.", 403);
  if (gist.truncated) throw new AuthError("GitHub returned an incomplete file list. Save a new Gist instead.", 400);
  const files = Object.keys(gist.files ?? {}).filter((name) => /\.(md|markdown|txt)$/i.test(name));
  const target = files.includes(filename) ? filename : files.length === 1 ? files[0] : undefined;
  if (!target) throw new AuthError("This Gist has multiple documents or no proposal text file. Save a new Gist to avoid changing the wrong file.", 400);
  await githubApi(`/gists/${id}`, token, { description: title.slice(0, 256), files: { [target]: { content: text } } }, "PATCH");
  return `https://gist.github.com/${gist.owner.login}/${id}`;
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

export async function connectPersonalGithub(token: string) {
  if (
    typeof token !== "string" ||
    token.length < 16 ||
    token.length > 512 ||
    !/^[A-Za-z0-9_]+$/.test(token)
  )
    throw new AuthError(
      "Enter a GitHub token with Gists read/write access.",
      400,
    );
  const user = await githubApi("/user", token);
  if (
    typeof user.login !== "string" ||
    !/^[A-Za-z0-9-]{1,39}$/.test(user.login)
  )
    throw new AuthError("Unable to verify this GitHub account.", 400);
  await githubApi("/gists?per_page=30&page=1", token);
  return user.login as string;
}
export async function listPersonalGists(
  token: string,
  login: string,
  page: number,
) {
  if (!Number.isInteger(page) || page < 1 || page > 9999)
    throw new AuthError("Invalid Gist page.", 400);
  const values = await githubApi(`/gists?per_page=30&page=${page}`, token);
  if (!Array.isArray(values))
    throw new AuthError("Invalid GitHub Gist response.", 502);
  return {
    gists: values.flatMap((g) => {
      if (
        g.owner?.login?.toLowerCase() !== login.toLowerCase() ||
        typeof g.id !== "string" ||
        !/^[a-f0-9]{5,40}$/.test(g.id)
      )
        return [];
      const files = Object.values(g.files ?? {})
        .map((f: any) => f.filename)
        .filter(
          (name: unknown) =>
            typeof name === "string" &&
            /\.(md|markdown|txt)$/i.test(name as string),
        );
      if (!files.length) return [];
      return [
        {
          id: g.id,
          title: String(g.description || files[0]).slice(0, 2000),
          files,
          public: g.public === true,
        },
      ];
    }),
    hasMore: values.length === 30,
  };
}
export async function readPersonalGist(
  token: string,
  login: string,
  id: string,
  filename: string,
) {
  if (
    !/^[a-f0-9]{5,40}$/.test(id) ||
    typeof filename !== "string" ||
    filename.length > 255
  )
    throw new AuthError("Invalid Gist selection.", 400);
  const gist = await githubApi(`/gists/${id}`, token);
  if (gist.owner?.login?.toLowerCase() !== login.toLowerCase())
    throw new AuthError(
      "Select a Gist owned by your connected GitHub account.",
      403,
    );
  const file = Object.prototype.hasOwnProperty.call(gist.files ?? {}, filename)
    ? gist.files[filename]
    : null;
  if (
    !file ||
    file.truncated ||
    typeof file.content !== "string" ||
    file.content.length > 60000 ||
    !/\.(md|markdown|txt)$/i.test(filename)
  )
    throw new AuthError(
      "Choose a complete Markdown or text file up to 60,000 characters.",
      400,
    );
  return validateGistGuide({
    id,
    url: `https://gist.github.com/${gist.owner.login}/${id}`,
    title: String(gist.description || filename).slice(0, 2000),
    filename,
    body: file.content,
  });
}

export function githubOAuthStatus(request: NextRequest) {
  const missing = [
    ...(!process.env.GITHUB_CLIENT_ID?.trim() ? ["GITHUB_CLIENT_ID"] : []),
    ...(!process.env.GITHUB_CLIENT_SECRET?.trim()
      ? ["GITHUB_CLIENT_SECRET"]
      : []),
  ];
  return {
    configured: missing.length === 0,
    callbackUrl: `${requestOrigin(request)}/api/github/callback`,
    missing,
  };
}
export function githubCallbackPage(origin: string, ok: boolean, reason?: string) {
  const nonce = randomBytes(18).toString("base64");
  const text = ok
    ? "GitHub connected. Returning to your proposal…"
    : reason ?? "GitHub sign-in could not be completed. Return to the app and try again.";
  const target = JSON.stringify(origin).replaceAll("<", "\\u003c");
  const href = origin
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GitHub connection</title><style nonce="${nonce}">body{background:#101113;color:#eeeef0;font:16px system-ui;max-width:38rem;margin:12vh auto;padding:24px;line-height:1.6}a{color:#b4ef79}</style></head><body><h1>${ok ? "GitHub connected" : "GitHub sign-in interrupted"}</h1><p>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</p><p>If this window stays open, close it and return to your proposal.</p><a href="${href}">Return to the app</a><script nonce="${nonce}">history.replaceState(null,"","/api/github/callback");if(window.opener){window.opener.postMessage({type:"grape:github-oauth",ok:${ok},message:${JSON.stringify(text).replaceAll("<", "\\u003c")}},${target});${ok ? "window.close();" : ""}}</script></body></html>`;
  return new NextResponse(html, {
    status: ok ? 200 : 400,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    },
  });
}
