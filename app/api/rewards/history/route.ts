import { proposalSnapshotHistory } from "@/lib/server/proposal-snapshot-history";
import { fetchProposalSnapshot } from "@/lib/server/proposal-snapshots";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const id = params.get("id");
    const result = id
      ? (await fetchProposalSnapshot(id)).data
      : await proposalSnapshotHistory(params.get("after") ?? undefined);
    return Response.json(result, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch {
    return Response.json({ error: "Snapshot history unavailable" }, { status: 503 });
  }
}
