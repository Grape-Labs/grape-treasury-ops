import { validAddress } from "./treasury";
export const GUIDE_REALM = "By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip";
export const GUIDE_PROGRAMS = [
  "grip",
  "guba",
  "grapeMerit",
  "gubaMerit",
] as const;
export type GuideProgram = (typeof GUIDE_PROGRAMS)[number];
export type ProposalRecipient = {
  delivery?: "Governance deposit";
  wallet: string;
  amount: string;
  mint: string;
  option: number;
};
export type ProposalGuide = {
  awardSource?: number | "description";
  recipients?: ProposalRecipient[];
  recipientNote?: string;
  id: string;
  url: string;
  title: string;
  state: string;
  verified: boolean;
  loadedAt: string;
  descriptionUrl?: string;
  body?: string;
  note?: string;
};
export function parseProposalGuideUrl(input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw Error("Paste a complete governance.so proposal URL.");
  }
  if (
    url.protocol !== "https:" ||
    !["governance.so", "www.governance.so"].includes(url.hostname) ||
    url.port ||
    url.username ||
    url.password
  )
    throw Error("Use an HTTPS governance.so proposal link.");
  const match = /^\/proposal\/([^/]+)\/([^/]+)\/?$/.exec(url.pathname);
  if (!match || match[1] !== GUIDE_REALM || !validAddress(match[2]))
    throw Error(
      "Use a specific Grape DAO proposal link: /proposal/DAO_ADDRESS/PROPOSAL_ADDRESS.",
    );
  return {
    id: match[2],
    url: `https://www.governance.so/proposal/${GUIDE_REALM}/${match[2]}`,
  };
}
export function suggestedGuideProgram(title: string): GuideProgram | null {
  const name = title.toLowerCase();
  if (name.includes("merit"))
    return name.includes("guba") || name.includes("usdc")
      ? "gubaMerit"
      : name.includes("grape")
        ? "grapeMerit"
        : null;
  if (name.includes("performance") || name.includes("graperator"))
    return name.includes("guba")
      ? "guba"
      : name.includes("grip") || name.includes("grape")
        ? "grip"
        : null;
  return null;
}
export function validateProposalGuide(input: unknown): ProposalGuide {
  const g = input as ProposalGuide;
  if (!g || typeof g.url !== "string")
    throw Error("Invalid saved proposal guide.");
  if (g.awardSource !== undefined && g.awardSource !== "description" &&
      (!Number.isInteger(g.awardSource) || g.awardSource < 0 || g.awardSource > 255))
    throw Error("Invalid historical reward source.");
  const parsed = parseProposalGuideUrl(g.url);
  if (
    parsed.id !== g.id ||
    parsed.url !== g.url ||
    typeof g.title !== "string" ||
    !g.title.trim() ||
    g.title.length > 2000 ||
    typeof g.state !== "string" ||
    g.state.length > 100 ||
    typeof g.verified !== "boolean" ||
    typeof g.loadedAt !== "string" ||
    !Number.isFinite(Date.parse(g.loadedAt))
  )
    throw Error("Invalid saved proposal guide metadata.");
  if (
    g.recipients !== undefined &&
    (!Array.isArray(g.recipients) ||
      g.recipients.length > 10000 ||
      g.recipients.some(
        (r) =>
          !r ||
          !validAddress(r.wallet) ||
          (r.delivery !== undefined && r.delivery !== "Governance deposit") ||
          (r.mint !== "SOL" && !validAddress(r.mint)) ||
          typeof r.amount !== "string" ||
          !/^\d{1,30}(\.\d{1,18})?$/.test(r.amount) ||
          !Number.isInteger(r.option) ||
          r.option < 0 ||
          r.option > 255,
      ))
  )
    throw Error("Invalid proposal recipients.");
  for (const [field, max] of [
    ["body", 60000],
    ["note", 2000],
    ["recipientNote", 2000],
    ["descriptionUrl", 2000],
  ] as const)
    if (
      g[field] !== undefined &&
      (typeof g[field] !== "string" || g[field]!.length > max)
    )
      throw Error("Invalid proposal guide text.");
  if (g.descriptionUrl) {
    let u: URL;
    try {
      u = new URL(g.descriptionUrl);
    } catch {
      throw Error("Invalid guide description URL.");
    }
    if (u.protocol !== "https:" || u.username || u.password || u.port)
      throw Error("Invalid guide description URL.");
  }
  return g;
}

// A publicly pasted handoff is a bearer credential. Never keep it in a worksheet guide.
export function redactCheckpointLinks(guide: ProposalGuide): ProposalGuide {
  const sensitive = /#checkpoint=|grape-recovery-v1\./i;
  if (!sensitive.test(guide.body ?? "") && !sensitive.test(guide.descriptionUrl ?? "")) return guide;
  const safe = { ...guide };
  if (sensitive.test(safe.descriptionUrl ?? "")) delete safe.descriptionUrl;
  if (safe.body) safe.body = safe.body.split("\n").map(line => sensitive.test(line) ? "[Private checkpoint omitted]" : line).join("\n");
  return safe;
}
