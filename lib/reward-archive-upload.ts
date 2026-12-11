import {
  VERSION_APP,
  CALCULATION_VERSION,
  canonical,
  verifyRewardVersion,
  type RewardVersion,
  type VersionReceipt,
} from "./reward-versions";
import { GUIDE_REALM } from "./proposal-guides";
export const versionTags = (version: RewardVersion) => [
  { name: "App-Name", value: VERSION_APP },
  { name: "Entity-Type", value: "reward-version" },
  { name: "Realm", value: GUIDE_REALM },
  { name: "Cycle-Id", value: version.manifest.cycleId },
  { name: "Revision", value: String(version.manifest.revision) },
  { name: "Version-Hash", value: version.hash },
  { name: "Author-Wallet", value: version.manifest.author },
  { name: "Content-Type", value: "application/json" },
];
export function archiveProposal(version: RewardVersion, archiveId: string) {
  return (
    version.files["proposal.md"] +
    `\n\n## Version record\nReward cycle: ${version.manifest.cycleId}\nRevision: ${version.manifest.revision}\nSigned author wallet: ${version.manifest.author}\nVersion SHA-256: ${version.hash}\nSigned reward package: https://arweave.net/${archiveId}\n`
  );
}
const proposalTags = (version: RewardVersion, id: string) => [
  { name: "App-Name", value: VERSION_APP },
  { name: "Entity-Type", value: "reward-proposal" },
  { name: "Realm", value: GUIDE_REALM },
  { name: "Version-Hash", value: version.hash },
  { name: "Version-Package", value: id },
  { name: "Content-Type", value: "text/markdown" },
];
export async function archiveClient(
  publicKey: string,
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
) {
  const { TurboUpload } = await import("@ardrive/turbo-upload/web");
  return TurboUpload.production({
    signer: { publicKey, signMessage },
    retry: false,
    timeoutMs: 30000,
  });
}
export async function archiveQuote(
  version: RewardVersion,
  publicKey: string,
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
) {
  await verifyRewardVersion(version);
  if (
    version.manifest.stage !== "frozen" ||
    version.manifest.calculationVersion !== CALCULATION_VERSION
  )
    throw Error(
      "Freeze a reviewed version using the current calculation release before publishing.",
    );
  const client = await archiveClient(publicKey, signMessage);
  const packageBytes = client.getDataItemSize({
    data: canonical(version),
    tags: versionTags(version),
  });
  const placeholder = "0".repeat(43);
  const proposalBytes = client.getDataItemSize({
    data: archiveProposal(version, placeholder),
    tags: proposalTags(version, placeholder),
  });
  const costs = await Promise.all([
    client.getUploadCost(packageBytes),
    client.getUploadCost(proposalBytes),
  ]);
  return {
    winc: costs.reduce((sum, cost) => sum + BigInt(cost.winc), 0n).toString(),
    bytes: packageBytes + proposalBytes,
  };
}
export async function publishRewardArchive(
  version: RewardVersion,
  publicKey: string,
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
  onUploaded: (receipt: VersionReceipt) => void,
  existing?: VersionReceipt,
): Promise<VersionReceipt> {
  await verifyRewardVersion(version);
  if (
    version.manifest.stage !== "frozen" ||
    version.manifest.calculationVersion !== CALCULATION_VERSION
  )
    throw Error(
      "Only frozen versions from this calculation release can be published.",
    );
  const client = await archiveClient(publicKey, signMessage);
  if (
    existing &&
    (existing.hash !== version.hash ||
      !/^[\w-]{43}$/.test(existing.archiveId) ||
      (existing.proposalId && !/^[\w-]{43}$/.test(existing.proposalId)))
  )
    throw Error("Publication receipt does not match this version.");
  let receipt = existing;
  if (!receipt) {
    const uploaded = await client.upload({
      data: canonical(version),
      tags: versionTags(version),
    });
    receipt = {
      hash: version.hash,
      archiveId: uploaded.id,
      status: "uploaded",
    };
    onUploaded(receipt);
  }
  if (!receipt.proposalId) {
    const uploaded = await client.upload({
      data: archiveProposal(version, receipt.archiveId),
      tags: proposalTags(version, receipt.archiveId),
    });
    receipt = { ...receipt, proposalId: uploaded.id };
    onUploaded(receipt);
  }
  return receipt;
}

// Private archive tags intentionally omit cycle, revision, author and plaintext
// hashes. The chain still exposes the upload signer and traffic metadata.
export const encryptedVersionTags = () => [
  { name: "App-Name", value: VERSION_APP },
  { name: "Entity-Type", value: "encrypted-reward-version" },
  { name: "Content-Type", value: "application/json" },
];
export async function encryptedArchiveQuote(
  envelope: unknown,
  publicKey: string,
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
) {
  const { validateEncryptedRewardVersion } =
    await import("./reward-encryption");
  const value = validateEncryptedRewardVersion(envelope);
  const client = await archiveClient(publicKey, signMessage);
  const bytes = client.getDataItemSize({
    data: canonical(value),
    tags: encryptedVersionTags(),
  });
  return encryptedUploadQuote(client, bytes);
}
export async function publishEncryptedArchive(
  envelope: unknown,
  publicKey: string,
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
  approvedWinc?: string,
) {
  const { validateEncryptedRewardVersion } =
    await import("./reward-encryption");
  const value = validateEncryptedRewardVersion(envelope);
  const client = await archiveClient(publicKey, signMessage);
  const quote = await encryptedUploadQuote(client, client.getDataItemSize({ data: canonical(value), tags: encryptedVersionTags() }));
  if (approvedWinc !== undefined && (!/^\d+$/.test(approvedWinc) || BigInt(quote.winc) > BigInt(approvedWinc))) throw new ArchiveQuoteChanged();
  if (quote.canUpload === false) throw new ArchivePaymentRequired();
  // Only ciphertext is uploaded. Never create a plaintext proposal document.
  try {
    const result = await client.upload({ data: canonical(value), tags: encryptedVersionTags() });
    return result.id;
  } catch (error) {
    if ((error as { status?: number })?.status === 402) throw new ArchivePaymentRequired();
    throw error;
  }
}

export class ArchivePaymentRequired extends Error {
  readonly code = "ARCHIVE_PAYMENT_REQUIRED";
  constructor() { super("Upload payment required. Add Turbo credits for the connected Solana wallet, then recheck the quote. Your checkpoint is preserved. No Base/USDC payment was authorized."); }
}
export class ArchiveQuoteChanged extends Error {
  readonly code = "ARCHIVE_QUOTE_CHANGED";
  constructor() { super("The upload estimate increased. Recheck the price and allowance before publishing. Your checkpoint is preserved."); }
}
export function archiveErrorMessage(error: unknown) {
  const status = (error as { status?: number })?.status;
  if ((error as { code?: string })?.code === "ARCHIVE_QUOTE_CHANGED") return new ArchiveQuoteChanged().message;
  if (status === 402 || (error as { code?: string })?.code === "ARCHIVE_PAYMENT_REQUIRED") return new ArchivePaymentRequired().message;
  if (status === 413) return "The upload service rejected the checkpoint size. Your local draft and recovery package are preserved.";
  // Avoid exposing SDK endpoint URLs and raw payment challenges to the user.
  return "Checkpoint upload did not complete. Your draft and recovery package are preserved. Check the upload service before retrying an uncertain upload.";
}
export type EncryptedArchiveQuote = { bytes: number; winc: string; estimatedUsd?: number; listPriceWinc?: string; freeEligible?: boolean; balanceWinc?: string; canUpload?: boolean };
export function archiveCostLabel(quote: EncryptedArchiveQuote) {
  if (BigInt(quote.winc) === 0n) return "Estimated upload cost: $0 (free)";
  const usd = quote.estimatedUsd;
  return `Estimated upload cost: ${typeof usd === "number" && Number.isFinite(usd) && usd > 0 ? `${usd < 0.000001 ? "less than $0.000001" : `$${usd.toFixed(6)}`} USD · ` : ""}${BigInt(quote.winc).toLocaleString()} winc (Turbo credits)`;
}
export async function encryptedUploadQuote(client: Awaited<ReturnType<typeof archiveClient>>, bytes: number): Promise<EncryptedArchiveQuote> {
  const [cost, info, quota, balance] = await Promise.all([
    client.getUploadCost(bytes),
    client.getInfo?.().catch(() => undefined),
    client.getFreeQuota?.().catch(() => undefined),
    client.getBalance?.().catch(() => undefined),
  ]);
  const limit = info?.freeTier?.maxItemBytes ?? info?.freeUploadLimitBytes;
  const remaining = quota?.bytesRemaining;
  const withinSize = typeof limit === "number" && Number.isFinite(limit) && limit >= 0 ? bytes <= limit : undefined;
  const withinQuota = quota && (remaining === null ? true : typeof remaining === "number" && Number.isFinite(remaining) && remaining >= 0 ? remaining >= bytes : undefined);
  const freeEligible = withinSize === false || withinQuota === false ? false : withinSize === true && withinQuota === true ? true : undefined;
  const available = balance?.effectiveBalance ?? balance?.winc;
  const balanceWinc = typeof available === "string" && /^\d+$/.test(available) ? available : undefined;
  const winc = freeEligible ? "0" : cost.winc;
  const canUpload = freeEligible || BigInt(winc) === 0n ? true
    : freeEligible === false && balanceWinc !== undefined ? BigInt(balanceWinc) >= BigInt(winc) : undefined;
  return { bytes, winc, listPriceWinc: cost.winc, freeEligible, balanceWinc, canUpload };
}
