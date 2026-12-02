import ExcelJS from "exceljs";
import { importRewardWorkbook, type WorkbookGrid } from "../reward-import";

export const MAX_WORKBOOK_BYTES = 12 * 1024 * 1024;
export function spreadsheetId(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw Error("Paste a Google Sheets URL.");
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "docs.google.com" ||
    url.port ||
    url.username ||
    url.password
  )
    throw Error("Use an https://docs.google.com/spreadsheets/d/… link.");
  const match = /^\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,100})(?:\/|$)/.exec(
    url.pathname,
  );
  if (!match) throw Error("This is not a Google Sheets workbook link.");
  return match[1];
}
export async function boundedBytes(
  stream: ReadableStream<Uint8Array> | null,
  max = MAX_WORKBOOK_BYTES,
) {
  if (!stream) throw Error("No workbook was received.");
  const reader = stream.getReader(),
    chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max)
        throw Error(`Workbook exceeds ${Math.round(max / 1024 / 1024)} MB.`);
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}
export async function downloadSpreadsheet(link: string) {
  const id = spreadsheetId(link),
    source = `https://docs.google.com/spreadsheets/d/${id}/edit`;
  let url = new URL(
    `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`,
  );
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 30000);
  try {
    for (let redirects = 0; redirects <= 3; redirects++) {
      const response = await fetch(url, {
        redirect: "manual",
        cache: "no-store",
        signal: controller.signal,
        credentials: "omit",
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location) throw Error("Google did not return a workbook.");
        const next = new URL(location, url);
        if (
          next.protocol !== "https:" ||
          next.port ||
          next.username ||
          next.password ||
          !(
            next.hostname === "docs.google.com" ||
            /^doc-[a-z0-9-]+-sheets\.googleusercontent\.com$/.test(
              next.hostname,
            )
          )
        )
          throw Error(
            "This sheet requires Google sign-in. Download it as Microsoft Excel (.xlsx) and upload that unchanged file here.",
          );
        url = next;
        continue;
      }
      if (
        !response.ok ||
        response.headers.get("content-type")?.includes("text/html")
      ) {
        await response.body?.cancel();
        throw Error(
          "Google could not export this sheet. For a private sheet, use File → Download → Microsoft Excel (.xlsx), then upload it here. No sharing changes are needed.",
        );
      }
      const disposition = response.headers.get("content-disposition") ?? "";
      const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
      const plain = /filename="([^"]+)"/i.exec(disposition)?.[1];
      let title = plain ?? "Imported Grape rewards workbook";
      if (encoded) {
        try {
          title = decodeURIComponent(encoded);
        } catch {
          /* use plain filename */
        }
      }
      return {
        bytes: await boundedBytes(response.body),
        source,
        title: title.replace(/\.xlsx$/i, "").slice(0, 200),
      };
    }
    throw Error(
      "Google returned too many redirects. Upload the .xlsx download instead.",
    );
  } finally {
    clearTimeout(timer);
  }
}
// Check ZIP central-directory sizes before ExcelJS expands workbook content.
export function validateWorkbookZip(bytes: Buffer) {
  if (
    bytes.length < 22 ||
    bytes.length > MAX_WORKBOOK_BYTES ||
    bytes.readUInt32LE(0) !== 0x04034b50
  )
    throw Error("Upload a Microsoft Excel .xlsx workbook (up to 12 MB).");
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (bytes.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error("The workbook ZIP is incomplete.");
  const count = bytes.readUInt16LE(end + 10),
    offset = bytes.readUInt32LE(end + 16);
  if (count > 3000 || count === 0xffff)
    throw Error("Workbook has too many ZIP entries.");
  let pos = offset,
    expanded = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || bytes.readUInt32LE(pos) !== 0x02014b50)
      throw Error("Invalid workbook ZIP directory.");
    expanded += bytes.readUInt32LE(pos + 24);
    if (expanded > 80 * 1024 * 1024)
      throw Error("Expanded workbook exceeds 80 MB.");
    pos +=
      46 +
      bytes.readUInt16LE(pos + 28) +
      bytes.readUInt16LE(pos + 30) +
      bytes.readUInt16LE(pos + 32);
  }
}
function cellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || typeof value !== "object") return value;
  if ("formula" in value || "sharedFormula" in value)
    return cellValue((value.result ?? "#UNCALCULATED!") as ExcelJS.CellValue);
  if ("error" in value) return value.error;
  if ("richText" in value) return value.richText.map((t) => t.text).join("");
  if ("text" in value) return value.text;
  return null;
}
export async function readRewardWorkbook(
  bytes: Buffer,
  source: string,
  title: string,
) {
  if (bytes.length < 22) throw Error("The workbook file is empty or invalid.");
  validateWorkbookZip(bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    bytes as unknown as Parameters<typeof workbook.xlsx.load>[0],
  );
  const grid: WorkbookGrid = { title, sheets: {} };
  for (const sheet of workbook.worksheets) {
    const name = sheet.name.replace(/:/g, "");
    if (
      !/^(EMISSIONS RESULTS|GRAPE MEMBERS|GUS POOLS|REF (PERFORM|GUBA|MERIT|GUBA MERIT)|SCORE (PERFORM & GUBA EMIT|MERIT EMIT & GUBA MERIT))$/i.test(
        name.trim(),
      )
    )
      continue;
    if (sheet.rowCount > 2500 || sheet.columnCount > 100)
      throw Error(`${sheet.name}: worksheet exceeds supported dimensions.`);
    const rowCount = sheet.rowCount,
      columnCount = Math.min(sheet.columnCount, 64);
    const rows: unknown[][] = [];
    for (let r = 1; r <= rowCount; r++) {
      const row: unknown[] = [];
      for (let col = 1; col <= columnCount; col++) {
        const cell = sheet.getCell(r, col);
        row.push(
          cellValue(
            cell.type === ExcelJS.ValueType.Formula
              ? ((cell.result ?? "#UNCALCULATED!") as ExcelJS.CellValue)
              : cell.value,
          ),
        );
      }
      rows.push(row);
    }
    grid.sheets[sheet.name] = rows;
  }
  return importRewardWorkbook(grid, source);
}
