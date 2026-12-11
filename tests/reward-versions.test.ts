import { test } from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { NextRequest } from "next/server";
import { freshCycle, parseCycle, calculateRewards } from "../lib/rewards";
import {
  canonical,
  createRewardVersion,
  verifyRewardVersion,
  restoreRewardVersion,
  compareVersionCycles,
  versionCycle,
  sha256,
  versionMessage,
} from "../lib/reward-versions";
import {
  archiveId,
  fetchRewardArchive,
  findRewardArchives,
} from "../lib/server/reward-archives";
import {
  archiveQuote,
  publishRewardArchive,
  archiveProposal,
} from "../lib/reward-archive-upload";
import { GET, POST } from "../app/api/rewards/versions/route";
async function fixture() {
  const pair = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  const author = bs58.encode(
    new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
  );
  const sign = async (message: Uint8Array) =>
    new Uint8Array(
      await crypto.subtle.sign(
        "Ed25519",
        pair.privateKey,
        Uint8Array.from(message),
      ),
    );
  const cycle = freshCycle();
  cycle.period = "December 2026";
  cycle.policyConfirmed = true;
  cycle.performance = { grape: 100, usdc: 50, sol: 1 };
  cycle.members = [{ id: "alex", name: "Alex", wallet: author }];
  cycle.categories = [
    {
      id: "work",
      name: "Work",
      track: "performance",
      ratio: 1,
      singleCap: 1,
      multiCap: 1,
    },
  ];
  cycle.contributions = [
    {
      id: "row",
      member: "alex",
      category: "work",
      level: 66,
      evidence: "Delivered work reviewed on DAO call.",
      reviewed: true,
    },
  ];
  return { cycle, author, sign };
}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
test("signed versions capture exact reviewed batches and restore into a new review draft", async () => {
  const { cycle, author, sign } = await fixture();
  const version = await createRewardVersion(cycle, author, "frozen", sign);
  assert.equal(version.files["grape-batch.csv"], `${author},66`);
  assert.equal(version.manifest.revision, 1);
  assert.equal(version.manifest.parent, null);
  assert.equal((await verifyRewardVersion(clone(version))).hash, version.hash);
  const restored = await restoreRewardVersion(version, "a".repeat(43));
  assert.equal(restored.policyConfirmed, false);
  assert.equal(restored.versionLineage?.hash, version.hash);
  assert.equal(restored.versionLineage?.arweaveId, "a".repeat(43));
  assert.deepEqual(calculateRewards(restored), calculateRewards(cycle));
  assert.doesNotThrow(() => parseCycle(restored));
  const next = await createRewardVersion(restored, author, "draft", sign);
  assert.equal(next.manifest.revision, 2);
  assert.equal(next.manifest.parent?.hash, version.hash);
  assert.equal(next.manifest.cycleId, version.manifest.cycleId);
  assert.equal(Object.keys(next.files).length, 2);
});
test("file tampering, manifest tampering, fake signatures and mismatched generated outputs are rejected", async () => {
  const { cycle, author, sign } = await fixture();
  const version = await createRewardVersion(cycle, author, "frozen", sign);
  const damaged = clone(version);
  damaged.files["grape-batch.csv"] = "attacker,999";
  await assert.rejects(verifyRewardVersion(damaged), /integrity/);
  const manifest = clone(version);
  manifest.manifest.author = cycle.members[0].wallet
    .split("")
    .reverse()
    .join("");
  await assert.rejects(verifyRewardVersion(manifest));
  const signature = clone(version);
  signature.signature = bs58.encode(new Uint8Array(64));
  await assert.rejects(verifyRewardVersion(signature), /signature/);
  const forged = clone(version);
  forged.files["proposal.md"] = "A different proposal";
  const file = forged.manifest.files.find((f) => f.path === "proposal.md")!;
  file.sha256 = await sha256(forged.files["proposal.md"]);
  file.bytes = new TextEncoder().encode(forged.files["proposal.md"]).length;
  forged.hash = await sha256(canonical(forged.manifest));
  forged.signature = bs58.encode(await sign(versionMessage(forged.hash)));
  await assert.rejects(
    verifyRewardVersion(forged),
    /does not match reward inputs/,
  );
});
test("freezing requires complete review while drafts remain saveable and comparisons include payout inputs", async () => {
  const { cycle, author, sign } = await fixture();
  cycle.policyConfirmed = false;
  await assert.rejects(
    createRewardVersion(cycle, author, "frozen", sign),
    /Complete/,
  );
  await createRewardVersion(cycle, author, "draft", sign);
  const next = clone(cycle);
  next.contributions[0].level = 33;
  next.members[0].wallet = "11111111111111111111111111111111";
  next.performance.grape = 200;
  const diff = compareVersionCycles(cycle, next);
  assert.ok(
    diff.some(
      (d) =>
        d.path === "contributions.row.level" &&
        d.before === "66" &&
        d.after === "33",
    ),
  );
  assert.ok(diff.some((d) => d.path === "members.alex.wallet"));
  assert.ok(diff.some((d) => d.path === "performance.grape"));
  next.members.reverse();
  assert.equal(compareVersionCycles(cycle, cycle).length, 0);
});
test("published cycle excludes automatic import citations but retains saved payout calculation inputs", async () => {
  const { cycle, author, sign } = await fixture();
  const source = "https://docs.google.com/spreadsheets/d/source/edit";
  const { inputFingerprint } = await import("../lib/reward-source");
  cycle.sheetImport = {
    source,
    profile: "GRIPv3",
    mode: "snapshot",
    fingerprint: inputFingerprint(cycle),
    importedAt: new Date().toISOString(),
    allocations: [
      {
        member: "alex",
        performance: { grape: 10, usdc: 2, sol: 0.1 },
        merit: { grape: 0, usdc: 0, sol: 0 },
      },
    ],
    totals: {
      performance: { grape: 10, usdc: 2, sol: 0.1 },
      merit: { grape: 0, usdc: 0, sol: 0 },
    },
    warnings: ["private source note"],
    blockers: [],
    sheets: ["SCORE"],
  };
  cycle.contributions[0].evidence = `${source} — SCORE, row 6: Work, LEVEL 2 (66%).\nCall work note.`;
  const saved = versionCycle(cycle);
  assert.equal(saved.contributions[0].evidence, "Call work note.");
  assert.ok(!canonical(saved).includes(source));
  assert.ok(!canonical(saved).includes("private source note"));
  assert.deepEqual(
    calculateRewards(saved).members,
    calculateRewards(cycle).members,
  );
  assert.deepEqual(
    calculateRewards(saved).allocated,
    calculateRewards(cycle).allocated,
  );
  const version = await createRewardVersion(cycle, author, "frozen", sign);
  const restored = await restoreRewardVersion(JSON.parse(canonical(version)));
  assert.deepEqual(
    calculateRewards(restored).allocated,
    calculateRewards(cycle).allocated,
  );
  assert.equal((await verifyRewardVersion(version)).manifest.stage, "frozen");
  assert.ok(cycle.contributions[0].evidence.includes(source));
});
test("gateway retrieval verifies signed content, restricts URLs, and shared lookup uses DAO tags", async () => {
  const { cycle, author, sign } = await fixture();
  const version = await createRewardVersion(cycle, author, "frozen", sign);
  const original = global.fetch;
  global.fetch = (async (input, init) => {
    if (String(input).endsWith("/graphql")) {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.variables.tags[0].name, "App-Name");
      return Response.json({
        data: {
          transactions: {
            edges: [
              {
                node: {
                  id: "a".repeat(43),
                  tags: [{ name: "Revision", value: "1" }],
                  block: { height: 1 },
                },
              },
            ],
          },
        },
      });
    }
    assert.equal(String(input), `https://arweave.net/${"a".repeat(43)}`);
    return Response.json(version);
  }) as typeof fetch;
  try {
    assert.equal(
      (await fetchRewardArchive("a".repeat(43))).version!.hash,
      version.hash,
    );
    assert.equal((await findRewardArchives())[0].revision, "1");
    assert.equal(
      archiveId(`https://arweave.net/${"a".repeat(43)}`),
      "a".repeat(43),
    );
    assert.throws(() => archiveId("http://localhost/private"));
    await assert.rejects(findRewardArchives("../../private"));
  } finally {
    global.fetch = original;
  }
});
test("permanent publication quotes both files and retains first upload receipt on partial failure", async () => {
  const { cycle, author, sign } = await fixture();
  const version = await createRewardVersion(cycle, author, "frozen", sign);
  const { TurboUpload } = await import("@ardrive/turbo-upload/web");
  const original = TurboUpload.production;
  let uploads = 0;
  const receipts: unknown[] = [];
  TurboUpload.production = (() => ({
    getDataItemSize: ({ data }: { data: string }) => data.length,
    getUploadCost: async () => ({ winc: "7" }),
    upload: async () => {
      uploads++;
      if (uploads === 2) throw Error("Temporary failure");
      return { id: "a".repeat(43) };
    },
  })) as unknown as typeof TurboUpload.production;
  try {
    assert.equal((await archiveQuote(version, author, sign)).winc, "14");
    await assert.rejects(
      publishRewardArchive(version, author, sign, (r) => receipts.push(r)),
      /Temporary failure/,
    );
    assert.equal(receipts.length, 1);
    assert.equal(
      (receipts[0] as { archiveId: string }).archiveId,
      "a".repeat(43),
    );
    const result = await publishRewardArchive(
      version,
      author,
      sign,
      (r) => receipts.push(r),
      receipts[0] as never,
    );
    assert.equal(uploads, 3);
    assert.equal(result.proposalId, "a".repeat(43));
    assert.ok(
      archiveProposal(version, "a".repeat(43)).startsWith(
        version.files["proposal.md"],
      ),
    );
    assert.ok(archiveProposal(version, "a".repeat(43)).includes(version.hash));
  } finally {
    TurboUpload.production = original;
  }
});
test("archive API rejects unauthorized or cross-origin loads without contacting external services", async () => {
  const original = global.fetch;
  global.fetch = (async () => {
    throw Error("No fetch allowed");
  }) as typeof fetch;
  try {
    const origin = "https://treasury.example";
    assert.equal(
      (await GET(new NextRequest(`${origin}/api/rewards/versions`))).status,
      401,
    );
    assert.equal(
      (
        await POST(
          new NextRequest(`${origin}/api/rewards/versions`, {
            method: "POST",
            headers: { origin: "https://evil.example" },
          }),
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await POST(
          new NextRequest(`${origin}/api/rewards/versions`, {
            method: "POST",
            headers: { origin },
          }),
        )
      ).status,
      401,
    );
  } finally {
    global.fetch = original;
  }
});

test("connected Solana message signer produces a verifiable Arweave data item without raw keys", async () => {
  const { author, sign } = await fixture();
  const { TurboUpload } = await import("@ardrive/turbo-upload/web");
  const client = TurboUpload.production({
    signer: { publicKey: author, signMessage: sign },
    retry: false,
    fetch: async () => {
      throw Error("No network allowed");
    },
  });
  const item = await client.signAsync({
    data: "signed reward snapshot",
    tags: [{ name: "Content-Type", value: "application/json" }],
  });
  assert.match(item.idB64Url, /^[\w-]{43}$/);
  assert.equal(await client.verify(item.binary), true);
  const corrupted = Uint8Array.from(item.binary);
  corrupted[corrupted.length - 1] ^= 1;
  assert.equal(await client.verify(corrupted), false);
});

test("encrypted archives hide snapshot contents and recover with a separate random key", async () => {
  const { encryptRewardVersion, decryptRewardVersion } =
    await import("../lib/reward-encryption");
  const { cycle, author, sign } = await fixture();
  cycle.calls = [
    {
      id: "call",
      date: "2026-12-03",
      title: "Private DAO discussion",
      notes: "Private reviewer notes",
      attendees: ["alex"],
    },
  ];
  const version = await createRewardVersion(cycle, author, "draft", sign);
  const first = await encryptRewardVersion(version),
    second = await encryptRewardVersion(version);
  assert.notEqual(first.recoveryKey, second.recoveryKey);
  assert.notEqual(first.envelope.iv, second.envelope.iv);
  assert.notEqual(first.envelope.ciphertext, second.envelope.ciphertext);
  assert.deepEqual(Object.keys(first.envelope).sort(), [
    "algorithm",
    "ciphertext",
    "format",
    "iv",
    "schema",
  ]);
  const stored = canonical(first.envelope);
  for (const secret of [
    author,
    version.hash,
    cycle.calls[0].notes,
    "Alex",
    first.recoveryKey,
  ])
    assert.ok(!stored.includes(secret));
  assert.deepEqual(
    await decryptRewardVersion(JSON.parse(stored), first.recoveryKey),
    version,
  );
  await assert.rejects(
    decryptRewardVersion(first.envelope, second.recoveryKey),
    /wrong|modified/,
  );
  const modified = {
    ...first.envelope,
    ciphertext:
      (first.envelope.ciphertext[0] === "A" ? "B" : "A") +
      first.envelope.ciphertext.slice(1),
  };
  await assert.rejects(
    decryptRewardVersion(modified, first.recoveryKey),
    /wrong|modified/,
  );
  const iv = {
    ...first.envelope,
    iv: (first.envelope.iv[0] === "A" ? "B" : "A") + first.envelope.iv.slice(1),
  };
  await assert.rejects(
    decryptRewardVersion(iv, first.recoveryKey),
    /wrong|modified/,
  );
});
test("encrypted recovery validates author signature after decryption and rejects secret-bearing envelopes", async () => {
  const {
    encryptRewardVersion,
    decryptRewardVersion,
    validateEncryptedRewardVersion,
  } = await import("../lib/reward-encryption");
  const { cycle, author, sign } = await fixture();
  const version = await createRewardVersion(cycle, author, "draft", sign);
  const { envelope, recoveryKey } = await encryptRewardVersion(version);
  assert.throws(
    () => validateEncryptedRewardVersion({ ...envelope, recoveryKey }),
    /Invalid/,
  );
  assert.throws(
    () => validateEncryptedRewardVersion({ ...envelope, algorithm: "AES-CBC" }),
    /Invalid/,
  );
  assert.throws(
    () =>
      validateEncryptedRewardVersion({
        ...envelope,
        ciphertext: "A".repeat(4 * 1024 * 1024),
      }),
    /Invalid/,
  );
  const broken = clone(version);
  broken.signature = bs58.encode(new Uint8Array(64));
  const raw = Buffer.from(recoveryKey.split(".")[1], "base64url");
  const key = await crypto.subtle.importKey(
    "raw",
    raw,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      tagLength: 128,
      additionalData: new TextEncoder().encode(
        "grape-encrypted-reward-version:1:AES-256-GCM",
      ),
    },
    key,
    new TextEncoder().encode(canonical(broken)),
  );
  await assert.rejects(
    decryptRewardVersion(
      {
        ...envelope,
        iv: Buffer.from(iv).toString("base64url"),
        ciphertext: Buffer.from(ciphertext).toString("base64url"),
      },
      recoveryKey,
    ),
    /signature/,
  );
});
test("private publication uploads only ciphertext with no public proposal or identifying cycle tags", async () => {
  const { encryptRewardVersion } = await import("../lib/reward-encryption");
  const { encryptedArchiveQuote, publishEncryptedArchive } =
    await import("../lib/reward-archive-upload");
  const { cycle, author, sign } = await fixture();
  const version = await createRewardVersion(cycle, author, "draft", sign);
  const encrypted = await encryptRewardVersion(version);
  const { TurboUpload } = await import("@ardrive/turbo-upload/web");
  const original = TurboUpload.production;
  let uploads = 0,
    costs = 0;
  TurboUpload.production = (() => ({
    getDataItemSize: ({ data }: { data: string }) => data.length,
    getUploadCost: async () => {
      costs++;
      return { winc: "8" };
    },
    upload: async ({
      data,
      tags,
    }: {
      data: string;
      tags: { name: string; value: string }[];
    }) => {
      uploads++;
      assert.deepEqual(JSON.parse(data), encrypted.envelope);
      assert.ok(!data.includes(encrypted.recoveryKey));
      assert.ok(tags.some((t) => t.value === "encrypted-reward-version"));
      for (const name of [
        "Cycle-Id",
        "Revision",
        "Author-Wallet",
        "Version-Hash",
        "Realm",
      ])
        assert.ok(!tags.some((t) => t.name === name));
      return { id: "e".repeat(43) };
    },
  })) as unknown as typeof TurboUpload.production;
  try {
    assert.equal(
      (await encryptedArchiveQuote(encrypted.envelope, author, sign)).winc,
      "8",
    );
    assert.equal(costs, 1);
    assert.equal(
      await publishEncryptedArchive(encrypted.envelope, author, sign),
      "e".repeat(43),
    );
    assert.equal(uploads, 1);
  } finally {
    TurboUpload.production = original;
  }
});
test("gateway returns encrypted bytes without receiving a recovery key or decrypting server-side", async () => {
  const { encryptRewardVersion } = await import("../lib/reward-encryption");
  const { cycle, author, sign } = await fixture();
  const { envelope } = await encryptRewardVersion(
    await createRewardVersion(cycle, author, "draft", sign),
  );
  const original = global.fetch;
  let gatewayReads = 0;
  global.fetch = (async (input, init) => {
    gatewayReads++;
    assert.equal(init?.body, undefined);
    assert.equal(init?.redirect, "manual");
    if (gatewayReads === 1) {
      assert.equal(String(input), `https://arweave.net/${"e".repeat(43)}`);
      return new Response(null, { status: 302, headers: { location: `https://item.arweave.net/${"e".repeat(43)}` } });
    }
    assert.equal(String(input), `https://item.arweave.net/${"e".repeat(43)}`);
    return Response.json(envelope);
  }) as typeof fetch;
  try {
    const result = await fetchRewardArchive("e".repeat(43));
    assert.deepEqual(result.envelope, envelope);
    assert.equal(result.version, undefined);
    assert.equal(gatewayReads, 2);
  } finally {
    global.fetch = original;
  }
});

test("frozen versions and restored drafts retain the exact edited proposal text", async () => {
  const { proposalEditBasis, streamProposal } =
    await import("../lib/reward-proposals");
  const { cycle, author, sign } = await fixture();
  const text =
    streamProposal(cycle, "grip") +
    "\n\n## Correction\nDAO-approved wording before upload.";
  cycle.proposalTextEdits = {
    grip: { text, basis: proposalEditBasis(cycle, "grip") },
  };
  const version = await createRewardVersion(cycle, author, "frozen", sign);
  assert.equal(version.files["proposal.md"], text);
  const restored = await restoreRewardVersion(version);
  assert.equal(streamProposal(restored, "grip"), text);
  assert.equal((await verifyRewardVersion(version)).hash, version.hash);
});

test("encrypted upload quotes apply live free allowances, check credits and reject unfunded uploads before signing", async () => {
  const { encryptRewardVersion } = await import("../lib/reward-encryption");
  const { encryptedArchiveQuote, publishEncryptedArchive, archiveErrorMessage } = await import("../lib/reward-archive-upload");
  const { cycle, author, sign } = await fixture();
  const encrypted = await encryptRewardVersion(await createRewardVersion(cycle, author, "draft", sign), { compress: true });
  const { TurboUpload } = await import("@ardrive/turbo-upload/web");
  const original = TurboUpload.production;
  let remaining: number | null = 100000, balance = "0", uploads = 0, rejectPayment = false, size = 5000, quotaUnavailable = false;
  TurboUpload.production = (() => ({
    getDataItemSize: () => size,
    getUploadCost: async () => ({ winc: "123" }),
    getInfo: async () => ({ freeTier: { maxItemBytes: 10000 } }),
    getFreeQuota: async () => { if (quotaUnavailable) throw Error("Unavailable"); return { bytesRemaining: remaining }; },
    getBalance: async () => ({ effectiveBalance: balance }),
    upload: async () => { uploads++; if (rejectPayment) throw Object.assign(new Error("x402Version:1 raw payment challenge"), { status: 402 }); return { id: "f".repeat(43) }; },
  })) as unknown as typeof TurboUpload.production;
  try {
    const free = await encryptedArchiveQuote(encrypted.envelope, author, sign);
    assert.equal(free.freeEligible, true); assert.equal(free.winc, "0"); assert.equal(free.listPriceWinc, "123");
    remaining = null;
    assert.equal((await encryptedArchiveQuote(encrypted.envelope, author, sign)).freeEligible, true);
    quotaUnavailable = true;
    assert.equal((await encryptedArchiveQuote(encrypted.envelope, author, sign)).freeEligible, undefined);
    size = 20000;
    assert.equal((await encryptedArchiveQuote(encrypted.envelope, author, sign)).canUpload, false);
    size = 5000; quotaUnavailable = false;
    remaining = 0;
    const paid = await encryptedArchiveQuote(encrypted.envelope, author, sign);
    assert.equal(paid.canUpload, false); assert.equal(paid.winc, "123");
    await assert.rejects(publishEncryptedArchive(encrypted.envelope, author, sign), /payment required/);
    assert.equal(uploads, 0);
    balance = "123";
    assert.equal((await encryptedArchiveQuote(encrypted.envelope, author, sign)).canUpload, true);
    await assert.rejects(publishEncryptedArchive(encrypted.envelope, author, sign, "0"), /estimate increased/);
    assert.equal(uploads, 0);
    rejectPayment = true;
    try { await publishEncryptedArchive(encrypted.envelope, author, sign); assert.fail("must reject"); }
    catch (error) { const message = archiveErrorMessage(error); assert.match(message, /Turbo credits/); assert.ok(!message.includes("x402Version")); }
    assert.equal(uploads, 1);
  } finally { TurboUpload.production = original; }
});
