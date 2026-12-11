import test from "node:test";
import assert from "node:assert/strict";
import { rewardPeriodHints, shouldShowPeriodHints } from "../lib/reward-period-hints";
import { freshCycle } from "../lib/rewards";
import type { RecentProposalCheck } from "../lib/governance-conflicts";
const now = new Date("2026-12-11T12:00:00Z");
function check(...titles: [string, string][]): RecentProposalCheck {
  return { checkedAt: now.toISOString(), proposals: titles.map(([title, state], index) => ({ id: `proposal-${index}`, title, state, createdAt: now.toISOString(), descriptionUrl: "" })) };
}
test("December hints use November Performance and the completed Q3 Merit, without changing the worksheet", () => {
  const hints = rewardPeriodHints(check(), now);
  assert.equal(hints.length, 4);
  assert.deepEqual(hints.filter((hint) => hint.program === "grip").map((hint) => hint.period), ["November 2026"]);
  assert.equal(hints.find((hint) => hint.program === "grapeMerit")?.period, "Q3 2026");
  assert.ok(hints.every((hint) => hint.possibleGap));
});
test("existing November drafts are continuation hints, cancelled attempts do not count as coverage", () => {
  const hints = rewardPeriodHints(check(["GRIP Performance November 2026", "Draft"], ["GUBA Performance November 2026", "Cancelled"]), now);
  assert.equal(hints.find((hint) => hint.program === "grip")?.proposals[0].state, "Draft");
  assert.equal(hints.find((hint) => hint.program === "guba")?.possibleGap, true);
});
test("older catch-up gaps need a completed predecessor; completed periods are omitted", () => {
  const hints = rewardPeriodHints(check(["GRIP Performance September 2026", "Completed"], ["GUBA Performance November 2026", "Completed"], ["Approve GRAPE Merit Rewards for Q3 2026", "Completed"]), now);
  assert.deepEqual(hints.filter((hint) => hint.program === "grip").map((hint) => hint.period), ["October 2026", "November 2026"]);
  assert.equal(hints.some((hint) => hint.program === "guba"), false);
  assert.equal(hints.some((hint) => hint.program === "grapeMerit"), false);
});
test("year boundaries use December and Q4 of the previous year", () => {
  const hints = rewardPeriodHints(check(), new Date("2027-01-15T12:00:00Z"));
  assert.equal(hints[0].period, "December 2026");
  assert.equal(hints.find((hint) => hint.program === "gubaMerit")?.period, "Q4 2026");
});
test("shared or imported work skips hints regardless of today's month", () => {
  const cycle = freshCycle(); cycle.period = "September 2026";
  assert.equal(shouldShowPeriodHints(cycle, true), false);
  assert.equal(shouldShowPeriodHints(cycle, false), true);
  const lineage = { cycleId: "test", revision: 1, hash: "hash", periodKey: "period" };
  assert.equal(shouldShowPeriodHints({ ...cycle, versionLineage: lineage }, false), false);
  assert.equal(shouldShowPeriodHints({ ...cycle, forkedFrom: lineage }, false), false);
});
