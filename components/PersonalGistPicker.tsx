"use client";
import { useState } from "react";
import { validateGistGuide, type PersonalGistGuide } from "@/lib/github-gists";
type Gist = { id: string; title: string; files: string[]; public: boolean };
export default function PersonalGistPicker({
  onUse,
  onLoad,
  selected,
}: {
  onUse: (guide: PersonalGistGuide | null) => void;
  onLoad?: (guide: PersonalGistGuide) => void;
  selected?: PersonalGistGuide;
}) {
  const [gists, setGists] = useState<Gist[]>([]),
    [page, setPage] = useState(1),
    [hasMore, setHasMore] = useState(false),
    [choice, setChoice] = useState("");
  const [preview, setPreview] = useState<PersonalGistGuide | null>(null),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  async function browse(next = 1) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/github/gists?page=${next}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      setGists(data.gists);
      setPage(next);
      setHasMore(data.hasMore);
      setChoice("");
      setPreview(null);
      if (!data.gists.length)
        setMessage(
          "No Markdown or text Gists on this page. Try another page if available.",
        );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to list Gists.",
      );
    } finally {
      setPending(false);
    }
  }
  async function load() {
    setPending(true);
    setMessage("");
    try {
      const [id, filename] = JSON.parse(choice);
      const response = await fetch("/api/github/gists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, filename }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      const guide = validateGistGuide(data.guide);
      setPreview(guide);
      onLoad?.(guide);
      if (onLoad) setMessage("Gist loaded. Published description URL updated for this proposal.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to load Gist.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="rewards-guide-source">
      <h4>Load from my Gists</h4>
      <div className="rewards-actions">
        <button
          className="button"
          disabled={pending}
          onClick={() => void browse()}
        >
          Browse my Gists
        </button>
        {page > 1 && (
          <button
            className="button"
            disabled={pending}
            onClick={() => void browse(page - 1)}
          >
            Previous page
          </button>
        )}
        {hasMore && (
          <button
            className="button"
            disabled={pending}
            onClick={() => void browse(page + 1)}
          >
            Next page
          </button>
        )}
      </div>
      {gists.length > 0 && (
        <>
          <label>
            Personal Gist and file
            <select
              value={choice}
              disabled={pending}
              onChange={(event) => {
                setChoice(event.target.value);
                setPreview(null);
              }}
            >
              <option value="">Select a Gist file</option>
              {gists.flatMap((g) =>
                g.files.map((filename) => (
                  <option
                    key={`${g.id}:${filename}`}
                    value={JSON.stringify([g.id, filename])}
                  >
                    {g.title} · {filename} · {g.public ? "Public" : "Unlisted"}
                  </option>
                )),
              )}
            </select>
          </label>
          <button
            className="button"
            disabled={pending || !choice}
            onClick={() => void load()}
          >
            Load selected Gist
          </button>
        </>
      )}
      {preview && (
        <>
          <p>
            <strong>{preview.title}</strong> · {preview.filename}
          </p>
          <textarea
            readOnly
            rows={8}
            value={preview.body ?? ""}
            aria-label="Personal Gist preview"
          />
          <p>
            Use this text as a reference while preparing the current proposal.
            Old wallets and amounts do not replace this draft’s recipients or
            calculations.
          </p>
          <button
            className="button primary"
            onClick={() => {
              onUse(preview);
              setPreview(null);
              setMessage(
                "Personal Gist guide selected. Reconfirm proposal policy before exporting.",
              );
            }}
          >
            Use this Gist as proposal guide
          </button>
        </>
      )}
      {selected && (
        <>
          <p>
            Selected personal guide:{" "}
            <a href={selected.url} target="_blank" rel="noreferrer">
              {selected.title}
            </a>
          </p>
          {selected.body && (
            <details>
              <summary>Compare selected Gist text</summary>
              <textarea
                readOnly
                rows={8}
                value={selected.body}
                aria-label="Selected personal Gist guide"
              />
            </details>
          )}
          <button className="button" onClick={() => onUse(null)}>
            Remove personal Gist guide
          </button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
