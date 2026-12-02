import { address, getProgramDerivedAddress } from "@solana/addresses";
import bs58 from "bs58";
import { rpc, validAddress } from "./treasury";
export const GRAPE_REALM = "By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip";
export const GRAPE_MINT = "8upjSpvjcdpuzhfR1zriwg5NXkwDruejqNE9WNbPRtyA";
export const GOVERNANCE_PROGRAM =
  "GovER5Lthms3bLBqWub97yVrMmEogzX7xNjdXpPPCVZw";
export const VINE_PROGRAM = "V1NE6WCWJPRiVFq5DtaN8p87M9DmmUd2zQuVbvLgQwX";
export type ChainAccount = {
  owner: string;
  data: [string, string];
  executable?: boolean;
};
export type Membership = {
  eligible: boolean;
  wallet: string;
  grapeDepositRaw: string;
  vinePointsRaw: string;
  vineSeasons: number[];
  currentSeason: number;
  checkedAt: number;
};
const key = (bytes: Uint8Array, offset: number) =>
  bs58.encode(bytes.subarray(offset, offset + 32));
function bytes(account: ChainAccount, owner: string, length: number) {
  if (
    account.owner !== owner ||
    account.executable ||
    account.data?.[1] !== "base64"
  )
    throw new Error(
      "Membership account has an unexpected program owner or encoding.",
    );
  const data = Uint8Array.from(atob(account.data[0]), (c) => c.charCodeAt(0));
  if (data.length < length)
    throw new Error("Membership account data is truncated.");
  return data;
}
const view = (data: Uint8Array) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength);
export async function discriminator(name: string) {
  return new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`account:${name}`),
    ),
  ).slice(0, 8);
}
function matches(a: Uint8Array, b: Uint8Array) {
  return b.every((v, i) => a[i] === v);
}
export function decodeRealm(account: ChainAccount) {
  const data = bytes(account, GOVERNANCE_PROGRAM, 33);
  if (![1, 16].includes(data[0]) || key(data, 1) !== GRAPE_MINT)
    throw new Error(
      "Configured realm is not the expected GRAPE community realm.",
    );
}
export function decodeGrapeDeposit(
  account: ChainAccount | null,
  wallet: string,
) {
  if (!account) return 0n;
  const data = bytes(account, GOVERNANCE_PROGRAM, 105);
  if (
    ![2, 17].includes(data[0]) ||
    key(data, 1) !== GRAPE_REALM ||
    key(data, 33) !== GRAPE_MINT ||
    key(data, 65) !== wallet
  )
    throw new Error(
      "Governance deposit record does not match this wallet, realm, and GRAPE mint.",
    );
  return view(data).getBigUint64(97, true);
}
export async function decodeVineConfig(account: ChainAccount | null) {
  if (!account) throw new Error("Grape DAO Vine configuration was not found.");
  const data = bytes(account, VINE_PROGRAM, 113);
  if (
    !matches(data, await discriminator("ReputationConfig")) ||
    data[8] !== 1 ||
    key(data, 9) !== GRAPE_REALM
  )
    throw new Error("Vine configuration layout or DAO identity is invalid.");
  const season = view(data).getUint16(105, true);
  if (season < 1) throw new Error("Vine current season is invalid.");
  return season;
}
export async function decodeVineReputation(
  account: ChainAccount,
  wallet: string,
) {
  const data = bytes(account, VINE_PROGRAM, 64);
  if (
    !matches(data, await discriminator("Reputation")) ||
    data[8] !== 1 ||
    key(data, 9) !== wallet
  )
    throw new Error("Vine reputation record does not match this wallet.");
  return {
    season: view(data).getUint16(41, true),
    points: view(data).getBigUint64(43, true),
  };
}
export async function membershipAddresses(wallet: string) {
  if (!validAddress(wallet)) throw new Error("Invalid wallet address.");
  const [config] = await getProgramDerivedAddress({
    programAddress: address(VINE_PROGRAM),
    seeds: ["config", bs58.decode(GRAPE_REALM)],
  });
  const [deposit] = await getProgramDerivedAddress({
    programAddress: address(GOVERNANCE_PROGRAM),
    seeds: [
      "governance",
      bs58.decode(GRAPE_REALM),
      bs58.decode(GRAPE_MINT),
      bs58.decode(wallet),
    ],
  });
  return { config: String(config), deposit: String(deposit) };
}
export async function reputationAddress(
  config: string,
  wallet: string,
  season: number,
) {
  const seed = new Uint8Array(2);
  new DataView(seed.buffer).setUint16(0, season, true);
  const [pda] = await getProgramDerivedAddress({
    programAddress: address(VINE_PROGRAM),
    seeds: ["reputation", bs58.decode(config), bs58.decode(wallet), seed],
  });
  return String(pda);
}
export async function checkMembership(
  wallet: string,
  endpoint: string,
  signal = AbortSignal.timeout(20000),
): Promise<Membership> {
  const { config, deposit } = await membershipAddresses(wallet);
  const accounts = await rpc<{ value: (ChainAccount | null)[] }>(
    endpoint,
    "getMultipleAccounts",
    [
      [GRAPE_REALM, deposit, config],
      { encoding: "base64", commitment: "confirmed" },
    ],
    signal,
  );
  if (!accounts.value[0])
    throw new Error("Grape governance realm was not found.");
  decodeRealm(accounts.value[0]);
  const grapeDeposit = decodeGrapeDeposit(accounts.value[1], wallet);
  const currentSeason = await decodeVineConfig(accounts.value[2]);
  // Probe canonical season PDAs directly. This checks all historical seasons without
  // relying on provider-specific program indexes or accepting records from other DAOs.
  let points = 0n;
  const seasons: number[] = [];
  for (let end = currentSeason; end >= 1 && points === 0n; end -= 100) {
    const batchSeasons = Array.from(
      { length: Math.min(100, end) },
      (_, i) => end - i,
    );
    const addresses = await Promise.all(
      batchSeasons.map((season) => reputationAddress(config, wallet, season)),
    );
    const batch = await rpc<{ value: (ChainAccount | null)[] }>(
      endpoint,
      "getMultipleAccounts",
      [addresses, { encoding: "base64", commitment: "confirmed" }],
      signal,
    );
    if (batch.value.length !== batchSeasons.length)
      throw new Error("Incomplete reputation account response.");
    for (let i = 0; i < batch.value.length; i++) {
      const account = batch.value[i];
      if (!account) continue;
      const rep = await decodeVineReputation(account, wallet);
      if (rep.season !== batchSeasons[i])
        throw new Error(
          "Vine season does not match the canonical account address.",
        );
      if (rep.points > 0n) {
        points += rep.points;
        seasons.push(rep.season);
      }
    }
  }
  return {
    eligible: grapeDeposit > 0n && points > 0n,
    wallet,
    grapeDepositRaw: grapeDeposit.toString(),
    vinePointsRaw: points.toString(),
    vineSeasons: seasons.sort((a, b) => a - b),
    currentSeason,
    checkedAt: Date.now(),
  };
}
