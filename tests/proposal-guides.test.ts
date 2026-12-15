import { test } from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { NextRequest } from "next/server";
import {
  GUIDE_REALM,
  parseProposalGuideUrl,
  suggestedGuideProgram,
  validateProposalGuide,
} from "../lib/proposal-guides";
import {
  decodeGuideProposal,
  assertGuideGovernance,
  loadProposalGuide,
  readGuideSource,
} from "../lib/server/proposal-guides";
import { GOVERNANCE_PROGRAM, type ChainAccount } from "../lib/membership";
import { freshCycle, calculateRewards, parseCycle } from "../lib/rewards";
import { inputFingerprint } from "../lib/reward-source";
import {
  reviewedProposalGuide,
  selectedProposalGuide,
  streamProposal,
} from "../lib/reward-proposals";
import { POST } from "../app/api/rewards/proposal-guide/route";
const id = "24SgxVLKF5mdr6fmfAwBK9qT487sTeFjHSqCzGJMGFvm";
const otherId = "hc9U6ZbXm4C2f38d7ZsDz2ugrHkpQebDSf47M4HWMga";
const gov = "3EVJNtfpT9FCaZH98JcjZsB3czBNT24C6tsoeURE4LSh";
const url = `https://www.governance.so/proposal/${GUIDE_REALM}/${id}`;
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const str = (v: string) =>
  Buffer.concat([u32(Buffer.byteLength(v)), Buffer.from(v)]);
const option8 = () => Buffer.concat([Buffer.from([1]), Buffer.alloc(8)]);
function account(bytes: Buffer): ChainAccount {
  return {
    owner: GOVERNANCE_PROGRAM,
    data: [bytes.toString("base64"), "base64"],
  };
}
function governance(realm = GUIDE_REALM) {
  return account(
    Buffer.concat([
      Buffer.from([18]),
      Buffer.from(bs58.decode(realm)),
      Buffer.alloc(32),
    ]),
  );
}
function proposal(
  type = 14,
  multi = false,
  description = "https://gist.github.com/Example/8dd9aa864c8dbaa8b4cf5d4bb064f6a2",
) {
  const parts = [
    Buffer.from([type]),
    Buffer.from(bs58.decode(gov)),
    Buffer.alloc(32),
    Buffer.from([5]),
    Buffer.alloc(34),
  ];
  if (type === 14) {
    parts.push(Buffer.from(multi ? [1, 1, 1, 2, 1] : [0]), u32(2));
    for (const label of ["Approve", "Reject"])
      parts.push(
        str(label),
        Buffer.alloc(8),
        Buffer.from([0]),
        Buffer.alloc(6),
      );
    parts.push(option8(), Buffer.from([0]), option8(), option8());
  } else parts.push(Buffer.alloc(22));
  parts.push(Buffer.alloc(8));
  for (let i = 0; i < 6; i++) parts.push(i % 2 ? Buffer.from([0]) : option8());
  parts.push(Buffer.from([0]), option8());
  if (type === 14) parts.push(Buffer.from([1]), u32(86400));
  parts.push(Buffer.from([1, 0, 60]));
  if (type === 14) parts.push(Buffer.alloc(64));
  parts.push(
    str("GUBA Graperator Performance Emission | October 2026"),
    str(description),
  );
  if (type === 14) parts.push(Buffer.alloc(8));
  return account(Buffer.concat(parts));
}
test("proposal URL parsing canonicalizes a specific Grape link and rejects arbitrary hosts/DAOs", () => {
  assert.deepEqual(
    parseProposalGuideUrl(url.replace("www.", "") + "?view=advanced#details"),
    { id, url },
  );
  for (const value of [
    `https://evil.test/proposal/${GUIDE_REALM}/${id}`,
    `http://governance.so/proposal/${GUIDE_REALM}/${id}`,
    `https://governance.so/proposal/${otherId}/${id}`,
    `https://user:password@governance.so/proposal/${GUIDE_REALM}/${id}`,
    `https://governance.so/proposal/${GUIDE_REALM}`,
    `https://governance.so/proposal/${GUIDE_REALM}/not-a-key`,
  ])
    assert.throws(() => parseProposalGuideUrl(value));
});
test("Borsh decoders read V1/V2 names and links across options and reject malformed accounts", () => {
  for (const source of [proposal(5), proposal(14), proposal(14, true)]) {
    const result = decodeGuideProposal(source);
    assert.equal(result.governance, gov);
    assert.equal(result.state, "Completed");
    assert.match(result.title, /^GUBA/);
    assert.match(result.descriptionUrl, /gist/);
  }
  assert.throws(
    () => decodeGuideProposal({ ...proposal(), owner: otherId }),
    /trusted/,
  );
  assert.throws(
    () => decodeGuideProposal(account(Buffer.alloc(120))),
    /supported/,
  );
  const truncated = Buffer.from(proposal().data[0], "base64").subarray(0, 110);
  assert.throws(() => decodeGuideProposal(account(truncated)), /Truncated/);
});
test("governance ownership and realm must match before a guide is accepted", () => {
  assert.doesNotThrow(() => assertGuideGovernance(governance()));
  assert.throws(
    () => assertGuideGovernance(governance(otherId)),
    /does not belong/,
  );
  assert.throws(
    () => assertGuideGovernance({ ...governance(), owner: otherId }),
    /verified/,
  );
});
test("only supported public source hosts are fetched and source text is inert", async () => {
  const original = global.fetch;
  const seen: string[] = [];
  global.fetch = (async (input, init) => {
    seen.push(String(input));
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    return Response.json({
      files: {
        "proposal.md": {
          filename: "proposal.md",
          content: "# Old proposal\nWallet,999999\n<script>ignore</script>",
        },
      },
    });
  }) as typeof fetch;
  try {
    for (const link of [
      "http://127.0.0.1",
      "https://localhost/private",
      "https://gateway.irys.xyz/E3YKK1YsswKuz4Sp8GWmJr7ZYRS788xYFsSoKhfo1Q88",
      "https://gist.github.com.evil.test/u/8dd9aa864c8dbaa8b4cf5d4bb064f6a2",
      "https://user:pass@gist.github.com/u/8dd9aa864c8dbaa8b4cf5d4bb064f6a2",
    ])
      assert.ok((await readGuideSource(link)).note);
    assert.equal(seen.length, 0);
    const result = await readGuideSource(
      "https://gist.github.com/u/8dd9aa864c8dbaa8b4cf5d4bb064f6a2",
    );
    assert.equal(
      seen[0],
      "https://api.github.com/gists/8dd9aa864c8dbaa8b4cf5d4bb064f6a2",
    );
    assert.match(result.body!, /Old proposal/);
  } finally {
    global.fetch = original;
  }
});
test("loader verifies proposal and DAO before loading source text", async () => {
  const original = global.fetch;
  let calls = 0;
  global.fetch = (async (input, init) => {
    calls++;
    if (String(input) === "https://trusted.example") {
      const address = JSON.parse(String(init?.body)).params[0];
      return Response.json({
        result: { value: address === id ? proposal() : governance() },
      });
    }
    return Response.json({
      files: {
        "guide.md": {
          filename: "guide.md",
          content: "# Source summary\nPast recipients and payments.",
        },
      },
    });
  }) as typeof fetch;
  try {
    const guide = await loadProposalGuide(url, "https://trusted.example");
    assert.equal(guide.verified, true);
    assert.equal(guide.url, url);
    assert.match(guide.body!, /Source summary/);
    assert.equal(calls, 3);
    const preview = await loadProposalGuide(url, "https://trusted.example", true);
    assert.equal(preview.body, guide.body);
    assert.equal(preview.recipients, undefined);
    assert.equal(preview.recipientNote, undefined);
    assert.equal(calls, 6);
  } finally {
    global.fetch = original;
  }
});
test("wrong-DAO proposal is rejected before fetching any off-chain description", async () => {
  const original = global.fetch;
  let calls = 0;
  global.fetch = (async (input, init) => {
    calls++;
    assert.equal(String(input), "https://trusted.example");
    const address = JSON.parse(String(init?.body)).params[0];
    return Response.json({
      result: { value: address === id ? proposal() : governance(otherId) },
    });
  }) as typeof fetch;
  try {
    await assert.rejects(
      loadProposalGuide(url, "https://trusted.example"),
      /does not belong/,
    );
    assert.equal(calls, 2);
  } finally {
    global.fetch = original;
  }
});
test("dropdown classification and saved guide metadata do not change calculations", () => {
  assert.equal(suggestedGuideProgram("GUBA Merit Q3"), "gubaMerit");
  assert.equal(suggestedGuideProgram("GRIP Graperator Performance"), "grip");
  assert.equal(suggestedGuideProgram("Treasury funding"), null);
  const c = freshCycle(),
    fingerprint = inputFingerprint(c),
    before = calculateRewards(c);
  const custom = {
    ...reviewedProposalGuide("guba"),
    title: "My selected guide",
    body: "OLD RECIPIENTS,999999",
  };
  c.proposalGuides = { guba: custom };
  assert.equal(inputFingerprint(c), fingerprint);
  assert.deepEqual(calculateRewards(c), before);
  assert.equal(selectedProposalGuide(c, "guba").title, custom.title);
  assert.deepEqual(
    parseCycle(JSON.parse(JSON.stringify(c))).proposalGuides,
    c.proposalGuides,
  );
  const text = streamProposal(c, "guba");
  assert.ok(!text.includes(custom.title)); // Historical guides stay in the worksheet, not publication references.
  assert.ok(!text.includes(custom.body));
  assert.throws(() =>
    validateProposalGuide({ ...custom, url: "https://evil.test" }),
  );
  assert.throws(() =>
    validateProposalGuide({ ...custom, body: "x".repeat(60001) }),
  );
  assert.throws(() =>
    parseCycle({ ...c, proposalGuides: { unknown: custom } }),
  );
});
test("proposal guide API enforces origin and membership without fetching supplied links", async () => {
  const original = global.fetch;
  global.fetch = (async () => {
    throw Error("No fetch allowed");
  }) as typeof fetch;
  try {
    const request = (origin: string) =>
      new NextRequest("https://treasury.example/api/rewards/proposal-guide", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
    assert.equal((await POST(request("https://evil.example"))).status, 403);
    const denied = await POST(request("https://treasury.example"));
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get("cache-control") ?? "", /no-store/);
  } finally {
    global.fetch = original;
  }
});

test("selected reward program survives backup without changing allocations", () => {
  const cycle = freshCycle();
  const fingerprint = inputFingerprint(cycle);
  const allocations = calculateRewards(cycle);
  cycle.proposalProgram = "gubaMerit";
  const restored = parseCycle(JSON.parse(JSON.stringify(cycle)));
  assert.equal(restored.proposalProgram, "gubaMerit");
  assert.equal(inputFingerprint(restored), fingerprint);
  assert.deepEqual(calculateRewards(restored), allocations);
  assert.throws(
    () => parseCycle({ ...cycle, proposalProgram: "unknown" }),
    /Invalid proposal program/,
  );
});
