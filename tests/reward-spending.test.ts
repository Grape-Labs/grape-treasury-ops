import { test } from "node:test";
import assert from "node:assert/strict";
import {
  monthlyRewardSpending,
  plannedMonthlySpend,
} from "../lib/reward-spending";
import { freshCycle } from "../lib/rewards";
test("monthly spending averages quarterly Merit, includes cash rewards and excludes GRAPE grants", () => {
  const c = freshCycle();
  c.period = "December 2026";
  c.months = 3;
  c.members = [{ id: "one", name: "Synthetic", wallet: "" }];
  c.performance = { grape: 1_000_000, usdc: 2500, sol: 2 };
  c.merit = { grape: 1_000_000, usdc: 3000, sol: 0 };
  c.categories = [
    {
      id: "p",
      name: "Performance",
      track: "performance",
      ratio: 1,
      singleCap: 1,
      multiCap: 1,
    },
    {
      id: "m",
      name: "Merit",
      track: "merit",
      ratio: 1,
      singleCap: 1,
      multiCap: 1,
    },
  ];
  c.contributions = [
    {
      id: "p",
      member: "one",
      category: "p",
      level: 100,
      evidence: "",
      reviewed: false,
    },
    {
      id: "m",
      member: "one",
      category: "m",
      level: 100,
      evidence: "",
      reviewed: false,
    },
  ];
  const plan = monthlyRewardSpending(c);
  assert.equal(plan.usdc, 5500);
  assert.equal(plan.sol, 2);
  assert.equal(plan.reviewed, false);
  assert.equal(plannedMonthlySpend(plan.usdc, plan.sol, 1000, 1, 100), 6700);
});
test("planned spending requires finite valid amounts and necessary quotes, without silently treating missing SOL prices as zero", () => {
  assert.equal(plannedMonthlySpend(5500, 2, 1000, 1, null), null);
  assert.equal(plannedMonthlySpend(5500, 0, 1000, 1, null), 6500);
  assert.equal(plannedMonthlySpend(5500, 0, 1000, null, 100), null);
  assert.equal(plannedMonthlySpend(-1, 0, 1000, 1, 100), null);
  assert.equal(plannedMonthlySpend(0, 0, 0, 1, null), null);
});
