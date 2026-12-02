import { snapshotReadings } from "@/lib/snapshot";
import { NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import {
  requireMembership,
  privateResponse,
  authFailure,
} from "@/lib/server/auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  try {
    await requireMembership(request);
    const snapshot = JSON.parse(
      await readFile(process.cwd() + "/data/treasury-snapshot.json", "utf8"),
    );
    return privateResponse({ readings: snapshotReadings(snapshot) });
  } catch (e) {
    return authFailure(e);
  }
}
