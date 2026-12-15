import { test } from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { freshCycle, parseCycle } from "../lib/rewards";
import { canonical, workingCycle } from "../lib/reward-versions";
import { gistReferenceIssue, proposalAllocation, streamProposal, proposalEditBasis, proposalTextIsStale } from "../lib/reward-proposals";
import { createProposalSnapshot, verifyProposalSnapshot, proposalSnapshotBasis, currentProposalSnapshot, type ProposalSnapshotRef } from "../lib/proposal-snapshot";
import { quoteProposalSnapshot, uploadProposalSnapshot } from "../lib/proposal-snapshot-upload";
import { fetchProposalSnapshot, requireSavedProposalSnapshot, publishedSnapshotWarning, requireSavedPublicationForCreation } from "../lib/server/proposal-snapshots";
import type { GovernanceDraftPlan } from "../lib/governance-draft";
import { startRewardMonth } from "../lib/reward-period";
import { inputFingerprint } from "../lib/reward-source";
import { archiveCostLabel } from "../lib/reward-archive-upload";

test("upload cost labels show free, fractional dollar estimates and credit-only fallback", () => {
  assert.match(archiveCostLabel({ bytes: 100, winc: "0" }), /\$0 \(free\)/);
  assert.match(archiveCostLabel({ bytes: 100, winc: "1000", estimatedUsd: 0.00002 }), /\$0.000020 USD/);
  assert.match(archiveCostLabel({ bytes: 100, winc: "1000" }), /1,000 winc/);
  assert.ok(!archiveCostLabel({ bytes: 100, winc: "1000" }).includes("$0"));
});

async function fixture() {
  const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const author = bs58.encode(new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey)));
  const sign = async (data: Uint8Array) => new Uint8Array(await crypto.subtle.sign("Ed25519", keys.privateKey, Uint8Array.from(data)));
  const cycle = freshCycle(); cycle.period = "November 2026"; cycle.months = 1; cycle.policyConfirmed = true; cycle.proposalProgram = "grip";
  cycle.performance = { grape: 100, usdc: 10, sol: 1 };
  cycle.categories = [{ id: "private-task-id", name: "Community support", track: "performance", ratio: 1, singleCap: 1, multiCap: 1, levelGuidance: { 100: "PRIVATE-GUIDANCE" } }];
  cycle.members = [{ id: "1234567890123456789", name: "PRIVATE-DISCORD-NAME", wallet: author }, { id: "private-zero-member", name: "PRIVATE-ZERO-NAME", wallet: "" }];
  cycle.contributions = [{ id: "private-score-id", member: cycle.members[0].id, category: cycle.categories[0].id, level: 100, reviewed: true, evidence: "PRIVATE-WORK-NOTES", importProvenance: "PRIVATE-IMPORT-AUDIT" }, { id: "private-zero-score", member: cycle.members[1].id, category: cycle.categories[0].id, level: 0, reviewed: false, evidence: "PRIVATE-ZERO-NOTES" }];
  cycle.calls = [{ id: "private-call", date: "2026-11-10", title: "PRIVATE-CALL", notes: "PRIVATE-CALL-NOTES", attendees: [cycle.members[0].id] }];
  const snapshot = await createProposalSnapshot(cycle, "grip", author, sign, "2026-12-11T12:00:00Z");
  const archiveId = "a".repeat(43);
  const ref: ProposalSnapshotRef = { archiveId, url: `https://treasury.example/rewards/snapshot/${archiveId}`, hash: snapshot.hash, basis: proposalSnapshotBasis(cycle, "grip"), revision: 1, period: cycle.period, author, createdAt: snapshot.createdAt };
  return { cycle, snapshot, ref, author, sign };
}
test("public worksheet preserves selected-program figures and zero scoring rows without private identities or notes", async () => {
  const { cycle, snapshot } = await fixture();
  const text = JSON.stringify(snapshot);
  for (const secret of ["PRIVATE-", "1234567890123456789", "private-task-id", "private-score-id", "private-call"]) assert.ok(!text.includes(secret));
  assert.equal(snapshot.data.period, "November 2026");
  assert.equal(snapshot.data.rows[0].amounts.grape, proposalAllocation(cycle, "grip").recipients[0].amounts.grape);
  assert.deepEqual(snapshot.data.tokens.map((t) => t.token), ["grape"]);
  assert.equal(snapshot.data.rows[1].wallet, "");
  assert.equal(snapshot.data.rows[1].levels[0].level, 0);
  assert.equal(snapshot.data.tasks[0].name, "Community support");
  assert.deepEqual(await verifyProposalSnapshot(snapshot), snapshot);
  assert.equal(cycle.members[0].name, "PRIVATE-DISCORD-NAME");
});
test("worksheet links are added once to edited proposals and become stale when public inputs change", async () => {
  const { cycle, ref } = await fixture();
  cycle.proposalTextEdits = { grip: { text: "# Reviewed proposal\n\nOur approved wording.\n", basis: proposalEditBasis(cycle, "grip") } };
  cycle.proposalSnapshots = { grip: ref };
  const text = streamProposal(cycle, "grip");
  assert.ok(text.startsWith("# Reviewed proposal\n\nOur approved wording."));
  assert.equal(text.split(ref.url).length, 2);
  assert.match(text, /## References\n- Public review worksheet:/);
  assert.equal(proposalTextIsStale(cycle, "grip"), false);
  cycle.proposalTextEdits.grip!.text = text;
  assert.equal(streamProposal(cycle, "grip").split(ref.url).length, 2);
  cycle.contributions[0].evidence = "Another private note";
  assert.ok(currentProposalSnapshot(cycle, "grip"));
  cycle.contributions[0].level = 66;
  assert.equal(currentProposalSnapshot(cycle, "grip"), undefined);
  assert.ok(!streamProposal(cycle, "grip").includes(ref.url));
});
test("generated Gist references include the public app worksheet and migrate older edited snapshot sections", async () => {
  const { cycle, ref } = await fixture();
  cycle.proposalSnapshots = { grip: ref };
  const text = streamProposal(cycle, "grip");
  assert.equal(gistReferenceIssue(text, ref), "");
  assert.match(gistReferenceIssue(text.replace(ref.hash, "old"), ref), /SHA-256/);
  assert.match(gistReferenceIssue(text.replace(ref.url, "old"), ref), /snapshot/);
  assert.match(gistReferenceIssue(text + "\n[Sheet](https://docs.google.com/spreadsheets/d/example)", ref), /spreadsheet/);
  assert.match(gistReferenceIssue(text + "\n#checkpoint=example", ref), /private/);
  const references = text.split("## References\n")[1].split("\n## ")[0];
  assert.ok(references.includes(ref.url));
  assert.ok(references.includes("without a wallet"));
  assert.equal(text.split(ref.url).length, 2);
  cycle.proposalTextEdits = { grip: { text: `# Custom proposal\n\n## References\n- Existing reference\n\n## Worksheet snapshot\n[Old worksheet](${ref.url})\nWorksheet SHA-256: ${ref.hash}\n`, basis: proposalEditBasis(cycle, "grip") } };
  const migrated = streamProposal(cycle, "grip");
  assert.ok(migrated.includes("- Existing reference"));
  assert.ok(!migrated.includes("## Worksheet snapshot"));
  assert.match(migrated, /## References\n- Public review worksheet:/);
  assert.equal(migrated.split(ref.url).length, 2);
});
test("worksheet references survive backups/checkpoints, exclude bearer keys and are cleared for another period", async () => {
  const { cycle, ref } = await fixture(); cycle.proposalSnapshots = { grip: ref };
  assert.deepEqual(parseCycle(JSON.parse(JSON.stringify(cycle))).proposalSnapshots, cycle.proposalSnapshots);
  assert.deepEqual(workingCycle(cycle).proposalSnapshots, cycle.proposalSnapshots);
  assert.equal(startRewardMonth(cycle, "2026-09").proposalSnapshots, undefined);
  assert.equal(cycle.proposalSnapshots.grip!.period, "November 2026");
  assert.throws(() => parseCycle({ ...cycle, proposalSnapshots: { grip: { ...ref, url: ref.url + "#key=private" } } }));
  assert.throws(() => parseCycle({ ...cycle, proposalSnapshots: { grip: { ...ref, url: "https://evil.example/another-path" } } }));
});
test("public worksheet signatures bind data, parent revision and author and reject additional private fields", async () => {
  const { cycle, snapshot, ref, author, sign } = await fixture();
  for (const altered of [{ ...snapshot, data: { ...snapshot.data, period: "September 2026" } }, { ...snapshot, signature: "wrong" }, { ...snapshot, data: { ...snapshot.data, privateNotes: "never publish" } }]) await assert.rejects(verifyProposalSnapshot(altered));
  cycle.proposalSnapshots = { grip: ref }; cycle.performance.grape = 101;
  const next = await createProposalSnapshot(cycle, "grip", author, sign);
  assert.equal(next.revision, 2); assert.equal(next.parent?.hash, snapshot.hash);
  const september = startRewardMonth(cycle, "2026-09"); september.policyConfirmed = true;
  const separate = await createProposalSnapshot(september, "grip", author, sign);
  assert.equal(separate.revision, 1); assert.equal(separate.parent, null);
});
test("imported worksheet snapshots retain saved rounded payouts and identify their calculation mode", async () => {
  const { cycle, author, sign } = await fixture();
  cycle.sheetImport = { source: "PRIVATE-SOURCE", importedAt: "2026-12-11T12:00:00Z", profile: "GRIPv3", mode: "snapshot", fingerprint: inputFingerprint(cycle), allocations: cycle.members.map((m, i) => ({ member: m.id, performance: { grape: i ? 0 : 19.123456, usdc: 0, sol: 0 }, merit: { grape: 0, usdc: 0, sol: 0 } })), totals: { performance: { grape: 19.123456, usdc: 0, sol: 0 }, merit: { grape: 0, usdc: 0, sol: 0 } }, warnings: [], blockers: [], sheets: ["PRIVATE-SHEET"] };
  const snapshot = await createProposalSnapshot(cycle, "grip", author, sign);
  assert.equal(snapshot.data.mode, "imported-payouts");
  assert.equal(snapshot.data.rows[0].amounts.grape, "19.123456");
  assert.ok(!JSON.stringify(snapshot).includes("PRIVATE-SOURCE"));
});
test("public worksheet retrieval needs no wallet or key and rejects encrypted/private archive formats", async () => {
  const { snapshot, ref } = await fixture(); const original = global.fetch;
  let requests = 0;
  global.fetch = (async (input, init) => { requests++; assert.ok(String(input).endsWith(`/${ref.archiveId}`)); assert.equal(init?.redirect, "manual"); assert.equal(init?.headers, undefined); return Response.json(snapshot); }) as typeof fetch;
  try {
    assert.deepEqual(await fetchProposalSnapshot(ref.archiveId), snapshot);
    assert.equal(requests, 1);
    await assert.rejects(fetchProposalSnapshot("https://evil.example"));
    assert.equal(requests, 1);
    global.fetch = (async () => Response.json({ format: "grape-encrypted-reward-version", ciphertext: "private" })) as typeof fetch;
    await assert.rejects(fetchProposalSnapshot(ref.archiveId), /could not be verified/);
  } finally { global.fetch = original; }
});
test("public worksheet retrieval follows trusted gateway redirects without authentication", async () => {
  const { snapshot, ref } = await fixture();
  const original = global.fetch;
  const requests: string[] = [];
  try {
    global.fetch = (async (input, init) => {
      const url = String(input); requests.push(url);
      assert.equal(init?.redirect, "manual");
      assert.equal(init?.headers, undefined);
      return requests.length === 1
        ? new Response(null, { status: 302, headers: { location: `https://item.turbo-gateway.com/${ref.archiveId}` } })
        : Response.json(snapshot);
    }) as typeof fetch;
    assert.deepEqual(await fetchProposalSnapshot(ref.archiveId), snapshot);
    assert.equal(requests.length, 2);
    for (const location of [`https://evil.example/${ref.archiveId}`, `http://item.turbo-gateway.com/${ref.archiveId}`, `https://item.turbo-gateway.com/other`, `https://turbo-gateway.com.evil.example/${ref.archiveId}`]) {
      requests.length = 0;
      global.fetch = (async (input) => { requests.push(String(input)); return new Response(null, { status: 302, headers: { location } }); }) as typeof fetch;
      await assert.rejects(fetchProposalSnapshot(ref.archiveId));
      assert.equal(requests.length, 2); // Only the two fixed gateway roots were contacted.
    }
  } finally { global.fetch = original; }
});
test("preparation requires an available signed Arweave worksheet matching current rewards", async () => {
  const { cycle, ref, snapshot } = await fixture();
  const original = global.fetch;
  let reads = 0;
  try {
    global.fetch = (async () => { reads++; return Response.json(snapshot); }) as typeof fetch;
    await assert.rejects(requireSavedProposalSnapshot(cycle, "grip", "https://treasury.example"), /Save the current worksheet/);
    assert.equal(reads, 0);
    cycle.proposalSnapshots = { grip: ref };
    assert.deepEqual(await requireSavedProposalSnapshot(cycle, "grip", "https://treasury.example"), snapshot);
    cycle.proposalSnapshots.grip = { ...ref, hash: "0".repeat(64) };
    await assert.rejects(requireSavedProposalSnapshot(cycle, "grip", "https://treasury.example"), /does not match/);
    cycle.proposalSnapshots.grip = ref;
    global.fetch = (async () => new Response(null, { status: 404 })) as typeof fetch;
    await assert.rejects(requireSavedProposalSnapshot(cycle, "grip", "https://treasury.example"), /could not be retrieved/);
    cycle.performance.grape += 1;
    await assert.rejects(requireSavedProposalSnapshot(cycle, "grip", "https://treasury.example"), /Save the current worksheet/);
  } finally { global.fetch = original; }
});
test("preparation reads the published Gist and warns about snapshot differences without blocking", async () => {
  const { cycle, ref } = await fixture();
  cycle.proposalSnapshots = { grip: ref };
  const original = global.fetch;
  let published = streamProposal(cycle, "grip");
  try {
    global.fetch = (async () => Response.json({ files: { "proposal.md": { filename: "proposal.md", content: published, truncated: false } } })) as typeof fetch;
    const url = `https://gist.github.com/member/${"a".repeat(32)}`;
    assert.equal(await publishedSnapshotWarning(cycle, "grip", url), "");
    published = published.replace(ref.url, ref.url.replace(ref.archiveId, "b".repeat(43)));
    assert.match(await publishedSnapshotWarning(cycle, "grip", url), /differs/);
    published = `# Old proposal\n\n## References\n- Old reference\n\n## Notes\n[Snapshot](${ref.url}) ${ref.hash}`;
    assert.match(await publishedSnapshotWarning(cycle, "grip", url), /missing/);
    published = streamProposal(cycle, "grip").replace(ref.hash, "0".repeat(64));
    assert.match(await publishedSnapshotWarning(cycle, "grip", url), /differs/);
  } finally { global.fetch = original; }
});
test("creation rejects worksheet edits but allows changed Gist references", async () => {
  const { cycle, ref, snapshot } = await fixture();
  cycle.proposalSnapshots = { grip: ref };
  const plan = { program: "grip", proposalText: streamProposal(cycle, "grip"), descriptionUrl: `https://gist.github.com/member/${"a".repeat(32)}` } as GovernanceDraftPlan;
  const original = global.fetch;
  let published = plan.proposalText, reads = 0;
  try {
    global.fetch = (async (input) => {
      reads++;
      return String(input).includes("api.github.com")
        ? Response.json({ files: { "proposal.md": { filename: "proposal.md", content: published } } })
        : Response.json(snapshot);
    }) as typeof fetch;
    await requireSavedPublicationForCreation(cycle, plan, "https://treasury.example");
    const priorReads = reads;
    const changed = { ...cycle, performance: { ...cycle.performance, grape: cycle.performance.grape + 1 } };
    await assert.rejects(requireSavedPublicationForCreation(changed, plan, "https://treasury.example"), /changed after preparation/);
    assert.equal(reads, priorReads);
    published = "# Gist changed after preparation";
    assert.match(await publishedSnapshotWarning(cycle, "grip", plan.descriptionUrl), /missing/);
    await requireSavedPublicationForCreation(cycle, plan, "https://treasury.example");
    global.fetch = async () => { throw Error("offline"); };
    assert.match(await publishedSnapshotWarning(cycle, "grip", plan.descriptionUrl), /Could not read/);
  } finally { global.fetch = original; }
});
test("public worksheet upload checks allowance and approved price and uploads only the signed public projection", async () => {
  const { snapshot, author, sign } = await fixture();
  const { TurboUpload } = await import("@ardrive/turbo-upload/web"); const original = TurboUpload.production;
  let uploads = 0, remaining = 100000;
  TurboUpload.production = (() => ({
    getDataItemSize: () => 10000, getUploadCost: async () => ({ winc: "123" }),
    getInfo: async () => ({ freeTier: { maxItemBytes: 105 * 1024 } }), getFreeQuota: async () => ({ bytesRemaining: remaining }), getBalance: async () => ({ effectiveBalance: "0" }),
    upload: async (input: { data: string; tags: { name: string; value: string }[] }) => { uploads++; assert.equal(input.data, canonical(snapshot)); assert.ok(!input.data.includes("PRIVATE-")); assert.ok(input.tags.some((tag) => tag.value === "public-proposal-worksheet")); return { id: "z".repeat(43) }; },
  })) as unknown as typeof TurboUpload.production;
  try {
    assert.equal((await quoteProposalSnapshot(snapshot, author, sign)).winc, "0");
    assert.equal(await uploadProposalSnapshot(snapshot, author, sign, "0"), "z".repeat(43));
    remaining = 0;
    await assert.rejects(uploadProposalSnapshot(snapshot, author, sign, "0"), /estimate increased/);
    await assert.rejects(uploadProposalSnapshot(snapshot, author, sign, "123"), /payment required/);
    assert.equal(uploads, 1);
  } finally { TurboUpload.production = original; }
});

test("Gist publishing verifies the saved worksheet, includes its direct app link and rejects mismatched figures", async () => {
  const { cycle, snapshot, ref, author } = await fixture();
  const { NextRequest } = await import("next/server");
  const { POST } = await import("../app/api/rewards/gist/route");
  const { signToken } = await import("../lib/server/auth");
  const { sealGithub, GITHUB_SESSION } = await import("../lib/server/github");
  const { GRAPE_REALM, GRAPE_MINT, GOVERNANCE_PROGRAM, VINE_PROGRAM, discriminator } = await import("../lib/membership");
  const original = global.fetch;
  const names = ["SOLANA_RPC_URL", "TREASURY_APP_ORIGIN", "TREASURY_AUTH_SECRET"];
  const env = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  Object.assign(process.env, { SOLANA_RPC_URL: "https://trusted.example", TREASURY_APP_ORIGIN: "https://treasury.example", TREASURY_AUTH_SECRET: "proposal-worksheet-test-secret-more-than-32-characters" });
  const realm = new Uint8Array(141); realm[0] = 1; realm.set(bs58.decode(GRAPE_MINT), 1);
  const config = new Uint8Array(113); config.set(await discriminator("ReputationConfig")); config[8] = 1; config.set(bs58.decode(GRAPE_REALM), 9); new DataView(config.buffer).setUint16(105, 1, true);
  const deposit = new Uint8Array(156); deposit[0] = 2; deposit.set(bs58.decode(GRAPE_REALM), 1); deposit.set(bs58.decode(GRAPE_MINT), 33); deposit.set(bs58.decode(author), 65); new DataView(deposit.buffer).setBigUint64(97, 100n, true);
  const points = new Uint8Array(64); points.set(await discriminator("Reputation")); points[8] = 1; points.set(bs58.decode(author), 9); new DataView(points.buffer).setUint16(41, 1, true); new DataView(points.buffer).setBigUint64(43, 3n, true);
  const chain = (owner: string, bytes: Uint8Array) => ({ owner, data: [Buffer.from(bytes).toString("base64"), "base64"] });
  let writes = 0, gatewayAvailable = true;
  global.fetch = (async (input, init) => {
    if (String(input) === "https://trusted.example") {
      const body = JSON.parse(String(init?.body));
      return Response.json({ result: { value: body.params[0][0] === GRAPE_REALM ? [chain(GOVERNANCE_PROGRAM, realm), chain(GOVERNANCE_PROGRAM, deposit), chain(VINE_PROGRAM, config)] : [chain(VINE_PROGRAM, points)] } });
    }
    if (String(input).startsWith("https://turbo-gateway.com/") || String(input).startsWith("https://arweave.net/")) return gatewayAvailable ? Response.json(snapshot) : new Response("Not indexed", { status: 404 });
    assert.equal(String(input), "https://api.github.com/gists"); writes++;
    const body = JSON.parse(String(init?.body));
    assert.equal(body.public, false);
    const text = body.files["grip-proposal.md"].content;
    assert.ok(text.includes(ref.url)); assert.equal(text.split(ref.url).length, 2);
    assert.ok(!text.includes("spreadsheets/d/")); assert.ok(!text.includes("PRIVATE-")); assert.ok(!text.includes("grape-recovery-v1"));
    return Response.json({ html_url: "https://gist.github.com/member/abcdef012345" });
  }) as typeof fetch;
  try {
    const origin = "https://treasury.example";
    const session = await signToken({ kind: "session", wallet: author, origin, expires: Date.now() + 60000 });
    const github = sealGithub({ kind: "session", wallet: author, origin, expires: Date.now() + 60000, token: "test-github-token", login: "member" });
    const request = () => POST(new NextRequest(`${origin}/api/rewards/gist`, { method: "POST", headers: { origin, cookie: `grape_ops_session=${session}; ${GITHUB_SESSION}=${github}`, "Content-Type": "application/json" }, body: JSON.stringify({ cycle, program: "grip", public: false }) }));
    assert.equal((await request()).status, 400);
    cycle.proposalSnapshots = { grip: ref };
    gatewayAvailable = false;
    assert.equal((await request()).status, 503); assert.equal(writes, 0);
    gatewayAvailable = true;
    const success = await request(); assert.equal(success.status, 200);
    const result = await success.json(); assert.equal(result.text, streamProposal(cycle, "grip")); assert.equal(writes, 1);
    cycle.contributions[0].level = 66;
    cycle.proposalSnapshots.grip = { ...ref, basis: proposalSnapshotBasis(cycle, "grip") };
    assert.equal((await request()).status, 400); assert.equal(writes, 1);
  } finally { global.fetch = original; for (const name of names) { if (env[name] === undefined) delete process.env[name]; else process.env[name] = env[name]; } }
});

test("history discovers the app's own Gist link and reports the verified hash and revision", async () => {
  const { GET } = await import("../app/api/rewards/history/route");
  const { historySources } = await import("../lib/history-sources");
  const { reviewedProposalGuide } = await import("../lib/reward-proposals");
  const { cycle, snapshot, ref } = await fixture();
  cycle.proposalSnapshots = { grip: ref };
  const body = streamProposal(cycle, "grip");
  const found = historySources({ ...reviewedProposalGuide("grip"), body }, "https://treasury.example");
  assert.deepEqual(found.snapshots, [{ id: ref.archiveId, hash: ref.hash }]);
  const original = global.fetch;
  global.fetch = (async input => {
    assert.ok(String(input).endsWith("/" + ref.archiveId));
    return Response.json(snapshot);
  }) as typeof fetch;
  try {
    const response = await GET(new Request("https://treasury.example/api/rewards/history?id=" + ref.archiveId));
    assert.equal(response.headers.get("X-Worksheet-Hash"), ref.hash);
    assert.equal(response.headers.get("X-Worksheet-Revision"), "1");
    assert.deepEqual(await response.json(), snapshot.data);
  } finally { global.fetch = original; }
});
