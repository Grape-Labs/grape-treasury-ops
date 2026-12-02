import { NextRequest } from "next/server";
import {
  readSession,
  requireMembership,
  privateResponse,
  authFailure,
  clearAuthCookies,
  AuthError,
} from "@/lib/server/auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  try {
    return privateResponse({
      membership: await requireMembership(request),
      expires: (await readSession(request)).expires,
    });
  } catch (e) {
    const response = authFailure(e);
    if (e instanceof AuthError) clearAuthCookies(response, request);
    return response;
  }
}
