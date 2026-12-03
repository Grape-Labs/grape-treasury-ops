import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  PublicKey,
  Keypair,
  type ParsedTransactionWithMeta,
  type Connection,
} from "@solana/web3.js";
import bs58 from "bs58";
import { NextRequest } from "next/server";
import {
  awardsFromTransaction,
  attendanceRange,
  loadVineAttendance,
  vineConfig,
} from "../lib/server/vine-attendance";
import { VINE_PROGRAM } from "../lib/vine-attendance";
import { GRAPE_REALM } from "../lib/membership";
import { POST } from "../app/api/rewards/attendance/route";
const user = Keypair.generate().publicKey,
  rep = Keypair.generate().publicKey;
const discriminator = (name: string) =>
  createHash("sha256").update(name).digest().subarray(0, 8);
function award(amount = 1n, config = vineConfig) {
  const data = Buffer.alloc(16);
  discriminator("global:add_reputation").copy(data);
  data.writeBigUInt64LE(amount, 8);
  return {
    programId: new PublicKey(VINE_PROGRAM),
    accounts: [config, Keypair.generate().publicKey, user, rep],
    data: bs58.encode(data),
  };
}
function transaction(instructions: unknown[], inner: unknown[] = []) {
  return {
    slot: 123,
    blockTime: Date.parse("2026-12-03T12:00Z") / 1000,
    meta: { err: null, innerInstructions: [{ index: 0, instructions: inner }] },
    transaction: { message: { instructions } },
  } as unknown as ParsedTransactionWithMeta;
}
test("attendance comes from successful 1-point Grape awards, including CPI, not balances or other DAO awards", () => {
  const tx = transaction([award()]);
  assert.deepEqual(awardsFromTransaction(tx, "sig"), [
    {
      wallet: user.toBase58(),
      date: "2026-12-03",
      signature: "sig",
      slot: 123,
    },
  ]);
  assert.equal(
    awardsFromTransaction(transaction([], [award()]), "sig").length,
    1,
  );
  assert.equal(
    awardsFromTransaction(
      transaction([award(2n), award(1n, Keypair.generate().publicKey)]),
      "sig",
    ).length,
    0,
  );
  assert.equal(
    awardsFromTransaction(
      {
        ...tx,
        meta: {
          ...tx.meta!,
          err: { InstructionError: [0, "InvalidArgument"] },
        },
      },
      "sig",
    ).length,
    0,
  );
  assert.equal(
    awardsFromTransaction({ ...tx, blockTime: null }, "sig").length,
    0,
  );
  assert.equal(awardsFromTransaction(null, "sig").length, 0);
});
test("reset/set/undo and mixed non-1-point changes do not become attendance", () => {
  const reset = {
    programId: new PublicKey(VINE_PROGRAM),
    accounts: [vineConfig, Keypair.generate().publicKey, rep, user],
    data: bs58.encode(discriminator("global:reset_reputation")),
  };
  assert.equal(
    awardsFromTransaction(transaction([reset, award()]), "sig").length,
    0,
  );
  assert.equal(
    awardsFromTransaction(transaction([award(), award(5n)]), "sig").length,
    0,
  );
});
test("attendance ranges reject invalid calendar dates, reversed or excessive ranges", () => {
  assert.equal(
    attendanceRange("2026-12-03", "2026-12-03").end -
      attendanceRange("2026-12-03", "2026-12-03").start,
    86400,
  );
  for (const [from, to] of [
    ["2026-02-30", "2026-03-01"],
    ["2026-12-03", "2026-12-01"],
    ["2026-01-01", "2026-12-03"],
    ["x", "y"],
  ])
    assert.throws(() => attendanceRange(from, to));
});
test("bounded history reports missing records and continuation without claiming completeness", async () => {
  const data = Buffer.alloc(113);
  discriminator("account:ReputationConfig").copy(data);
  new PublicKey(GRAPE_REALM).toBuffer().copy(data, 9);
  let parsed = 0;
  const connection = {
    getAccountInfo: async () => ({ owner: new PublicKey(VINE_PROGRAM), data }),
    getSignaturesForAddress: async (
      address: PublicKey,
      options: { limit: number },
    ) => {
      assert.ok(address.equals(vineConfig));
      assert.equal(options.limit, 100);
      return Array.from({ length: 100 }, (_, i) => ({
        signature: `sig${i}`,
        blockTime: Date.parse("2026-12-03T12:00Z") / 1000,
        err: null,
      }));
    },
    getParsedTransaction: async () => {
      parsed++;
      return parsed === 1 ? null : transaction([award()]);
    },
  } as unknown as Connection;
  const result = await loadVineAttendance(
    connection,
    "2026-12-01",
    "2026-12-03",
  );
  assert.equal(result.complete, false);
  assert.equal(result.nextCursor, "sig99");
  assert.equal(result.unavailable, 1);
  assert.equal(result.awards.length, 99);
  await assert.rejects(
    loadVineAttendance(connection, "2026-12-01", "2026-12-03", "bad!"),
    /cursor/,
  );
});
test("attendance endpoint rejects cross-origin and anonymous reads", async () => {
  const url = "https://treasury.example/api/rewards/attendance";
  assert.equal(
    (
      await POST(
        new NextRequest(url, {
          method: "POST",
          headers: { origin: "https://other.example" },
        }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await POST(
        new NextRequest(url, {
          method: "POST",
          headers: { origin: "https://treasury.example" },
        }),
      )
    ).status,
    401,
  );
});
