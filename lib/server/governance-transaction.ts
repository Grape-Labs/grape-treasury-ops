import { VersionedTransaction } from "@solana/web3.js";
import { sha256 } from "../reward-versions";
import { AuthError } from "./auth";

export async function validateSignedDraftTransaction(bytes: Uint8Array, ticket: { messageHash?: string; blockhash?: string }, wallet: string) {
  let transaction: VersionedTransaction;
  try { transaction = VersionedTransaction.deserialize(bytes); }
  catch { throw new AuthError("The wallet returned an unreadable signed transaction. No transaction was submitted.", 400); }
  const message = transaction.message;
  const signedBytes = message.serialize();
  if (!ticket.messageHash || ticket.messageHash !== await sha256(Buffer.from(signedBytes).toString("base64")))
    throw new AuthError("The wallet changed the prepared transaction message (for example its fees or blockhash). Prepare a fresh draft transaction and sign again. No transaction was submitted.", 400);
  if (message.staticAccountKeys[0]?.toBase58() !== wallet)
    throw new AuthError("The transaction fee payer differs from the verified wallet. Reconnect the proposer wallet.", 400);
  if (ticket.blockhash && message.recentBlockhash !== ticket.blockhash)
    throw new AuthError("The transaction blockhash differs from the prepared transaction. Prepare it again.", 400);
  for (let index = 0; index < message.header.numRequiredSignatures; index++) {
    const signature = transaction.signatures[index];
    const publicKey = message.staticAccountKeys[index];
    if (!signature || !publicKey || !signature.some((byte) => byte !== 0))
      throw new AuthError("The wallet did not sign every required signer. No transaction was submitted.", 400);
    const key = await crypto.subtle.importKey("raw", Uint8Array.from(publicKey.toBytes()), { name: "Ed25519" }, false, ["verify"]);
    if (!await crypto.subtle.verify("Ed25519", key, Uint8Array.from(signature), Uint8Array.from(signedBytes)))
      throw new AuthError("The wallet signature is invalid for the returned transaction. No transaction was submitted; reconnect the wallet and retry.", 400);
  }
  return transaction;
}
