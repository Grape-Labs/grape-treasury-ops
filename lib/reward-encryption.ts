import {
  canonical,
  verifyRewardVersion,
  MAX_VERSION_BYTES,
  type RewardVersion,
} from "./reward-versions";
export const ENCRYPTED_VERSION_FORMAT = "grape-encrypted-reward-version";
export const MAX_ENCRYPTED_VERSION_BYTES = 3 * 1024 * 1024;
export type EncryptedRewardVersion = {
  format: typeof ENCRYPTED_VERSION_FORMAT;
  schema: 1;
  algorithm: "AES-256-GCM";
  iv: string;
  ciphertext: string;
};
const encoder = new TextEncoder();
const aad = encoder.encode(`${ENCRYPTED_VERSION_FORMAT}:1:AES-256-GCM`);
function encode(bytes: Uint8Array) {
  let value = "";
  for (let offset = 0; offset < bytes.length; offset += 32768)
    value += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  return btoa(value)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
function decode(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value))
    throw Error("Invalid encrypted data encoding.");
  const text = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}
export function isEncryptedRewardVersion(
  value: unknown,
): value is EncryptedRewardVersion {
  return (
    !!value &&
    typeof value === "object" &&
    (value as EncryptedRewardVersion).format === ENCRYPTED_VERSION_FORMAT
  );
}
export function validateEncryptedRewardVersion(
  value: unknown,
): EncryptedRewardVersion {
  const e = value as EncryptedRewardVersion;
  if (
    !isEncryptedRewardVersion(e) ||
    e.schema !== 1 ||
    e.algorithm !== "AES-256-GCM" ||
    Object.keys(e).sort().join(",") !==
      "algorithm,ciphertext,format,iv,schema" ||
    typeof e.iv !== "string" ||
    e.iv.length !== 16 ||
    typeof e.ciphertext !== "string" ||
    e.ciphertext.length < 22 ||
    e.ciphertext.length > Math.ceil(((MAX_VERSION_BYTES + 16) * 4) / 3) ||
    !/^[A-Za-z0-9_-]+$/.test(e.ciphertext) ||
    decode(e.iv).length !== 12
  )
    throw Error("Invalid encrypted reward package.");
  return e;
}
function recoveryBytes(value: string) {
  const match = /^grape-recovery-v1\.([A-Za-z0-9_-]{43})$/.exec(value.trim());
  if (!match) throw Error("Paste the recovery key from its separate key file.");
  const bytes = decode(match[1]);
  if (bytes.length !== 32) throw Error("Invalid recovery key.");
  return bytes;
}
export async function encryptRewardVersion(
  version: RewardVersion,
): Promise<{ envelope: EncryptedRewardVersion; recoveryKey: string }> {
  await verifyRewardVersion(version);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey(
    "raw",
    bytes,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
    key,
    encoder.encode(canonical(version)),
  );
  const result: { envelope: EncryptedRewardVersion; recoveryKey: string } = {
    envelope: {
      format: ENCRYPTED_VERSION_FORMAT,
      schema: 1 as const,
      algorithm: "AES-256-GCM" as const,
      iv: encode(iv),
      ciphertext: encode(new Uint8Array(cipher)),
    },
    recoveryKey: `grape-recovery-v1.${encode(bytes)}`,
  };
  bytes.fill(0);
  return result;
}
export async function decryptRewardVersion(
  input: unknown,
  recoveryKey: string,
): Promise<RewardVersion> {
  const envelope = validateEncryptedRewardVersion(input);
  const bytes = recoveryBytes(recoveryKey);
  let plaintext: ArrayBuffer;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      bytes,
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );
    plaintext = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decode(envelope.iv),
        additionalData: aad,
        tagLength: 128,
      },
      key,
      decode(envelope.ciphertext),
    );
  } catch {
    throw Error(
      "Unable to decrypt. The recovery key is wrong or the encrypted package was modified.",
    );
  } finally {
    bytes.fill(0);
  }
  if (plaintext.byteLength > MAX_VERSION_BYTES)
    throw Error("Decrypted version exceeds the size limit.");
  const decoded = new Uint8Array(plaintext);
  try {
    return await verifyRewardVersion(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(decoded)),
    );
  } finally {
    decoded.fill(0);
  }
}
