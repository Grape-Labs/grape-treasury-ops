import { boundedBytes } from "./reward-workbook";
import { MAX_PROPOSAL_SNAPSHOT_BYTES, verifyProposalSnapshot } from "../proposal-snapshot";
import { fetchGatewaySnapshot } from "./archive-gateway";
import { currentProposalSnapshot, proposalSnapshotBasis } from "../proposal-snapshot";
import { canonical } from "../reward-versions";
import type { RewardCycle } from "../rewards";
import type { RewardTemplate } from "../reward-proposals";
import { AuthError } from "./auth";

export async function requireSavedProposalSnapshot(cycle: RewardCycle, program: RewardTemplate, origin: string) {
  const ref = currentProposalSnapshot(cycle, program);
  if (!ref || new URL(ref.url).origin !== origin) throw new AuthError("Save the current worksheet to Arweave before preparing draft & instructions.", 400);
  let snapshot;
  try { snapshot = await fetchProposalSnapshot(ref.archiveId); }
  catch { throw new AuthError("The saved worksheet could not be retrieved and verified from Arweave. Retry after it becomes available; no instructions were prepared.", 503); }
  if (snapshot.hash !== ref.hash || snapshot.revision !== ref.revision || snapshot.author !== ref.author || snapshot.createdAt !== ref.createdAt || snapshot.data.period !== ref.period || canonical(snapshot.data) !== proposalSnapshotBasis(cycle, program)) throw new AuthError("The archived worksheet does not match the current rewards. Save a new worksheet before preparing draft & instructions.", 400);
  return snapshot;
}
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
