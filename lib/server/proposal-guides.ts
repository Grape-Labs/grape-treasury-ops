import { fetchIrysDocument, irysText } from "./irys-document";
import { loadGuideRecipients } from "./proposal-recipients";
import bs58 from "bs58";
import { GOVERNANCE_PROGRAM, type ChainAccount } from "../membership";
import { rpc } from "../treasury";
import {
  GUIDE_REALM,
  parseProposalGuideUrl,
  type ProposalGuide,
} from "../proposal-guides";

export class ProposalGuideError extends Error {}

// Borsh layouts: spl-governance 4.0.0 state/proposal.rs and state/legacy.rs.
// https://docs.rs/crate/spl-governance/4.0.0/source/src/state/proposal.rs
class Reader {
  offset = 0;
  constructor(readonly data: Buffer) {}
  skip(n: number) {
    if (n < 0 || this.offset + n > this.data.length)
      throw new ProposalGuideError("Truncated proposal account.");
    this.offset += n;
  }
  byte() {
    this.skip(1);
    return this.data[this.offset - 1];
  }
  u32() {
    const start = this.offset;
    this.skip(4);
    return this.data.readUInt32LE(start);
  }
  string(max: number) {
    const n = this.u32();
    if (n > max)
      throw new ProposalGuideError("Proposal text exceeds the supported size.");
    const start = this.offset;
    this.skip(n);
    return new TextDecoder("utf-8", { fatal: true }).decode(
      this.data.subarray(start, this.offset),
    );
  }
  option(fn: () => void) {
    const tag = this.byte();
    if (tag === 1) fn();
    else if (tag !== 0)
      throw new ProposalGuideError("Invalid proposal option.");
  }
  enum(max: number) {
    const value = this.byte();
    if (value > max)
      throw new ProposalGuideError("Unsupported proposal enum value.");
    return value;
  }
}
const STATES = [
  "Draft",
  "Signing off",
  "Voting",
  "Succeeded",
  "Executing",
  "Completed",
  "Cancelled",
  "Defeated",
  "Executing with errors",
  "Vetoed",
];
export function decodeGuideProposal(account: ChainAccount) {
  if (
    account.owner !== GOVERNANCE_PROGRAM ||
    account.executable ||
    account.data?.[1] !== "base64"
  )
    throw new ProposalGuideError(
      "This is not a trusted Grape governance proposal account.",
    );
  const b = Buffer.from(account.data[0], "base64");
  if (b.length > 65536)
    throw new ProposalGuideError("Proposal account is too large.");
  const r = new Reader(b),
    type = r.byte();
  if (type !== 5 && type !== 14)
    throw new ProposalGuideError(
      "The supplied address is not a supported governance proposal.",
    );
  r.skip(32);
  const governance = bs58.encode(b.subarray(1, 33));
  r.skip(32);
  const state = STATES[r.enum(9)];
  r.skip(32 + 2);
  const transactionCounts: number[] = [];
  if (type === 14) {
    if (r.enum(1) === 1) {
      r.enum(1);
      r.skip(3);
    }
    const count = r.u32();
    if (!count || count > 100)
      throw new ProposalGuideError("Unsupported proposal option count.");
    for (let i = 0; i < count; i++) {
      r.string(4096);
      r.skip(8);
      r.enum(2);
      r.skip(4);
      const start = r.offset;
      r.skip(2);
      transactionCounts.push(b.readUInt16LE(start));
    }
    r.option(() => r.skip(8));
    r.skip(1);
    r.option(() => r.skip(8));
    r.option(() => r.skip(8));
  } else {
    r.skip(16 + 4);
    const start = r.offset;
    r.skip(2);
    transactionCounts.push(b.readUInt16LE(start));
  }
  const draftOffset = r.offset;
  r.skip(8); // draft_at
  const draftAt = b.readBigInt64LE(draftOffset);
  if (draftAt < 0n || draftAt > 8640000000000n) throw new ProposalGuideError("Invalid proposal creation time.");
  for (let i = 0; i < 6; i++) r.option(() => r.skip(8));
  r.enum(2);
  r.option(() => r.skip(8));
  if (type === 14) r.option(() => r.skip(4));
  r.option(() => {
    if (r.enum(2) !== 2) r.skip(1);
  });
  if (type === 14) r.skip(64);
  const title = r.string(2000).trim(),
    descriptionUrl = r.string(2000).trim();
  if (type === 14) r.skip(8);
  if (!title) throw new ProposalGuideError("The proposal has no title.");
  return {
    governance,
    title,
    state,
    descriptionUrl,
    transactionCounts,
    legacy: type === 5,
    createdAt: draftAt > 0n ? new Date(Number(draftAt) * 1000).toISOString() : null,
  };
}
export function assertGuideGovernance(account: ChainAccount | null) {
  if (
    !account ||
    account.owner !== GOVERNANCE_PROGRAM ||
    account.executable ||
    account.data?.[1] !== "base64"
  )
    throw new ProposalGuideError("Proposal governance could not be verified.");
  const b = Buffer.from(account.data[0], "base64");
  if (
    b.length < 65 ||
    ![3, 4, 9, 10, 18, 19, 20, 21].includes(b[0]) ||
    bs58.encode(b.subarray(1, 33)) !== GUIDE_REALM
  )
    throw new ProposalGuideError("This proposal does not belong to Grape DAO.");
}
async function boundedResponse(response: Response, max: number) {
  if (!response.ok || !response.body)
    throw new ProposalGuideError("Source text is unavailable.");
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) throw new ProposalGuideError("Source text is too large.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString("utf8");
}
export async function readGuideSource(
  link: string,
): Promise<{ body?: string; note?: string }> {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return {
      note: "No supported source-text link is attached to this proposal.",
    };
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password)
    return {
      note: "Source text is not loaded from this URL. Open the original proposal to review it.",
    };
  const gist =
    url.hostname === "gist.github.com"
      ? /^\/[^/]+\/([a-f0-9]{20,40})\/?$/.exec(url.pathname)
      : null;
  const arweave =
    url.hostname === "arweave.net" &&
    /^\/[a-zA-Z0-9_-]{43}$/.test(url.pathname);
  const irys = url.hostname === "gateway.irys.xyz" && /^\/([\w-]{43,44})\/?$/.exec(url.pathname);
  if (!gist && !arweave && !irys)
    return {
      note: "This source host is not loaded automatically. Use View original proposal to review the source.",
    };
  const endpoint = gist
    ? `https://api.github.com/gists/${gist[1]}`
    : url.origin + url.pathname;
  const response = irys ? await fetchIrysDocument(irys[1]) : await fetch(endpoint, {
    redirect: "error",
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(10000),
    headers: { Accept: gist ? "application/vnd.github+json" : "text/plain" },
  });
  let text = await boundedResponse(response, 1000000);
  if (gist || (irys && /^\s*\{/.test(text))) {
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      return { note: "The linked document is not a readable Gist." };
    }
    const files = Object.values(payload?.files ?? {}).filter(
      (file) => file && typeof file === "object",
    ) as {
        filename?: string;
        content?: string;
        truncated?: boolean;
      }[];
    const file =
      files.find((f) => /\.(md|markdown|txt)$/i.test(f.filename ?? "")) ??
      (files.length === 1 && (!irys || !files[0].filename) ? files[0] : undefined);
    if (!file || file.truncated || typeof file.content !== "string")
      return {
        note: "The source Gist has no complete text document to preview. Open the original proposal.",
      };
    if (file.content.length > 60000)
      return {
        note: "Source text exceeds the preview limit. Open the original proposal.",
      };
    if (gist) return { body: file.content };
    text = file.content;
  }
  if (irys) {
    const body = irysText(text);
    return body && body.length <= 60000 ? { body } : {
      note: "This Irys item has no supported proposal text. Open the original document to review it.",
    };
  }
  if (text.length > 60000 || /^\s*<!?\s*(html|doctype)/i.test(text))
    return {
      note: "Source content is not a supported text document. Open the original proposal.",
    };
  return { body: text };
}
export async function loadProposalGuide(
  link: string,
  endpoint: string,
  descriptionOnly = false,
): Promise<ProposalGuide> {
  const parsed = parseProposalGuideUrl(link);
  const result = await rpc<{ value: ChainAccount | null }>(
    endpoint,
    "getAccountInfo",
    [parsed.id, { encoding: "base64", commitment: "confirmed" }],
    AbortSignal.timeout(12000),
  );
  if (!result.value)
    throw new ProposalGuideError(
      "This proposal was not found on Solana mainnet.",
    );
  const data = decodeGuideProposal(result.value);
  const gov = await rpc<{ value: ChainAccount | null }>(
    endpoint,
    "getAccountInfo",
    [data.governance, { encoding: "base64", commitment: "confirmed" }],
    AbortSignal.timeout(12000),
  );
  assertGuideGovernance(gov.value);
  let descriptionUrl: string | undefined;
  try {
    const u = new URL(data.descriptionUrl);
    if (u.protocol === "https:" && !u.username && !u.password && !u.port)
      descriptionUrl = u.toString();
  } catch {
    /* not a web source */
  }
  let source: { body?: string; note?: string };
  try {
    source = descriptionUrl
      ? await readGuideSource(descriptionUrl)
      : { note: "No HTTPS source description was attached to this proposal." };
  } catch {
    source = {
      note: "Proposal verified, but source text could not be loaded. Open the original proposal to compare its wording.",
    };
  }
  const guide = {
    ...parsed,
    title: data.title,
    state: data.state,
    verified: true,
    loadedAt: new Date().toISOString(),
    descriptionUrl,
    ...source,
  };
  if (descriptionOnly) return guide;
  let transfers: Pick<ProposalGuide, "recipients" | "recipientNote">;
  try {
    transfers = await loadGuideRecipients(
      endpoint,
      parsed.id,
      data.transactionCounts,
      data.legacy,
    );
  } catch {
    transfers = {
      recipientNote:
        "Recipient instructions could not be loaded. Retry loading this proposal to retrieve its wallets and amounts.",
    };
  }
  return { ...guide, ...transfers };
}
