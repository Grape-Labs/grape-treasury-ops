import { test } from "node:test";
import assert from "node:assert/strict";
import {
  currentRewardMonth,
  rewardMonthLabel,
  startRewardMonth,
} from "../lib/reward-period";
import { freshCycle } from "../lib/rewards";
test("month recommendations use Athens time, including UTC month boundaries", () => {
  assert.equal(currentRewardMonth(new Date("2026-12-06T12:00Z")), "2026-12");
  assert.equal(currentRewardMonth(new Date("2026-11-30T22:30Z")), "2026-12");
  assert.equal(rewardMonthLabel("2026-12"), "December 2026");
  assert.throws(() => rewardMonthLabel("2026-13"));
});
test("starting a new month keeps worksheet inputs, clears review/publication state and does not mutate the source", () => {
  const c = freshCycle();
  c.period = "November 2026";
  c.policyConfirmed = true;
  c.contributions = [
    {
      id: "row",
      member: "member",
      category: "task",
      level: 66,
      evidence: "Saved work",
      reviewed: true,
    },
  ];
  c.proposalTextEdits = { grip: { text: "Old proposal", basis: "old" } };
  const next = startRewardMonth(c, "2026-12");
  assert.equal(next.period, "December 2026");
  assert.equal(next.proposalPeriods?.merit, "Q4 2026");
  assert.equal(next.contributions[0].level, 66);
  assert.equal(next.contributions[0].reviewed, false);
  assert.equal(next.policyConfirmed, false);
  assert.equal(next.proposalTextEdits, undefined);
  assert.equal(next.proposalGistGuides, undefined);
  assert.deepEqual(next.calls, []);
  assert.equal(c.period, "November 2026");
  assert.equal(c.contributions[0].reviewed, true);
});
