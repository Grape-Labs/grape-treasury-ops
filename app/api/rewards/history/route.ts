import { proposalSnapshotHistory } from "@/lib/server/proposal-snapshot-history";
import { fetchProposalSnapshot } from "@/lib/server/proposal-snapshots";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const id = params.get("id");
    const headers = new Headers({ "Cache-Control": "public, max-age=60" });
    if (id) {
      const snapshot = await fetchProposalSnapshot(id);
      headers.set("X-Worksheet-Hash", snapshot.hash);
      headers.set("X-Worksheet-Revision", String(snapshot.revision));
      return Response.json(snapshot.data, { headers });
    }
    return Response.json(await proposalSnapshotHistory(params.get("after") ?? undefined), { headers });
  } catch {
    return Response.json({ error: "Snapshot history unavailable" }, { status: 503 });
  }
}
