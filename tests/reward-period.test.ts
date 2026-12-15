import { test } from "node:test";
import assert from "node:assert/strict";
import {
  currentRewardMonth,
  newPeriodWorksheet,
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

test("a fresh period carries assignments and budgets without carrying earned scores or publication state", () => {
  const prior = freshCycle();
  prior.period = "December 2026";
  prior.performance.grape = 2500;
  prior.members = [{ id: "a", wallet: "", name: "Member A" }];
  prior.contributions = [{ id: "r", member: "a", category: prior.categories[0].id,
    level: 100, reviewed: true, evidence: "December work", importedLevel: 66, importProvenance: "old sheet" }];
  prior.calls = [{ id: "call", date: "", title: "", attendees: [], notes: "prior notes" }];
  prior.proposalDocuments = { grip: { url: "https://example.com/previous" } };
  const next = newPeriodWorksheet(prior, "2027-01", "Q1 2027");
  assert.deepEqual(next.proposalPeriods, { performance: "January 2027", merit: "Q1 2027" });
  assert.deepEqual(next.members, prior.members);
  assert.equal(next.performance.grape, 2500);
  assert.deepEqual(next.contributions[0], { id: "r", member: "a", category: prior.categories[0].id, level: 0, reviewed: false, evidence: "" });
  assert.equal(next.proposalDocuments, undefined);
  assert.deepEqual(next.calls, []);
  assert.equal(prior.contributions[0].level, 100);
});

test("mid-quarter rollover keeps Merit scores, notes, reviews and links", () => {
  const prior = freshCycle();
  prior.proposalPeriods = { performance: "October 2026", merit: "Q4 2026" };
  prior.contributions = ["performance", "merit"].map(track => ({
    id: track, category: prior.categories.find(item => item.track === track)!.id,
    member: "member", level: 100, reviewed: true, evidence: track,
  }));
  prior.proposalDocuments = { grip: { url: "https://example.com/g" }, grapeMerit: { url: "https://example.com/m" } };
  const next = newPeriodWorksheet(prior, "2026-11", "Q4 2026");
  assert.equal(next.contributions[0].level, 0);
  assert.deepEqual(next.contributions[1], prior.contributions[1]);
  assert.deepEqual(next.proposalDocuments, { grapeMerit: prior.proposalDocuments.grapeMerit });
  assert.equal(prior.contributions[0].level, 100);
  const quarter = newPeriodWorksheet(prior, "2026-10", "Q1 2027");
  assert.equal(quarter.contributions[1].level, 0);
  assert.equal(quarter.contributions[0].level, 100);
});
