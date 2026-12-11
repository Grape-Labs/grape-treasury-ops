import { boundedBytes } from "./reward-workbook";
import { MAX_PROPOSAL_SNAPSHOT_BYTES, verifyProposalSnapshot } from "../proposal-snapshot";
import { fetchGatewaySnapshot } from "./archive-gateway";
export async function fetchProposalSnapshot(id: string) {
  if (!/^[\w-]{43}$/.test(id)) throw Error("Invalid worksheet snapshot ID.");
  for (const gateway of ["https://turbo-gateway.com", "https://arweave.net"]) {
    try {
      const response = await fetchGatewaySnapshot(gateway, id);
      if (!response.ok) continue;
      return await verifyProposalSnapshot(JSON.parse((await boundedBytes(response.body, MAX_PROPOSAL_SNAPSHOT_BYTES)).toString("utf8")));
    } catch { /* The next bounded gateway may have indexed this upload. */ }
  }
  throw Error("This worksheet could not be verified or is still reaching the archive gateways. Retry shortly.");
}
