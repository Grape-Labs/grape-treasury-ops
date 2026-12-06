import { test } from "node:test";
import assert from "node:assert/strict";
import { freshCycle } from "../lib/rewards";
import { inputFingerprint } from "../lib/reward-source";
import { batchTransfers, batchTransferPreview } from "../lib/reward-transfers";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
function fixture() {
  const c = freshCycle();
  c.period = "October 2026";
  c.policyConfirmed = true;
  c.members = [{ id: "one", name: "Member", wallet }];
  c.performance = { grape: 10000, usdc: 10000, sol: 10 };
  c.merit = { grape: 10000, usdc: 10000, sol: 0 };
  c.contributions = [
    {
      id: "row",
      member: "one",
      category: "GTASK01",
      level: 100,
      evidence: "Approved source",
      reviewed: true,
    },
  ];
  c.sheetImport = {
    source: "source.xlsx",
    importedAt: new Date().toISOString(),
    profile: "GRIPv3",
    mode: "snapshot",
    fingerprint: inputFingerprint(c),
    allocations: [
      {
        member: "one",
        performance: { grape: 1234.5, usdc: 2, sol: 0.123456789 },
        merit: { grape: 65.5, usdc: 3.25, sol: 0 },
      },
    ],
    totals: {
      performance: { grape: 1234.5, usdc: 2, sol: 0.123456789 },
      merit: { grape: 65.5, usdc: 3.25, sol: 0 },
    },
    warnings: [],
    blockers: [],
    sheets: [],
  };
  return c;
}
test("batch lists combine tracks per token with no headers, symbols or locale separators", () => {
  const c = fixture();
  assert.equal(batchTransfers(c, "grape"), `${wallet},1300`);
  assert.equal(batchTransfers(c, "usdc"), `${wallet},5.25`);
  assert.equal(batchTransfers(c, "sol"), `${wallet},0.123456789`);
});
test("batch lists exclude zero recipients and use plain wallet,amount lines", () => {
  const c = fixture();
  c.sheetImport!.allocations[0].performance.sol = 0;
  assert.equal(batchTransfers(c, "sol"), "");
  c.members.push({
    id: "two",
    name: "Another",
    wallet: "CTAEFZWNCgMLxQEgQGUzxCmbewFx5m4fno5uKX14yHnT",
  });
  c.sheetImport!.allocations.push({
    member: "two",
    performance: { grape: 10, usdc: 0, sol: 0 },
    merit: { grape: 0, usdc: 0, sol: 0 },
  });
  c.sheetImport!.fingerprint = inputFingerprint(c);
  assert.equal(
    batchTransfers(c, "grape"),
    `${wallet},1300\n${c.members[1].wallet},10`,
  );
});
test("unreviewed or invalid recipients cannot produce transfer exports", () => {
  const c = fixture();
  c.policyConfirmed = false;
  assert.throws(() => batchTransfers(c, "grape"), /Confirm/);
  c.policyConfirmed = true;
  c.members[0].wallet = "invalid";
  assert.throws(() => batchTransfers(c, "grape"), /valid Solana wallet/);
});

test("Performance, GUBA, GRAPE Merit and GUBA Merit export their own amounts", () => {
  const c = fixture();
  assert.equal(batchTransfers(c, "grape", "performance"), `${wallet},1234.5`);
  assert.equal(batchTransfers(c, "usdc", "performance"), `${wallet},2`);
  assert.equal(batchTransfers(c, "grape", "merit"), `${wallet},65.5`);
  assert.equal(batchTransfers(c, "usdc", "merit"), `${wallet},3.25`);
  assert.equal(
    batchTransfers(c, "sol", "performance"),
    `${wallet},0.123456789`,
  );
  assert.equal(batchTransfers(c, "sol", "merit"), "");
});

test("draft recipient previews show calculated rewards without bypassing ready-export checks", () => {
  const c = fixture();
  c.policyConfirmed = false;
  c.contributions[0].reviewed = false;
  assert.ok(batchTransferPreview(c, "usdc", "performance").includes(wallet));
  assert.throws(() => batchTransfers(c, "usdc", "performance"));
  c.members[0].wallet = "";
  assert.ok(
    batchTransferPreview(c, "usdc", "performance").includes(
      "[wallet required]",
    ),
  );
});
