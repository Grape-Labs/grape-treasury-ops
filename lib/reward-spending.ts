import { calculateRewards, type RewardCycle } from "./rewards";
export function monthlyRewardSpending(cycle: RewardCycle) {
  const result = calculateRewards(cycle);
  return {
    usdc: result.members.reduce(
      (sum, m) => sum + m.performance.usdc + m.merit.usdc / cycle.months,
      0,
    ),
    sol: result.members.reduce((sum, m) => sum + m.performance.sol, 0),
    period: cycle.proposalPeriods?.performance || cycle.period,
    reviewed:
      cycle.policyConfirmed && cycle.contributions.every((row) => row.reviewed),
  };
}
export function plannedMonthlySpend(
  usdc: number,
  sol: number,
  recurring: number,
  usdcPrice: number | null,
  solPrice: number | null,
): number | null {
  if (
    [usdc, sol, recurring].some(
      (value) => !Number.isFinite(value) || value < 0,
    ) ||
    usdcPrice === null ||
    !Number.isFinite(usdcPrice) ||
    usdcPrice <= 0 ||
    (sol > 0 &&
      (solPrice === null || !Number.isFinite(solPrice) || solPrice <= 0))
  )
    return null;
  const total = (usdc + recurring) * usdcPrice + sol * (solPrice ?? 0);
  return Number.isFinite(total) && total > 0 ? total : null;
}
