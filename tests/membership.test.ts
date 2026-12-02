import { test } from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import {
  ChainAccount,
  GRAPE_MINT,
  GRAPE_REALM,
  GOVERNANCE_PROGRAM,
  VINE_PROGRAM,
  decodeGrapeDeposit,
  decodeVineConfig,
  decodeVineReputation,
  discriminator,
  membershipAddresses,
  reputationAddress,
  checkMembership,
} from "../lib/membership";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
const chain = (owner: string, bytes: Uint8Array): ChainAccount => ({
  owner,
  data: [Buffer.from(bytes).toString("base64"), "base64"],
});
function tor(amount: bigint, owner = wallet) {
  const b = new Uint8Array(156);
  b[0] = 2;
  b.set(bs58.decode(GRAPE_REALM), 1);
  b.set(bs58.decode(GRAPE_MINT), 33);
  b.set(bs58.decode(owner), 65);
  new DataView(b.buffer).setBigUint64(97, amount, true);
  return chain(GOVERNANCE_PROGRAM, b);
}
async function cfg() {
  const b = new Uint8Array(113);
  b.set(await discriminator("ReputationConfig"));
  b[8] = 1;
  b.set(bs58.decode(GRAPE_REALM), 9);
  new DataView(b.buffer).setUint16(105, 4, true);
  return chain(VINE_PROGRAM, b);
}
async function rep(season: number, points: bigint) {
  const b = new Uint8Array(64);
  b.set(await discriminator("Reputation"));
  b[8] = 1;
  b.set(bs58.decode(wallet), 9);
  new DataView(b.buffer).setUint16(41, season, true);
  new DataView(b.buffer).setBigUint64(43, points, true);
  return chain(VINE_PROGRAM, b);
}
function realm() {
  const b = new Uint8Array(141);
  b[0] = 1;
  b.set(bs58.decode(GRAPE_MINT), 1);
  return chain(GOVERNANCE_PROGRAM, b);
}
test("deposit decoder checks program, wallet, mint, realm, record type, length, and exact u64", () => {
  assert.equal(
    decodeGrapeDeposit(tor(9007199254740993n), wallet),
    9007199254740993n,
  );
  assert.equal(decodeGrapeDeposit(null, wallet), 0n);
  assert.throws(() =>
    decodeGrapeDeposit({ ...tor(1n), owner: VINE_PROGRAM }, wallet),
  );
  assert.throws(() => decodeGrapeDeposit(tor(1n, GRAPE_REALM), wallet));
  for (const offset of [0, 1, 33]) {
    const account = tor(1n);
    const b = Buffer.from(account.data[0], "base64");
    b[offset] = 99;
    assert.throws(() =>
      decodeGrapeDeposit(chain(GOVERNANCE_PROGRAM, b), wallet),
    );
  }
  assert.throws(() =>
    decodeGrapeDeposit(chain(GOVERNANCE_PROGRAM, new Uint8Array(100)), wallet),
  );
});
test("Vine decoders require expected program, discriminator, wallet and DAO config", async () => {
  assert.equal(await decodeVineConfig(await cfg()), 4);
  assert.deepEqual(await decodeVineReputation(await rep(2, 7n), wallet), {
    season: 2,
    points: 7n,
  });
  await assert.rejects(decodeVineConfig(null));
  await assert.rejects(
    decodeVineConfig({ ...(await cfg()), owner: GOVERNANCE_PROGRAM }),
  );
  await assert.rejects(decodeVineReputation(await rep(2, 7n), GRAPE_REALM));
  const b = Buffer.from((await cfg()).data[0], "base64");
  b[0] ^= 1;
  await assert.rejects(decodeVineConfig(chain(VINE_PROGRAM, b)));
});
test("canonical Grape Vine config PDA matches the live configuration", async () => {
  assert.equal(
    (await membershipAddresses(wallet)).config,
    "GuAZb8aERE1RPGnbCx5esxrwJFgsBxPtwWX5wRs4VwHC",
  );
});
test("both records are required; historical Vine qualifies and wrong-season records fail closed", async () => {
  const original = global.fetch;
  let deposited = 1n;
  let points = 9n;
  let wrongSeason = false;
  global.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    if (body.params[0][0] === GRAPE_REALM)
      return Response.json({
        result: { value: [realm(), tor(deposited), await cfg()] },
      });
    return Response.json({
      result: {
        value: [null, null, null, await rep(wrongSeason ? 2 : 1, points)],
      },
    });
  };
  try {
    let m = await checkMembership(wallet, "https://rpc.example.com");
    assert.equal(m.eligible, true);
    assert.deepEqual(m.vineSeasons, [1]);
    assert.equal(m.currentSeason, 4);
    deposited = 0n;
    assert.equal(
      (await checkMembership(wallet, "https://rpc.example.com")).eligible,
      false,
    );
    deposited = 1n;
    points = 0n;
    assert.equal(
      (await checkMembership(wallet, "https://rpc.example.com")).eligible,
      false,
    );
    points = 9n;
    wrongSeason = true;
    await assert.rejects(checkMembership(wallet, "https://rpc.example.com"));
  } finally {
    global.fetch = original;
  }
});
test("RPC failures never become eligibility approval", async () => {
  const original = global.fetch;
  global.fetch = async () =>
    Response.json({ error: { message: "unavailable" } });
  try {
    await assert.rejects(checkMembership(wallet, "https://rpc.example.com"));
  } finally {
    global.fetch = original;
  }
});
