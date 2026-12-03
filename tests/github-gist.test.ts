import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest, NextResponse } from "next/server";
import {
  sealGithub,
  openGithub,
  createProposalGist,
  githubCookie,
  GITHUB_SESSION,
} from "../lib/server/github";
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
