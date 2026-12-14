import { VERSION_APP } from "../reward-versions";
import { boundedBytes } from "./reward-workbook";
import { fetchProposalSnapshot } from "./proposal-snapshots";

const pageSize = 8;
const validCursor = (cursor: unknown): cursor is string =>
  typeof cursor === "string" && /^[A-Za-z0-9_=-]{1,2048}$/.test(cursor);

export async function proposalSnapshotHistory(after?: string) {
  if (after !== undefined && !validCursor(after)) throw Error("Invalid history cursor.");
  const response = await fetch("https://arweave.net/graphql", {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: "query($tags: [TagFilter!], $after: String, $first: Int!) { transactions(first: $first, after: $after, sort: HEIGHT_DESC, tags: $tags) { pageInfo { hasNextPage } edges { cursor node { id } } } }",
      variables: { first: pageSize, after: after ?? null, tags: [
        { name: "App-Name", values: [VERSION_APP] },
        { name: "Entity-Type", values: ["public-proposal-worksheet"] },
      ] },
    }),
  });
  if (!response.ok) throw Error("Archive index unavailable.");
  const data = JSON.parse((await boundedBytes(response.body, 64000)).toString("utf8"));
  const page = data.data?.transactions;
  if (data.errors || !Array.isArray(page?.edges) || page.edges.length > pageSize || typeof page.pageInfo?.hasNextPage !== "boolean") throw Error("Invalid archive page.");
  const edges: { node: { id: string }; cursor: string }[] = page.edges;
  const entries = await Promise.all(edges.map(async (edge) => {
    const id = edge.node.id;
    if (!/^[\w-]{43}$/.test(id)) throw Error("Invalid archive ID.");
    try {
      const snapshot = await fetchProposalSnapshot(id);
      return { id, snapshot: { period: snapshot.data.period, program: snapshot.data.program, revision: snapshot.revision, author: snapshot.author } };
    } catch { return { id, snapshot: null }; }
  }));
  const next: unknown = page.pageInfo.hasNextPage ? page.edges.at(-1)?.cursor : null;
  if (page.pageInfo.hasNextPage && (!validCursor(next) || next === after)) throw Error("Invalid archive continuation.");
  return { entries, next: validCursor(next) ? next : null };
}
