import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { governanceFetch, governanceFailure } from "../lib/server/governance-rpc";
import { signToken } from "../lib/server/auth";
import { POST } from "../app/api/rewards/governance/route";

const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
process.env.TREASURY_AUTH_SECRET = "a-test-only-secret-with-at-least-32-characters";

test("read-only RPC retries temporary rate limits but transaction sends are never automatically repeated", async () => {
  const original = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; return new Response("limited", { status: calls === 1 ? 429 : 200 }); };
  try {
    assert.equal((await governanceFetch("https://rpc.example", { body: JSON.stringify({ method: "getAccountInfo" }) })).status, 200);
    assert.equal(calls, 2);
    calls = 0;
    assert.equal((await governanceFetch("https://rpc.example", { body: JSON.stringify({ method: "sendTransaction" }) })).status, 429);
    assert.equal(calls, 1);
  } finally { global.fetch = original; }
});

test("governance RPC errors identify their stage without leaking credentials or blaming membership", async () => {
  const original = global.fetch;
  const oldRpc = process.env.SOLANA_RPC_URL;
  process.env.SOLANA_RPC_URL = "https://rpc.example/?api-key=private-secret";
  global.fetch = async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    return Response.json({ jsonrpc: "2.0", id: request.id, error: { code: -32601, message: "Method unavailable" } });
  };
  try {
    const token = await signToken({ kind: "session", wallet, origin: "https://treasury.example", expires: Date.now() + 60_000, membership: { eligible: true, wallet, grapeDepositRaw: "1", vinePointsRaw: "1", vineSeasons: [1], currentSeason: 1, checkedAt: Date.now() } });
    const response = await POST(new NextRequest("https://treasury.example/api/rewards/governance", { method: "POST", headers: { origin: "https://treasury.example", cookie: `grape_ops_session=${token}` }, body: JSON.stringify({ action: "source", program: "grip" }) }));
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.stage, "Resolving treasury");
    assert.ok(!body.error.includes("Membership verification"));
    assert.ok(!JSON.stringify(body).includes("private-secret"));
    const transport = await governanceFailure(new Error("fetch failed https://rpc.example/?api-key=private-secret"), "Building transaction").json();
    assert.ok(!JSON.stringify(transport).includes("private-secret"));
  } finally {
    global.fetch = original;
    if (oldRpc === undefined) delete process.env.SOLANA_RPC_URL; else process.env.SOLANA_RPC_URL = oldRpc;
  }
});
