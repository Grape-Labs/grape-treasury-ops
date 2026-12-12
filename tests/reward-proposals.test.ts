import { test } from "node:test";
import assert from "node:assert/strict";
import { freshCycle, calculateRewards, parseCycle } from "../lib/rewards";
import { inputFingerprint, importedSnapshotActive } from "../lib/reward-source";
import { batchTransfers, TRANSFER_STREAMS } from "../lib/reward-transfers";
import {
  REWARD_TEMPLATES,
  proposalAllocation,
  tokenAmount,
  streamProposal,
  streamProposalTitle,
  streamPolicyNotes,
  streamProposalIssues,
  templateForStream,
} from "../lib/reward-proposals";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
function fixture() {
  const c = freshCycle();
  c.period = "2026 rewards";
  c.proposalPeriods = {
    performance: "October 2026",
    merit: "Q3 2026 (July–September)",
  };
  c.policyConfirmed = true;
  c.members = [{ id: "one", name: "Member", wallet }];
  c.performance = { grape: 10000, usdc: 100, sol: 10 };
  c.merit = { grape: 1000, usdc: 10, sol: 0 };
  c.performanceGrapeCap = 2500;
  c.performanceUsdcCap = 25;
  c.performanceSolCap = 2.5;
  c.contributions = [
    {
      id: "p",
      member: "one",
      category: "GTASK01",
      level: 100,
      evidence: "Performance evidence",
      reviewed: true,
    },
    {
      id: "m",
      member: "one",
      category: "GMERIT01",
      level: 66,
      evidence: "Merit evidence",
      reviewed: true,
    },
  ];
  c.sheetImport = {
    source:
      "https://docs.google.com/spreadsheets/d/1f-MNR3Q7falz-rtZ9KzkTOcEbxUbknfQcije9b9QKH0/edit",
    importedAt: "2026-12-02T00:00:00Z",
    profile: "GRIPv3",
    mode: "snapshot",
    fingerprint: inputFingerprint(c),
    allocations: [
      {
        member: "one",
        performance: { grape: 123.4567894, usdc: 1.23456789, sol: 0.123456789 },
        merit: { grape: 222.2, usdc: 7.75, sol: 0 },
      },
    ],
    totals: {
      performance: { grape: 123.4567894, usdc: 1.23456789, sol: 0.123456789 },
      merit: { grape: 222.2, usdc: 7.75, sol: 0 },
    },
    warnings: [],
    blockers: [],
    sheets: [],
  };
  return c;
}
test("four historical templates use separate scope, period, references and current allocations", () => {
  const c = fixture();
  assert.equal(
    streamProposalTitle(c, "grip"),
    "GRIP Graperator Performance Emission | October 2026",
  );
  assert.equal(
    streamProposalTitle(c, "grapeMerit"),
    "Approve GRAPE Merit Rewards for Q3 2026 (July–September)",
  );
  for (const key of ["grip", "guba", "grapeMerit", "gubaMerit"] as const) {
    const text = streamProposal(c, key);
    for (const section of [
      "Summary",
      "Abstract",
      "Methodology",
      "Specifications",
      "recipient wallets",
      "Vote options",
      "References",
      "Execution reconciliation",
    ])
      assert.ok(text.includes(section), `${key}: ${section}`);
    assert.ok(!text.includes("Selected proposal guide:"));
    assert.ok(!text.includes(REWARD_TEMPLATES[key].precedent));
    assert.ok(!text.includes("4,458,837.11")); // prior payout amounts are not template inputs
  }
  assert.match(
    streamProposal(c, "grip"),
    new RegExp(`${wallet} \\| 123\\.456789`),
  );
  assert.ok(!streamProposal(c, "grip").includes("Merit evidence"));
  assert.match(
    streamProposal(c, "grapeMerit"),
    new RegExp(`${wallet} \\| 222\\.2`),
  );
  assert.ok(!streamProposal(c, "grapeMerit").includes("Performance evidence"));
});
test("GUBA USDC and SOL batches share one proposal and wallet amounts match batch precision", () => {
  const c = fixture();
  assert.equal(templateForStream("guba-usdc"), "guba");
  assert.equal(templateForStream("performance-sol"), "guba");
  const text = streamProposal(c, "guba");
  const usdc = batchTransfers(c, "usdc", "performance").split(",")[1];
  const sol = batchTransfers(c, "sol", "performance").split(",")[1];
  assert.ok(text.includes(`${wallet} | ${usdc} | ${sol}`));
  assert.ok(
    text.includes(`Total proposed distribution: ${usdc} USDC and ${sol} SOL.`),
  );
});
test("combined exports are labelled custom and never use a GRIP proposal template", () => {
  for (const stream of TRANSFER_STREAMS.filter((s) => s.scope === "combined")) {
    assert.ok(!stream.label.includes("GRIP"));
    assert.equal(templateForStream(stream.id), null);
  }
  assert.match(TRANSFER_STREAMS[0].label, /GRIP Performance/);
});
test("performance caps apply separately to GRAPE, USDC and SOL without changing imported payouts", () => {
  const c = fixture();
  c.sheetImport = undefined;
  c.categories = [
    {
      id: "GTASK01",
      name: "Work",
      track: "performance",
      ratio: 1,
      singleCap: 1,
      multiCap: 1,
    },
  ];
  c.contributions = c.contributions.slice(0, 1);
  assert.deepEqual(calculateRewards(c).members[0].performance, {
    grape: 2500,
    usdc: 25,
    sol: 2.5,
  });
  const imported = fixture();
  imported.performanceUsdcCap = 0;
  imported.sheetImport!.fingerprint = inputFingerprint(imported);
  assert.equal(
    calculateRewards(imported).members[0].performance.usdc,
    1.23456789,
  );
  assert.ok(streamPolicyNotes(imported, "guba").some((s) => s.includes("25%")));
  assert.throws(
    () => parseCycle({ ...c, performanceUsdcCap: -1 }),
    /GUBA member cap/,
  );
});
test("period and note edits retain snapshot amounts, while extra cap edits invalidate them", () => {
  const c = fixture();
  c.proposalPeriods!.merit = "Q4 2026";
  assert.ok(importedSnapshotActive(c));
  c.performanceSolCap = 1;
  assert.ok(!importedSnapshotActive(c));
  assert.match(streamProposal(c, "guba"), /DRAFT/);
});

test("public proposals omit private assessments while retaining governance references", () => {
  const c = fixture();
  const row = c.contributions[0];
  row.level = 33;
  row.evidence = `${c.sheetImport!.source} — SCORE PERFORM & GUBA EMIT, row 6: Work, LEVEL 2 (66%).\nDelivered proposal draft; reviewed during the DAO call.`;
  const original = row.evidence;
  for (const key of Object.keys(
    REWARD_TEMPLATES,
  ) as (keyof typeof REWARD_TEMPLATES)[]) {
    const text = streamProposal(c, key);
    assert.ok(!text.includes("docs.google.com/spreadsheets"));
    assert.ok(!text.includes("LEVEL 2 (66%)"));
    assert.ok(!text.includes("Selected proposal guide:"));
    assert.ok(!text.includes(REWARD_TEMPLATES[key].precedent));
  }
  const text = streamProposal(c, "grip");
  assert.ok(!text.includes("Contribution assessments"));
  assert.ok(!text.includes("Delivered proposal draft"));
  assert.ok(!text.includes("Member:"));
  assert.equal(row.evidence, original); // Private audit history is unchanged.
});
test("work evidence stays private even when it contains an explicit work link", () => {
  const c = fixture();
  c.contributions[0].evidence =
    "DAO call notes and completed work: https://example.com/work";
  assert.ok(!streamProposal(c, "grip").includes("https://example.com/work"));
  c.contributions[0].evidence = `${c.sheetImport!.source} — supporting work reviewed by the DAO`;
  assert.ok(!streamProposal(c, "grip").includes(c.contributions[0].evidence));
});

test("legacy editable drafts migrate sheet citations out of native work notes without altering payouts or review", async () => {
  const { migrateImportedEvidence } = await import("../lib/reward-evidence");
  const c = fixture();
  c.contributions[0].evidence = `${c.sheetImport!.source} — SCORE PERFORM & GUBA EMIT, row 6: Work, LEVEL 2 (66%).\nDiscussed delivery in the DAO call.`;
  c.contributions[1].evidence = `${c.sheetImport!.source} — SCORE MERIT, row 7: Merit, LEVEL 1 (33%).`;
  const before = calculateRewards(c);
  const migrated = migrateImportedEvidence(c);
  assert.equal(
    migrated.contributions[0].evidence,
    "Discussed delivery in the DAO call.",
  );
  assert.equal(migrated.contributions[1].evidence, "");
  assert.match(migrated.contributions[0].importProvenance!, /row 6/);
  assert.equal(migrated.contributions[0].reviewed, c.contributions[0].reviewed);
  assert.equal(migrated.policyConfirmed, c.policyConfirmed);
  assert.deepEqual(calculateRewards(migrated).members, before.members);
  assert.ok(importedSnapshotActive(migrated));
  assert.match(c.contributions[0].evidence, /docs.google.com/);
  assert.equal(migrateImportedEvidence(migrated), migrated);
  assert.doesNotThrow(() => parseCycle(migrated));
});

test("proposal corrections persist per program and stale edits are preserved until reviewed", async () => {
  const { proposalEditBasis, proposalTextIsStale, streamProposalIssues } =
    await import("../lib/reward-proposals");
  const c = fixture();
  const generated = streamProposal(c, "guba");
  const corrected = generated.replace("## Abstract", "## DAO-reviewed context");
  c.proposalTextEdits = {
    guba: { text: corrected, basis: proposalEditBasis(c, "guba") },
  };
  assert.equal(streamProposal(c, "guba"), corrected);
  assert.equal(proposalTextIsStale(c, "guba"), false);
  c.policyConfirmed = false;
  assert.equal(proposalTextIsStale(c, "guba"), false);
  assert.equal(
    parseCycle(JSON.parse(JSON.stringify(c))).proposalTextEdits?.guba?.text,
    corrected,
  );
  assert.notEqual(streamProposal(c, "grip"), corrected);
  c.proposalPeriods = { ...c.proposalPeriods!, performance: "November 2026" };
  assert.equal(proposalTextIsStale(c, "guba"), true);
  assert.equal(streamProposal(c, "guba"), corrected);
  assert.ok(
    streamProposalIssues(c, "guba").some((issue) =>
      issue.includes("Reward inputs changed"),
    ),
  );
  c.proposalTextEdits.guba!.basis = proposalEditBasis(c, "guba");
  assert.equal(proposalTextIsStale(c, "guba"), false);
  c.proposalTextEdits.guba!.text = " ";
  assert.ok(
    streamProposalIssues(c, "guba").some((issue) =>
      issue.includes("Enter proposal text"),
    ),
  );
  assert.throws(
    () =>
      parseCycle({
        ...c,
        proposalTextEdits: { invalid: { text: "x", basis: "x" } },
      }),
    /Invalid/,
  );
});

test("proposal review uses the selected program and exactly the rounded batch amounts, not combined cycle totals", () => {
  const c = fixture();
  for (const key of Object.keys(
    REWARD_TEMPLATES,
  ) as (keyof typeof REWARD_TEMPLATES)[]) {
    const review = proposalAllocation(c, key),
      template = REWARD_TEMPLATES[key];
    assert.deepEqual(review.selectedTokens, template.tokens);
    for (const token of review.selectedTokens) {
      const batchTotal = batchTransfers(c, token, template.track)
        .split("\n")
        .filter(Boolean)
        .reduce((sum, line) => sum + Number(line.split(",")[1]), 0);
      assert.equal(review.total(token), batchTotal);
      assert.ok(
        streamProposal(c, key).includes(
          `${tokenAmount(batchTotal, token)} ${token.toUpperCase()}`,
        ),
      );
      assert.equal(
        review.budget(token),
        c[template.track][token] * (template.track === "merit" ? c.months : 1),
      );
    }
  }
  assert.deepEqual(proposalAllocation(c, "guba").selectedTokens, [
    "usdc",
    "sol",
  ]);
  assert.notEqual(
    proposalAllocation(c, "guba").total("usdc"),
    calculateRewards(c).allocated.usdc,
  );
});

test("Performance proposals are not blocked by unreviewed Merit, while draft amounts stay available before Performance review", () => {
  const c = fixture();
  for (const row of c.contributions)
    if (c.categories.find((cat) => cat.id === row.category)?.track === "merit")
      row.reviewed = false;
  assert.equal(streamProposalIssues(c, "guba").length, 0);
  assert.ok(batchTransfers(c, "usdc", "performance").includes(wallet));
  assert.ok(
    streamProposalIssues(c, "gubaMerit").some((issue) =>
      issue.includes("Merit contribution"),
    ),
  );
  assert.throws(
    () => batchTransfers(c, "usdc", "combined"),
    /Review every contribution/,
  );
  c.contributions.find(
    (row) =>
      c.categories.find((cat) => cat.id === row.category)?.track ===
      "performance",
  )!.reviewed = false;
  assert.ok(
    streamProposalIssues(c, "guba").some((issue) =>
      issue.includes("Performance contribution"),
    ),
  );
  assert.equal(proposalAllocation(c, "guba").recipients.length, 1);
});

test("public proposal exports omit guide-source text references including saved edits", () => {
  const c = fixture();
  assert.ok(!streamProposal(c, "guba").includes("Selected guide source text:"));
  c.proposalTextEdits = {
    guba: {
      text: "Custom proposal\n- Selected guide source text: https://gist.github.com/example/old\nKeep this decision.",
      basis: "existing",
    },
  };
  const text = streamProposal(c, "guba");
  assert.equal(text, "Custom proposal\nKeep this decision.");
});

test("legacy edited assessments and call attendance are removed from every program without changing private data", () => {
  const c = fixture();
  c.members[0].name = "Private Discord Identity";
  for (const key of Object.keys(
    REWARD_TEMPLATES,
  ) as (keyof typeof REWARD_TEMPLATES)[]) {
    const generated = streamProposal(c, key);
    assert.ok(!generated.includes("Private Discord Identity"));
    assert.ok(generated.includes(wallet));
    const original = `# Edited proposal\nKeep my context.\n## Contribution assessments\n- Private Discord Identity: task — 66% — pending.\n## DAO calls\nAttendees: Private Discord Identity\n## Vote options\nApprove the wallet amounts.\n`;
    c.proposalTextEdits = { [key]: { text: original, basis: "saved" } };
    const text = streamProposal(c, key);
    assert.ok(!text.includes("Private Discord Identity"));
    assert.ok(text.includes("Keep my context."));
    assert.ok(text.includes("## Vote options"));
    assert.equal(c.proposalTextEdits[key]!.text, original);
  }
  assert.equal(c.members[0].name, "Private Discord Identity");
});

 test("legacy edited proposal publications drop static guide citations without changing the saved draft", () => {
  const c = fixture();
  const text = "# Reviewed proposal\n\n## References\n- Selected proposal guide: [Old proposal](https://example.com/old). Status recorded: Completed.\n- Base reward-program format: [Old format](https://example.com/base).\n- [My reference](https://example.com/current)\n\n## Execution reconciliation\nCheck amounts.";
  c.proposalTextEdits = { grip: { text, basis: "preserved" } };
  const published = streamProposal(c, "grip");
  assert.ok(!published.includes("Selected proposal guide"));
  assert.ok(!published.includes("Base reward-program format"));
  assert.ok(published.includes("[My reference](https://example.com/current)"));
  assert.equal(c.proposalTextEdits.grip?.text, text);
});

test("Performance Gists use October’s pool and wallet tables with current, public-only data", () => {
  const c = fixture();
  c.members[0].name = "PRIVATE-DISCORD-NAME";
  c.members[0].id = "PRIVATE-MEMBER-ID";
  c.contributions[0].member = c.members[0].id;
  c.contributions[0].evidence = "PRIVATE-CALL-NOTES";
  c.sheetImport!.allocations[0].member = c.members[0].id;
  c.sheetImport!.fingerprint = inputFingerprint(c);
  for (const key of ["grip", "guba"] as const) {
    const text = streamProposal(c, key);
    assert.doesNotMatch(text, /PRIVATE-|docs\.google\.com|94\.90%/);
    assert.match(text, /Productivity \(final rewards ÷ total pool\)/);
    assert.match(text, /saved payouts/);
    if (key === "grip") {
      assert.match(text, /Final rewards \| 123\.456789\nTotal pool \| 10,000/);
      assert.match(text, /Productivity \(final rewards ÷ total pool\) \| 1\.23%/);
    } else {
      assert.match(text, /Description \| USDC \| SOL/);
      assert.match(text, /Productivity \(final rewards ÷ total pool\) \| 1\.23% \| 1\.23%/);
    }
  }
  c.members[0].wallet = "PRIVATE-INVALID-ADDRESS";
  c.sheetImport!.fingerprint = inputFingerprint(c);
  assert.doesNotMatch(streamProposal(c, "grip"), /PRIVATE-/);
});
