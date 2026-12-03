"use client";
import { Check, ExternalLink, RefreshCw, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  VINE_DASHBOARD,
  type VineAward,
  type VineAttendancePage,
} from "@/lib/vine-attendance";
import type { Call, Member } from "@/lib/rewards";

export default function VineAttendance({
  members,
  onSave,
}: {
  members: Member[];
  onSave: (calls: Call[]) => void;
}) {
  const [from, setFrom] = useState(
    () => new Date().toISOString().slice(0, 7) + "-01",
  );
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [awards, setAwards] = useState<VineAward[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<{
    complete: boolean;
    unavailable: number;
    scanned: number;
  } | null>(null);
  const [saved, setSaved] = useState(false);
  const generation = useRef(0);
  async function load(append = false) {
    const attempt = ++generation.current;
    setPending(true);
    setError("");
    setSaved(false);
    if (!append) {
      setAwards([]);
      setStatus(null);
      setCursor(null);
    }
    try {
      const response = await fetch("/api/rewards/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, to, cursor: append ? cursor : undefined }),
      });
      const body = await response.json();
      if (!response.ok)
        throw Error(body.error ?? "Could not load Vine attendance.");
      if (attempt !== generation.current) return;
      const page = body as VineAttendancePage;
      setAwards((previous) =>
        append ? [...previous, ...page.awards] : page.awards,
      );
      setCursor(page.nextCursor);
      setStatus((previous) => ({
        complete: page.complete,
        unavailable:
          page.unavailable + (append ? (previous?.unavailable ?? 0) : 0),
        scanned: page.scanned + (append ? (previous?.scanned ?? 0) : 0),
      }));
    } catch (e) {
      if (attempt === generation.current)
        setError(e instanceof Error ? e.message : "Could not load attendance.");
    } finally {
      if (attempt === generation.current) setPending(false);
    }
  }
  useEffect(() => {
    setAwards([]);
    setStatus(null);
    setCursor(null);
    setPending(true);
    const timer = setTimeout(() => void load(), 300);
    return () => {
      clearTimeout(timer);
      generation.current++;
    };
    // Date changes replace the result; member edits only update wallet matching.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);
  const dates = [...new Set(awards.map((award) => award.date))]
    .sort()
    .reverse();
  const rows = dates.map((date) => {
    const day = awards.filter((award) => award.date === date);
    const wallets = [...new Set(day.map((award) => award.wallet))];
    const matched = members.filter((member) => wallets.includes(member.wallet));
    return {
      date,
      day,
      wallets,
      matched,
      unmatched: wallets.filter(
        (wallet) => !members.some((member) => member.wallet === wallet),
      ),
    };
  });
  return (
    <section
      className="panel rewards-panel vine-attendance"
      aria-label="Vine attendance"
    >
      <header className="vine-heading">
        <div>
          <span className="vine-eyebrow">OG REPUTATION / VINE</span>
          <h2>DAO attendance</h2>
          <p>
            Attendance from 1-point awards, matched to your members
            automatically.
          </p>
        </div>
        <a
          className="button"
          href={VINE_DASHBOARD}
          target="_blank"
          rel="noreferrer"
        >
          Vine dashboard <ExternalLink size={15} />
        </a>
      </header>
      <div className="vine-toolbar">
        <div className="rewards-fields">
          <label>
            From
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
        </div>
        <div className="rewards-actions">
          <button
            className="button"
            disabled={pending}
            onClick={() => void load()}
          >
            <RefreshCw size={15} />
            {pending ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {status && (
        <div className="vine-status" role="status">
          <span
            className={`vine-badge ${status.complete && !status.unavailable ? "is-complete" : ""}`}
          >
            {status.complete && !status.unavailable ? (
              <>
                <Check size={14} /> Up to date
              </>
            ) : (
              "Partial results"
            )}
          </span>
          <span>
            {
              new Set(
                awards
                  .map((award) => award.wallet)
                  .filter((wallet) =>
                    members.some((member) => member.wallet === wallet),
                  ),
              ).size
            }{" "}
            matched members · {rows.length} award{" "}
            {rows.length === 1 ? "date" : "dates"} · {status.scanned}{" "}
            transactions checked
          </span>
          {!status.complete && (
            <span>Load earlier records to cover the full range.</span>
          )}
          {status.unavailable > 0 && (
            <span>
              {status.unavailable} unavailable records; results may be
              incomplete.
            </span>
          )}
        </div>
      )}
      <div className="vine-dates">
        {rows.map((row) => {
          const signatures = [
            ...new Set(row.day.map((award) => award.signature)),
          ];
          return (
            <article className="vine-date" key={row.date}>
              <div className="vine-date-heading">
                <div>
                  <time dateTime={row.date}>
                    {new Date(row.date + "T00:00:00Z").toLocaleDateString(
                      "en-GB",
                      {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      },
                    )}
                  </time>
                  <span>Award date · UTC</span>
                </div>
                <span className="vine-count">
                  <Users size={15} />
                  {row.matched.length} matched
                  {row.unmatched.length > 0
                    ? ` · ${row.unmatched.length} unmatched`
                    : ""}
                </span>
              </div>
              <div className="vine-members">
                {row.matched.map((member) => (
                  <span className="vine-member" key={member.id}>
                    {member.name}
                  </span>
                ))}
                {!row.matched.length && (
                  <span className="vine-muted">No member wallets matched</span>
                )}
              </div>
              <div className="vine-date-details">
                {row.unmatched.length > 0 && (
                  <details>
                    <summary>
                      {row.unmatched.length} unmatched{" "}
                      {row.unmatched.length === 1 ? "wallet" : "wallets"}
                    </summary>
                    <div className="vine-wallets">
                      {row.unmatched.map((wallet) => (
                        <code key={wallet}>{wallet}</code>
                      ))}
                    </div>
                  </details>
                )}
                <details>
                  <summary>
                    View {signatures.length} award{" "}
                    {signatures.length === 1 ? "transaction" : "transactions"}
                  </summary>
                  <div className="vine-evidence">
                    {signatures.map((signature, index) => (
                      <a
                        key={signature}
                        href={`https://explorer.solana.com/tx/${signature}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Transaction {index + 1}
                        <ExternalLink size={13} />
                      </a>
                    ))}
                  </div>
                </details>
              </div>
            </article>
          );
        })}
      </div>
      {!pending && !error && status && rows.length === 0 && (
        <p>
          No qualifying 1-point awards found in the records checked. This does
          not establish that no one attended.
        </p>
      )}
      <footer className="vine-footer">
        <div className="vine-footer-actions">
          {cursor && (
            <button
              className="button"
              disabled={pending}
              onClick={() => void load(true)}
            >
              Load earlier records
            </button>
          )}
          {rows.some((row) => row.matched.length > 0) && (
            <button
              className={`button ${saved ? "" : "primary"}`}
              disabled={pending || !!error || saved}
              onClick={() => {
                onSave(
                  rows
                    .filter((row) => row.matched.length > 0)
                    .map((row) => ({
                      id: `vine-attendance-${row.date}`,
                      date: row.date,
                      title: "Vine attendance awards (award date)",
                      attendees: row.matched.map((member) => member.id),
                      notes: `1-point Vine awards grouped by UTC award date; actual call date is not verified. ${[...new Set(row.day.map((award) => award.signature))].map((signature) => `https://explorer.solana.com/tx/${signature}`).join(" ")}`,
                    })),
                );
                setSaved(true);
              }}
            >
              {saved && <Check size={16} />}
              {saved ? "Saved to this cycle" : "Save attendance to cycle"}
            </button>
          )}
        </div>
        <small>
          Only matched members are saved. Reward levels and amounts stay
          unchanged.
        </small>
      </footer>
      <details className="vine-method">
        <summary>How attendance is identified</summary>
        <p>
          We read successful 1-point Vine awards, excluding other reputation
          changes. Award dates are in UTC and may differ from actual call dates
          if points were awarded later. Vine does not attach a call ID.
          Unmatched wallets are never added as members automatically.
        </p>
      </details>
    </section>
  );
}
