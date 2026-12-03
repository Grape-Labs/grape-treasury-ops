import { NextRequest } from "next/server";
import { Connection } from "@solana/web3.js";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
  membershipRpc,
} from "@/lib/server/auth";
import { boundedBytes } from "@/lib/server/reward-workbook";
import { loadVineAttendance } from "@/lib/server/vine-attendance";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    await requireMembership(request);
    const body = JSON.parse(
      (await boundedBytes(request.body, 4096)).toString("utf8"),
    );
    return privateResponse(
      await loadVineAttendance(
        new Connection(membershipRpc(), {
          commitment: "confirmed",
          disableRetryOnRateLimit: true,
        }),
        body.from,
        body.to,
        typeof body.cursor === "string" ? body.cursor : undefined,
      ),
    );
  } catch (error) {
    return authFailure(error);
  }
}
