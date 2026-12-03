"use client";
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
    <section className="panel rewards-panel">
      <h2>Attendance from OG Reputation / Vine</h2>
      <p>
        Successful 1-point Vine awards load automatically and match your members
        by wallet. No attendance check-in is needed.
      </p>
      <p>
        Awards are grouped by their on-chain date (UTC), not a verified call ID.
        Delayed awards may belong to an earlier call. Other reputation changes
        are excluded; balances are never treated as attendance.
      </p>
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
          {pending ? "Loading Vine awards…" : "Refresh attendance"}
        </button>
        <a
          className="button"
          href={VINE_DASHBOARD}
          target="_blank"
          rel="noreferrer"
        >
          Open Vine dashboard
        </a>
      </div>
      {error && <p role="alert">{error}</p>}
      {status && (
        <p>
          {status.scanned} transactions checked.{" "}
          {status.complete
            ? "History scan reached the start of this date range."
            : "Partial history: load earlier records to cover the full range."}
          {status.unavailable > 0 &&
            ` ${status.unavailable} records unavailable; attendance may be incomplete.`}
        </p>
      )}
      {rows.length > 0 && (
        <div className="rewards-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Award date (UTC)</th>
                <th>Members with 1-point awards</th>
                <th>Other wallets</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.date}>
                  <td>{row.date}</td>
                  <td>
                    {row.matched.map((member) => member.name).join(", ") ||
                      "No member wallets matched"}
                  </td>
                  <td>
                    {row.unmatched.map((wallet) => (
                      <div key={wallet}>
                        <code title={wallet}>
                          {wallet.slice(0, 6)}…{wallet.slice(-6)}
                        </code>
                      </div>
                    ))}
                  </td>
                  <td>
                    {[...new Set(row.day.map((award) => award.signature))].map(
                      (signature, index) => (
                        <div key={signature}>
                          <a
                            href={`https://explorer.solana.com/tx/${signature}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Award transaction {index + 1}
                          </a>
                        </div>
                      ),
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!pending && !error && status && rows.length === 0 && (
        <p>
          No qualifying 1-point awards found in the records checked. This does
          not establish that no one attended.
        </p>
      )}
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
          className="button"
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
          {saved ? "Attendance saved" : "Save loaded attendance to this cycle"}
        </button>
      )}
      <small>
        Saving records matched members only and leaves reward levels and amounts
        unchanged. Unmatched wallets are shown above; no members are added
        automatically.
      </small>
    </section>
  );
}
