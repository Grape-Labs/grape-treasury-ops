import { test } from "node:test";
import assert from "node:assert/strict";
import { freshCycle, calculateRewards, parseCycle } from "../lib/rewards";
import {
  editContribution,
  REWARD_LEVELS,
  rewardRuleDescription,
} from "../lib/reward-scoring";
import { inputFingerprint, importedSnapshotActive } from "../lib/reward-source";
import { streamProposal } from "../lib/reward-proposals";
function fixture() {
  const c = freshCycle();
  c.period = "October 2026";
  c.policyConfirmed = true;
  c.members = [
    {
      id: "a",
      name: "Alex",
      wallet: "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL",
    },
    {
      id: "b",
      name: "Member B",
      wallet: "CTAEFZWNCgMLxQEgQGUzxCmbewFx5m4fno5uKX14yHnT",
    },
  ];
  c.categories = [
    {
      id: "task",
      name: "Task",
      track: "performance",
      ratio: 1,
      singleCap: 1,
      multiCap: 1,
    },
  ];
  c.performance = { grape: 100, usdc: 10, sol: 1 };
  c.contributions = c.members.map((m, i) => ({
    id: m.id,
    member: m.id,
    category: "task",
    level: i === 0 ? 66 : 33,
    evidence: "DAO call work review",
    reviewed: true,
  }));
  return c;
}
test("four level choices map to exact scores, and changing one row redistributes peers immediately", () => {
  assert.deepEqual(
    REWARD_LEVELS.map((l) => l.value),
    [0, 33, 66, 100],
  );
  const c = fixture(),
    before = calculateRewards(c);
  const next = editContribution(c, "a", { level: 0 }),
    after = calculateRewards(next);
  assert.equal(after.rows[0].amount.grape, 0);
  assert.equal(after.rows[1].amount.grape, 33);
  assert.ok(before.rows[1].amount.grape > 33);
  assert.equal(next.contributions[0].reviewed, false);
  assert.equal(next.contributions[1].reviewed, true);
  assert.equal(next.policyConfirmed, false);
  assert.equal(c.contributions[0].level, 66);
});
test("scoring edits validate member/task/level, preserve source scores and allow native review without external evidence", () => {
  const c = fixture();
  c.contributions[0].importedLevel = 66;
  assert.equal(
    editContribution(c, "a", { level: 100 }).contributions[0].importedLevel,
    66,
  );
  assert.throws(() => editContribution(c, "a", { level: 50 }), /Level/);
  assert.throws(
    () => editContribution(c, "a", { member: "missing" }),
    /valid member/,
  );
  assert.throws(() => editContribution(c, "a", { member: "b" }), /already/);
  const empty = editContribution(c, "a", { evidence: "" });
  assert.equal(empty.contributions[0].reviewed, false);
  assert.equal(
    editContribution(empty, "a", { reviewed: true }).contributions[0].reviewed,
    true,
  );
});
test("task guidance remains private descriptive metadata without altering source payouts", () => {
  const c = fixture();
  c.sheetImport = {
    source: "source.xlsx",
    importedAt: new Date().toISOString(),
    profile: "GRIPv3",
    mode: "snapshot",
    fingerprint: inputFingerprint(c),
    allocations: [],
    totals: {
      performance: { grape: 0, usdc: 0, sol: 0 },
      merit: { grape: 0, usdc: 0, sol: 0 },
    },
    warnings: [],
    blockers: [],
    sheets: [],
  };
  c.categories[0].levelGuidance = {
    66: "Delivered the agreed recap; final documentation remains.",
  };
  assert.ok(importedSnapshotActive(c));
  assert.ok(!streamProposal(c, "grip").includes("Delivered the agreed recap"));
  assert.equal(
    c.categories[0].levelGuidance[66],
    "Delivered the agreed recap; final documentation remains.",
  );
  assert.doesNotThrow(() => parseCycle(JSON.parse(JSON.stringify(c))));
});
test("GRIPv2 keeps whole-unit GRAPE rounding and distinct sole-contributor denominators", () => {
  const c = fixture();
  c.calculationProfile = "gripv2";
  c.contributions[1].level = 0;
  const row = calculateRewards(c).rows[0];
  assert.equal(row.amount.grape, 66); // active count = 1
  assert.equal(row.amount.usdc, 3); // all row count = 2, 10 / 2 × .66, rounded
  assert.equal(row.amount.sol, 0.33);
  assert.match(rewardRuleDescription(c, "performance"), /GRIPv2/);
  assert.match(streamProposal(c, "grip"), /GRIPv2/);
});
test("GRIPv2 edits match anonymous December sheet outputs across the imported score rows", async () => {
  const { default: source } = await import("./fixtures/gripv2-rewards.json");
  const c = freshCycle();
  c.calculationProfile = "gripv2";
  c.performance = source.performance;
  c.merit = source.merit;
  c.months = source.months;
  c.categories = source.categories as typeof c.categories;
  c.members = source.rows.map((_, i) => ({
    id: String(i),
    name: `Anonymous ${i}`,
    wallet: "",
  }));
  c.contributions = source.rows.map((r, i) => ({
    id: String(i),
    member: String(i),
    category: r.category,
    level: r.level,
    evidence: "",
    reviewed: false,
  }));
  calculateRewards(c).rows.forEach((row, i) =>
    (["grape", "usdc", "sol"] as const).forEach((token, j) =>
      assert.ok(
        Math.abs(row.amount[token] - source.rows[i].expected[j]) <
          Math.max(1e-6, source.rows[i].expected[j] * 1e-8),
        `row ${i} ${token}`,
      ),
    ),
  );
});

test("zero-award worksheet filtering uses export precision and preserves positive levels in source-payout mode", async () => {
  const { scoringRowHasAward } = await import("../lib/reward-scoring");
  assert.equal(scoringRowHasAward(0, { grape: 0, usdc: 0, sol: 0 }), false);
  assert.equal(
    scoringRowHasAward(100, { grape: 0.0000001, usdc: 0, sol: 0 }),
    false,
  );
  assert.equal(
    scoringRowHasAward(33, { grape: 0, usdc: 0, sol: 0.000000001 }),
    true,
  );
  assert.equal(scoringRowHasAward(66, undefined, false), true);
  assert.equal(scoringRowHasAward(0, undefined, false), false);
});
