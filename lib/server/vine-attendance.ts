import { createHash } from "node:crypto";
import {
  Connection,
  PublicKey,
  type ParsedTransactionWithMeta,
} from "@solana/web3.js";
import bs58 from "bs58";
import { GRAPE_REALM } from "../membership";
import {
  VINE_PROGRAM,
  type VineAward,
  type VineAttendancePage,
} from "../vine-attendance";
import { AuthError } from "./auth";
const program = new PublicKey(VINE_PROGRAM);
export const vineConfig = PublicKey.findProgramAddressSync(
  [Buffer.from("config"), new PublicKey(GRAPE_REALM).toBuffer()],
  program,
)[0];
const disc = (name: string) =>
  createHash("sha256").update(name).digest().subarray(0, 8);
const add = disc("global:add_reputation");
const reset = disc("global:reset_reputation");
const close = disc("global:close_reputation");
const transfer = disc("global:transfer_reputation");

// Vine's dashboard uses add_reputation with a delta. Never interpret a seasonal
// balance as attendance, or count reset/set/undo operations as new call awards.
export function awardsFromTransaction(
  tx: ParsedTransactionWithMeta | null,
  signature: string,
): VineAward[] {
  if (!tx?.meta || tx.meta.err || tx.blockTime == null) return [];
  const instructions = [
    ...tx.transaction.message.instructions,
    ...(tx.meta.innerInstructions?.flatMap((group) => group.instructions) ??
      []),
  ];
  const awards: VineAward[] = [];
  const unsafe = new Set<string>();
  for (const ix of instructions) {
    if (!ix.programId.equals(program) || !("data" in ix) || !("accounts" in ix))
      continue;
    let data: Buffer;
    try {
      data = Buffer.from(bs58.decode(ix.data));
    } catch {
      continue;
    }
    if (!ix.accounts[0]?.equals(vineConfig)) continue;
    const user = ix.accounts[2]?.toBase58();
    const reputation = ix.accounts[3]?.toBase58();
    if (
      data.subarray(0, 8).equals(reset) ||
      data.subarray(0, 8).equals(close) ||
      data.subarray(0, 8).equals(transfer)
    ) {
      // Account layouts vary for destructive operations: conservatively exclude
      // every reputation account referenced in the same transaction.
      ix.accounts.forEach((account) => unsafe.add(account.toBase58()));
      continue;
    }
    if (!user || !reputation) continue;
    if (data.length !== 16 || !data.subarray(0, 8).equals(add)) continue;
    const amount = data.readBigUInt64LE(8);
    if (amount !== 1n) {
      unsafe.add(reputation);
      continue;
    }
    awards.push({
      wallet: user,
      date: new Date(tx.blockTime * 1000).toISOString().slice(0, 10),
      signature,
      slot: tx.slot,
    });
  }
  return awards.filter(
    (award) =>
      !unsafe.has(award.wallet) &&
      !instructions.some(
        (ix) =>
          ix.programId.equals(program) &&
          "accounts" in ix &&
          ix.accounts[2]?.toBase58() === award.wallet &&
          ix.accounts[3] &&
          unsafe.has(ix.accounts[3].toBase58()),
      ),
  );
}
export function attendanceRange(from: unknown, to: unknown) {
  if (
    typeof from !== "string" ||
    typeof to !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(to)
  )
    throw new AuthError("Choose a valid attendance date range.", 400);
  const start = Date.parse(from + "T00:00:00Z"),
    end = Date.parse(to + "T00:00:00Z") + 86400000;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    new Date(start).toISOString().slice(0, 10) !== from ||
    new Date(end - 86400000).toISOString().slice(0, 10) !== to ||
    end <= start ||
    end - start > 93 * 86400000
  )
    throw new AuthError("Choose an attendance range of up to 93 days.", 400);
  return { start: start / 1000, end: end / 1000 };
}
export async function loadVineAttendance(
  connection: Connection,
  from: unknown,
  to: unknown,
  before?: string,
): Promise<VineAttendancePage> {
  const range = attendanceRange(from, to);
  if (before) {
    try {
      if (before.length > 100 || bs58.decode(before).length !== 64)
        throw Error();
    } catch {
      throw new AuthError("Invalid attendance cursor.", 400);
    }
  }
  const config = await connection.getAccountInfo(vineConfig, "confirmed");
  if (
    !config?.owner.equals(program) ||
    config.data.length < 113 ||
    !config.data.subarray(0, 8).equals(disc("account:ReputationConfig")) ||
    !new PublicKey(config.data.subarray(9, 41)).equals(
      new PublicKey(GRAPE_REALM),
    )
  )
    throw new AuthError(
      "The Grape Vine reputation space could not be verified.",
      502,
    );
  const signatures = await connection.getSignaturesForAddress(
    vineConfig,
    { limit: 100, before },
    "confirmed",
  );
  const candidates = signatures.filter(
    (s) =>
      !s.err &&
      s.blockTime != null &&
      s.blockTime >= range.start &&
      s.blockTime < range.end,
  );
  const awards: VineAward[] = [];
  let unavailable = signatures.filter(
    (s) => !s.err && s.blockTime == null,
  ).length;
  for (let offset = 0; offset < candidates.length; offset += 5) {
    const batch = candidates.slice(offset, offset + 5);
    const results = await Promise.all(
      batch.map((s) =>
        connection.getParsedTransaction(s.signature, {
          commitment: "confirmed",
          maxSupportedTransactionVersion: 0,
        }),
      ),
    );
    results.forEach((tx, index) => {
      if (!tx) unavailable++;
      else awards.push(...awardsFromTransaction(tx, batch[index].signature));
    });
  }
  const last = signatures.at(-1);
  const complete =
    signatures.length < 100 ||
    (last?.blockTime != null && last.blockTime < range.start);
  return {
    awards,
    scanned: signatures.length,
    unavailable,
    complete,
    nextCursor: complete ? null : (last?.signature ?? null),
  };
}
