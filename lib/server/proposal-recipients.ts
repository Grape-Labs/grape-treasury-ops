import { address, getProgramDerivedAddress } from "@solana/addresses";
import bs58 from "bs58";
import { GOVERNANCE_PROGRAM, type ChainAccount } from "../membership";
import { rpc } from "../treasury";
import { GUIDE_REALM, type ProposalRecipient } from "../proposal-guides";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const SYSTEM = "11111111111111111111111111111111";
export type GuideInstruction = {
  program: string;
  accounts: string[];
  data: Buffer;
  option: number;
};
// SPL Governance ProposalTransactionV2 / ProposalInstructionV1 Borsh layouts.
export function decodeGuideInstructions(
  account: ChainAccount,
  proposal: string,
): GuideInstruction[] {
  if (
    account.owner !== GOVERNANCE_PROGRAM ||
    account.executable ||
    account.data?.[1] !== "base64"
  )
    throw Error("Invalid proposal transaction owner.");
  const b = Buffer.from(account.data[0], "base64");
  let offset = 0;
  function take(n: number) {
    if (n < 0 || offset + n > b.length)
      throw Error("Truncated proposal transaction.");
    const value = b.subarray(offset, offset + n);
    offset += n;
    return value;
  }
  const byte = () => take(1)[0];
  const u32 = () => take(4).readUInt32LE();
  const type = byte();
  if (![8, 13].includes(type) || bs58.encode(take(32)) !== proposal)
    throw Error("Invalid proposal transaction reference.");
  const option = type === 13 ? byte() : 0;
  take(6);
  const count = type === 13 ? u32() : 1;
  if (count > 100) throw Error("Too many proposal instructions.");
  const instructions: GuideInstruction[] = [];
  for (let i = 0; i < count; i++) {
    const program = bs58.encode(take(32)),
      length = u32();
    if (length > 100) throw Error("Too many instruction accounts.");
    const accounts: string[] = [];
    for (let j = 0; j < length; j++) {
      accounts.push(bs58.encode(take(32)));
      if (byte() > 1 || byte() > 1) throw Error("Invalid account flags.");
    }
    const size = u32();
    if (size > 65536) throw Error("Instruction too large.");
    instructions.push({ program, accounts, data: take(size), option });
  }
  return instructions;
}
function decimal(raw: bigint, decimals: number) {
  const value = raw.toString().padStart(decimals + 1, "0");
  return decimals
    ? `${value.slice(0, -decimals)}.${value.slice(-decimals)}`.replace(
        /\.?0+$/,
        "",
      )
    : value;
}
export async function loadGuideRecipients(
  endpoint: string,
  proposal: string,
  counts: number[],
  legacy = false,
) {
  if (counts.reduce((sum, n) => sum + n, 0) > 1000)
    throw Error("Too many proposal transactions.");
  const keys: string[] = [];
  for (let option = 0; option < counts.length; option++)
    for (let index = 0; index < counts[option]; index++) {
      const ix = Buffer.alloc(2);
      ix.writeUInt16LE(index);
      const seeds = [
        Buffer.from("governance"),
        bs58.decode(proposal),
        ...(legacy ? [] : [Buffer.from([option])]),
        ix,
      ];
      const [key] = await getProgramDerivedAddress({
        programAddress: address(GOVERNANCE_PROGRAM),
        seeds,
      });
      keys.push(key);
    }
  const transactions: { account: ChainAccount }[] = [];
  for (let start = 0; start < keys.length; start += 100) {
    const result = await rpc<{ value: (ChainAccount | null)[] }>(
      endpoint,
      "getMultipleAccounts",
      [
        keys.slice(start, start + 100),
        { encoding: "base64", commitment: "confirmed" },
      ],
      AbortSignal.timeout(12000),
    );
    result.value.forEach((account) => {
      if (account) transactions.push({ account });
    });
  }
  const instructions = transactions.flatMap(({ account }) => {
    const type = Buffer.from(account.data?.[0] ?? "", "base64")[0];
    return [8, 13].includes(type)
      ? decodeGuideInstructions(account, proposal)
      : [];
  });
  const addresses = new Set<string>();
  for (const i of instructions)
    if ([TOKEN, TOKEN2022].includes(i.program)) {
      if (i.data[0] === 3 && i.accounts[1]) addresses.add(i.accounts[1]);
      if (i.data[0] === 12 && i.accounts[2]) {
        addresses.add(i.accounts[2]);
        addresses.add(i.accounts[1]);
      }
    }
  for (const i of instructions)
    if (
      i.program === GOVERNANCE_PROGRAM &&
      i.data[0] === 1 &&
      i.data.length === 9 &&
      i.accounts[0] === GUIDE_REALM &&
      i.accounts[1]
    )
      addresses.add(i.accounts[1]);
  const accounts = new Map<string, ChainAccount>();
  async function fetchAccounts(keys: string[]) {
    for (let start = 0; start < keys.length; start += 100) {
      const batch = keys.slice(start, start + 100);
      const result = await rpc<{ value: (ChainAccount | null)[] }>(
        endpoint,
        "getMultipleAccounts",
        [batch, { encoding: "base64", commitment: "confirmed" }],
        AbortSignal.timeout(12000),
      );
      result.value.forEach((value, index) => {
        if (value) accounts.set(batch[index], value);
      });
    }
  }
  await fetchAccounts([...addresses]);
  const mints = new Set<string>();
  for (const a of accounts.values()) {
    const b = Buffer.from(a.data?.[0] ?? "", "base64");
    if ([TOKEN, TOKEN2022].includes(a.owner) && b.length >= 165)
      mints.add(bs58.encode(b.subarray(0, 32)));
  }
  await fetchAccounts([...mints].filter((key) => !accounts.has(key)));
  const recipients: ProposalRecipient[] = [];
  let unsupported = 0;
  for (const i of instructions) {
    const { data: d, accounts: keys } = i;
    if (
      i.program === GOVERNANCE_PROGRAM &&
      d[0] === 1 &&
      d.length === 9 &&
      keys[0] === GUIDE_REALM &&
      keys[3]
    ) {
      const holding = accounts.get(keys[1]);
      const hb = holding && Buffer.from(holding.data[0], "base64");
      const mint =
        hb && hb.length >= 165 && holding?.owner === TOKEN
          ? bs58.encode(hb.subarray(0, 32))
          : undefined;
      const ma = mint && accounts.get(mint);
      const mb = ma && Buffer.from(ma.data[0], "base64");
      if (
        mint &&
        ma &&
        ma.owner === TOKEN &&
        mb &&
        mb.length >= 82 &&
        mb[44] <= 18
      ) {
        recipients.push({
          wallet: keys[3],
          amount: decimal(d.readBigUInt64LE(1), mb[44]),
          mint,
          option: i.option,
          delivery: "Governance deposit",
        });
        continue;
      }
      unsupported++;
      continue;
    }
    if (
      i.program === SYSTEM &&
      d.length === 12 &&
      d.readUInt32LE() === 2 &&
      keys[1]
    ) {
      recipients.push({
        wallet: keys[1],
        amount: decimal(d.readBigUInt64LE(4), 9),
        mint: "SOL",
        option: i.option,
      });
      continue;
    }
    if (
      [TOKEN, TOKEN2022].includes(i.program) &&
      ((d[0] === 3 && d.length === 9) || (d[0] === 12 && d.length === 10))
    ) {
      const destination = keys[d[0] === 12 ? 2 : 1];
      const a = accounts.get(destination),
        b = a && Buffer.from(a.data[0], "base64");
      if (!a || ![TOKEN, TOKEN2022].includes(a.owner) || !b || b.length < 165) {
        unsupported++;
        continue;
      }
      const mint = bs58.encode(b.subarray(0, 32)),
        mintAccount = accounts.get(mint);
      const mb = mintAccount && Buffer.from(mintAccount.data[0], "base64");
      if (
        !mintAccount ||
        mintAccount.owner !== a.owner ||
        !mb ||
        mb.length < 82 ||
        mb[44] > 18 ||
        (d[0] === 12 && (keys[1] !== mint || d[9] !== mb[44]))
      ) {
        unsupported++;
        continue;
      }
      recipients.push({
        wallet: bs58.encode(b.subarray(32, 64)),
        amount: decimal(d.readBigUInt64LE(1), mb[44]),
        mint,
        option: i.option,
      });
      continue;
    }
    unsupported++;
  }
  return {
    recipients,
    recipientNote: `${recipients.length} transfer instructions decoded. ${unsupported} other or unresolved instructions. Token recipient wallets are resolved from current token-account owners. Historical instructions are reference data; inspect the original proposal for complete execution details.`,
  };
}
