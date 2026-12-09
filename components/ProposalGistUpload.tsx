"use client";
import { useEffect, useRef, useState } from "react";
import { Github, Copy, ExternalLink, Upload } from "lucide-react";
import PersonalGistPicker from "./PersonalGistPicker";
import type { PersonalGistGuide } from "@/lib/github-gists";
import type { RewardCycle } from "@/lib/rewards";
import {streamProposalIssues,type RewardTemplate} from "@/lib/reward-proposals";
export default function ProposalGistUpload({
  cycle,
  program,
  text,
  ready,
  onGuide,
  onPublished,
  onReview,
}: {
  cycle: RewardCycle;
  program: RewardTemplate;
  text: string;
  ready: boolean;
  onReview?:()=>void;
  onGuide: (guide: PersonalGistGuide | null) => void;
  onPublished: (document: { url: string; text?: string }) => void;
}) {
  const reviewIssues=streamProposalIssues(cycle,program);
  const [account, setAccount] = useState<{
    configured: boolean;
    login: string | null;
    callbackUrl?: string;
    missing?: string[];
  } | null>(null);
  const oauthPopup = useRef<Window | null>(null);
  const oauthDeadline = useRef(0);
  const [authenticating, setAuthenticating] = useState(false);
  const [personalOpen, setPersonalOpen] = useState(false);
  const [personalToken, setPersonalToken] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [existingUrl, setExistingUrl] = useState("");
  const [isPublic, setPublic] = useState(false);
  const [disclosureAccepted, setDisclosureAccepted] = useState(false);
  useEffect(() => setDisclosureAccepted(false), [text, isPublic]);
  const [published, setPublished] = useState<{
    url: string;
    text: string;
  } | null>(null);
  useEffect(() => {
    let active = true,
      refreshing = false;
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const response = await fetch("/api/github", { cache: "no-store" });
        const data = await response.json();
        if (!active) return;
        if (!response.ok) {
          setMessage(
            data.error ??
              "Verify your wallet session before connecting GitHub.",
          );
          return;
        }
        setAccount(data);
        if (data.login && oauthDeadline.current) {
          oauthDeadline.current = 0;
          setAuthenticating(false);
          setMessage(`Signed in to GitHub as ${data.login}.`);
          try {
            oauthPopup.current?.close();
          } catch {}
          oauthPopup.current = null;
        }
      } catch {
        if (active)
          setMessage(
            "Unable to check the GitHub connection. Try signing in again.",
          );
      } finally {
        refreshing = false;
      }
    }
    function completed(event: MessageEvent) {
      if (
        event.origin !== window.location.origin ||
        event.source !== oauthPopup.current ||
        event.data?.type !== "grape:github-oauth"
      )
        return;
      if (event.data.ok) void refresh();
      else {
        oauthDeadline.current = 0;
        setAuthenticating(false);
        oauthPopup.current = null;
        setMessage("GitHub sign-in was not completed. Try again when ready.");
      }
    }
    const timer = setInterval(() => {
      if (!oauthDeadline.current) return;
      if (Date.now() > oauthDeadline.current) {
        oauthDeadline.current = 0;
        setAuthenticating(false);
        oauthPopup.current = null;
        setMessage(
          "GitHub sign-in is taking longer than expected. You can try again; return to this tab after authorizing.",
        );
        return;
      }
      void refresh();
    }, 3000);
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("message", completed);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("message", completed);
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
    oauthPopup.current = popup;
    setPending(true);
    setAuthenticating(true);
    setMessage("");
    try {
      const response = await fetch("/api/github", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Unable to connect GitHub.");
      oauthDeadline.current = Date.now() + 120000;
      popup.location.href = data.url;
      setMessage(
        "Complete GitHub sign-in in the new window. This proposal will reconnect automatically.",
      );
    } catch (error) {
      popup.close();
      oauthDeadline.current = 0;
      oauthPopup.current = null;
      setAuthenticating(false);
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
      if (!response.ok) {
        const details = Array.isArray(data.issues) ? data.issues.join(" ") : "";
        throw Error(details || data.error || "Gist upload failed.");
      }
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
      <h4>Use a GitHub Gist</h4>
      <form className="reward-secondary-tools" onSubmit={(event) => {
        event.preventDefault();
        const link = existingUrl.trim();
        if (!/^https:\/\/gist\.github\.com\/[A-Za-z0-9-]+\/[a-fA-F0-9]{5,40}\/?(?:[?#].*)?$/.test(link)) {
          setMessage("Enter a GitHub Gist link, such as https://gist.github.com/username/gist-id.");
          return;
        }
        const normalized = new URL(link);
        normalized.search = "";
        normalized.hash = "";
        onPublished({ url: normalized.href.replace(/\/$/, "") });
        setMessage("Gist applied as this proposal’s document link. Check its contents before creating the on-chain draft.");
        document.getElementById(`reward-governance-draft-${program}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}>
        <label>
          Existing Gist link
          <input type="url" required value={existingUrl} placeholder="https://gist.github.com/username/…" onChange={(event) => setExistingUrl(event.target.value)} />
        </label>
        <p>Use an existing Gist as the on-chain proposal’s document. No GitHub sign-in needed. Check that it describes the rewards you are proposing.</p>
        <button className="button primary" type="submit">Apply Gist to proposal</button>
      </form>
      <h4>Or publish the current proposal</h4>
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
            recipient wallet addresses, amounts and any text I choose to publish to anyone who can access it. Private worksheet identities and review notes are not included in the generated proposal.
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
              aria-describedby={!ready?`gist-review-blockers-${program}`:undefined}
              title={!ready?reviewIssues.join(" "):!disclosureAccepted?"Confirm the publication checkbox first.":published?.text===text?"This text is already uploaded.":undefined}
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
            <div className="rewards-issues" id={`gist-review-blockers-${program}`} role="status">
              <strong>GitHub is connected. Finish proposal review to upload.</strong>
              <ul>{reviewIssues.length?reviewIssues.map(issue=><li key={issue}>{issue}</li>):<li>Complete the selected proposal’s review.</li>}</ul>
              <div className="rewards-actions">
                {onReview&&<button className="button" onClick={onReview}>Review contribution scores</button>}
                <a className="button" href="#reward-policy-confirmation">Confirm budgets & policy ↑</a>
                <a className="text-button" href={`#reward-proposal-document-${program}`}>Review proposal text ↑</a>
              </div>
            </div>
          )}
          {ready&&!disclosureAccepted&&<p role="status">Confirm the publication checkbox above to enable upload.</p>}
          {published?.text===text&&<p role="status">This exact proposal text has already been uploaded. Use its published link below, or edit the proposal to upload a new version.</p>}
          <PersonalGistPicker
            key={account.login}
            onLoad={(guide) => {
              setExistingUrl(guide.url);
              onPublished({ url: guide.url });
            }}
            onUse={onGuide}
            selected={cycle.proposalGistGuides?.[program]}
          />
        </>
      ) : (
        <>
          <div className="rewards-actions github-auth-actions">
            <button
              className="button primary"
              disabled={pending || authenticating || !account?.configured}
              onClick={() => void connect()}
            >
              <Github size={16} />
              {authenticating ? "Waiting for GitHub…" : "Sign in with GitHub"}
            </button>
            <button
              className="button"
              disabled={pending || authenticating}
              aria-expanded={personalOpen}
              onClick={() => setPersonalOpen(!personalOpen)}
            >
              Use personal GitHub token
            </button>
          </div>
          {!account && <p>Checking GitHub connection…</p>}
          {account && !account.configured && (
            <details className="github-oauth-setup">
              <summary>Enable GitHub sign-in on Vercel</summary>
              <p>
                One-time deployment setup is needed. Register a GitHub OAuth
                app, set its callback to the URL below, add the app credentials
                in Vercel, then redeploy.
              </p>
              <label>
                GitHub authorization callback URL
                <input
                  readOnly
                  value={account.callbackUrl ?? ""}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              <p>
                Missing Vercel environment variables:{" "}
                {(
                  account.missing ?? [
                    "GITHUB_CLIENT_ID",
                    "GITHUB_CLIENT_SECRET",
                  ]
                ).map((name) => (
                  <code key={name}>{name} </code>
                ))}
                . Keep the secret server-only.
              </p>
              <div className="rewards-actions github-auth-actions">
                <a
                  className="button"
                  href="https://github.com/settings/developers"
                  target="_blank"
                  rel="noreferrer"
                >
                  GitHub OAuth app settings
                </a>
                <button
                  className="button"
                  disabled={!account.callbackUrl}
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(account.callbackUrl!)
                      .then(
                        () => setMessage("GitHub callback URL copied."),
                        () =>
                          setMessage(
                            "Select the callback URL above and copy it manually.",
                          ),
                      )
                  }
                >
                  <Copy size={16} />
                  Copy callback URL
                </button>
              </div>
            </details>
          )}
          {personalOpen && (
            <form
              className="github-token-form"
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
              <div className="rewards-actions github-auth-actions">
                <a
                  className="button"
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
              </div>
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
