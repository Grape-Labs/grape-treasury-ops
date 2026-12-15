import {
  calculateRewards,
  proposalIssues,
  type Amounts,
  type RewardCycle,
} from "./rewards";
import { parseProposalGuideUrl, type ProposalGuide } from "./proposal-guides";
import { rewardRuleDescription } from "./reward-scoring";
import { importedSnapshotActive, rewardFormulaProfile } from "./reward-source";
import { validAddress } from "./treasury";
import { currentProposalSnapshot } from "./proposal-snapshot";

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
export const proposalPeriod = (c: RewardCycle, key: RewardTemplate) =>
  c.proposalPeriods?.[REWARD_TEMPLATES[key].track] || c.period;
export const streamProposalTitle = (c: RewardCycle, key: RewardTemplate) =>
  `${REWARD_TEMPLATES[key].title}${REWARD_TEMPLATES[key].track === "merit" ? " for " : " | "}${clean(proposalPeriod(c, key))}`;
const tokenDecimals = (token: keyof Amounts) => (token === "sol" ? 9 : 6);
export const tokenAmount = (n: number, token: keyof Amounts) =>
  n.toFixed(tokenDecimals(token)).replace(/\.?0+$/, "");
function streamCalculationIssues(c: RewardCycle, key: RewardTemplate) {
  const t = REWARD_TEMPLATES[key];
  const issues = proposalIssues(c, {
    track: t.track,
    tokens: t.tokens,
    period: proposalPeriod(c, key),
  });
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
export function proposalAllocation(c: RewardCycle, key: RewardTemplate) {
  const t = REWARD_TEMPLATES[key],
    result = calculateRewards(c);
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
  return { selectedTokens, recipients, total, budget };
}
function performanceProposal(c: RewardCycle, key: "grip" | "guba") {
  const template = REWARD_TEMPLATES[key];
  const { selectedTokens, recipients, total, budget } = proposalAllocation(c, key);
  const period = clean(proposalPeriod(c, key));
  const formatted = (amount: number, token: keyof Amounts) =>
    Number(tokenAmount(amount, token)).toLocaleString("en-US", { maximumFractionDigits: tokenDecimals(token) });
  const distribution = selectedTokens.map((token) => `${formatted(total(token), token)} ${token.toUpperCase()}`).join(" and ");
  const productivity = (token: keyof Amounts) => budget(token) > 0
    ? `${(100 * total(token) / budget(token)).toFixed(2)}%` : "N/A";
  const caps = { grape: c.performanceGrapeCap, usdc: c.performanceUsdcCap, sol: c.performanceSolCap };
  const imported = importedSnapshotActive(c);
  const guide = c.proposalGistGuides?.[key];
  const recipientColumns = key === "grip" ? "Final Rewards (GRAPE)" : "Final Rewards (USDC) | SOL Incentive (SOL)";
  return [
    `# ${streamProposalTitle(c, key)}`,
    ...(streamCalculationIssues(c, key).length ? ["", "**DRAFT — worksheet review pending.**"] : []),
    "",
    "## Summary",
    "",
    `Approve **${distribution}** for **${recipients.length} Graperator wallets** for work performed during **${period}**.`,
    "",
    selectedTokens.map((token) => `The proposed ${token.toUpperCase()} distribution uses **${productivity(token)}** of the **${formatted(budget(token), token)} ${token.toUpperCase()}** pool.`).join(" "),
    "",
    "## Abstract",
    "",
    "Graperators are Grape DAO members who volunteer for DAO-approved tasks. The DAO reviews each task, the members who contributed and their performance levels.",
    "",
    "The public worksheet in References shows the performance scores, task allocations and final rewards by recipient wallet for this period.",
    "",
    "### Methodology",
    "",
    "- **Performance levels:** Levels 0, 1, 2 and 3 carry scores of 0%, 33%, 66% and 100%, respectively.",
    imported
      ? `- **Reward calculation:** The final allocations use the saved payouts in the reviewed ${c.sheetImport!.profile} workbook.`
      : `- **Reward calculation:** ${rewardRuleDescription(c, "performance")}`,
    `- **Per-member limits:** ${selectedTokens.map((token) => caps[token] == null ? `No configured ${token.toUpperCase()} cap` : `${formatted(caps[token]!, token)} ${token.toUpperCase()}`).join("; ")}. Each limit applies across all tasks for the period.`,
    "- **Task allocations and caps:** The review worksheet lists each task’s pool weight and its single- and shared-contributor caps.",
    key === "grip" ? "- **Distribution:** GRAPE is deposited as governance voting power for each recipient." : "- **Distribution:** The treasury distributes the listed USDC reward and native SOL incentive to each recipient.",
    "- **Unused funds:** The balance of each pool remains undistributed by this proposal.",
    "",
    "## Specifications",
    "",
    "### Reward pools, proposed distributions, and productivity",
    "",
    `Description | ${selectedTokens.map((token) => token.toUpperCase()).join(" | ")}`,
    `--- | ${selectedTokens.map(() => "---:").join(" | ")}`,
    ...([["Final rewards", total], ["Total pool", budget], ["Undistributed", (token: keyof Amounts) => budget(token) - total(token)]] as const).map(
      ([label, get]) => `${label} | ${selectedTokens.map((token) => formatted(get(token), token)).join(" | ")}`,
    ),
    `Productivity (final rewards ÷ total pool) | ${selectedTokens.map(productivity).join(" | ")}`,
    "",
    `### ${key === "grip" ? "Final GRAPE rewards" : "Final USDC rewards, SOL incentives"} and recipient wallets`,
    "",
    `Wallet Address | ${recipientColumns}`,
    `--- | ${selectedTokens.map(() => "---:").join(" | ")}`,
    ...recipients.map(({ member, amounts }) => `${validAddress(member.wallet) ? member.wallet : "Wallet pending validation"} | ${selectedTokens.map((token) => amounts[token]).join(" | ")}`),
    "",
    `**Total proposed distribution: ${distribution}.**`,
    "",
    "## Vote options",
    "",
    "**Approve (YES):** Authorize the listed wallet allocations.",
    "",
    "**Reject (NO):** Decline the proposed distribution.",
    "",
    "### Execution reconciliation",
    "",
    "Compare the recipient wallets and exact token amounts above with the proposal instructions before signing.",
    "",
    "## References",
    "",
    ...template.references.map(([label, url]) => `- [${label}](${url})`),
    ...(guide ? [`- [Personal Gist guide](${guide.url})`] : []),
  ].join("\n");
}

export function generatedStreamProposal(
  c: RewardCycle,
  key: RewardTemplate,
): string {
  if (key === "grip" || key === "guba") return performanceProposal(c, key);
  const t = REWARD_TEMPLATES[key],
    issues = streamCalculationIssues(c, key);
  const { selectedTokens, recipients, total, budget } = proposalAllocation(
    c,
    key,
  );
  const describe = (get: (token: keyof Amounts) => number) =>
    selectedTokens
      .map(
        (token) => `${tokenAmount(get(token), token)} ${token.toUpperCase()}`,
      )
      .join(" and ");
  const notes = streamPolicyNotes(c, key);
  return [
    `# ${streamProposalTitle(c, key)}`,
    `Status: ${issues.length ? "DRAFT — " + issues.join(" ") : "Ready for DAO proposal review"}`,
    "",
    "## Summary",
    `Request approval to distribute ${describe(total)} to ${recipients.length} recipient wallets for ${clean(proposalPeriod(c, key))}. This proposal covers ${t.label} only.`,
    "",
    "## Abstract",
    "The Merit Rewards Program recognizes contributions to the DAO through category-based awards. Its objectives are to recognize member work, encourage high-quality contributions and make the allocation transparent.",
    "",
    "## Methodology and applied policy",
    selectedTokens.includes("grape")
      ? "GRAPE awards are grants of governance power: governing tokens are deposited into the Grape realm for each recipient. These are not transfers to recipient token wallets."
      : "USDC and SOL awards use treasury transfers to the listed recipients. They do not grant GRAPE governance power.",
    ...(importedSnapshotActive(c)
      ? [
          `Allocations preserve the saved final member payouts in the imported ${c.sheetImport!.profile} workbook. They are reconciled to its five EMISSIONS RESULTS totals. This template does not recalculate or retrospectively change those awards.`,
          "The reward cycle retains its import audit history. Current task assessments, reviewed allocations and recipient amounts are recorded in this proposal.",
        ]
      : [
          rewardRuleDescription(c, t.track),
          "All undistributed funds remain unallocated. Task criteria and DAO review notes are listed below.",
        ]),
    `Configured member cap: ${key === "grapeMerit" ? (c.meritGrapeCap ?? "none") : (c.meritUsdcCap ?? "none")} ${key === "grapeMerit" ? "GRAPE" : "USDC"}.`,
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
    "## Merit category pool allocation",
    "Category | ID | Pool weight | Period category pools",
    "--- | --- | ---: | ---",
    ...c.categories
      .filter((cat) => cat.track === t.track)
      .map(
        (cat) =>
          `${clean(cat.name)} | ${clean(cat.id)} | ${(cat.ratio * 100).toFixed(6)}% | ${describe((token) => budget(token) * (cat.tokenRatios?.[token] ?? cat.ratio))}`,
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
    "## Vote options",
    `**Approve (YES):** Authorize the ${t.label} distributions for ${clean(proposalPeriod(c, key))} to the wallets and amounts listed in this proposal.`,
    "**Reject (NO):** Do not authorize these distributions.",
    "",
    "## References",
    ...(c.proposalGistGuides?.[key]
      ? [
          `- Personal Gist guide: [${clean(c.proposalGistGuides[key]!.title)}](${c.proposalGistGuides[key]!.url}). Reference only; current rewards use this cycle’s reviewed allocations.`,
        ]
      : []),
    ...t.references
      .filter(([, url]) => url.startsWith("https://www.governance.so/"))
      .map(([label, url]) => `- [${label}](${url})`),
    "",
    "## Execution reconciliation",
    "Recipient rows and totals above use the same rounded amounts as this draft’s batch exports (6 decimal places for GRAPE/USDC; 9 for SOL). Before submission, compare governance.so’s decoded instructions, recipient count and token totals with this proposal and the batch files. Historical descriptions and executable totals can differ; this document does not establish that transactions were created or executed.",
  ].join("\n");
}

// Policy confirmation changes on every edit; it is not a change to the figures
// the editor started from. Keep custom prose intact until explicitly reset.
export function proposalEditBasis(c: RewardCycle, key: RewardTemplate): string {
  return generatedStreamProposal({ ...c, policyConfirmed: true }, key);
}
export function proposalTextIsStale(
  c: RewardCycle,
  key: RewardTemplate,
): boolean {
  const edit = c.proposalTextEdits?.[key];
  return !!edit && edit.basis !== proposalEditBasis(c, key);
}
// Legacy editable proposals may contain generated private review sections.
// Remove those sections from publication without mutating the local worksheet.
export function publicProposalText(text: string): string {
  const lines = text.split("\n"),
    output: string[] = [];
  let privateSection = false;
  for (const line of lines) {
    if (
      /^\s*##\s+(Contribution assessments|Contribution evidence|DAO calls)\s*$/i.test(
        line,
      )
    ) {
      privateSection = true;
      continue;
    }
    if (/^\s*#{1,2}\s+/.test(line)) privateSection = false;
    if (privateSection || /^\s*-\s*(Selected guide source text|Selected proposal guide|Base reward-program format):/i.test(line))
      continue;
    output.push(line);
  }
  return output.join("\n");
}
export function snapshotReferenceWarning(body: string | undefined, ref: { url: string; hash: string; revision: number }) {
  const current = `revision ${ref.revision} (${ref.hash.slice(0, 8)})`;
  if (body === undefined) return `Could not read the published document. Check that References includes snapshot ${current} and its SHA-256.`;
  const references = body.match(/^## References[ \t]*\r?\n([\s\S]*?)(?=^#{1,2} |$(?![\s\S]))/m)?.[1] ?? "";
  const links = Array.from(references.matchAll(/\]\((https?:\/\/[^)\s]+\/rewards\/snapshot\/[^)\s]+)\)/g), match => match[1]);
  if (!links.length) return `The Gist is missing the snapshot link in References. Add ${current} and its SHA-256.`;
  if (links.some(link => link !== ref.url) || !references.includes(ref.hash))
    return `The Gist snapshot link or SHA-256 differs from the current worksheet. Update References to ${current}.`;
  return "";
}

export function gistReferenceIssue(text: string, snapshot: { url: string; hash: string }) {
  if (/grape-recovery-v1\.|#checkpoint=/i.test(text))
    return "Remove the private checkpoint link or recovery key from the proposal before saving.";
  if (/docs\.google\.com\/spreadsheets|sheets\.google\.com|excel\.cloud\.microsoft|onedrive\.live\.com|1drv\.ms|https?:\/\/[^\s)]+\.xlsx?\b/i.test(text))
    return "Remove the spreadsheet link from the proposal. The public snapshot replaces it.";
  const references = text.split(/^## References[ \t]*\r?$/m);
  const section = references[1]?.split(/^#{1,2} /m)[0];
  if (references.length !== 2 || !section?.includes(`](${snapshot.url})`) || !section.includes(snapshot.hash))
    return "Check that the proposal has one References section with the current snapshot link and SHA-256.";
  return "";
}

export function streamProposal(c: RewardCycle, key: RewardTemplate): string {
  let text = publicProposalText(
    c.proposalTextEdits?.[key]?.text ?? generatedStreamProposal(c, key),
  );
  if (c.proposalSnapshots?.[key]) text = text.replace(/\n*## Worksheet snapshot\s*\n[\s\S]*?(?=\n## |$)/g, (section) => /Worksheet SHA-256: [a-f0-9]{64}/.test(section) ? "" : section);
  // Replace our generated reference even when it was saved inside custom prose.
  if (c.proposalSnapshots?.[key]) text = text.replace(/^- Public review worksheet: .*Worksheet SHA-256: [a-f0-9]{64}\.\s*$/gm, "");
  const snapshot = currentProposalSnapshot(c, key);
  if (!snapshot) return text;
  const reference = `- Public review worksheet: [Open the ${clean(snapshot.period)} proposal worksheet in Grape Treasury Ops](${snapshot.url}). Anyone can review the reward inputs and recipient amounts without a wallet. Signed permanent copy, revision ${snapshot.revision}; member names, Discord IDs and work notes are excluded. Worksheet SHA-256: ${snapshot.hash}.`;
  return /^## References\s*$/m.test(text)
    ? text.replace(/^## References\s*$/m, `## References\n${reference}`)
    : `${text.trimEnd()}\n\n## References\n${reference}\n`;
}
export function streamProposalIssues(c: RewardCycle, key: RewardTemplate) {
  const issues = streamCalculationIssues(c, key);
  const edit = c.proposalTextEdits?.[key];
  if (edit && !edit.text.trim())
    issues.push("Enter proposal text or reset to the generated proposal.");
  if (proposalTextIsStale(c, key))
    issues.push(
      "Reward inputs changed after this proposal was edited. Review the current figures, then keep your edits or reset to generated text.",
    );
  return issues;
}
