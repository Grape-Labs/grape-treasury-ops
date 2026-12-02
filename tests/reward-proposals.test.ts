import { test } from "node:test";
import assert from "node:assert/strict";
import { freshCycle, calculateRewards, parseCycle } from "../lib/rewards";
import { inputFingerprint, importedSnapshotActive } from "../lib/reward-source";
import { batchTransfers, TRANSFER_STREAMS } from "../lib/reward-transfers";
import {
  REWARD_TEMPLATES,
  streamProposal,
  streamProposalTitle,
  streamPolicyNotes,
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
    assert.ok(text.includes(REWARD_TEMPLATES[key].precedent));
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
