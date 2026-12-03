import { test } from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import {
  decodeGuideInstructions,
  loadGuideRecipients,
} from "../lib/server/proposal-recipients";
import { GOVERNANCE_PROGRAM, type ChainAccount } from "../lib/membership";
import { GUIDE_REALM } from "../lib/proposal-guides";
const token = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const proposal = "hc9U6ZbXm4C2f38d7ZsDz2ugrHkpQebDSf47M4HWMga";
const mint = "8upjSpvjcdpuzhfR1zriwg5NXkwDruejqNE9WNbPRtyA";
const pub = (key: string) => Buffer.from(bs58.decode(key));
const n = (value: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(value);
  return b;
};
function account(data: Buffer, owner = GOVERNANCE_PROGRAM): ChainAccount {
  return { owner, data: [data.toString("base64"), "base64"] };
}
function transaction(legacy = false) {
  const amount = Buffer.alloc(9);
  amount[0] = 1;
  amount.writeBigUInt64LE(123456789012345n, 1);
  const keys = [GUIDE_REALM, GUIDE_REALM, mint, proposal];
  return account(
    Buffer.concat([
      Buffer.from([legacy ? 8 : 13]),
      pub(proposal),
      ...(legacy ? [] : [Buffer.from([0])]),
      Buffer.alloc(6),
      ...(legacy ? [] : [n(1)]),
      pub(GOVERNANCE_PROGRAM),
      n(keys.length),
      ...keys.map((k) => Buffer.concat([pub(k), Buffer.from([0, 1])])),
      n(amount.length),
      amount,
    ]),
  );
}
test("V1 and V2 proposal instructions retain exact amounts and reject wrong references", () => {
  for (const legacy of [false, true]) {
    const result = decodeGuideInstructions(transaction(legacy), proposal);
    assert.equal(result.length, 1);
    assert.equal(result[0].data.readBigUInt64LE(1), 123456789012345n);
    assert.equal(result[0].accounts[3], proposal);
  }
  assert.throws(
    () => decodeGuideInstructions(transaction(), GUIDE_REALM),
    /reference/,
  );
  assert.throws(
    () => decodeGuideInstructions({ ...transaction(), owner: token }, proposal),
    /owner/,
  );
  assert.throws(
    () => decodeGuideInstructions(account(Buffer.from([13])), proposal),
    /Truncated/,
  );
});
test("GRAPE deposits expose beneficiary wallet and precise mint amount", async () => {
  const original = global.fetch;
  let calls = 0;
  global.fetch = (async () => {
    calls++;
    if (calls === 1)
      return Response.json({ result: { value: [transaction()] } });
    if (calls === 2) {
      const b = Buffer.alloc(165);
      pub(mint).copy(b);
      return Response.json({ result: { value: [account(b, token)] } });
    }
    const b = Buffer.alloc(82);
    b[44] = 6;
    return Response.json({ result: { value: [account(b, token)] } });
  }) as typeof fetch;
  try {
    const result = await loadGuideRecipients(
      "https://trusted.example",
      proposal,
      [1],
    );
    assert.deepEqual(result.recipients, [
      {
        wallet: proposal,
        mint,
        amount: "123456789.012345",
        option: 0,
        delivery: "Governance deposit",
      },
    ]);
    assert.equal(calls, 3);
  } finally {
    global.fetch = original;
  }
});
