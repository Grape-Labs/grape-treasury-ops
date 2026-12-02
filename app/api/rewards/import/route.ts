import { NextRequest } from "next/server";
import {
  assertOrigin,
  requireMembership,
  privateResponse,
  authFailure,
} from "@/lib/server/auth";
import {
  boundedBytes,
  downloadSpreadsheet,
  readRewardWorkbook,
} from "@/lib/server/reward-workbook";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  try {
    assertOrigin(request);
    await requireMembership(request);
  } catch (error) {
    return authFailure(error);
  }
  try {
    const type = request.headers.get("content-type") ?? "";
    let bytes: Buffer, source: string, title: string;
    if (type.includes("application/json")) {
      const raw = await boundedBytes(request.body, 8192);
      const body = JSON.parse(raw.toString("utf8"));
      if (typeof body.url !== "string")
        throw Error("Paste a Google Sheets URL.");
      ({ bytes, source, title } = await downloadSpreadsheet(body.url));
    } else {
      title = decodeURIComponent(
        request.headers.get("x-workbook-name") ?? "Imported rewards.xlsx",
      ).slice(0, 200);
      if (!title.toLowerCase().endsWith(".xlsx"))
        throw Error("Upload the complete Microsoft Excel (.xlsx) workbook.");
      bytes = await boundedBytes(request.body);
      source = `Uploaded workbook: ${title}`;
    }
    const cycle = await readRewardWorkbook(
      bytes,
      source,
      title.replace(/\.xlsx$/i, ""),
    );
    return privateResponse({ cycle });
  } catch (error) {
    return privateResponse(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to read this workbook.",
      },
      400,
    );
  }
}
