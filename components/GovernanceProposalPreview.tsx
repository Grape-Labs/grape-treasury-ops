import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

// Only explicit HTTPS links are clickable. Never fetch images or render raw HTML.
export function previewLink(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password
      ? parsed.href
      : "";
  } catch {
    return "";
  }
}

export default function GovernanceProposalPreview({
  title,
  markdown,
  author,
  documentUrl,
  source,
}: {
  title: string;
  markdown: string;
  author?: string;
  documentUrl?: string;
  source: string;
}) {
  const link = documentUrl ? previewLink(documentUrl) : "";
  return (
    <article className="governance-proposal-preview" aria-label="Governance proposal rendering preview">
      <header className="governance-preview-header">
        <span>Grape PROPOSAL</span><span className="governance-preview-badge">Draft preview</span>
      </header>
      <h2 className="governance-preview-title">{title}</h2>
      <p className="governance-preview-author">{author ? `By ${author.slice(0, 4)}…${author.slice(-4)}` : "Proposer wallet not connected"} · Voting has not started</p>
      <div className="governance-preview-banner" aria-hidden="true">GRAPE</div>
      <p className="governance-preview-source">{source} · Approximate governance.so appearance</p>
      <ProposalMarkdown markdown={markdown} />
      {link && <a className="governance-preview-document" href={link} target="_blank" rel="noopener noreferrer">Open published description ↗</a>}
      <footer>Preview only. Voting results and dates appear after the proposal is created and voting begins. External images and HTML are omitted.</footer>
    </article>
  );
}

export function ProposalMarkdown({ markdown }: { markdown: string }) {
  return (
      <div className="governance-markdown">
        <Markdown
          remarkPlugins={[remarkGfm]}
          skipHtml
          urlTransform={previewLink}
          components={{
            a: ({ href, children }) => href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
            img: ({ alt }) => <span className="governance-preview-image">[Image omitted{alt ? `: ${alt}` : ""}]</span>,
            table: ({ children }) => <div className="governance-preview-table"><table>{children}</table></div>,
          }}
        >{markdown}</Markdown>
      </div>
  );
}
