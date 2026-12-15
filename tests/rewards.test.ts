import { test } from "node:test";
import assert from "node:assert/strict";
import {
  freshCycle,
  calculateRewards,
  parseCycle,
  proposalIssues,
  proposalReviewRows,
  rewardProposal,
  type RewardCycle,
} from "../lib/rewards";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
function fixture(
  track: "performance" | "merit",
  levels: number[],
): RewardCycle {
  const c = freshCycle();
  c.period = "October 2026";
  c.months = 1;
  c.policyConfirmed = true;
  c.categories = [
    { id: "task", name: "Task", track, ratio: 1, singleCap: 1, multiCap: 1 },
  ];
  c.performance = { grape: 100, usdc: 100, sol: 10 };
  c.merit = { grape: 100, usdc: 101, sol: 0 };
  c.members = levels.map((_, i) => ({
    id: String(i),
    name: `Member ${i}`,
    wallet: i === 0 ? wallet : "",
  }));
  c.contributions = levels.map((level, i) => ({
    id: String(i),
    member: String(i),
    category: "task",
    level,
    evidence: "Call recap",
    reviewed: true,
  }));
  return c;
}
test("GRIPv3 Performance uses active count and weighted multi cap", () => {
  let c = fixture("performance", [66, 0]);
  assert.equal(calculateRewards(c).rows[0].amount.grape, 66);
  c = fixture("performance", [66, 33, 0]);
  c.categories[0].multiCap = 0.66;
  const r = calculateRewards(c);
  assert.ok(Math.abs(r.rows[0].amount.grape - 44) < 1e-10);
  assert.ok(Math.abs(r.rows[1].amount.grape - 22) < 1e-10);
  assert.equal(r.rows[2].amount.grape, 0);
});
test("Merit counts zero rows for a sole positive score and rounds USDC per row", () => {
  const c = fixture("merit", [66, 0]);
  c.months = 3;
  const r = calculateRewards(c);
  assert.equal(r.rows[0].amount.grape, 99);
  assert.equal(r.rows[0].amount.usdc, 100);
  assert.equal(r.rows[0].amount.sol, 0);
  assert.equal(r.rows[1].amount.grape, 0);
});
test("Merit distributes proportionally when multiple scores are positive", () => {
  const r = calculateRewards(fixture("merit", [66, 33, 0]));
  assert.ok(Math.abs(r.rows[0].amount.grape - (100 * 2) / 3) < 1e-10);
  assert.equal(r.rows[0].amount.usdc, 67);
  assert.equal(r.rows[1].amount.usdc, 34);
});
test("all zero categories remain unpaid and never produce NaN", () => {
  for (const track of ["performance", "merit"] as const) {
    const r = calculateRewards(fixture(track, [0, 0]));
    assert.deepEqual(r.allocated, { grape: 0, usdc: 0, sol: 0 });
  }
});
test("member caps apply after aggregation and do not redistribute", () => {
  const c = fixture("performance", [100]);
  c.performanceGrapeCap = 25;
  const r = calculateRewards(c);
  assert.equal(r.members[0].uncapped.grape, 100);
  assert.equal(r.members[0].total.grape, 25);
  assert.equal(r.remaining.grape, 175); // includes the unused Merit budget
  assert.equal(r.members[0].total.usdc, 100); // GUBA REF has no member cap
});
test("proposal requires policy, period, reviewed contributions and unique wallets; work notes are optional", () => {
  const c = fixture("performance", [100]);
  assert.deepEqual(proposalIssues(c), []);
  c.contributions[0].evidence = "";
  assert.deepEqual(proposalIssues(c), []);
  c.policyConfirmed = false;
  c.contributions[0].reviewed = false;
  c.contributions[0].evidence = "";
  assert.ok(proposalIssues(c).some((s) => s.includes("Confirm")));
  assert.ok(
    proposalIssues(c).some((s) => s.includes("Review every contribution")),
  );
  assert.match(rewardProposal(c), /DRAFT/);
  const two = fixture("performance", [100, 100]);
  two.members[1].wallet = wallet;
  assert.ok(proposalIssues(two).some((s) => s.includes("distinct")));
});
test("import rejects nonfinite pools, duplicate member/category entries and missing references", () => {
  const c = fixture("merit", [66]);
  assert.deepEqual(parseCycle(JSON.parse(JSON.stringify(c))), c);
  assert.throws(() =>
    parseCycle({ ...c, performance: { ...c.performance, grape: Infinity } }),
  );
  assert.throws(() =>
    parseCycle({
      ...c,
      contributions: [
        ...c.contributions,
        { ...c.contributions[0], id: "other" },
      ],
    }),
  );
  assert.throws(() => parseCycle({ ...c, members: [] }));
  assert.throws(() => parseCycle({ ...c, merit: { ...c.merit, sol: 1 } }));
});
test("rounding overbudget is flagged and proposal text cannot inject table rows", () => {
  const c = fixture("merit", [100, 100]);
  c.merit.usdc = 1;
  c.performance.usdc = 0;
  assert.ok(proposalIssues(c).some((s) => s.includes("exceed")));
  c.members[0].name = "Injected|row\n# Heading";
  assert.ok(!rewardProposal(c).includes("Injected|row"));
});

test("matches anonymous October GRIPv3 workbook task outputs for both tracks", async () => {
  const { default: source } = await import("./fixtures/gripv3-rewards.json");
  for (const track of ["performance", "merit"] as const) {
    const c = freshCycle();
    const [grape, usdc, sol, meritGrape, meritUsdc] = source.budget;
    c.performance = { grape, usdc, sol };
    c.merit = { grape: meritGrape, usdc: meritUsdc, sol: 0 };
    c.months = 3;
    c.members = source[track].map((_, i) => ({
      id: String(i),
      name: `Anonymous ${i}`,
      wallet: "",
    }));
    c.contributions = source[track].map((r, i) => ({
      id: String(i),
      member: String(i),
      category: c.categories.find(
        (cat) => cat.track === track && cat.name === r.category,
      )!.id,
      level: r.level,
      evidence: "",
      reviewed: false,
    }));
    const actual = calculateRewards(c).rows;
    actual.forEach((row, i) => {
      (["grape", "usdc", "sol"] as const).forEach((token, j) =>
        assert.ok(
          Math.abs(row.amount[token] - Number(source[track][i].expected[j])) <
            1e-6,
          `${track} row ${i} ${token}: ${row.amount[token]} vs ${source[track][i].expected[j]}`,
        ),
      );
    });
  }
});

test("zero rewards require neither wallet checks nor contribution review", () => {
  const c = fixture("performance", [100, 0]);
  c.contributions[1].reviewed = false;
  assert.deepEqual(proposalIssues(c), []);
  c.contributions[0].reviewed = false;
  assert.deepEqual(proposalReviewRows(c).pending, [c.contributions[0]]);
  assert.ok(proposalIssues(c).some((issue) => issue.includes("Review")));
});

test("wallet and review checks apply only to the selected proposal's rewards", () => {
  const c = fixture("performance", [100, 100]);
  c.performanceGrapeCap = 0;
  c.contributions.forEach((row) => { row.reviewed = false; });
  assert.equal(proposalReviewRows(c, {track: "performance", tokens: ["grape"]}).pending.length, 0);
  assert.deepEqual(proposalReviewRows(c, {track: "performance", tokens: ["usdc"]}).pending, c.contributions);
  const grapeIssues = proposalIssues(c, { track: "performance", tokens: ["grape"], period: c.period });
  assert.ok(!grapeIssues.some((issue) => issue.includes("wallet") || issue.includes("Review")));
  const usdcIssues = proposalIssues(c, { track: "performance", tokens: ["usdc"], period: c.period });
  assert.ok(usdcIssues.some((issue) => issue.includes("wallet")));
  assert.ok(usdcIssues.some((issue) => issue.includes("Review")));
});


test("proposal document links survive draft reload and remain scoped by program", () => {
  const c = fixture("performance", [100]);
  c.proposalDocuments = {
    grip: { url: "https://gist.github.com/member/abcdef123", text: "Reviewed GRIP proposal" },
    guba: { url: "https://gist.github.com/member/abcdef456" },
  };
  const restored = parseCycle(JSON.parse(JSON.stringify(c)));
  assert.deepEqual(restored.proposalDocuments, c.proposalDocuments);
  assert.equal(restored.policyConfirmed, true);
  c.proposalDocuments.grip = { url: "javascript:alert(1)" };
  assert.throws(() => parseCycle(c), /document URL/);
  c.proposalDocuments.grip = { url: "https://user:secret@example.com/proposal" };
  assert.throws(() => parseCycle(c), /document URL/);
});
