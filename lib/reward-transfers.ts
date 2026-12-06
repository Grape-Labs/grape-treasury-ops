import { validAddress } from "./treasury";
import {
  calculateRewards,
  proposalIssues,
  type Amounts,
  type RewardCycle,
} from "./rewards";

export type TransferScope = "performance" | "merit" | "combined";
export const TRANSFER_STREAMS = [
  {
    id: "performance-grape",
    label: "GRIP Performance — GRAPE governance power",
    scope: "performance",
    token: "grape",
  },
  {
    id: "guba-usdc",
    label: "GUBA Performance — USDC",
    scope: "performance",
    token: "usdc",
  },
  {
    id: "performance-sol",
    label: "GUBA SOL incentive — SOL",
    scope: "performance",
    token: "sol",
  },
  {
    id: "merit-grape",
    label: "GRAPE Merit — GRAPE governance power",
    scope: "merit",
    token: "grape",
  },
  {
    id: "guba-merit-usdc",
    label: "GUBA Merit — USDC",
    scope: "merit",
    token: "usdc",
  },
  {
    id: "combined-grape",
    label: "Combined rewards — GRAPE",
    scope: "combined",
    token: "grape",
  },
  {
    id: "combined-usdc",
    label: "Combined rewards — USDC",
    scope: "combined",
    token: "usdc",
  },
  {
    id: "combined-sol",
    label: "Combined rewards — SOL",
    scope: "combined",
    token: "sol",
  },
] as const;

// Governance batch entry expects bare wallet,amount rows, separately per token.
// Match the proposal allocation export precision and omit amounts rounding to zero.
export function batchTransfers(
  cycle: RewardCycle,
  token: keyof Amounts,
  scope: TransferScope = "combined",
): string {
  const issues = proposalIssues(
    cycle,
    scope === "combined"
      ? undefined
      : {
          track: scope,
          tokens: [token],
          period: cycle.proposalPeriods?.[scope] ?? cycle.period,
        },
  );
  if (issues.length) throw Error(issues.join(" "));
  return batchTransferPreview(cycle, token, scope);
}
// Draft preview is deliberately separate from validated, ready-to-use exports.
export function batchTransferPreview(
  cycle: RewardCycle,
  token: keyof Amounts,
  scope: TransferScope = "combined",
): string {
  const decimals = token === "sol" ? 9 : 6;
  return calculateRewards(cycle)
    .members.flatMap((member) => {
      const amount = (scope === "combined" ? member.total : member[scope])[
        token
      ]
        .toFixed(decimals)
        .replace(/\.?0+$/, "");
      return Number(amount) > 0
        ? [
            `${validAddress(member.wallet) ? member.wallet : "[wallet required]"},${amount}`,
          ]
        : [];
    })
    .join("\n");
}
