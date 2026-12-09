import { NextRequest } from "next/server";
import {
  requireMembership,
  renewSession,
  authFailure,
  clearAuthCookies,
  AuthError,
} from "@/lib/server/auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  try {
    const membership = await requireMembership(request);
    return await renewSession(request, membership);
  } catch (e) {
    const response = authFailure(e);
    if (e instanceof AuthError) clearAuthCookies(response, request);
    return response;
  }
}
