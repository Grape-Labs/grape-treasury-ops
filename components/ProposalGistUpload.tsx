"use client";
import { useEffect, useState } from "react";
import { Github, Copy, ExternalLink, Upload } from "lucide-react";
import PersonalGistPicker from "./PersonalGistPicker";
import type { PersonalGistGuide } from "@/lib/github-gists";
import type { RewardCycle } from "@/lib/rewards";
import type { RewardTemplate } from "@/lib/reward-proposals";
export default function ProposalGistUpload({
  cycle,
  program,
  text,
  ready,
  onGuide,
  onPublished,
}: {
  cycle: RewardCycle;
  program: RewardTemplate;
  text: string;
  ready: boolean;
  onGuide: (guide: PersonalGistGuide | null) => void;
  onPublished: (document: { url: string; text: string }) => void;
}) {
  const [account, setAccount] = useState<{
    configured: boolean;
    login: string | null;
  } | null>(null);
  const [personalOpen, setPersonalOpen] = useState(false);
  const [personalToken, setPersonalToken] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [isPublic, setPublic] = useState(false);
  const [disclosureAccepted, setDisclosureAccepted] = useState(false);
  useEffect(() => setDisclosureAccepted(false), [text, isPublic]);
  const [published, setPublished] = useState<{
    url: string;
    text: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const response = await fetch("/api/github", { cache: "no-store" });
        const data = await response.json();
        if (active && response.ok) setAccount(data);
      } catch {}
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, []);
  async function connect() {
    const popup = window.open(
      "about:blank",
      "grape-github-connect",
      "width=650,height=750",
    );
    if (!popup) {
      setMessage("Allow the GitHub sign-in popup, then try again.");
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/github", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Unable to connect GitHub.");
      popup.location.href = data.url;
      setMessage(
        "Authorize GitHub in the new window, then close it and return here.",
      );
    } catch (error) {
      popup.close();
      setMessage(
        error instanceof Error ? error.message : "Unable to connect GitHub.",
      );
    } finally {
      setPending(false);
    }
  }
  async function connectPersonal() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/github/personal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: personalToken }),
      });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Unable to connect personal GitHub.");
      setAccount({
        configured: account?.configured ?? false,
        login: data.login,
      });
      setPersonalOpen(false);
      setMessage(
        `Connected to personal GitHub as ${data.login}. You can upload proposals and browse your Gists.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to connect personal GitHub.",
      );
    } finally {
      setPersonalToken("");
      setPending(false);
    }
  }
  async function upload() {
    if (!disclosureAccepted) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/rewards/gist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycle, program, public: isPublic }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Gist upload failed.");
      setPublished({ url: data.url, text });
      onPublished({ url: data.url, text });
      setMessage(
        "Gist created. Its link has been added to the proposal draft preview below.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Gist upload failed. Check GitHub before retrying to avoid duplicate uploads.",
      );
    } finally {
      setPending(false);
    }
  }
  async function disconnect() {
    setPending(true);
    try {
      const response = await fetch("/api/github", { method: "DELETE" });
      if (!response.ok) throw Error();
      setAccount((a) => (a ? { ...a, login: null } : a));
      setMessage("GitHub disconnected from this browser session.");
    } catch {
      setMessage("Unable to disconnect. Please retry.");
    } finally {
      setPending(false);
    }
  }
  return (
    <section
      className="rewards-guide-source"
      id={`reward-proposal-gist-${program}`}
    >
      <h4>Upload proposal to GitHub Gist</h4>
      <p>
        Optional unencrypted personal copy. Gists can be deleted by their owner;
        use Versions & permanent archive for the durable DAO record. Publish the
        proposal text as a Markdown Gist, then use its URL in governance.so.
      </p>
      {account?.login ? (
        <>
          <p>
            <Github size={16} /> Connected as <strong>{account.login}</strong>
          </p>
          <label>
            Gist visibility
            <select
              disabled={pending}
              value={isPublic ? "public" : "unlisted"}
              onChange={(event) => setPublic(event.target.value === "public")}
            >
              <option value="unlisted">Unlisted</option>
              <option value="public">Public</option>
            </select>
          </label>
          <small>
            Anyone with the link can read an unlisted Gist. The uploaded text
            includes recipient wallets and amounts.
          </small>
          <label className="rewards-check">
            <input
              type="checkbox"
              checked={disclosureAccepted}
              onChange={(event) => setDisclosureAccepted(event.target.checked)}
            />
            I understand this Gist is unencrypted and exposes the proposal’s
            member names, wallet addresses and amounts to anyone who can access
            it.
          </label>
          <div className="rewards-actions">
            <button
              className="button primary"
              disabled={
                pending ||
                !ready ||
                !disclosureAccepted ||
                published?.text === text
              }
              onClick={() => void upload()}
            >
              <Upload size={16} />
              {pending ? "Working…" : "Upload proposal to Gist"}
            </button>
            <button
              className="button"
              disabled={pending}
              onClick={() => void disconnect()}
            >
              Disconnect GitHub
            </button>
          </div>
          {!ready && (
            <p>Complete the proposal review below to enable upload.</p>
          )}
          <PersonalGistPicker
            key={account.login}
            onUse={onGuide}
            selected={cycle.proposalGistGuides?.[program]}
          />
        </>
      ) : (
        <>
          <button
            className="button"
            disabled={pending || !account?.configured}
            onClick={() => void connect()}
          >
            <Github size={16} />
            Connect GitHub
          </button>
          <button
            className="button"
            disabled={pending}
            onClick={() => setPersonalOpen(!personalOpen)}
          >
            Use personal GitHub token
          </button>
          {account && !account.configured && (
            <p>
              OAuth sign-in is unavailable here. You can connect your personal
              GitHub with a token instead.
            </p>
          )}
          {personalOpen && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void connectPersonal();
              }}
            >
              <label>
                Personal GitHub token
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  value={personalToken}
                  disabled={pending}
                  onChange={(event) => setPersonalToken(event.target.value)}
                />
              </label>
              <p>
                Use a token with Gists read/write access (classic token: gist
                scope). Repository access is not needed. The token is sent to
                this server for GitHub requests, kept in an encrypted HttpOnly
                session cookie for one hour, and excluded from drafts and
                backups.
              </p>
              <a
                href="https://github.com/settings/tokens"
                target="_blank"
                rel="noreferrer"
              >
                Create or manage GitHub tokens
              </a>
              <button
                className="button primary"
                disabled={pending || !personalToken.trim()}
              >
                Connect personal GitHub
              </button>
            </form>
          )}
        </>
      )}
      {published && (
        <>
          <label>
            Gist proposal link
            <input
              readOnly
              value={published.url}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          <div className="rewards-actions">
            <a
              className="button"
              href={published.url}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={16} />
              View Gist
            </a>
            <button
              className="button"
              onClick={() =>
                void navigator.clipboard.writeText(published.url).then(
                  () => setMessage("Gist link copied."),
                  () =>
                    setMessage(
                      "Select the Gist link above and copy it manually.",
                    ),
                )
              }
            >
              <Copy size={16} />
              Copy Gist link
            </button>
          </div>
          <a className="button" href={`#reward-governance-draft-${program}`}>
            Review proposal draft & instructions ↓
          </a>
          {published.text !== text && (
            <p className="rewards-issues">
              The proposal has changed since this Gist was uploaded. Upload
              again to create a new Gist with the current text.
            </p>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
