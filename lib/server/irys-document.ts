import { parseDocument } from "htmlparser2";

type Node = ReturnType<typeof parseDocument>["children"][number];

// Irys may isolate each item on a separate CDN origin. Allow one such hop,
// retaining the exact item ID, without forwarding query strings or fragments.
export async function fetchIrysDocument(id: string) {
  if (!/^[\w-]{43,44}$/.test(id)) throw Error("Invalid Irys item.");
  const options = {
    redirect: "manual", credentials: "omit", cache: "no-store",
    signal: AbortSignal.timeout(10000),
  } as const;
  const response = await fetch(`https://gateway.irys.xyz/${id}`, options);
  if (![301, 302, 303, 307, 308].includes(response.status)) return response;
  await response.body?.cancel();
  const target = new URL(response.headers.get("location") ?? "");
  if (target.protocol !== "https:" || target.port || target.username || target.password ||
      !/^[a-z2-7]{52}\.mainnet-1\.datasprite-cdn\.com$/.test(target.hostname) ||
      (target.pathname !== "/" + id && target.pathname !== "/" + id + "/")) {
    throw Error("Unexpected Irys redirect.");
  }
  return fetch(target.origin + target.pathname, { ...options, redirect: "error" });
}

// Convert only document structure. No raw HTML, embedded resources or active
// content are passed to the renderer. Preserve explicit wallet table columns.
function markdown(node: Node, depth = 0): string {
  if (depth > 48) throw Error("Irys document is too deeply nested.");
  if (node.type === "text") return node.data.replaceAll("\u00a0", " ");
  if (node.type !== "tag") return "";
  const tag = node.name;
  if (["head", "iframe", "object", "svg", "template", "noscript", "form"].includes(tag) ||
      "hidden" in node.attribs) return "";
  if (tag === "br") return "\n";
  if (tag === "tr") {
    const cells = node.children.flatMap(child => {
      if (child.type !== "tag" || !["td", "th"].includes(child.name)) return [];
      if (child.attribs.colspan || child.attribs.rowspan) throw Error("Unsupported merged table.");
      return [markdown(child, depth + 1).replace(/\s+/g, " ").trim().replaceAll("|", "&#124;")];
    });
    return cells.length ? "| " + cells.join(" | ") + " |\n" : "";
  }
  const text = node.children.map(child => markdown(child, depth + 1)).join("");
  if (tag === "table") {
    const rows = text.trim().split("\n").map(row => row.trim()).filter(row => row.startsWith("|"));
    if (!rows.length) return "";
    const columns = rows[0].split("|").length - 2;
    return "\n\n" + rows[0] + "\n|" + "---|".repeat(columns) + "\n" + rows.slice(1).join("\n") + "\n\n";
  }
  if (/^h[1-6]$/.test(tag)) return "\n\n" + "#".repeat(Number(tag[1])) + " " + text.trim() + "\n\n";
  if (tag === "li") return "- " + text.trim() + "\n";
  if (["div", "p", "ul", "ol", "section", "pre"].includes(tag)) return "\n\n" + text.trim() + "\n\n";
  if (tag === "a" && node.attribs.href) {
    try {
      const url = new URL(node.attribs.href);
      if (url.protocol === "https:" && !url.username && !url.password && !url.port)
        return "[" + text.trim() + "](" + url.href.replaceAll(")", "%29") + ")";
    } catch { /* Retain only the label for malformed links. */ }
  }
  return text;
}

export function irysText(source: string) {
  const text = source.trim();
  if (!text || text.length > 60000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/.test(text) ||
      /^<(?:!doctype|html\b|\?xml)|^%PDF-/i.test(text)) return;
  if (!/^<[a-z][\w-]*(?:\s|>)/i.test(text)) return text;
  return parseDocument(text).children.map(node => markdown(node)).join("")
    .replace(/\n{3,}/g, "\n\n").trim() || undefined;
}
