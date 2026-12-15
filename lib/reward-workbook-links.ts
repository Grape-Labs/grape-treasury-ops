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

export type WorkbookLink = { url: string; label: string };

// Gists often cite several score and allocation tabs in the same workbook.
// Keep only the workbook ID. Never forward a document's query or fragment.
export function linkedWorkbooks(body = "", descriptionUrl = ""): WorkbookLink[] {
  const links = new Map<string, WorkbookLink>();
  for (const line of [descriptionUrl, ...body.split("\n")]) {
    for (const match of line.matchAll(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^\s<>"'\])]+/gi)) {
      let id: string;
      try { id = spreadsheetId(match[0]); } catch { continue; }
      if (links.has(id)) continue;
      const prefix = line.slice(0, match.index);
      const label = /\[([^\[\]]{1,160})\]\(<?$/.exec(prefix)?.[1]?.trim();
      links.set(id, {
        url: `https://docs.google.com/spreadsheets/d/${id}/edit`,
        label: label || `Google Sheet · ${id.slice(0, 8)}…`,
      });
    }
  }
  return [...links.values()];
}
