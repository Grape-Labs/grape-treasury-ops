import { test } from "node:test";
import assert from "node:assert/strict";
import {
  managerPeriods,
  importManagerPeriod,
} from "../lib/grape-manager-import";
function fixture() {
  const pool = {
    id: "task",
    taskName: "Task",
    poolRatio: 1,
    poolCapSingle: 50,
    poolCapMulti: 100,
    weightLevels: { level0: 0, level1: 33, level2: 66, level3: 100 },
  };
  return {
    version: "2.4",
    appName: "Grape Manager",
    data: {
      emissionsConfig: {
        months: 3,
        maxUserCapPct: 25,
        customBudgets: {
          perform: 1000,
          guba: 100,
          sol: 10,
          merit: 10,
          gubaMerit: 1,
        },
      },
    },
    multiPeriod: {
      activePeriodId: "p",
      periods: [
        {
          id: "p",
          name: "November 2026",
          months: 3,
          maxUserCapPct: 25,
          budgets: {
            perform: 1000,
            guba: 100,
            sol: 10,
            merit: 10,
            gubaMerit: 1,
          },
          members: [
            {
              id: "member",
              name: "Synthetic Member",
              walletAddress: "",
              discordId: "123456789012345678",
            },
          ],
          pools: [pool],
          scoreEntries: [
            {
              id: "score",
              memberName: "Synthetic Member",
              taskId: "task",
              weightLevel: 2,
              notes: "Review work",
            },
          ],
          meritConfig: {
            totalPoolGrape: 300,
            totalPoolUsdc: 30,
            months: 3,
            maxUserCapPct: 50,
            scalePoolByMonths: true,
          },
          meritPools: [pool],
          meritScoreEntries: [],
        },
      ],
    },
  };
}
test("maps active period, separate budgets/caps and 0–3 levels without importing private auxiliary data", () => {
  const input = fixture();
  assert.equal(managerPeriods(input)[0].active, true);
  const { cycle } = importManagerPeriod(input, "p");
  assert.equal(cycle.contributions[0].level, 66);
  assert.equal(cycle.contributions[0].reviewed, false);
  assert.equal(cycle.policyConfirmed, false);
  assert.equal(cycle.merit.grape, 100);
  assert.equal(cycle.meritGrapeCap, 150);
  assert.equal(cycle.performanceGrapeCap, 250);
  assert.equal(cycle.performanceUsdcCap, 25);
  assert.equal(cycle.categories[0].singleCap, 0.5);
  assert.equal(cycle.categories.length, 2);
  assert.ok(!JSON.stringify(cycle).includes("123456789012345678"));
});
test("duplicate positive rows require explicit resolution, zero duplicates warn and missing member names keep empty wallets", () => {
  const input = fixture(),
    period = input.multiPeriod.periods[0];
  period.scoreEntries.push({
    ...period.scoreEntries[0],
    id: "duplicate",
    weightLevel: 3,
  });
  assert.throws(() => importManagerPeriod(input, "p"), /Multiple positive/);
  const resolved = importManagerPeriod(input, "p", true);
  assert.equal(resolved.cycle.contributions.length, 1);
  assert.equal(resolved.cycle.contributions[0].level, 100);
  assert.ok(resolved.warnings.some((w) => w.includes("highest level")));
  period.scoreEntries[1].weightLevel = 0;
  assert.ok(
    importManagerPeriod(input, "p").warnings.some((w) =>
      w.includes("denominator"),
    ),
  );
  period.scoreEntries.push({
    ...period.scoreEntries[0],
    id: "orphan",
    memberName: "Missing Synthetic Member",
  });
  const orphan = importManagerPeriod(input, "p");
  assert.equal(orphan.cycle.members.length, 2);
  assert.equal(orphan.cycle.members[1].wallet, "");
});
test("rejects unknown versions, periods, missing tasks, custom levels and invalid amounts", () => {
  assert.throws(() => managerPeriods({ ...fixture(), version: "unknown" }));
  assert.throws(() => importManagerPeriod(fixture(), "missing"));
  const input = fixture();
  input.multiPeriod.periods[0].scoreEntries[0].taskId = "missing";
  assert.throws(() => importManagerPeriod(input, "p"), /missing task/);
  const custom = fixture();
  custom.multiPeriod.periods[0].pools[0].weightLevels.level1 = 40;
  assert.throws(() => importManagerPeriod(custom, "p"), /Custom/);
  const negative = fixture();
  negative.multiPeriod.periods[0].budgets.perform = -1;
  assert.throws(() => importManagerPeriod(negative, "p"), /amount/);
});

test("one period imports Performance and Merit worksheets together without task/row ID collisions", () => {
  const input = fixture(),
    period = input.multiPeriod.periods[0];
  const withMerit = {
    ...input,
    multiPeriod: {
      ...input.multiPeriod,
      periods: [
        {
          ...period,
          meritScoreEntries: [{ ...period.scoreEntries[0], weightLevel: 1 }],
        },
      ],
    },
  };
  const { cycle } = importManagerPeriod(withMerit, "p");
  const performance = cycle.contributions.find(
    (row) => row.category === "performance:task",
  );
  const merit = cycle.contributions.find(
    (row) => row.category === "merit:task",
  );
  assert.ok(performance && merit);
  assert.equal(performance.level, 66);
  assert.equal(merit.level, 33);
  assert.equal(performance.member, merit.member);
  assert.notEqual(performance.id, merit.id);
  assert.equal(cycle.members.length, 1);
});
