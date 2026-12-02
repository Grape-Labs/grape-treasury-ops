import { NextRequest } from "next/server";
import {
  assertOrigin,
  privateResponse,
  clearAuthCookies,
  authFailure,
} from "@/lib/server/auth";
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    const response = privateResponse({ ok: true });
    clearAuthCookies(response, request);
    return response;
  } catch (e) {
    return authFailure(e);
  }
}
