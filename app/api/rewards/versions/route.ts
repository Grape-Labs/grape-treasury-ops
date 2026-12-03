import { NextRequest } from "next/server";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
} from "@/lib/server/auth";
import { boundedBytes } from "@/lib/server/reward-workbook";
import {
  fetchRewardArchive,
  findRewardArchives,
} from "@/lib/server/reward-archives";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try {
    await requireMembership(request);
  } catch (error) {
    return authFailure(error);
  }
  try {
    return privateResponse({
      versions: await findRewardArchives(
        request.nextUrl.searchParams.get("cycleId") ?? undefined,
      ),
    });
  } catch {
    return privateResponse(
      {
        error:
          "Shared archive lookup is unavailable. You can still load a known package URL or JSON file.",
      },
      502,
    );
  }
}
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    await requireMembership(request);
  } catch (error) {
    return authFailure(error);
  }
  try {
    const body = JSON.parse(
      (await boundedBytes(request.body, 4096)).toString("utf8"),
    );
    if (typeof body.id !== "string") throw Error();
    return privateResponse(await fetchRewardArchive(body.id));
  } catch {
    return privateResponse(
      {
        error:
          "Unable to verify this Arweave version package. Check its URL or import the downloaded JSON package.",
      },
      400,
    );
  }
}
