import { freshCycle, parseCycle } from "./rewards";
import { REWARD_TEMPLATES } from "./reward-proposals";

import type { ProposalSnapshotData } from "./proposal-snapshot";

export function compareRewards(before: ProposalSnapshotData, after: ProposalSnapshotData) {
  if (before.program !== after.program || before.period !== after.period)
    throw Error("Select revisions from the same program and period.");
  const byWallet = (data: ProposalSnapshotData) => new Map(data.rows.filter(row => row.wallet).map(row => [row.wallet, row]));
  const left = byWallet(before);
  const right = byWallet(after);
  const wallets = new Set([...left.keys(), ...right.keys()]);
  const affected = [...wallets].filter(wallet => before.tokens.some(({ token }) =>
    Number(left.get(wallet)?.amounts[token] ?? 0) !== Number(right.get(wallet)?.amounts[token] ?? 0)));
  const totals = before.tokens.map(({ token, distribution }) => {
    const current = after.tokens.find(item => item.token === token)!.distribution;
    const delta = Number((Number(current) - Number(distribution)).toFixed(token === "sol" ? 9 : 6));
    return { token, distribution, current, delta };
  });
  // Participant numbers are positional. Compare anonymous rows as groups, never as identities.
  function levels(data: ProposalSnapshotData) {
    const names = new Map(data.tasks.map(task => [task.id, task.name]));
    const values = new Map<string, number[]>();
    for (const row of data.rows) {
      for (const { task, level } of row.levels) {
        const key = JSON.stringify([names.get(task), row.wallet]);
        const group = values.get(key) ?? [];
        group.push(level);
        values.set(key, group);
      }
    }
    return values;
  }
  const oldLevels = levels(before);
  const newLevels = levels(after);
  const changes = [];
  for (const key of new Set([...oldLevels.keys(), ...newLevels.keys()])) {
    const [task, wallet] = JSON.parse(key) as [string, string];
    const scores = (values?: number[]) => values?.sort((a,b) => a-b).map(n => n + "%").join(", ") ?? "—";
    const from = scores(oldLevels.get(key));
    const to = scores(newLevels.get(key));
    if (from !== to) changes.push({ task, wallet, from, to });
  }
  return { affected, totals, changes };
}

export function publicPeriodSetup(data: ProposalSnapshotData) {
  const cycle = freshCycle();
  const track = REWARD_TEMPLATES[data.program].track;
  cycle.period = data.period;
  cycle.proposalProgram = data.program;
  cycle.calculationProfile = data.profile === "gripv2" ? "gripv2" : "gripv3";
  if (track === "merit") cycle.months = data.months;
  for (const {token, budget, cap} of data.tokens) {
    cycle[track][token] = budget / (track === "merit" ? data.months : 1);
    if (track === "performance") {
      if (token === "grape") cycle.performanceGrapeCap = cap;
      if (token === "usdc") cycle.performanceUsdcCap = cap;
      if (token === "sol") cycle.performanceSolCap = cap;
    } else if (token === "grape") cycle.meritGrapeCap = cap;
    else cycle.meritUsdcCap = cap;
  }
  cycle.categories = [
    ...cycle.categories.filter(category => category.track !== track),
    ...data.tasks.map(task => ({
      id: task.id, name: task.name, track, ratio: task.weight, tokenRatios: task.tokenWeights,
      singleCap: task.singleCap, multiCap: task.multiCap,
    })),
  ];
  for (const row of data.rows) {
    if (!row.levels.length && !row.wallet) continue;
    const member = crypto.randomUUID();
    cycle.members.push({ id: member, name: row.participant, wallet: row.wallet });
    for (const level of row.levels) {
      cycle.contributions.push({ id: crypto.randomUUID(), member, category: level.task, level: 0, reviewed: false, evidence: "" });
    }
  }
  return parseCycle(cycle);
}
