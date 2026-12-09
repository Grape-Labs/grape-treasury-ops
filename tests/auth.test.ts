import { test } from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { NextRequest } from "next/server";
import {
  signToken,
  readToken,
  verifyMessage,
  issueChallenge,
  assertOrigin,
  privateResponse,
} from "../lib/server/auth";
import { GET as snapshot } from "../app/api/treasury-snapshot/route";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
process.env.TREASURY_AUTH_SECRET =
  "a-test-only-secret-with-at-least-32-characters";
test("signed sessions reject tampering, expiration, wrong origin, wrong kind, and unsigned tokens", async () => {
  const token = {
    kind: "session" as const,
    wallet,
    origin: "https://treasury.example",
    expires: Date.now() + 10000,
  };
  const signed = await signToken(token);
  assert.equal(
    (await readToken(signed, "session", token.origin)).wallet,
    wallet,
  );
  await assert.rejects(readToken(signed + "x", "session", token.origin));
  await assert.rejects(readToken(signed, "session", "https://evil.example"));
  await assert.rejects(readToken(signed, "challenge", token.origin));
  await assert.rejects(
    readToken(signed, "session", token.origin, token.expires),
  );
  await assert.rejects(readToken(undefined, "session", token.origin));
});
test("login challenges bind wallet, realm, origin and random nonce and expire after five minutes", async () => {
  const a = await issueChallenge(wallet, "https://treasury.example", 1000);
  const b = await issueChallenge(wallet, "https://treasury.example", 1000);
  assert.notEqual(a.nonce, b.nonce);
  assert.equal(a.expires, 301000);
  assert.ok(a.message.includes(wallet));
  assert.ok(a.message.includes("https://treasury.example"));
  assert.ok(a.message.includes("any season"));
  await assert.rejects(
    issueChallenge("not-a-wallet", "https://treasury.example"),
  );
});
test("Ed25519 login signature verifies only the exact signed message and wallet", async () => {
  const pair = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  const pub = bs58.encode(
    new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
  );
  const msg = "Grape Treasury OPS test login";
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      "Ed25519",
      pair.privateKey,
      new TextEncoder().encode(msg),
    ),
  );
  assert.equal(await verifyMessage(pub, msg, sig), true);
  assert.equal(await verifyMessage(pub, msg + " changed", sig), false);
  assert.equal(await verifyMessage(wallet, msg, sig), false);
  assert.equal(await verifyMessage(pub, msg, new Uint8Array(32)), false);
});
test("auth mutations reject cross-origin requests and protected responses cannot be cached", () => {
  const request = new NextRequest(
    "https://treasury.example/api/auth/challenge",
    { method: "POST", headers: { Origin: "https://evil.example" } },
  );
  assert.throws(() => assertOrigin(request));
  const response = privateResponse({ ok: true });
  assert.ok(response.headers.get("cache-control")?.includes("no-store"));
  assert.equal(response.headers.get("vary"), "Cookie");
});
test("snapshot endpoint rejects anonymous or forged sessions without returning data", async () => {
  for (const cookie of ["", "grape_ops_session=forged"]) {
    const response = await snapshot(
      new NextRequest("https://treasury.example/api/treasury-snapshot", {
        headers: { cookie },
      }),
    );
    assert.equal(response.status, 401);
    const body = await response.json();
    assert.ok(body.error);
    assert.ok(!body.snapshot);
  }
});

test("signed member login grants a protected session; withdrawal revokes API access; missing Vine is denied", async () => {
  const { POST: verify } = await import("../app/api/auth/verify/route");
  const { GET: session } = await import("../app/api/auth/session/route");
  const {
    GRAPE_REALM,
    GRAPE_MINT,
    GOVERNANCE_PROGRAM,
    VINE_PROGRAM,
    discriminator,
    membershipAddresses,
    reputationAddress,
  } = await import("../lib/membership");
  const pair = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  const member = bs58.encode(
    new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
  );
  const configAddress = (await membershipAddresses(member)).config;
  const reputation = await reputationAddress(configAddress, member, 1);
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
  new DataView(config.buffer).setUint16(105, 4, true);
  const deposit = new Uint8Array(156);
  deposit[0] = 2;
  deposit.set(bs58.decode(GRAPE_REALM), 1);
  deposit.set(bs58.decode(GRAPE_MINT), 33);
  deposit.set(bs58.decode(member), 65);
  new DataView(deposit.buffer).setBigUint64(97, 100n, true);
  const points = new Uint8Array(64);
  points.set(await discriminator("Reputation"));
  points[8] = 1;
  points.set(bs58.decode(member), 9);
  new DataView(points.buffer).setUint16(41, 1, true);
  new DataView(points.buffer).setBigUint64(43, 3n, true);
  const original = global.fetch;
  const oldRpc = process.env.SOLANA_RPC_URL;
  process.env.SOLANA_RPC_URL = "https://trusted.example";
  let hasVine = true;
  let unavailable = false;
  let failNext = false;
  let rpcReads = 0;
  global.fetch = async (url, init) => {
    rpcReads++;
    if (unavailable || failNext) { failNext = false; throw Error("Temporary RPC outage"); }
    assert.equal(url, "https://trusted.example");
    const body = JSON.parse(String(init?.body));
    return Response.json({
      result:
        body.params[0][0] === GRAPE_REALM
          ? {
              value: [
                chain(GOVERNANCE_PROGRAM, realm),
                chain(GOVERNANCE_PROGRAM, deposit),
                chain(VINE_PROGRAM, config),
              ],
            }
          : {
              value: [
                null,
                null,
                null,
                hasVine ? chain(VINE_PROGRAM, points) : null,
              ],
            },
    });
  };
  const login = async () => {
    const challenge = await issueChallenge(member, "https://treasury.example");
    const signedChallenge = await signToken(challenge);
    const signature = Buffer.from(
      await crypto.subtle.sign(
        "Ed25519",
        pair.privateKey,
        new TextEncoder().encode(challenge.message),
      ),
    ).toString("base64");
    return verify(
      new NextRequest("https://treasury.example/api/auth/verify", {
        method: "POST",
        headers: {
          origin: "https://treasury.example",
          cookie: `grape_ops_challenge=${signedChallenge}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ wallet: member, signature }),
      }),
    );
  };
  try {
    const response = await login();
    assert.equal(response.status, 200);
    assert.equal((await response.json()).membership.eligible, true);
    const cookie = response.cookies.get("grape_ops_session");
    assert.ok(cookie?.value);
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.secure, true);
    const memberRequest = (path: string) =>
      new NextRequest(`https://treasury.example${path}`, {
        headers: { cookie: `grape_ops_session=${cookie.value}` },
      });
    assert.equal(
      (await session(memberRequest("/api/auth/session"))).status,
      200,
    );
    const allowed = await snapshot(memberRequest("/api/treasury-snapshot"));
    assert.equal(allowed.status, 200);
    assert.ok(Object.keys((await allowed.json()).readings).length > 0);
    const { requireMembership } = await import("../lib/server/auth");
    const signedProof = await readToken(cookie.value, "session", "https://treasury.example");
    assert.equal(signedProof.membership?.wallet, member);
    unavailable = true;
    const readsBeforeCached = rpcReads;
    assert.equal((await requireMembership(memberRequest("/api/rewards/governance"), { maxAgeMs: 60_000 })).wallet, member);
    assert.equal(rpcReads, readsBeforeCached, "recent signed membership avoids repeating RPC for each signing step");
    const outage = await session(memberRequest("/api/auth/session"));
    assert.equal(outage.status, 503);
    assert.ok(!outage.cookies.get("grape_ops_session"), "outages must not clear the session cookie");
    const staleProof = await signToken({ ...signedProof, membership: { ...signedProof.membership!, checkedAt: Date.now() - 61_000 } });
    await assert.rejects(requireMembership(new NextRequest("https://treasury.example/api/rewards/governance", { headers: { cookie: `grape_ops_session=${staleProof}` } }), { maxAgeMs: 60_000 }));
    unavailable = false;
    failNext = true;
    const renewed = await session(memberRequest("/api/auth/session"));
    assert.equal(renewed.status, 200, "one failed RPC read is retried");
    assert.ok(renewed.cookies.get("grape_ops_session")?.value);
    assert.ok((await renewed.json()).expires >= signedProof.expires, "successful activity renews the session");
    new DataView(deposit.buffer).setBigUint64(97, 0n, true);
    assert.equal(
      (await snapshot(memberRequest("/api/treasury-snapshot"))).status,
      403,
    );
    new DataView(deposit.buffer).setBigUint64(97, 100n, true);
    hasVine = false;
    const denied = await login();
    assert.equal(denied.status, 403);
    assert.ok(!denied.cookies.get("grape_ops_session"));
  } finally {
    global.fetch = original;
    if (oldRpc === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = oldRpc;
  }
});

test("development origin uses browser Host instead of Next.js normalized hostname", async () => {
  const { requestOrigin } = await import("../lib/server/auth");
  const request = new NextRequest("http://localhost:3000/api/auth/challenge", {
    method: "POST",
    headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" },
  });
  assert.equal(requestOrigin(request), "http://127.0.0.1:3000");
  assert.doesNotThrow(() => assertOrigin(request));
});

test("original historical report endpoint is member protected", async () => {
  const { GET } = await import("../app/api/treasury-history/route");
  const response = await GET(
    new NextRequest("https://treasury.example/api/treasury-history"),
  );
  assert.equal(response.status, 401);
  assert.ok(!(await response.json()).legacyHistory);
});
