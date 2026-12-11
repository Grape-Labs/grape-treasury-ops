import { test } from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { freshCycle } from "../lib/rewards";
import { createRewardVersion, restoreRewardVersion, verifyRewardVersion, workingCycle } from "../lib/reward-versions";
import { encryptRewardVersion } from "../lib/reward-encryption";
import { checkpointLink, parseCheckpointLink, retainWorkingDraft, draftFingerprint, fetchSharedCheckpoint, readLocalDrafts } from "../lib/reward-collaboration";
import { startRewardMonth } from "../lib/reward-period";

async function fixture() {
  const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const author = bs58.encode(new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey)));
  const sign = async (data: Uint8Array) => new Uint8Array(await crypto.subtle.sign("Ed25519", keys.privateKey, Uint8Array.from(data)));
  const cycle = freshCycle(); cycle.period = "December 2026";
  cycle.proposalPeriods = { performance: "December 2026", merit: "Q4 2026" };
  cycle.members = [{ id: "alice", name: "Private member", wallet: author }];
  cycle.calls = [{ id: "call", date: "2026-12-10", title: "DAO call", attendees: ["alice"], notes: "Private review notes" }];
  cycle.proposalDocuments = { grip: { url: "https://gist.github.com/member/abcdef123", text: "Saved proposal edits" } };
  cycle.proposalRecords = { grip: { address: author, status: "draft", recordedAt: "2026-12-10T12:00:00Z" } };
  return { cycle, author, sign };
}

test("encrypted full checkpoints preserve worksheet edits, notes and proposal references, and never send the key to the server", async () => {
  const { cycle, author, sign } = await fixture();
  const version = await createRewardVersion(cycle, author, "draft", sign, "2026-12-11T12:00:00Z", { working: true, step: "proposal" });
  const encrypted = await encryptRewardVersion(version);
  assert.ok(!JSON.stringify(encrypted.envelope).includes("Private member"));
  const link = { id: "a".repeat(43), key: encrypted.recoveryKey, hash: version.hash };
  const url = checkpointLink("https://treasury.example/?old=private#previous", link);
  assert.equal(new URL(url).search, "");
  assert.ok(!new URL(url).pathname.includes(encrypted.recoveryKey));
  assert.deepEqual(parseCheckpointLink(url), link);
  assert.throws(() => parseCheckpointLink(`${url}&key=${link.key}`));
  let requests = 0;
  const fetcher = (async (input, init) => {
    requests++;
    assert.equal(input, "/api/rewards/versions");
    assert.deepEqual(JSON.parse(String(init?.body)), { id: link.id });
    assert.ok(!JSON.stringify(init).includes(link.key));
    return Response.json({ id: link.id, envelope: encrypted.envelope });
  }) as typeof fetch;
  const stages: string[] = [];
  const before = JSON.stringify(cycle);
  const loaded = await fetchSharedCheckpoint(parseCheckpointLink(url), fetcher, (stage) => stages.push(stage));
  assert.deepEqual(stages, ["Archive retrieval", "Decryption & author signature", "Shared-link hash", "Worksheet restoration"]);
  assert.equal(JSON.stringify(cycle), before);
  assert.equal(requests, 1);
  assert.equal(loaded.version.manifest.resumeStep, "proposal");
  assert.deepEqual(workingCycle(loaded.cycle), { ...workingCycle(cycle), policyConfirmed: false });
  assert.equal(loaded.cycle.versionLineage?.arweaveId, link.id);
  const failedStages: string[] = [];
  await assert.rejects(fetchSharedCheckpoint({ ...link, hash: "0".repeat(64) }, fetcher, (stage) => failedStages.push(stage)), /Shared-link hash failed/);
  assert.deepEqual(failedStages, ["Archive retrieval", "Decryption & author signature"]);
  await assert.rejects(fetchSharedCheckpoint({ ...link, key: `grape-recovery-v1.${"A".repeat(43)}` }, fetcher), /Decryption & author signature failed/);
  await assert.rejects(fetchSharedCheckpoint(link, (async () => { throw Error(`transport ${link.key}`); }) as typeof fetch), (error: Error) => {
    assert.match(error.message, /Archive retrieval failed/);
    assert.ok(!error.message.includes(link.key));
    return true;
  });
  const damaged = structuredClone(version); damaged.files["cycle.json"] += " ";
  await assert.rejects(verifyRewardVersion(damaged), /integrity/);
});

test("same-period collaborators create sibling revisions; other periods get separate cycle identities", async () => {
  const { cycle, author, sign } = await fixture();
  const root = await createRewardVersion(cycle, author, "draft", sign, undefined, { working: true, step: "review" });
  const restored = await restoreRewardVersion(root, "a".repeat(43));
  const left = await createRewardVersion({ ...restored, title: "Branch A" }, author, "draft", sign, undefined, { working: true, step: "review" });
  const right = await createRewardVersion({ ...restored, title: "Branch B" }, author, "draft", sign, undefined, { working: true, step: "review" });
  assert.equal(left.manifest.parent?.hash, root.hash);
  assert.equal(right.manifest.parent?.hash, root.hash);
  assert.equal(left.manifest.revision, 2); assert.equal(right.manifest.revision, 2);
  assert.notEqual(left.hash, right.hash);
  const past = await createRewardVersion({ ...restored, period: "November 2026", proposalPeriods: { performance: "November 2026", merit: "Q4 2026" } }, author, "draft", sign, undefined, { working: true, step: "review" });
  assert.equal(past.manifest.parent, null); assert.equal(past.manifest.revision, 1);
  assert.notEqual(past.manifest.cycleId, root.manifest.cycleId);
  assert.equal(JSON.parse(past.files["cycle.json"]).forkedFrom.hash, root.hash);
  const future = startRewardMonth(restored, "2027-01");
  assert.equal(future.versionLineage, undefined);
  assert.equal(future.forkedFrom?.hash, root.hash);
  assert.equal(future.proposalDocuments, undefined);
  assert.equal(future.proposalRecords, undefined);
});

test("local working drafts retain multiple periods and fork conflicting tab edits without overwriting", () => {
  const cycle = freshCycle(); cycle.period = "December 2026";
  const first = retainWorkingDraft([], "draft-0001", cycle, "review");
  const expected = draftFingerprint(cycle);
  const next = retainWorkingDraft(first.drafts, "draft-0001", { ...cycle, title: "Tab A edit" }, "review", expected);
  const concurrent = retainWorkingDraft(next.drafts, "draft-0001", { ...cycle, title: "Tab B edit" }, "review", expected);
  assert.equal(concurrent.conflict, true);
  assert.notEqual(concurrent.id, "draft-0001");
  assert.equal(concurrent.drafts.length, 2);
  assert.ok(concurrent.drafts.some((draft) => draft.cycle.title === "Tab A edit"));
  const future = retainWorkingDraft(concurrent.drafts, "draft-0002", startRewardMonth(cycle, "2027-01"), "template");
  assert.equal(future.drafts.length, 3);
  assert.ok(future.drafts.some((draft) => draft.cycle.period === "December 2026"));
  assert.deepEqual(readLocalDrafts(JSON.stringify(future.drafts)), JSON.parse(JSON.stringify(future.drafts)));
  assert.throws(() => readLocalDrafts("{}"));
});

test("share links reject incomplete, duplicate, malformed and executable URL inputs; snapshots drop unrelated top-level secrets", async () => {
  const { cycle } = await fixture();
  for (const link of ["javascript:alert(1)", "#checkpoint=invalid", `#checkpoint=${"a".repeat(43)}&key=secret&hash=${"a".repeat(64)}`, "#other=1"])
    assert.throws(() => parseCheckpointLink(link));
  const saved = workingCycle({ ...cycle, rpcUrl: "private-rpc", accessToken: "private-token" } as typeof cycle);
  assert.ok(!JSON.stringify(saved).includes("private-rpc"));
  assert.ok(!JSON.stringify(saved).includes("private-token"));
});

test("working checkpoints retain import audit fields while public versions keep the reduced publication format", async () => {
  const { cycle, author, sign } = await fixture();
  const { inputFingerprint } = await import("../lib/reward-source");
  cycle.sheetImport = { source: "https://docs.google.com/spreadsheets/d/source/edit", profile: "GRIPv3", mode: "snapshot", fingerprint: inputFingerprint(cycle), importedAt: "2026-12-10T12:00:00Z", allocations: [{ member: "alice", performance: { grape: 10, usdc: 2, sol: 0.1 }, merit: { grape: 0, usdc: 0, sol: 0 } }], totals: { performance: { grape: 10, usdc: 2, sol: 0.1 }, merit: { grape: 0, usdc: 0, sol: 0 } }, warnings: ["Private source audit note"], blockers: [], sheets: ["SCORE"] };
  const working = await createRewardVersion(cycle, author, "draft", sign, undefined, { working: true, step: "review" });
  assert.deepEqual(JSON.parse(working.files["cycle.json"]).sheetImport, cycle.sheetImport);
  const published = await createRewardVersion(cycle, author, "draft", sign);
  assert.ok(!published.files["cycle.json"].includes("Private source audit note"));
  assert.ok(working.files["cycle.json"].includes("Private source audit note"));
});

test("saving November into a September draft ID preserves September byte-for-byte, then November edits remain isolated", () => {
  const september = freshCycle(); september.period = "September 2026";
  september.proposalPeriods = { performance: "September 2026", merit: "Q3 2026 (July-September)" };
  september.performance.usdc = 99;
  const saved = retainWorkingDraft([], "september-2026", september, "review");
  const septemberBytes = JSON.stringify(saved.drafts[0]);
  const november = startRewardMonth(september, "2026-11"); november.performance.usdc = 123;
  const switched = retainWorkingDraft(saved.drafts, "september-2026", november, "review", draftFingerprint(september));
  assert.equal(switched.periodChanged, true);
  assert.notEqual(switched.id, "september-2026");
  assert.equal(JSON.stringify(switched.drafts.find((draft) => draft.id === "september-2026")), septemberBytes);
  const edited = retainWorkingDraft(switched.drafts, switched.id, { ...november, performance: { ...november.performance, usdc: 456 } }, "review", draftFingerprint(november));
  assert.equal(edited.id, switched.id);
  assert.equal(edited.drafts.length, 2);
  assert.equal(JSON.stringify(edited.drafts.find((draft) => draft.id === "september-2026")), septemberBytes);
});

test("historical handoffs keep November explicitly, without using today's month", async () => {
  const { rewardMonthValue } = await import("../lib/reward-period");
  assert.equal(rewardMonthValue("November 2026"), "2026-11");
  assert.equal(rewardMonthValue("September 2026"), "2026-09");
  assert.equal(rewardMonthValue("Q4 2026"), "");
  const { cycle, author, sign } = await fixture();
  const november = startRewardMonth(cycle, "2026-11");
  const version = await createRewardVersion(november, author, "draft", sign, "2026-12-11T12:00:00Z", { working: true, step: "review" });
  const resumed = await restoreRewardVersion(version);
  assert.equal(resumed.period, "November 2026");
  assert.equal(resumed.proposalPeriods?.performance, "November 2026");
  assert.equal(resumed.proposalPeriods?.merit, "Q4 2026");
});

test("compressed checkpoints preserve the exact signed snapshot, reduce large repetitive sheets and retain legacy recovery", async () => {
  const { cycle, author, sign } = await fixture();
  cycle.calls = Array.from({ length: 10 }, (_, index) => ({ ...cycle.calls[0], id: `call-${index}`, notes: "Detailed DAO work review. ".repeat(600) }));
  const version = await createRewardVersion(cycle, author, "draft", sign, undefined, { working: true, step: "review" });
  const { decryptRewardVersion } = await import("../lib/reward-encryption");
  const compressed = await encryptRewardVersion(version, { compress: true });
  const legacy = await encryptRewardVersion(version);
  assert.equal(compressed.envelope.schema, 2);
  assert.equal(compressed.envelope.compression, "gzip");
  assert.ok(JSON.stringify(legacy.envelope).length > 105 * 1024);
  assert.ok(JSON.stringify(compressed.envelope).length < 105 * 1024);
  assert.ok(JSON.stringify(compressed.envelope).length < JSON.stringify(legacy.envelope).length / 2);
  assert.deepEqual(await decryptRewardVersion(compressed.envelope, compressed.recoveryKey), version);
  assert.deepEqual(await decryptRewardVersion(legacy.envelope, legacy.recoveryKey), version);
  await assert.rejects(decryptRewardVersion({ ...compressed.envelope, compression: "zip" }, compressed.recoveryKey));
});

test("compressed checkpoint recovery bounds expanded data before JSON parsing", async () => {
  const { cycle, author, sign } = await fixture();
  const { gzipSync } = await import("node:zlib");
  const { decryptRewardVersion } = await import("../lib/reward-encryption");
  const { MAX_VERSION_BYTES } = await import("../lib/reward-versions");
  const version = await createRewardVersion(cycle, author, "draft", sign);
  const encrypted = await encryptRewardVersion(version, { compress: true });
  const key = await crypto.subtle.importKey("raw", Buffer.from(encrypted.recoveryKey.split(".")[1], "base64url"), "AES-GCM", false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: Buffer.from(encrypted.envelope.iv, "base64url"), additionalData: new TextEncoder().encode("grape-encrypted-reward-version:2:AES-256-GCM:gzip") }, key, gzipSync(Buffer.alloc(MAX_VERSION_BYTES + 1)));
  await assert.rejects(decryptRewardVersion({ ...encrypted.envelope, ciphertext: Buffer.from(ciphertext).toString("base64url") }, encrypted.recoveryKey), /exceeds the size limit/);
});
