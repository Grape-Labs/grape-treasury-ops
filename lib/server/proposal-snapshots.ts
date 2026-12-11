import { boundedBytes } from "./reward-workbook";
import { MAX_PROPOSAL_SNAPSHOT_BYTES, verifyProposalSnapshot } from "../proposal-snapshot";
async function fetchGatewaySnapshot(gateway: string, id: string) {
  let url = new URL(`${gateway}/${id}`);
  const host = url.hostname;
  const signal = AbortSignal.timeout(10000);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await fetch(url.href, { cache: "no-store", redirect: "manual", signal });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location || hop === 3) throw Error("Invalid archive redirect.");
    const next = new URL(location, url);
    if (next.protocol !== "https:" || next.port || next.username || next.password || next.search || next.hash || next.pathname !== `/${id}` || (next.hostname !== host && !next.hostname.endsWith(`.${host}`))) throw Error("Untrusted archive redirect.");
    url = next;
  }
  throw Error("Too many archive redirects.");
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
