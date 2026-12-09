"use client";
import { useEffect, useState } from "react";
import { validateGistGuide, type PersonalGistGuide } from "@/lib/github-gists";
type Gist = { id: string; title: string; files: string[]; public: boolean };
export default function PersonalGistPicker({ onLoad }: { onLoad: (guide: PersonalGistGuide) => void }) {
  const [gists, setGists] = useState<Gist[]>([]),
    [page, setPage] = useState(1),
    [hasMore, setHasMore] = useState(false),
    [choice, setChoice] = useState("");
  const [pending, setPending] = useState(false),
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
  useEffect(() => { void browse(); }, []);
  async function load(selection: string) {
    setPending(true);
    setMessage("");
    try {
      const [id, filename] = JSON.parse(selection);
      const response = await fetch("/api/github/gists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, filename }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      const guide = validateGistGuide(data.guide);
      onLoad(guide);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to load Gist.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <div>
      <label>Choose an existing Gist
        <select value={choice} disabled={pending} onChange={(event) => { setChoice(event.target.value); if (event.target.value) void load(event.target.value); }}>
          <option value="">{pending ? "Loading…" : "Select a Gist"}</option>
          {gists.flatMap((gist) => gist.files.map((filename) => <option key={`${gist.id}:${filename}`} value={JSON.stringify([gist.id, filename])}>{gist.title} · {filename}</option>))}
        </select>
      </label>
      <div className="rewards-actions">
        {page > 1 && <button className="text-button" disabled={pending} onClick={() => void browse(page - 1)}>Previous</button>}
        {hasMore && <button className="text-button" disabled={pending} onClick={() => void browse(page + 1)}>Next</button>}
        <button className="text-button" disabled={pending} onClick={() => void browse(page)}>Refresh</button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
