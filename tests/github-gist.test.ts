import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest, NextResponse } from "next/server";
import {
  sealGithub,
  openGithub,
  createProposalGist,
  updateProposalGist,
  githubCookie,
  GITHUB_SESSION,
} from "../lib/server/github";

test("Gist updates keep the URL and replace only the owned proposal file", async () => {
  const original = global.fetch;
  const calls: string[] = [];
  let owner = "alice";
  let files: Record<string, object> = { "grip-proposal.md": {}, "notes.txt": {} };
  global.fetch = (async (_input, init) => {
    calls.push(init?.method ?? "GET");
    if (init?.method === "PATCH") {
      assert.deepEqual(JSON.parse(String(init.body)), { description: "Updated title", files: { "grip-proposal.md": { content: "Current snapshot reference" } } });
      return Response.json({ html_url: "https://gist.github.com/alice/abcdef123" });
    }
    return Response.json({ owner: { login: owner }, files });
  }) as typeof fetch;
  try {
    const url = "https://gist.github.com/alice/abcdef123";
    assert.equal(await updateProposalGist("token", "alice", url, "Updated title", "Current snapshot reference", "grip-proposal.md"), url);
    assert.deepEqual(calls, ["GET", "PATCH"]);
    calls.length = 0; owner = "bob";
    await assert.rejects(updateProposalGist("token", "alice", url, "title", "text", "grip-proposal.md"), /another account/);
    assert.deepEqual(calls, ["GET"]);
    owner = "alice"; files = { "one.md": {}, "two.md": {} };
    await assert.rejects(updateProposalGist("token", "alice", url, "title", "text", "grip-proposal.md"), /multiple documents/);
  } finally { global.fetch = original; }
});
import { POST as connect, DELETE as disconnect } from "../app/api/github/route";
import { GET as callback } from "../app/api/github/callback/route";
import { POST as upload } from "../app/api/rewards/gist/route";
process.env.TREASURY_AUTH_SECRET =
  "github-tests-only-secret-more-than-32-characters";
const origin = "https://treasury.example",
  wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
test("GitHub credentials are encrypted and bound to wallet, origin, purpose and expiration", () => {
  const value = {
    kind: "session" as const,
    wallet,
    origin,
    expires: Date.now() + 10000,
    token: "github-secret-token",
    login: "octocat",
  };
  const sealed = sealGithub(value);
  assert.ok(!sealed.includes(value.token));
  assert.deepEqual(openGithub(sealed, "session", wallet, origin), value);
  assert.notEqual(sealed, sealGithub(value));
  for (const [purpose, w, o] of [
    ["flow", wallet, origin],
    ["session", "other", origin],
    ["session", wallet, "https://evil.example"],
  ] as const)
    assert.throws(() => openGithub(sealed, purpose, w, o), /Connect GitHub/);
  assert.throws(() => openGithub(sealed, "session", null, origin));
  const flow = {
    kind: "flow" as const,
    wallet,
    origin,
    expires: Date.now() + 60000,
    state: "random-state",
    verifier: "pkce-verifier",
  };
  assert.deepEqual(openGithub(sealGithub(flow), "flow", null, origin), flow);
  const b = Buffer.from(sealed, "base64url");
  b[30] ^= 1;
  assert.throws(() =>
    openGithub(b.toString("base64url"), "session", wallet, origin),
  );
  assert.throws(() =>
    openGithub(
      sealGithub({ ...value, expires: Date.now() - 1 }),
      "session",
      wallet,
      origin,
    ),
  );
  const response = new NextResponse();
  githubCookie(response, new NextRequest(origin), GITHUB_SESSION, sealed, 3600);
  const cookie = response.cookies.get(GITHUB_SESSION)!;
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.sameSite, "lax");
  assert.equal(cookie.path, "/api");
});
test("Gist creation uploads exact reviewed Markdown with explicit visibility, without exposing token", async () => {
  const original = global.fetch;
  global.fetch = (async (input, init) => {
    assert.equal(String(input), "https://api.github.com/gists");
    assert.equal(init?.method, "POST");
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      "Bearer credential",
    );
    assert.deepEqual(JSON.parse(String(init?.body)), {
      description: "Proposal",
      public: false,
      files: { "guba-proposal.md": { content: "# Proposal\nwallet,123.45" } },
    });
    return Response.json({
      html_url: "https://gist.github.com/octocat/abcdef012345",
    });
  }) as typeof fetch;
  try {
    assert.equal(
      await createProposalGist(
        "credential",
        "Proposal",
        "# Proposal\nwallet,123.45",
        "guba-proposal.md",
        false,
      ),
      "https://gist.github.com/octocat/abcdef012345",
    );
  } finally {
    global.fetch = original;
  }
});
test("GitHub connection and publishing routes reject cross-origin and unauthenticated requests before network", async () => {
  const original = global.fetch;
  global.fetch = (async () => {
    throw Error("No network allowed");
  }) as typeof fetch;
  try {
    for (const handler of [connect, disconnect, upload]) {
      const method = handler === disconnect ? "DELETE" : "POST";
      assert.equal(
        (
          await handler(
            new NextRequest(`${origin}/api/github`, {
              method,
              headers: { origin: "https://evil.example" },
            }),
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await handler(
            new NextRequest(`${origin}/api/github`, {
              method,
              headers: { origin },
            }),
          )
        ).status,
        401,
      );
    }
    const response = await callback(
      new NextRequest(`${origin}/api/github/callback?code=attacker&state=bad`),
    );
    assert.equal(response.status, 400);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    assert.equal(response.cookies.get("grape_ops_github_flow")?.maxAge, 0);
  } finally {
    global.fetch = original;
  }
});

test("personal GitHub connection and paginated Gist browsing require no OAuth app settings", async () => {
  const { connectPersonalGithub, listPersonalGists, readPersonalGist } =
    await import("../lib/server/github");
  const original = global.fetch;
  const id = "abcdef012345abcdef012345abcdef01";
  let requests = 0;
  global.fetch = (async (input, init) => {
    requests++;
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      "Bearer ghp_personal_token_value",
    );
    const path = new URL(String(input)).pathname;
    if (path === "/user") return Response.json({ login: "octocat" });
    if (path === `/gists/${id}`)
      return Response.json({
        owner: { login: "octocat" },
        description: "My DAO proposal",
        files: {
          "proposal.md": {
            content: "# Past proposal\nOld amounts are reference only.",
            truncated: false,
          },
        },
      });
    return Response.json([
      {
        id,
        owner: { login: "octocat" },
        description: "My DAO proposal",
        public: false,
        files: { "proposal.md": { filename: "proposal.md" } },
      },
      {
        id: "bad",
        owner: { login: "another" },
        files: { "proposal.md": { filename: "proposal.md" } },
      },
    ]);
  }) as typeof fetch;
  try {
    assert.equal(
      await connectPersonalGithub("ghp_personal_token_value"),
      "octocat",
    );
    const listed = await listPersonalGists(
      "ghp_personal_token_value",
      "octocat",
      1,
    );
    assert.equal(listed.gists.length, 1);
    assert.deepEqual(listed.gists[0].files, ["proposal.md"]);
    const guide = await readPersonalGist(
      "ghp_personal_token_value",
      "octocat",
      id,
      "proposal.md",
    );
    assert.equal(guide.url, `https://gist.github.com/octocat/${id}`);
    assert.match(guide.body!, /Past proposal/);
    assert.equal(requests, 4);
    await assert.rejects(
      readPersonalGist(
        "ghp_personal_token_value",
        "someone-else",
        id,
        "proposal.md",
      ),
      /owned/,
    );
    await assert.rejects(
      readPersonalGist(
        "ghp_personal_token_value",
        "octocat",
        "../../user",
        "proposal.md",
      ),
      /Invalid/,
    );
    await assert.rejects(
      listPersonalGists("ghp_personal_token_value", "octocat", 0),
      /Invalid/,
    );
  } finally {
    global.fetch = original;
  }
});
test("personal Gist guides are references, preserve current rewards, and reject unsafe saved links", async () => {
  const { freshCycle, parseCycle, calculateRewards } =
    await import("../lib/rewards");
  const { streamProposal } = await import("../lib/reward-proposals");
  const { versionCycle } = await import("../lib/reward-versions");
  const c = freshCycle(),
    before = calculateRewards(c);
  c.proposalGistGuides = {
    grip: {
      id: "abcdef012345",
      url: "https://gist.github.com/octocat/abcdef012345",
      title: "Personal guide",
      filename: "proposal.md",
      body: "OLD WALLET,999999",
    },
  };
  assert.deepEqual(calculateRewards(c), before);
  assert.match(streamProposal(c, "grip"), /Personal Gist guide/);
  assert.ok(!streamProposal(c, "grip").includes("OLD WALLET"));
  assert.equal(
    parseCycle(JSON.parse(JSON.stringify(c))).proposalGistGuides?.grip?.title,
    "Personal guide",
  );
  assert.equal(versionCycle(c).proposalGistGuides?.grip?.body, undefined);
  assert.throws(
    () =>
      parseCycle({
        ...c,
        proposalGistGuides: {
          grip: { ...c.proposalGistGuides!.grip, url: "https://evil.example/" },
        },
      }),
    /Invalid/,
  );
});
test("personal GitHub and Gist routes enforce origin and member access before external requests", async () => {
  const { POST: personal } = await import("../app/api/github/personal/route");
  const { POST: load, GET: list } =
    await import("../app/api/github/gists/route");
  const original = global.fetch;
  global.fetch = (async () => {
    throw Error("No network allowed");
  }) as typeof fetch;
  try {
    for (const handler of [personal, load]) {
      assert.equal(
        (
          await handler(
            new NextRequest(`${origin}/api/github/personal`, {
              method: "POST",
              headers: { origin: "https://evil.example" },
            }),
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await handler(
            new NextRequest(`${origin}/api/github/personal`, {
              method: "POST",
              headers: { origin },
            }),
          )
        ).status,
        401,
      );
    }
    assert.equal(
      (await list(new NextRequest(`${origin}/api/github/gists`))).status,
      401,
    );
  } finally {
    global.fetch = original;
  }
});

test("Vercel OAuth callback uses a trusted production domain and reports missing credentials without exposing secrets", async () => {
  const { requestOrigin } = await import("../lib/server/auth");
  const { githubOAuthStatus } = await import("../lib/server/github");
  const names = [
    "NODE_ENV",
    "VERCEL_ENV",
    "VERCEL_PROJECT_PRODUCTION_URL",
    "TREASURY_APP_ORIGIN",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
  ];
  const original = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );
  try {
    Object.assign(process.env, {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "treasury.vercel.app",
    });
    delete process.env.TREASURY_APP_ORIGIN;
    delete process.env.GITHUB_CLIENT_ID;
    delete process.env.GITHUB_CLIENT_SECRET;
    const request = new NextRequest("https://internal.example/api/github", {
      headers: {
        host: "attacker.example",
        "x-forwarded-host": "attacker.example",
      },
    });
    assert.equal(requestOrigin(request), "https://treasury.vercel.app");
    assert.deepEqual(githubOAuthStatus(request), {
      configured: false,
      callbackUrl: "https://treasury.vercel.app/api/github/callback",
      missing: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
    });
    process.env.TREASURY_APP_ORIGIN = "https://ops.grape.example";
    process.env.GITHUB_CLIENT_ID = "public-id";
    process.env.GITHUB_CLIENT_SECRET = "server-only-secret";
    const status = githubOAuthStatus(request);
    assert.equal(
      status.callbackUrl,
      "https://ops.grape.example/api/github/callback",
    );
    assert.equal(status.configured, true);
    assert.ok(!JSON.stringify(status).includes("server-only-secret"));
    delete process.env.TREASURY_APP_ORIGIN;
    process.env.VERCEL_ENV = "preview";
    assert.throws(() => requestOrigin(request), /required in production/);
  } finally {
    for (const name of names) {
      if (original[name] === undefined) delete process.env[name];
      else process.env[name] = original[name];
    }
  }
});
test("GitHub completion notifies the original app and closes the popup without exposing OAuth tokens", async () => {
  const { githubCallbackPage } = await import("../lib/server/github");
  const response = githubCallbackPage(origin, true),
    html = await response.text();
  assert.match(html, /grape:github-oauth/);
  assert.match(html, /ok:true/);
  assert.match(html, /window.close\(\)/);
  assert.ok(html.includes(JSON.stringify(origin)));
  assert.match(
    response.headers.get("content-security-policy")!,
    /script-src 'nonce-/,
  );
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.ok(!html.includes("access_token"));
  assert.match(html, /history.replaceState/);
});
test("OAuth start and callback complete on a production host without the Strict wallet-session cookie on return", async () => {
  const bs58 = (await import("bs58")).default;
  const { signToken } = await import("../lib/server/auth");
  const {
    GRAPE_REALM,
    GRAPE_MINT,
    GOVERNANCE_PROGRAM,
    VINE_PROGRAM,
    discriminator,
  } = await import("../lib/membership");
  const previousFetch = global.fetch;
  const names = [
    "SOLANA_RPC_URL",
    "TREASURY_APP_ORIGIN",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
  ];
  const saved = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );
  const chain = (owner: string, bytes: Uint8Array) => ({
    owner,
    data: [Buffer.from(bytes).toString("base64"), "base64"],
  });
  const realm = new Uint8Array(141);
  realm[0] = 1;
  realm.set(bs58.decode(GRAPE_MINT), 1);
  const config = new Uint8Array(113);
  config.set(await discriminator("ReputationConfig"));
  config[8] = 1;
  config.set(bs58.decode(GRAPE_REALM), 9);
  new DataView(config.buffer).setUint16(105, 1, true);
  const deposit = new Uint8Array(156);
  deposit[0] = 2;
  deposit.set(bs58.decode(GRAPE_REALM), 1);
  deposit.set(bs58.decode(GRAPE_MINT), 33);
  deposit.set(bs58.decode(wallet), 65);
  new DataView(deposit.buffer).setBigUint64(97, 100n, true);
  const points = new Uint8Array(64);
  points.set(await discriminator("Reputation"));
  points[8] = 1;
  points.set(bs58.decode(wallet), 9);
  new DataView(points.buffer).setUint16(41, 1, true);
  new DataView(points.buffer).setBigUint64(43, 3n, true);
  try {
    Object.assign(process.env, {
      SOLANA_RPC_URL: "https://trusted.example",
      TREASURY_APP_ORIGIN: origin,
      GITHUB_CLIENT_ID: "oauth-client",
      GITHUB_CLIENT_SECRET: "oauth-server-secret",
    });
    let verifier = "";
    global.fetch = (async (input, init) => {
      if (String(input) === "https://trusted.example") {
        const body = JSON.parse(String(init?.body));
        return Response.json({
          result: {
            value:
              body.params[0][0] === GRAPE_REALM
                ? [
                    chain(GOVERNANCE_PROGRAM, realm),
                    chain(GOVERNANCE_PROGRAM, deposit),
                    chain(VINE_PROGRAM, config),
                  ]
                : [chain(VINE_PROGRAM, points)],
          },
        });
      }
      if (String(input) === "https://github.com/login/oauth/access_token") {
        const data = JSON.parse(String(init?.body));
        assert.equal(data.redirect_uri, `${origin}/api/github/callback`);
        assert.equal(data.code_verifier, verifier);
        return Response.json({
          access_token: "github-oauth-token",
          scope: "gist",
        });
      }
      assert.equal(String(input), "https://api.github.com/user");
      return Response.json({ login: "octocat" });
    }) as typeof fetch;
    const session = await signToken({
      kind: "session",
      wallet,
      origin,
      expires: Date.now() + 60000,
    });
    const start = await connect(
      new NextRequest(`${origin}/api/github`, {
        method: "POST",
        headers: { origin, cookie: `grape_ops_session=${session}` },
      }),
    );
    assert.equal(start.status, 200);
    const authorize = new URL((await start.json()).url);
    assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
    const flowCookie = start.cookies.get("grape_ops_github_flow")!.value;
    const flow = openGithub(flowCookie, "flow", wallet, origin);
    assert.equal(flow.kind, "flow");
    if (flow.kind !== "flow") throw Error();
    verifier = flow.verifier;
    const response = await callback(
      new NextRequest(
        `${origin}/api/github/callback?code=valid&state=${authorize.searchParams.get("state")}`,
        { headers: { cookie: `grape_ops_github_flow=${flowCookie}` } },
      ),
    );
    assert.equal(response.status, 200);
    assert.equal(response.cookies.get("grape_ops_github_flow")?.maxAge, 0);
    const linked = openGithub(
      response.cookies.get(GITHUB_SESSION)?.value,
      "session",
      wallet,
      origin,
    );
    assert.equal(linked.kind, "session");
    if (linked.kind === "session") assert.equal(linked.login, "octocat");
    const html = await response.text();
    assert.ok(!html.includes("github-oauth-token"));
    assert.match(html, /window.close/);
    const workingFetch = global.fetch;
    for (const [result, expected] of [
      [{ error: "incorrect_client_credentials", error_description: "private-detail" }, /rejected the OAuth credentials/],
      [{ access_token: "private-detail", scope: "read:user" }, /did not grant Gist access/],
      [{ error: "bad_verification_code" }, /rejected the authorization code/],
    ] as const) {
      global.fetch = async (input, init) => String(input).endsWith("/login/oauth/access_token")
        ? Response.json(result) : workingFetch(input, init);
      const failed = await callback(new NextRequest(
        `${origin}/api/github/callback?code=valid&state=${flow.state}`,
        { headers: { cookie: `grape_ops_github_flow=${flowCookie}` } },
      ));
      const page = await failed.text();
      assert.match(page, expected);
      assert.ok(!page.includes("private-detail"));
      assert.ok(!failed.cookies.has(GITHUB_SESSION));
    }
  } finally {
    global.fetch = previousFetch;
    for (const name of names) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  }
});
