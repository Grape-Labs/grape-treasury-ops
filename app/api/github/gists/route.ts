import { NextRequest } from "next/server";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
  AuthError,
} from "@/lib/server/auth";
import {
  githubSession,
  listPersonalGists,
  readPersonalGist,
} from "@/lib/server/github";
import { boundedBytes } from "@/lib/server/reward-workbook";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try {
    const member = await requireMembership(request),
      session = githubSession(request, member.wallet);
    return privateResponse(
      await listPersonalGists(
        session.token,
        session.login,
        Number(request.nextUrl.searchParams.get("page") ?? 1),
      ),
    );
  } catch (error) {
    return authFailure(error);
  }
}
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    const member = await requireMembership(request),
      session = githubSession(request, member.wallet);
    let body;
    try {
      body = JSON.parse(
        (await boundedBytes(request.body, 4096)).toString("utf8"),
      );
      if (typeof body.id !== "string" || typeof body.filename !== "string")
        throw Error();
    } catch {
      throw new AuthError("Choose a Gist and file.", 400);
    }
    return privateResponse({
      guide: await readPersonalGist(
        session.token,
        session.login,
        body.id,
        body.filename,
      ),
    });
  } catch (error) {
    return authFailure(error);
  }
}
