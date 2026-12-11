import { boundedBytes } from "./reward-workbook";
import { MAX_PROPOSAL_SNAPSHOT_BYTES, verifyProposalSnapshot } from "../proposal-snapshot";
export async function fetchProposalSnapshot(id: string) {
  if (!/^[\w-]{43}$/.test(id)) throw Error("Invalid worksheet snapshot ID.");
  for (const gateway of ["https://turbo-gateway.com", "https://arweave.net"]) {
    try {
      const response = await fetch(`${gateway}/${id}`, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
      if (!response.ok) continue;
      return await verifyProposalSnapshot(JSON.parse((await boundedBytes(response.body, MAX_PROPOSAL_SNAPSHOT_BYTES)).toString("utf8")));
    } catch { /* The next bounded gateway may have indexed this upload. */ }
  }
  throw Error("This worksheet could not be verified or is still reaching the archive gateways. Retry shortly.");
}
