"use client";
import { useEffect, useRef, useState } from "react";
import { Github, Copy, ExternalLink, Upload } from "lucide-react";
import PersonalGistPicker from "./PersonalGistPicker";
import type { RewardCycle } from "@/lib/rewards";
import {gistReferenceIssue, streamProposal,type RewardTemplate} from "@/lib/reward-proposals";
import { currentProposalSnapshot, proposalSnapshotBasis, type ProposalSnapshotRef } from "@/lib/proposal-snapshot";
export default function ProposalGistUpload({
  cycle,
  program,
  text,
  reviewIssues,
  onPublished,
  reviewTarget,
  document,
  ensureWorksheet,
  worksheetPending,
}: {
  cycle: RewardCycle;
  program: RewardTemplate;
  text: string;
  reviewIssues: string[];
  reviewTarget: string;
  document?: { url: string; text?: string; previewText?: string };
  onPublished: (document: { url: string; text?: string; previewText?: string }) => void;
  ensureWorksheet: () => Promise<ProposalSnapshotRef>;
  worksheetPending: boolean;
}) {
  const latest = useRef(cycle); latest.current = cycle;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const ready = reviewIssues.length === 0;
  const savedWorksheet = currentProposalSnapshot(cycle, program);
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
  const [mode, setMode] = useState<"save" | "load">("save");
  useEffect(() => { if (savedWorksheet) setMode("save"); }, [savedWorksheet?.hash]);
  const [isPublic, setPublic] = useState(false);
  const issue = savedWorksheet ? gistReferenceIssue(text, savedWorksheet) : "Save the public snapshot above before saving a Gist.";
  const review = JSON.stringify([text, document?.url, isPublic, account?.login, program]);
  const [acceptedReview, setAcceptedReview] = useState("");
  const disclosureAccepted = ready && !issue && acceptedReview === review;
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
        setMessage(typeof event.data.message === "string" ? event.data.message : "GitHub sign-in was not completed. Try again when ready.");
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
  async function upload(saveNew = false) {
    if (!disclosureAccepted) return;
    if (!savedWorksheet) { setMessage("Save the worksheet to Arweave first, then save the Gist so it includes the current snapshot link."); return; }
    setPending(true);
    setMessage("");
    try {
      const basis = JSON.stringify([proposalSnapshotBasis(cycle, program), cycle.proposalTextEdits?.[program]]);
      const snapshot = await ensureWorksheet();
      if (!mounted.current || basis !== JSON.stringify([proposalSnapshotBasis(latest.current, program), latest.current.proposalTextEdits?.[program]])) throw Error("The proposal changed while saving. Review the current text and save again.");
      const next = { ...latest.current, proposalSnapshots: { ...latest.current.proposalSnapshots, [program]: snapshot } };
      if (streamProposal(next, program) !== text || next.proposalDocuments?.[program]?.url !== document?.url)
        throw Error("The snapshot or Gist changed. Review the proposal again.");
      const response = await fetch("/api/rewards/gist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycle: next, program, public: isPublic, ...(!saveNew && document ? { updateUrl: document.url } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) {
        const details = Array.isArray(data.issues) ? data.issues.join(" ") : "";
        throw Error(details || data.error || "Gist upload failed.");
      }
      try { sessionStorage.setItem(`grape:published-proposal-gist:${snapshot.hash}`, JSON.stringify({ url: data.url, text: data.text, worksheetHash: snapshot.hash })); } catch {}
      if (!mounted.current || basis !== JSON.stringify([proposalSnapshotBasis(latest.current, program), latest.current.proposalTextEdits?.[program]])) {
        if (mounted.current) setMessage(`Gist saved for the earlier worksheet: ${data.url}. Your newer draft is unchanged.`);
        return;
      }
      setAcceptedReview("");
      onPublished({ url: data.url, text: data.text });
      setMessage(
        !saveNew && document ? "Current Gist updated with the verified worksheet link. The proposal keeps the same description URL." : "New Gist saved with the verified worksheet link and applied to this proposal.",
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
    <section id={`reward-proposal-gist-${program}`} className="gist-workspace">
      <div className="filter-tabs" role="group" aria-label="Gist action">
        <button className={mode === "save" ? "selected" : ""} aria-pressed={mode === "save"} onClick={() => setMode("save")}>{document ? "Update Gist" : "Save Gist"}</button>
        <button className={mode === "load" ? "selected" : ""} aria-pressed={mode === "load"} onClick={() => setMode("load")}>Load Gist</button>
      </div>
      {mode === "load" && <p>Loading sets the proposal link. Check the snapshot in References before preparing instructions.</p>}
      {document && (
        <div className="gist-current-document">
          <span>Current Gist: <a href={document.url} target="_blank" rel="noreferrer">View Gist <ExternalLink size={14} /></a></span>
          <button className="button" onClick={() => void navigator.clipboard.writeText(document.url).then(() => setMessage("Link copied."), () => setMessage("Could not copy the link. Open the Gist to copy its URL."))}><Copy size={14} /> Copy link</button>
        </div>
      )}
      {mode === "load" && (
        <>
          {account?.login && <PersonalGistPicker key={account.login} onLoad={(guide) => {
            onPublished({ url: guide.url, previewText: guide.body });
            setMode("save");
            setMessage("Gist loaded. Its link is applied. Update it if the snapshot or text has changed.");
          }} />}
          <form onSubmit={(event) => {
            event.preventDefault();
            const link = existingUrl.trim();
            if (!/^https:\/\/gist\.github\.com\/[A-Za-z0-9-]+\/[a-fA-F0-9]{5,40}\/?(?:[?#].*)?$/.test(link)) {
              setMessage("Enter a valid GitHub Gist URL.");
              return;
            }
            const parsed = new URL(link);
            parsed.search = "";
            parsed.hash = "";
            onPublished({ url: parsed.href.replace(/\/$/, "") });
            setMode("save");
            setMessage("Gist loaded. Its link is applied. Update it if the snapshot or text has changed.");
          }}>
            <label>{account?.login ? "Or paste a Gist URL" : "Gist URL"}<input type="url" required value={existingUrl} onChange={(event) => setExistingUrl(event.target.value)} placeholder="https://gist.github.com/username/…" /></label>
            <button type="submit" className="button">Load Gist</button>
          </form>
        </>
      )}
      {mode === "save" && (
        <div role="status" className="gist-next-action">
          {!ready ? <>
            <p>{reviewIssues.join(" ")}</p>
            <a className="button primary" href={`#${reviewTarget}`}>Complete review ↑</a>
          </> : !savedWorksheet ? <>
            <p>Save the public snapshot to include the current rewards in this Gist.</p>
            <a className="button primary" href="#proposal-snapshot">Save snapshot ↑</a>
          </> : <>
            <p>{issue || `References includes the public ${savedWorksheet.period} snapshot (revision ${savedWorksheet.revision}). We verify its signature and figures before saving.`}</p>
            <a href={`#reward-proposal-document-${program}`}>Review proposal text ↑</a>
          </>}
        </div>
      )}
      {account?.login ? (
        <>
          {mode === "save" && ready && savedWorksheet && !issue && (
            <div className="gist-next-action">
              {document && <p>Updating replaces the proposal text and keeps the current URL, visibility and other files.</p>}
              <label className="rewards-check"><input type="checkbox" disabled={pending} checked={disclosureAccepted} onChange={(event) => setAcceptedReview(event.target.checked ? review : "")} />I reviewed the Gist and its public snapshot link. Anyone with the link can read the wallets, amounts, scores and budgets. My edits contain no private information.</label>
              {document && <button className="button primary" disabled={pending || worksheetPending || !disclosureAccepted} onClick={() => void upload()}><Upload size={16} />{pending || worksheetPending ? "Saving…" : "Update current Gist"}</button>}
              <details open={!document}>
                <summary>{document ? "Save a new Gist instead" : "New Gist"}</summary>
                <label>New Gist visibility<select value={isPublic ? "public" : "unlisted"} disabled={pending} onChange={(event) => setPublic(event.target.value === "public")}><option value="unlisted">Unlisted</option><option value="public">Public</option></select></label>
                <button className="button" disabled={pending || worksheetPending || !disclosureAccepted} onClick={() => void upload(true)}>{pending || worksheetPending ? "Saving…" : "Save new Gist"}</button>
              </details>
            </div>
          )}
          <div className="gist-connection"><small><Github size={14} /> {account.login}</small><button className="text-button" disabled={pending} onClick={() => void disconnect()}>Disconnect</button></div>
        </>
      ) : (
        <div className="gist-connection">
          <p>Connect GitHub to save a Gist or choose from your existing Gists.</p>
          <button className="button" disabled={pending || authenticating || !account?.configured} onClick={() => void connect()}><Github size={16} />{authenticating ? "Connecting…" : "Connect GitHub"}</button>
          <button className="text-button" disabled={pending} onClick={() => setPersonalOpen(!personalOpen)}>Use GitHub token</button>
          {personalOpen && <form onSubmit={(event) => { event.preventDefault(); void connectPersonal(); }}><label>GitHub token (Gist access)<input type="password" autoComplete="off" required value={personalToken} onChange={(event) => setPersonalToken(event.target.value)} /></label><button className="button" disabled={pending || !personalToken.trim()}>Connect</button></form>}
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
