import { NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import { parseLegacyHistory } from "@/lib/legacy-history";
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
    const data = JSON.parse(
      await readFile(process.cwd() + "/data/legacy-history.json", "utf8"),
    );
    return privateResponse({ legacyHistory: parseLegacyHistory(data) });
  } catch (e) {
    return authFailure(e);
  }
}
