import {
  calculateRewards,
  proposalIssues,
  SOURCE,
  type Amounts,
  type RewardCycle,
} from "./rewards";
import { parseProposalGuideUrl, type ProposalGuide } from "./proposal-guides";
import { rewardRuleDescription } from "./reward-scoring";
import { importedSnapshotActive, rewardFormulaProfile } from "./reward-source";

const REALM = "By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip";
const proposal = (id: string) =>
  `https://www.governance.so/proposal/${REALM}/${id}`;
export const REWARD_TEMPLATES = {
  grip: {
    label: "GRIP Performance",
    track: "performance",
    tokens: ["grape"],
    title: "GRIP Graperator Performance Emission",
    precedent: proposal("hc9U6ZbXm4C2f38d7ZsDz2ugrHkpQebDSf47M4HWMga"),
    precedentLabel: "Completed October 2026 GRIP Performance proposal",
    references: [
      [
        "GRIP Performance rationale",
        "https://dao.grapenetwork.org/t/proposal-grip-graperator-performance-emission-november-2023/1296",
      ],
    ],
  },
  guba: {
    label: "GUBA Performance & SOL incentives",
    track: "performance",
    tokens: ["usdc", "sol"],
    title: "GUBA Graperator Performance Emission",
    precedent: proposal("24SgxVLKF5mdr6fmfAwBK9qT487sTeFjHSqCzGJMGFvm"),
    precedentLabel: "Completed October 2026 GUBA Performance proposal",
    references: [
      [
        "GUBA budget pools and definitions",
        "https://dao.grapenetwork.org/t/proposal-grape-usdc-budget-allocations-guba-define-usdc-pools/1293",
      ],
      [
        "Archived GUBA pool definitions",
        "https://arweave.net/TQOwLgQIR8F9wJdqRcy0zR5Czdl3ywmOjocmxCqysuk",
      ],
      [
        "Symbolic SOL incentives proposal",
        proposal("HQ9UcJ7jyAfx6T213JLNkhZQRHNEHE798CYqsz7F8A5S"),
      ],
    ],
  },
  grapeMerit: {
    label: "GRAPE Merit",
    track: "merit",
    tokens: ["grape"],
    title: "Approve GRAPE Merit Rewards",
    precedent: proposal("3EVJNtfpT9FCaZH98JcjZsB3czBNT24C6tsoeURE4LSh"),
    precedentLabel: "Completed Q3 2026 GRAPE Merit proposal",
    references: [
      [
        "Quarterly Merit Performance Calculations 2026",
        "https://docs.google.com/spreadsheets/d/1NG7scEwbMO6xi6Vtr0I3oXGfIHEWBmgFDjbNPez4-7M/edit?gid=769433864",
      ],
      [
        "GRIP pool allocation rationale",
        "https://dao.grapenetwork.org/t/proposal-grape-rewards-incentives-pool-grip-define-allocations-and-start-work-perform-pool/1277",
      ],
      [
        "GRIPv2 historical rationale (not the active GRIPv3 rules)",
        "https://dao.grapenetwork.org/t/proposal-incentives-emissions-formula-templates-updates-gripv2/1309",
      ],
    ],
  },
  gubaMerit: {
    label: "GUBA Merit",
    track: "merit",
    tokens: ["usdc"],
    title: "Approve GUBA Merit Rewards",
    precedent: proposal("2PthJ9Ut9FPQzX8yEjnvpa8QReAohk7txSKvNHfZjRKa"),
    precedentLabel: "Completed Q3 2026 GUBA Merit proposal",
    references: [
      [
        "Quarterly Merit Performance Calculations 2026",
        "https://docs.google.com/spreadsheets/d/1NG7scEwbMO6xi6Vtr0I3oXGfIHEWBmgFDjbNPez4-7M/edit?gid=769433864",
      ],
      [
        "GUBA budget pools and definitions",
        "https://dao.grapenetwork.org/t/proposal-grape-usdc-budget-allocations-guba-define-usdc-pools/1293",
      ],
      [
        "Archived GUBA pool definitions",
        "https://arweave.net/TQOwLgQIR8F9wJdqRcy0zR5Czdl3ywmOjocmxCqysuk",
      ],
    ],
  },
} as const;
export type RewardTemplate = keyof typeof REWARD_TEMPLATES;
export function reviewedProposalGuide(key: RewardTemplate): ProposalGuide {
  const t = REWARD_TEMPLATES[key];
  const period =
    t.track === "merit" ? "Q3 2026 (July-September)" : "October 2026";
  return {
    ...parseProposalGuideUrl(t.precedent),
    title: `${t.title}${t.track === "merit" ? " for " : " | "}${period}`,
    state: "Completed (reviewed Dec 2, 2026)",
    verified: false,
    loadedAt: "2026-12-02",
    note: "Reviewed proposal reference. Load the link to check its current on-chain metadata and source text.",
  };
}
export const selectedProposalGuide = (
  c: RewardCycle,
  key: RewardTemplate,
): ProposalGuide => c.proposalGuides?.[key] ?? reviewedProposalGuide(key);
export const templateForStream = (id: string): RewardTemplate | null =>
  (
    ({
      "performance-grape": "grip",
      "guba-usdc": "guba",
      "performance-sol": "guba",
      "merit-grape": "grapeMerit",
      "guba-merit-usdc": "gubaMerit",
    }) as Record<string, RewardTemplate>
  )[id] ?? null;
const clean = (s: string) =>
  s
    .replace(
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069|`<>\[\]#*_\\]/g,
      " ",
    )
    .trim();
const safeSource = (s: string) =>
  s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ");
export const proposalPeriod = (c: RewardCycle, key: RewardTemplate) =>
  c.proposalPeriods?.[REWARD_TEMPLATES[key].track] || c.period;
export const streamProposalTitle = (c: RewardCycle, key: RewardTemplate) =>
  `${REWARD_TEMPLATES[key].title}${REWARD_TEMPLATES[key].track === "merit" ? " for " : " | "}${clean(proposalPeriod(c, key))}`;
const tokenDecimals = (token: keyof Amounts) => (token === "sol" ? 9 : 6);
export const tokenAmount = (n: number, token: keyof Amounts) =>
  n.toFixed(tokenDecimals(token)).replace(/\.?0+$/, "");
export function streamProposalIssues(c: RewardCycle, key: RewardTemplate) {
  const issues = proposalIssues(c);
  const t = REWARD_TEMPLATES[key];
  const result = calculateRewards(c);
  if (!proposalPeriod(c, key).trim())
    issues.push("Enter this proposal’s reward period.");
  if (
    !result.members.some((m) =>
      t.tokens.some(
        (token) => Number(tokenAmount(m[t.track][token], token)) > 0,
      ),
    )
  )
    issues.push("This proposal stream has no payable recipients.");
  return issues;
}
export function streamPolicyNotes(
  c: RewardCycle,
  key: RewardTemplate,
): string[] {
  const notes: string[] = [];
  if (REWARD_TEMPLATES[key].track === "performance") {
    const caps =
      key === "grip"
        ? ([["GRAPE", c.performanceGrapeCap, c.performance.grape]] as const)
        : ([
            ["USDC", c.performanceUsdcCap, c.performance.usdc],
            ["SOL", c.performanceSolCap, c.performance.sol],
          ] as const);
    for (const [token, cap, budget] of caps)
      if (
        budget > 0 &&
        (cap == null ||
          Math.abs(cap - budget * 0.25) > Math.max(1e-8, budget * 1e-8))
      )
        notes.push(
          `The October precedent sets a 25% per-member ${token} limit. Current draft cap: ${cap ?? "not set"}; 25% of this draft’s pool: ${budget * 0.25}. Confirm the applicable policy before submission.`,
        );
  }
  if (c.sheetImport?.profile === "GRIPv2")
    notes.push(
      `The source workbook is GRIPv2. This draft ${importedSnapshotActive(c) ? "preserves its saved payouts" : "recalculates using " + rewardFormulaProfile(c).toUpperCase()}. The 2026 precedent uses GRIPv3 and does not replace this draft’s selected rules.`,
    );
  return notes;
}
export function streamProposal(c: RewardCycle, key: RewardTemplate): string {
  const guide = selectedProposalGuide(c, key);
  const t = REWARD_TEMPLATES[key],
    result = calculateRewards(c),
    issues = streamProposalIssues(c, key);
  const selectedTokens = t.tokens as readonly (keyof Amounts)[];
  // Use exactly the rounded wallet amounts exported in each batch, then sum them.
  const recipients = result.members
    .map((m) => ({
      member: m,
      amounts: Object.fromEntries(
        selectedTokens.map((token) => [
          token,
          tokenAmount(m[t.track][token], token),
        ]),
      ) as Record<keyof Amounts, string>,
    }))
    .filter((r) =>
      selectedTokens.some((token) => Number(r.amounts[token]) > 0),
    );
  const total = (token: keyof Amounts) =>
    recipients.reduce((n, r) => n + Number(r.amounts[token]), 0);
  const budget = (token: keyof Amounts) =>
    c[t.track][token] * (t.track === "merit" ? c.months : 1);
  const describe = (get: (token: keyof Amounts) => number) =>
    selectedTokens
      .map(
        (token) => `${tokenAmount(get(token), token)} ${token.toUpperCase()}`,
      )
      .join(" and ");
  const notes = streamPolicyNotes(c, key);
  const source = c.sheetImport?.source ?? SOURCE;
  const worksheetIds =
    key === "grip"
      ? [
          ["Performance scores", "871403940"],
          ["Final GRIP rewards", "143735869"],
          ["Task pools and caps", "423000026"],
        ]
      : key === "guba"
        ? [
            ["Performance scores", "871403940"],
            ["Final GUBA rewards", "1348557127"],
            ["Task pools and caps", "423000026"],
          ]
        : key === "grapeMerit"
          ? [
              ["Final GRAPE Merit rewards", "256638323"],
              ["Merit scoring", "1313876073"],
              ["Merit emissions", "1718373704"],
            ]
          : [
              ["Final GUBA Merit rewards", "400034515"],
              ["Merit scoring", "1313876073"],
              ["Merit emissions", "1718373704"],
            ];
  // GIDs are specific to the reviewed October/September GRIPv3 workbook layouts.
  const sourceId =
    /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)\//.exec(
      source,
    )?.[1];
  const knownGids = [
    "1f-MNR3Q7falz-rtZ9KzkTOcEbxUbknfQcije9b9QKH0",
    "1NvTk05JrrIcpKxCOqRH9yvHC2PQ6Hkh83iO-xrRVZRA",
  ].includes(sourceId ?? "");
  return [
    `# ${streamProposalTitle(c, key)}`,
    `Status: ${issues.length ? "DRAFT — " + issues.join(" ") : "Ready for DAO proposal review"}`,
    "",
    "## Summary",
    `Request approval to distribute ${describe(total)} to ${recipients.length} recipient wallets for ${clean(proposalPeriod(c, key))}. This proposal covers ${t.label} only.`,
    "",
    "## Abstract",
    t.track === "performance"
      ? "Graperators perform DAO-approved tasks supporting the DAO and its community. Tasks, allocations, scoring and changes to caps remain subject to DAO review and approval."
      : "The Merit Rewards Program recognizes contributions to the DAO through category-based awards. Its objectives are to recognize member work, encourage high-quality contributions and make the allocation transparent.",
    "",
    "## Methodology and applied policy",
    ...(importedSnapshotActive(c)
      ? [
          `Allocations preserve the saved final member payouts in the imported ${c.sheetImport!.profile} workbook. They are reconciled to its five EMISSIONS RESULTS totals. This template does not recalculate or retrospectively change those awards.`,
          "Review the linked source scoring and emissions tabs for the applicable period’s formulas, rounding and caps.",
        ]
      : [
          rewardRuleDescription(c, t.track),
          "All undistributed funds remain unallocated. Task criteria and source evidence are listed below.",
        ]),
    ...(key === "grip"
      ? [`Configured member cap: ${c.performanceGrapeCap ?? "none"} GRAPE.`]
      : key === "guba"
        ? [
            `Configured member caps: ${c.performanceUsdcCap ?? "none"} USDC; ${c.performanceSolCap ?? "none"} SOL.`,
          ]
        : [
            `Configured member cap: ${key === "grapeMerit" ? (c.meritGrapeCap ?? "none") : (c.meritUsdcCap ?? "none")} ${key === "grapeMerit" ? "GRAPE" : "USDC"}.`,
          ]),
    ...notes.map((n) => `Policy review: ${n}`),
    "Attendance, raffles and proposal-voting participation rewards are a separate program and are not included here.",
    "",
    "## Specifications — budget, distribution and productivity",
    "Token | Period budget | Proposed distribution | Undistributed | Productivity",
    "--- | ---: | ---: | ---: | ---:",
    ...selectedTokens.map(
      (token) =>
        `${token.toUpperCase()} | ${tokenAmount(budget(token), token)} | ${tokenAmount(total(token), token)} | ${tokenAmount(budget(token) - total(token), token)} | ${budget(token) > 0 ? ((total(token) / budget(token)) * 100).toFixed(2) + "%" : "N/A"}`,
    ),
    ...(t.track === "merit"
      ? [
          `Monthly pools: ${describe((token) => c.merit[token])}; months: ${c.months}.`,
        ]
      : []),
    "",
    `## ${t.track === "merit" ? "Merit category pool allocation" : "Task pool allocation and caps"}`,
    `Category | ID | Pool weight | ${t.track === "performance" ? "Single cap | Shared cap" : "Period category pools"}`,
    t.track === "performance"
      ? "--- | --- | ---: | ---: | ---:"
      : "--- | --- | ---: | ---",
    ...c.categories
      .filter((cat) => cat.track === t.track)
      .map(
        (cat) =>
          `${clean(cat.name)} | ${clean(cat.id)} | ${(cat.ratio * 100).toFixed(6)}% | ${t.track === "performance" ? `${cat.singleCap * 100}% | ${cat.multiCap * 100}%` : describe((token) => budget(token) * (cat.tokenRatios?.[token] ?? cat.ratio))}`,
      ),
    "",
    "## Final rewards and recipient wallets",
    `Wallet Address | ${selectedTokens.map((token) => `Final Rewards (${token.toUpperCase()})`).join(" | ")}`,
    `--- | ${selectedTokens.map(() => "---:").join(" | ")}`,
    ...recipients.map(
      (r) =>
        `${clean(r.member.wallet)} | ${selectedTokens.map((token) => r.amounts[token]).join(" | ")}`,
    ),
    `Total proposed distribution: ${describe(total)}.`,
    "",
    "## Contribution evidence",
    ...c.contributions
      .filter(
        (row) =>
          c.categories.find((cat) => cat.id === row.category)?.track ===
          t.track,
      )
      .map(
        (row) =>
          `- ${clean(c.members.find((m) => m.id === row.member)?.name ?? "Unknown")}: ${clean(c.categories.find((cat) => cat.id === row.category)?.name ?? "Unknown")} — ${row.level}% — ${row.reviewed ? "reviewed" : "pending"}. ${clean(row.evidence)}${c.categories.find((cat) => cat.id === row.category)?.levelGuidance?.[row.level as 0 | 33 | 66 | 100] ? " Task criteria: " + clean(c.categories.find((cat) => cat.id === row.category)!.levelGuidance![row.level as 0 | 33 | 66 | 100]!) : ""}`,
      ),
    "",
    "## Vote options",
    `**Approve (YES):** Authorize the ${t.label} distributions for ${clean(proposalPeriod(c, key))} to the wallets and amounts listed in this proposal.`,
    "**Reject (NO):** Do not authorize these distributions.",
    "",
    "## References",
    `- Selected proposal guide: [${clean(guide.title)}](${guide.url}). Status recorded: ${clean(guide.state)}; loaded/reviewed: ${clean(guide.loadedAt)}. Historical recipients and amounts are not imported.`,
    ...(guide.url !== t.precedent
      ? [
          `- Base reward-program format: [${t.precedentLabel}](${t.precedent}). The selected guide does not override this draft’s calculation rules.`,
        ]
      : []),
    ...(guide.descriptionUrl
      ? [`- Selected guide source text: ${safeSource(guide.descriptionUrl)}`]
      : []),
    `- Current calculation source: ${safeSource(source)}`,
    ...(knownGids
      ? worksheetIds.map(
          ([label, gid]) =>
            `- [${label}](https://docs.google.com/spreadsheets/d/${sourceId}/edit?gid=${gid}#gid=${gid})`,
        )
      : []),
    ...t.references.map(([label, url]) => `- [${label}](${url})`),
    "",
    "## Execution reconciliation",
    "Recipient rows and totals above use the same rounded amounts as this draft’s batch exports (6 decimal places for GRAPE/USDC; 9 for SOL). Before submission, compare governance.so’s decoded instructions, recipient count and token totals with this proposal and the batch files. Historical descriptions and executable totals can differ; this document does not establish that transactions were created or executed.",
  ].join("\n");
}
