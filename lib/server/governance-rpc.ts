import { SendTransactionError, SolanaJSONRPCError } from "@solana/web3.js";
import { AuthError, privateResponse } from "./auth";

// Read-only RPC retries are safe; never silently repeat a send or ask for another signature.
export const governanceFetch: typeof fetch = async (input, init) => {
  let method = "";
  try { method = JSON.parse(String(init?.body)).method ?? ""; } catch {}
  const retryable = /^(get[A-Z]|simulateTransaction$)/.test(method);
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(input, { ...init, signal: init?.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(10_000)])
        : AbortSignal.timeout(10_000) });
      if (!retryable || attempt >= 2 || ![429, 502, 503, 504].includes(response.status)) return response;
      await response.body?.cancel();
    } catch (error) {
      if (!retryable || attempt >= 2 || init?.signal?.aborted) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 250));
  }
};

export function governanceFailure(error: unknown, stage: string) {
  if (error instanceof AuthError) return privateResponse({ error: error.message, stage }, error.status);
  const detail = error instanceof Error ? error.message : "";
  let reason = "The governance RPC request failed. Retry this prepared draft; confirmed steps are retained.";
  let status = 503;
  if (error instanceof SendTransactionError) {
    reason = "Solana rejected the signed transaction during preflight. No transaction was confirmed; review the reported reason before retrying.";
    status = 400;
  }
  if (/insufficient (funds|lamports)|insufficientfunds|attempt to debit an account but found no record of a prior credit/i.test(detail)) {
    reason = "The proposer wallet needs more SOL for network fees, account rent or the proposal deposit.";
    status = 400;
  } else if (/blockhash not found|block height exceeded|signature has expired/i.test(detail)) {
    reason = "The transaction blockhash expired while waiting for signing. Resume the draft to build a fresh transaction.";
    status = 409;
  } else if (/429|too many requests|rate.limit/i.test(detail)) {
    reason = "The server's Solana RPC is rate-limited. Retry shortly; confirmed proposal steps are retained.";
  }
  if (/signature verification fail/i.test(detail)) {
    reason = "Solana rejected the transaction signature. No transaction was confirmed; prepare and sign a fresh transaction.";
    status = 400;
  }
  const rpcCode = error instanceof SolanaJSONRPCError ? error.code : undefined;
  if (rpcCode === -32601) reason = "The configured server RPC does not support a required Solana method. The administrator must check SOLANA_RPC_URL.";
  if (/401|403|unauthorized|forbidden|invalid api.key/i.test(detail)) reason = "The configured server RPC rejected access. The administrator must check its API key, allowlist and SOLANA_RPC_URL.";
  const transactionDetail = error instanceof SendTransactionError
    ? error.transactionError.message.match(/(?:Error processing Instruction \d+: [A-Za-z0-9 :.,_()-]+|Transaction signature verification failure|Blockhash not found|Transaction results in an account[^\n]*insufficient funds[^\n]*|invalid account data for instruction|invalid instruction data|account not found|insufficient funds for fee|already processed|Program failed to complete|Transaction too large|Transaction version[^\n]*not supported)/i)?.[0]?.replace(/https?:\/\/\S+/g, "[redacted]").slice(0, 300)
    : undefined;
  // Do not log raw messages: transport errors can include credential-bearing RPC URLs.
  console.error("Governance request failed", { stage, type: error instanceof Error ? error.name : "unknown", rpcCode, transactionDetail });
  return privateResponse({ error: `${stage}: ${reason}${transactionDetail ? ` ${transactionDetail}` : ""}`, stage, ...(rpcCode !== undefined ? { rpcCode } : {}) }, status);
}
