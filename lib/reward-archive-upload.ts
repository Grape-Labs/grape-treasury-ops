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
  const cost = await client.getUploadCost(bytes);
  return { bytes, winc: cost.winc };
}
export async function publishEncryptedArchive(
  envelope: unknown,
  publicKey: string,
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
) {
  const { validateEncryptedRewardVersion } =
    await import("./reward-encryption");
  const value = validateEncryptedRewardVersion(envelope);
  const client = await archiveClient(publicKey, signMessage);
  // Only ciphertext is uploaded. Never create a plaintext proposal document.
  const result = await client.upload({
    data: canonical(value),
    tags: encryptedVersionTags(),
  });
  return result.id;
}
