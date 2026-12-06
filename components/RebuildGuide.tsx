"use client";
import { useEffect, useState } from "react";
import { Copy, Download, Code2 } from "lucide-react";

const PROMPT_URL = "/docs/rebuild-prompt.md";
export default function RebuildGuide() {
  const [prompt, setPrompt] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(PROMPT_URL, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error("Prompt unavailable");
        const text = await response.text();
        if (!controller.signal.aborted) setPrompt(text);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage("Use Download prompt to open the rebuild specification.");
      });
    return () => controller.abort();
  }, []);
  return (
    <section className="panel guide-article rebuild-guide" id="rebuild-with-ai">
      <div className="guide-article-title">
        <span className="feature-icon">
          <Code2 size={19} />
        </span>
        <div>
          <h3>Rebuild this app with AI</h3>
          <p>
            A portable specification for the treasury workspace, GRIP/GUBA
            Performance, Merit, Vine attendance and governance proposals.
          </p>
        </div>
      </div>
      <p>
        Copy the prompt into your coding assistant to build your own instance.
        It specifies local storage, optional archives, encrypted recovery and a
        UI that works without a centralized database.
      </p>
      <p>
        This public prompt contains no member records or credentials. Keep your
        Discord-to-wallet mappings, private notes, recovery keys and secrets out
        of AI conversations. Review generated code before connecting real
        accounts.
      </p>
      <div className="rebuild-guide-actions">
        <button
          className="button primary"
          disabled={!prompt}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(prompt);
              setMessage("Rebuild prompt copied.");
            } catch {
              setMessage(
                "Copy unavailable. Select the text in Preview prompt or download the file.",
              );
            }
          }}
        >
          <Copy size={16} />
          Copy rebuild prompt
        </button>
        <a
          className="button"
          href={PROMPT_URL}
          download="grape-treasury-rebuild-prompt.md"
        >
          <Download size={16} />
          Download prompt
        </a>
      </div>
      {message && <p role="status">{message}</p>}
      <details>
        <summary>Preview prompt · specification dated 6 December 2026</summary>
        <label className="rebuild-guide-preview">
          AI rebuild specification
          <textarea
            readOnly
            value={prompt}
            aria-label="AI rebuild specification"
            placeholder="Loading rebuild prompt…"
            spellCheck={false}
          />
        </label>
      </details>
      <p>
        Start in a new project or ask the assistant to inspect the existing
        repository first. Configure your own RPC and OAuth credentials. Live
        uploads, transaction signing and deployment remain explicit choices.
      </p>
    </section>
  );
}
